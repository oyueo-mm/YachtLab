import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { deployedCommit } from "./worker-release-plan.mjs";
import { PAGES_URL, WORKER_URL, pagesMatches, publicChecks } from "./worker-public-checks.mjs";

class ReleaseError extends Error {}

const worker = "yachtlab-online";
const pagesUrl = PAGES_URL;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const commit = process.env.GITHUB_SHA;
// D-219: both optional. Empty = collected here (the live Pages build, the active version as the rollback target).
const pagesBuild = process.env.PAGES_BUILD || "";
const previousVersion = process.env.EXPECTED_WORKER_VERSION || "";
// SEC-1-04: the bundle built and hashed by the credential-free job; this job never builds.
const bundle = process.env.WORKER_BUNDLE;
const bundleSha256 = process.env.WORKER_BUNDLE_SHA256;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// Cloudflare truncates the `workers/message` annotation (about 50 characters; the 66-character
// `git:<40 hex> actions:<run>/<attempt>` of INT-1 run 46181152673 came back cut). Keep it well below: a 16-hex commit
// prefix (resolved with git by the automatic release) and the run, at most ~37 characters.
const message = `git:${(commit ?? "").slice(0, 16)} r:${process.env.GITHUB_RUN_ID}/${process.env.GITHUB_RUN_ATTEMPT}`;
/** The annotation Cloudflare reports is this run's message, or a truncation of it that still carries the commit prefix. */
const isThisRun = (reported) => typeof reported === "string" && (reported === message || (reported.length >= 20 && message.startsWith(reported)));

async function getJson(url, label, headers = {}) {
  try {
    const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) });
    if (response.ok) return await response.json();
  } catch {
    // Response bodies and fetch errors can include request or account details.
  }
  throw new ReleaseError(`Could not read ${label}.`);
}

async function activeDeployment() {
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${worker}/deployments?per_page=1`;
  const response = await getJson(url, "Cloudflare deployment metadata", { Authorization: `Bearer ${token}` });
  const deployment = response?.result?.deployments?.[0];
  const version = deployment?.versions?.[0];
  if (!response?.success || !uuid.test(deployment?.id) || deployment.versions.length !== 1 ||
      version?.percentage !== 100 || !uuid.test(version?.version_id)) {
    throw new ReleaseError("Expected one valid Cloudflare Worker version serving 100% of traffic.");
  }
  return { id: deployment.id, version: version.version_id, message: deployment.annotations?.["workers/message"], trigger: deployment.annotations?.["workers/triggered_by"] };
}

const git = (...args) => spawnSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });
/**
 * D-219 release queue: the reviewed commit must be ON main (an ancestor of, or equal to, its current tip), not
 * necessarily the tip. A merge while a release waits for approval no longer stops it: this release writes the reviewed
 * commit and the automatic run queued behind it (same concurrency group) releases the newer commits.
 */
const fetchMain = () => git("fetch", "--quiet", "--no-tags", "origin", "+refs/heads/main:refs/remotes/origin/main").status === 0;
const inMain = (sha) => git("merge-base", "--is-ancestor", sha, "refs/remotes/origin/main").status === 0;
function onMain(sha) {
  return fetchMain() && inMain(sha);
}
/**
 * The live Pages build is compatible when it is the reviewed commit or a later commit of main (Pages is released
 * first, so a newer Pages with this Worker is the normal state until the next Worker release). Before the write an
 * entered build must match exactly; after the write (and when none was entered) any later main commit is accepted.
 */
function pagesCompatible(build, exact = pagesBuild) {
  if (typeof build !== "string" || !/^[0-9a-f]{7,40}-[0-9a-z]+$/.test(build)) return false;
  if (exact) return build === exact; // before the write, an entered build must match exactly

  const prefix = build.split("-")[0];
  if (commit.startsWith(prefix)) return true;
  if (pagesMatches(git, build, commit)) return true; // an earlier main commit, docs-only since (no Pages deploy)
  // fetch FIRST: Pages may have moved to a main commit merged during this release (PR #171 verification M-3)
  if (!fetchMain()) return false;
  const resolved = git("rev-parse", "--verify", "--quiet", `${prefix}^{commit}`);
  const pagesCommit = resolved.status === 0 ? resolved.stdout.trim() : "";
  return /^[0-9a-f]{40}$/.test(pagesCommit) && pagesCommit.startsWith(prefix) && git("merge-base", "--is-ancestor", commit, pagesCommit).status === 0 && inMain(pagesCommit);
}

/**
 * D-215 release record (artifact `worker-release-record`): what this run did, linked by commit, run and
 * Cloudflare deployment/version, without account or token details. outcome:
 *   refused                 stopped before any write
 *   write-uncertain         a write was attempted and Cloudflare could not be read back (inspect before any retry)
 *   already-live            the reviewed commit is already the active release: nothing written (no duplicate deploy)
 *   not-written             a write was attempted but Cloudflare still serves the previous deployment
 *   unmatched               a new deployment exists but cannot be attributed to this run
 *   released-checks-failed  this run's deployment is live, but a check after it failed
 *   released                deployed, attributed and checked
 */
const record = { schema: "yachtlab-worker-release-record-v1", commit, run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT, message, pagesBuild, bundleSha256, outcome: "refused" };
const writeRecord = () => {
  if (!process.env.RELEASE_RECORD) return;
  try {
    writeFileSync(process.env.RELEASE_RECORD, JSON.stringify(record, null, 2) + "\n");
  } catch {
    console.error("Could not write the release record.");
  }
};

async function checkLive() {
  const [checks, currentPages] = await Promise.all([publicChecks(), getJson(pagesUrl, "the live Pages build", { "Cache-Control": "no-cache" })]);
  if (!checks.ok) throw new ReleaseError(`The Worker did not report the expected public health and feature flags (${checks.problems.join("; ")}).`);
  if (!pagesCompatible(currentPages?.build, "")) throw new ReleaseError("The Pages build changed during the release to one that is not this commit or a later commit of main. Check its compatibility.");
  record.livePagesBuild = currentPages.build;
  console.log("Public Worker health and feature checks passed.");
}

let writeAttempted = false;
try {
  if (!/^[0-9a-f]{32}$/.test(account) || !token) throw new ReleaseError("The production environment credentials are required.");
  if (!/^[0-9a-f]{40}$/.test(commit) || (previousVersion && !uuid.test(previousVersion)) || (pagesBuild && !/^[0-9a-f]{7,40}-[0-9a-z]+$/.test(pagesBuild))) {
    throw new ReleaseError("The approved commit is required; a rollback version or Pages build, when given, must be valid.");
  }

  if (!bundle || !/^[0-9a-f]{64}$/.test(bundleSha256 ?? "")) throw new ReleaseError("A verified prebuilt Worker bundle is required.");
  const before = await activeDeployment();
  if (previousVersion && before.version !== previousVersion) throw new ReleaseError("The active Worker version changed after review.");
  const pages = await getJson(pagesUrl, "the live Pages build", { "Cache-Control": "no-cache" });
  if (!onMain(commit)) throw new ReleaseError("The reviewed commit is not on main, or main could not be verified.");
  if (!pagesCompatible(pages?.build)) throw new ReleaseError(pagesBuild ? "The live Pages build changed after review." : "The live Pages build is not this commit or a later commit of main (Pages must be live first).");

  let actual;
  try {
    actual = createHash("sha256").update(readFileSync(bundle)).digest("hex");
  } catch {
    actual = "";
  }
  if (actual !== bundleSha256) throw new ReleaseError("The prebuilt Worker bundle changed after verification.");
  Object.assign(record, { previousDeployment: before.id, previousVersion: before.version });

  // D-215: never deploy the commit that is already the active release (a re-dispatch after an uncertain run).
  // Confirm it read-only instead; the approved manual run then counts as the recovery point.
  const live = before.trigger === "rollback" ? null : deployedCommit(before.message);
  if (live && live.length >= 16 && commit.startsWith(live)) {
    Object.assign(record, { deployment: before.id, version: before.version, activeMessage: before.message });
    await checkLive();
    record.outcome = "already-live";
    const summary = [
      "### Cloudflare Worker deployment",
      "",
      `- **Already live, nothing written:** commit \`${commit}\` is the active release (annotation \`${before.message}\`).`,
      `- Active deployment / version (100%): \`${before.id}\` / \`${before.version}\``,
      "- Public health, feature and Pages checks passed. No duplicate deployment was made.",
      "",
    ].join("\n");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    console.log(summary);
    writeRecord();
    process.exit(0);
  }

  // D-219: mark the write BEFORE it starts (synchronously; if this fails nothing is written). The workflows' "Stopped
  // before any write" step runs only without this mark, and only that step makes a failed run non-evidence.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "wrote=true\n");
  writeAttempted = true;
  const deploy = spawnSync("node_modules/.bin/wrangler", [
    "deploy", bundle, "--no-bundle", "--config", "worker/wrangler.toml", "--keep-vars", "--strict", "--message", message,
  ], {
    // Wrangler can print resolved variable values or upstream errors. Retain only verified metadata below.
    stdio: "ignore",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_WRITE_LOGS: "false" },
    timeout: 300_000,
  });
  const after = await activeDeployment();
  if (after.id === before.id || after.version === before.version) {
    record.outcome = "not-written";
    throw new ReleaseError("Cloudflare still serves the previous deployment: the write did not take effect.");
  }
  if (isThisRun(after.message)) {
    Object.assign(record, { deployment: after.id, version: after.version, outcome: "released-checks-failed" });
    const summary = [
      "### Cloudflare Worker deployment",
      "",
      `- Commit: \`${commit}\``,
      `- Live Pages build: \`${pages.build}\`${pagesBuild ? " (as reviewed)" : " (collected)"}`,
      `- Bundle sha256 (built without credentials): \`${bundleSha256}\``,
      `- Deployment: \`${after.id}\` (message \`${message}\`)`,
      `- Active Worker version (100%): \`${after.version}\``,
      `- Previous deployment / rollback version: \`${before.id}\` / \`${before.version}\``,
      "",
    ].join("\n");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    console.log(summary);
  } else {
    Object.assign(record, { outcome: "unmatched", unmatchedDeployment: after.id, unmatchedVersion: after.version });
    throw new ReleaseError("The deployment could not be matched to this run in Cloudflare.");
  }
  if (deploy.status !== 0) throw new ReleaseError("Wrangler exited unsuccessfully after the deployment was recorded.");

  await checkLive();
  record.outcome = "released";
} catch (error) {
  if (writeAttempted && record.outcome === "refused") record.outcome = "write-uncertain";
  console.error(error instanceof ReleaseError ? error.message : "The Worker release check failed.");
  if (writeAttempted) console.error("A write was attempted. Inspect Cloudflare Deployments and follow the runbook before any retry.");
  process.exitCode = 1;
} finally {
  writeRecord();
}
