#!/usr/bin/env node
/**
 * CI-1.2 automatic Worker release (D-100). Runs in the `worker-production` Environment after the main
 * "Test and deploy YachtLab" run (tests + Pages deploy) succeeded for HEAD_SHA.
 *
 * Order of checks — any "stop" exits 1 (visible red run, and it keeps later automatic runs stopped);
 * any "skip" exits 0 without touching Cloudflare:
 *   0. stop: this run is a re-run (releases are never retried), or the prepared artifact (built without credentials
 *      in the `prepare` job) does not match this commit and its recorded SHA-256 (SEC-1-04).
 *   1. stop: the release lock (worker-release-lock.mjs, SEC-1-03) finds a failed, re-run or mid-release cancelled
 *      release run after the recovery point; any history read error also stops. D-215: a single such run whose own
 *      deployment is provably the active one and passes the public checks now is reconciled instead (a
 *      verification error after a real release, not a failed release). `node … lock` runs only this check: the
 *      workflow runs it as its own step (LOCK_STEP) so that a run stopped here is recognisably write-free.
 *   2. stop: the active 100% Worker is not a recorded release from this pipeline (dashboard deploy or rollback).
 *   3. skip: no Worker input changed between the active release commit and HEAD_SHA (UI/docs-only change).
 *      stop: a guarded input changed (Worker config other than allow-listed [vars] or an additive DO class, i.e.
 *      destructive/edited migrations, other bindings, security vars; admin roles; payout/pricing implementation;
 *      the policy ledger — D-143/D-144) ⇒ manual release.
 *      stop: the commit's economy/reward policy fingerprints (computed in `prepare`) or its policy switches
 *      (payouts, admin functions) are not in the approval ledger docs/operations/policy-approvals.json (D-143).
 *      stop (D-215): a release control (RELEASE_CONTROLS: the approval ledger, these release scripts and the two
 *      deploy workflows) differs from the commit of the last owner-approved manual release.
 *   4. skip: main moved past HEAD_SHA (the newer run releases it).
 *   5. wait until the live Pages build is HEAD_SHA (Pages first); stop after 10 minutes.
 *   6. release with scripts/ci/deploy-online-worker.mjs, which re-checks the active version, the live Pages build
 *      and the main tip right before writing, records the new version and runs the public checks.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { RELEASE_CONTROLS, deployedCommit, gitConfigReader, planRelease, tomlVars } from "./worker-release-plan.mjs";
import { LEDGER, checkPolicy } from "./policy-gate.mjs";
import { APPROVAL_WORKFLOW, ledgerTrust } from "./policy-trust.mjs";
import { diagnoseLock, reconcilable, releaseLock } from "./worker-release-lock.mjs";
import { PAGES_URL, pagesMatches, publicChecks } from "./worker-public-checks.mjs";
import { verify } from "./worker-artifact.mjs";

const worker = "yachtlab-online";
const pagesUrl = PAGES_URL;
const phase = process.argv[2] === "lock" ? "lock" : "release";
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, HEAD_SHA: head, GITHUB_TOKEN: ghToken, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: runId } = process.env;
const root = process.env.YL_REPO_ROOT ?? process.cwd(); // tests run against a throwaway repository
const prepared = process.env.RELEASE_DIR; // artifact of the credential-free prepare job
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class Stop extends Error {}
class Skip extends Error {}
const summary = (lines) => {
  const text = [phase === "lock" ? "### Release lock" : "### Automatic Worker release", "", ...lines, ""].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
};
const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30_000 });

/**
 * D-302: read-only GETs are retried (READ_ATTEMPTS, short backoff) for transient network and 5xx/429 errors; a 4xx
 * other than 429 is not retried. Nothing here writes, so a retry cannot duplicate anything.
 */
const READ_ATTEMPTS = 3;
async function getJson(url, label, headers = {}) {
  for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
    let status = 0;
    try {
      const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (response.ok) return await response.json();
      status = response.status;
    } catch {
      // Response bodies and fetch errors can include request or account details.
    }
    if (status >= 400 && status < 500 && status !== 429) break;
    if (attempt < READ_ATTEMPTS) await new Promise((done) => setTimeout(done, Number(process.env.YL_RETRY_MS ?? 3_000) * attempt));
  }
  throw new Stop(`Could not read ${label}.`);
}

const github = (path) => getJson(`https://api.github.com/repos/${repo}${path}`, "the release run history", { Authorization: `Bearer ${ghToken}`, Accept: "application/vnd.github+json" });

async function activeDeployment() {
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${worker}/deployments?per_page=1`;
  const response = await getJson(url, "Cloudflare deployment metadata", { Authorization: `Bearer ${token}` });
  const deployment = response?.result?.deployments?.[0];
  const version = deployment?.versions?.[0];
  if (!response?.success || deployment?.versions?.length !== 1 || version?.percentage !== 100 || !uuid.test(version?.version_id ?? "")) {
    throw new Stop("Expected one Cloudflare Worker version serving 100% of traffic (a gradual rollout or split needs the operator).");
  }
  return { version: version.version_id, message: deployment.annotations?.["workers/message"], trigger: deployment.annotations?.["workers/triggered_by"], created_on: deployment.created_on };
}

try {
  if (!/^[0-9a-f]{32}$/.test(account ?? "") || !token) throw new Stop("The production environment credentials are required.");
  if (!/^[0-9a-f]{40}$/.test(head ?? "")) throw new Stop("HEAD_SHA must be the full commit of the successful main run.");

  if (process.env.GITHUB_RUN_ATTEMPT !== "1") throw new Stop("This is a re-run. Releases are never retried: investigate, then release once with the manual workflow.");
  let artifact;
  if (phase === "release") {
    try {
      artifact = verify(prepared ?? "", head);
    } catch (error) {
      throw new Stop(`Prepared release rejected: ${error.message}`);
    }
  }

  let lock;
  try {
    lock = await releaseLock(github, Number(runId));
  } catch (error) {
    throw new Stop(error instanceof Stop ? error.message : `Could not evaluate the release lock (${error.message}).`);
  }
  const active = await activeDeployment();
  // D-303: drop evidence runs that provably changed nothing in production (the active deployment predates them)
  const diagnosis = diagnoseLock(lock, active);
  lock = diagnosis.lock;
  let reconciled = null;
  if (lock.locked) {
    const more = lock.evidence.length > 1 ? ` (and ${lock.evidence.length - 1} more)` : "";
    const candidate = reconcilable(lock, active);
    if (!candidate) throw new Stop(`Automatic releases are stopped: ${lock.reason}${more}. Investigate, then release once with the manual workflow.`);
    const checks = await publicChecks();
    if (!checks.ok) throw new Stop(`Automatic releases are stopped: ${lock.reason}. Its deployment is live, but the public checks fail now (${checks.problems.join("; ")}). Release once with the manual workflow.`);
    reconciled = candidate;
  }
  const lockLines = [
    ...diagnosis.cleared.map((e) => `- Release lock diagnosed (D-303): ${e.reason}, but the active deployment (version \`${active.version}\`, created ${active.created_on}) predates that run, so it changed nothing in production. Not counted.`),
    reconciled
      ? `- Release lock reconciled (D-215): run ${reconciled.run.id} ended ${reconciled.run.conclusion}, but its own deployment (commit \`${reconciled.commit}\`, version \`${reconciled.version}\`) is the active 100% release and the public checks pass now.`
      : `- Release lock: open (counted after run ${lock.recovery?.id ?? "none"}).`,
    `- Last owner-approved manual release: ${lock.manual ? `run ${lock.manual.id} (\`${lock.manual.head_sha}\`)` : "none found"}`,
  ];
  if (phase === "lock") {
    summary(lockLines);
    process.exit(0);
  }

  const recorded = active.trigger === "rollback" ? null : deployedCommit(active.message);
  if (!recorded) throw new Stop(`The active Worker ${active.version} is not a recorded release of this pipeline (dashboard deploy or rollback). Use the manual workflow.`);
  // the annotation may carry a 16-hex prefix: resolve it to exactly one commit (ambiguous or unknown ⇒ stop)
  const resolved = git("rev-parse", "--verify", "--quiet", `${recorded}^{commit}`);
  const released = resolved.status === 0 ? resolved.stdout.trim() : "";
  if (!/^[0-9a-f]{40}$/.test(released) || !released.startsWith(recorded)) throw new Stop(`The active release commit ${recorded} cannot be resolved in this repository. Use the manual workflow.`);
  if (git("cat-file", "-e", `${released}^{commit}`).status !== 0 || git("merge-base", "--is-ancestor", released, head).status !== 0) {
    throw new Stop(`The active release commit ${released} is not an ancestor of ${head}. Use the manual workflow.`);
  }
  const changed = git("diff", "--no-renames", "--name-only", released, head).stdout.split("\n").filter(Boolean);
  const plan = planRelease(changed, artifact.inputs, gitConfigReader(git, released, head));
  if (plan.kind === "none") throw new Skip(`No Worker input changed since the active release \`${released}\` (version \`${active.version}\`).`);
  if (plan.kind === "manual") throw new Stop(`Guarded Worker inputs changed (${plan.guarded.join(", ")}). Release this commit with the manual workflow after review.`);

  const atHead = (path) => {
    const r = git("show", `${head}:${path}`);
    return r.status === 0 ? r.stdout : null;
  };
  // D-215: the release gates must be exactly those of the last owner-approved manual release (trust boundary).
  const manualSha = lock.manual?.head_sha ?? "";
  if (!/^[0-9a-f]{40}$/.test(manualSha) || git("cat-file", "-e", `${manualSha}^{commit}`).status !== 0) {
    throw new Stop("No owner-approved manual release commit was found to compare the release controls with. Use the manual workflow.");
  }
  const fileAt = (sha, path) => {
    const r = git("show", `${sha}:${path}`);
    return r.status === 0 ? r.stdout : null;
  };
  const drift = RELEASE_CONTROLS.filter((f) => fileAt(manualSha, f) !== atHead(f));
  if (drift.length) {
    throw new Stop(`Release controls changed since the owner-approved manual release (run ${lock.manual.id}, \`${manualSha.slice(0, 12)}\`): ${drift.join(", ")}. Release with the manual workflow; the owner's approval there covers them.`);
  }

  // D-219: policy fingerprints and switches against ledger entries WITH owner approval evidence (policy-trust.mjs)
  const parse = (text) => {
    try {
      return JSON.parse(text ?? "null");
    } catch {
      return null; // unreadable ledger ⇒ checkPolicy reports it
    }
  };
  const ledger = parse(atHead(LEDGER));
  const vars = tomlVars(atHead("worker/wrangler.toml"));
  if (!vars) throw new Stop("The Worker config of this commit could not be read strictly. Use the manual workflow.");
  const APPROVAL_FILE = `.github/workflows/${APPROVAL_WORKFLOW}`;
  const approvedWorkflow = fileAt(manualSha, APPROVAL_FILE);
  const sameWorkflow = (sha) => approvedWorkflow !== null && fileAt(sha, APPROVAL_FILE) === approvedWorkflow;
  const trust = await ledgerTrust(ledger, parse(fileAt(manualSha, LEDGER)), github, sameWorkflow);
  const policy = checkPolicy(artifact.policy, vars, ledger, trust.trusted);
  if (!policy.ok) throw new Stop(`Economy or reward policy is not approved by the owner (${policy.problems.join("; ")}). Ask the owner to approve the policy once with the Policy approval workflow and record its run in ${LEDGER} (approval.run).`);

  const tip = git("ls-remote", "origin", "refs/heads/main").stdout.trim().split(/\s+/)[0];
  if (tip !== head) throw new Skip(`main is now \`${tip}\`; its own run releases the Worker.`);

  let pages;
  for (const deadline = Date.now() + Number(process.env.YL_PAGES_WAIT_MS ?? 10 * 60_000); ; ) {
    pages = (await getJson(`${pagesUrl}?t=${Date.now()}`, "the live Pages build", { "Cache-Control": "no-cache" }))?.build ?? "";
    if (pagesMatches(git, pages, head)) break;
    if (Date.now() > deadline) throw new Stop(`The live Pages build is still \`${pages}\`, not ${head.slice(0, 7)}. Pages must be live before the Worker.`);
    await new Promise((done) => setTimeout(done, Number(process.env.YL_PAGES_POLL_MS ?? 20_000)));
  }

  summary([...lockLines, `- Commit: \`${head}\``, `- Worker inputs changed since \`${released}\`: ${plan.worker.map((f) => `\`${f}\``).join(", ")}`, ...(plan.vars.length ? [`- Runtime variables changed: ${plan.vars.map((v) => `\`${v}\``).join(", ")}`] : []), ...(plan.payout.length ? [`- **Payout code changed (D-300, released automatically: policy fingerprints approved, payout wiring unchanged):** ${plan.payout.map((f) => `\`${f}\``).join(", ")}`] : []), ...(plan.migrations.length ? [`- Additive Durable Object migration: ${plan.migrations.map((m) => `\`${m}\``).join(", ")}. **Rollback floor:** Cloudflare cannot roll back to versions before this release; recover by fixing forward.`] : []), `- Approved policy: ${policy.approved.join(", ")}`, ...trust.evidence.map((e) => `- Owner approval evidence: ${e}`), `- Bundle (built without credentials): sha256 \`${artifact.bundle.sha256}\``, `- Live Pages build: \`${pages}\``, `- Rollback version: \`${active.version}\``]);
  const release = spawnSync(process.execPath, ["scripts/ci/deploy-online-worker.mjs"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, GITHUB_SHA: head, EXPECTED_WORKER_VERSION: active.version, PAGES_BUILD: pages, WORKER_BUNDLE: artifact.bundlePath, WORKER_BUNDLE_SHA256: artifact.bundle.sha256, RELEASE_MIGRATIONS: String(plan.migrations.length), RELEASE_PAYOUT_CODE: plan.payout.join(",") },
    timeout: 600_000,
  });
  if (release.status !== 0) throw new Stop("The release step failed. Automatic releases stay stopped until a manual release succeeds.");
} catch (error) {
  if (error instanceof Skip) {
    summary([`- Skipped: ${error.message}`]);
  } else {
    const message = error instanceof Stop ? error.message : "The automatic release check failed.";
    summary([`- **Stopped:** ${message}`]);
    console.error(message);
    process.exitCode = 1;
  }
}
