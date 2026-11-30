import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { deployedCommit, parseConfig } from "./worker-release-plan.mjs";
import { PAGES_URL, WORKER_URL, pagesMatches, publicChecks } from "./worker-public-checks.mjs";

class ReleaseError extends Error {}
/** D-304: the public health/feature checks failed (the only failure that may trigger an automatic rollback). */
class HealthError extends ReleaseError {}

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

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const ms = (name, fallback) => Number(process.env[name] ?? fallback);

/** D-302: read-only GETs retried for transient errors (network, 5xx, 429); never a write. */
async function getJson(url, label, headers = {}) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let status = 0;
    try {
      const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (response.ok) return await response.json();
      status = response.status;
    } catch {
      // Response bodies and fetch errors can include request or account details.
    }
    if (status >= 400 && status < 500 && status !== 429) break;
    if (attempt < 3) await wait(ms("YL_RETRY_MS", 3_000) * attempt);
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
  return { id: deployment.id, version: version.version_id, message: deployment.annotations?.["workers/message"], trigger: deployment.annotations?.["workers/triggered_by"], created_on: deployment.created_on };
}

/**
 * D-460: the active version was made in the Cloudflare dashboard (an OWNER secret change), not by this pipeline.
 * `wrangler deploy --strict` then diffs the dashboard config against wrangler.toml and refuses ANY changed value as
 * "destructive", so a reviewed release that changes an existing [vars] value could never be written (run 46321578378,
 * outcome not-written: ADMIN_WRITES and four flags off → on). Only additions passed (the 1ffccbe release).
 * Instead of --strict, this release checks the active version's bindings itself, read-only, before any write: every
 * binding must be a secret (kept by Cloudflare, value never read), a plain variable declared in the reviewed [vars]
 * (its reviewed value replaces the dashboard one), or a Durable Object binding with the same name and class as in
 * wrangler.toml. Anything else — a variable added only in the dashboard (for example a secret saved as Text), another
 * binding type, a changed Durable Object — stops the release before the write. Names only; values are never printed.
 * @returns {Promise<string[]>} the unexpected bindings as `type:name` (empty = safe to deploy without --strict)
 */
async function dashboardDrift(version) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${worker}/versions/${version}`;
  const response = await getJson(url, "the active version's bindings", { Authorization: `Bearer ${token}` });
  const bindings = response?.result?.resources?.bindings;
  if (!response?.success || !Array.isArray(bindings)) throw new ReleaseError("Could not read the active version's bindings.");
  let config = null;
  try {
    config = parseConfig(readFileSync("worker/wrangler.toml", "utf8"));
  } catch {
    config = null;
  }
  if (!config) throw new ReleaseError("Could not read worker/wrangler.toml strictly.");
  const objects = new Map([...config.outside.matchAll(/^\[\[durable_objects\.bindings\]\]\nname = "([A-Za-z0-9_]+)"\nclass_name = "([A-Za-z0-9_]+)"$/gm)].map((m) => [m[1], m[2]]));
  const safeName = (n) => (typeof n === "string" && /^[A-Za-z0-9_]{1,64}$/.test(n) ? n : "?");
  const unexpected = [];
  for (const b of bindings) {
    if (b?.type === "secret_text" && typeof b.name === "string") continue;
    if (b?.type === "plain_text" && config.vars.has(b.name)) continue;
    if (b?.type === "durable_object_namespace" && objects.get(b.name) === b.class_name && (!b.script_name || b.script_name === worker)) continue;
    unexpected.push(`${safeName(b?.type)}:${safeName(b?.name)}`);
  }
  return unexpected;
}

const git = (...args) => spawnSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });

/**
 * D-302/D-304: whether this release changes the Durable Object class lifecycle (a `[[migrations]]` table added or
 * changed since the commit of the deployment it replaces). Such a release moves Cloudflare's rollback floor and its
 * migration is applied with the write, so it is never written twice and never rolled back automatically. Anything
 * unreadable (an unrecorded or rolled-back previous deployment, a missing commit) counts as a migration (fail closed).
 */
function changesMigrations(previous) {
  const prefix = previous?.trigger === "rollback" ? null : deployedCommit(previous?.message);
  if (!prefix) return true;
  const resolved = git("rev-parse", "--verify", "--quiet", `${prefix}^{commit}`);
  const from = resolved.status === 0 ? resolved.stdout.trim() : "";
  if (!/^[0-9a-f]{40}$/.test(from) || !from.startsWith(prefix)) return true;
  const tables = (sha) => {
    const r = git("show", `${sha}:worker/wrangler.toml`);
    if (r.status !== 0) return null;
    return r.stdout.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).join("\n").split("[[migrations]]").slice(1).join("[[migrations]]");
  };
  const a = tables(from), b = tables(commit);
  return a === null || b === null || a !== b;
}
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
 *   released-wrangler-error this run's deployment is live and attributed, but wrangler exited with an error
 *   rollback-attempted      D-304: the health checks kept failing; a rollback was attempted, result not confirmed
 *   rolled-back             D-304: the previous version serves 100% again and the public checks pass
 *   rolled-back-checks-failed  D-304: rolled back, but the public checks still fail (not caused by this release)
 *   released                deployed, attributed and checked
 * D-302: `writeAttempts` counts the wrangler writes (retried only when provably not written, no migration).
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
  if (!checks.ok) throw new HealthError(`The Worker did not report the expected public health and feature flags (${checks.problems.join("; ")}).`);
  if (!pagesCompatible(currentPages?.build, "")) throw new ReleaseError("The Pages build changed during the release to one that is not this commit or a later commit of main. Check its compatibility.");
  record.livePagesBuild = currentPages.build;
  console.log("Public Worker health and feature checks passed.");
}

let writeAttempted = false;
let migrating = true;
let released = null; // this run's own deployment, once attributed
let previous = null; // the deployment this run replaced

/**
 * D-304 automatic rollback (owner 2026-11-29: "운영 장애 시 안전한 자동 롤백"). Only for THIS run's own release, only
 * when its post-release public checks keep failing, and only when every condition holds:
 *  - the deployment this run replaced is known, was a recorded release of this pipeline (not a rollback or a
 *    dashboard deploy) and is the one the run read right before writing;
 *  - this release has no Durable Object migration (Cloudflare refuses rollbacks across one; data stays as is);
 *  - the active deployment is still this run's own (nobody released after it);
 *  - the repository variable WORKER_AUTO_ROLLBACK is not "off" (owner kill switch).
 * The rollback restores the previous version (code and config) and stores nothing new. The run still fails, so the
 * automatic path stays locked until a manual release (an incident is investigated before the next release).
 */
async function rollBack() {
  if (!released || !previous || process.env.WORKER_AUTO_ROLLBACK === "off") return "not allowed (no own release, or WORKER_AUTO_ROLLBACK=off)";
  if (migrating) return "not allowed (the release changes Durable Object migrations, or the previous release is not a recorded one)";
  let current;
  try {
    current = await activeDeployment();
  } catch {
    return "not attempted (Cloudflare could not be read)";
  }
  if (current.id !== released.id) return "not attempted (the active deployment is no longer this run's)";
  record.outcome = "rollback-attempted";
  const rb = spawnSync("node_modules/.bin/wrangler", [
    "rollback", previous.version, "--name", worker, "--message", `rollback r:${process.env.GITHUB_RUN_ID}/${process.env.GITHUB_RUN_ATTEMPT}`, "--yes",
  ], { stdio: "ignore", env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_WRITE_LOGS: "false" }, timeout: 180_000 });
  await wait(ms("YL_SETTLE_MS", 10_000));
  let after;
  try {
    after = await activeDeployment();
  } catch {
    return `attempted (wrangler exit ${rb.status}); Cloudflare could not be read back — inspect Deployments`;
  }
  if (after.version !== previous.version) return `attempted (wrangler exit ${rb.status}) but version ${after.version} is active — inspect Deployments`;
  const checks = await publicChecks();
  Object.assign(record, { outcome: checks.ok ? "rolled-back" : "rolled-back-checks-failed", rollbackDeployment: after.id, rollbackVersion: after.version });
  return `done: version ${previous.version} serves 100% again (deployment ${after.id}); public checks ${checks.ok ? "pass" : `still fail (${checks.problems.join("; ")})`}`;
}
try {
  if (!/^[0-9a-f]{32}$/.test(account) || !token) throw new ReleaseError("The production environment credentials are required.");
  if (!/^[0-9a-f]{40}$/.test(commit) || (previousVersion && !uuid.test(previousVersion)) || (pagesBuild && !/^[0-9a-f]{7,40}-[0-9a-z]+$/.test(pagesBuild))) {
    throw new ReleaseError("The approved commit is required; a rollback version or Pages build, when given, must be valid.");
  }

  if (!bundle || !/^[0-9a-f]{64}$/.test(bundleSha256 ?? "")) throw new ReleaseError("A verified prebuilt Worker bundle is required.");
  let pages = await getJson(pagesUrl, "the live Pages build", { "Cache-Control": "no-cache" });
  if (!onMain(commit)) throw new ReleaseError("The reviewed commit is not on main, or main could not be verified.");
  // D-461: the approval gate already waited for Pages (wait-pages.mjs). A build that still lags here (CDN cache) is
  // re-read for a few minutes, read-only, so a transient delay does not cost the OWNER a second approval. An entered
  // build must still match exactly, and nothing is written until the check passes.
  if (!pagesBuild) {
    const until = Date.now() + ms("YL_PAGES_WAIT_MS", 5 * 60_000);
    while (!pagesCompatible(pages?.build) && Date.now() < until) {
      await wait(ms("YL_PAGES_POLL_MS", 20_000));
      pages = await getJson(`${pagesUrl}?t=${Date.now()}`, "the live Pages build", { "Cache-Control": "no-cache" });
    }
  }
  if (!pagesCompatible(pages?.build)) throw new ReleaseError(pagesBuild ? "The live Pages build changed after review." : "The live Pages build is not this commit or a later commit of main (Pages must be live first).");
  // D-461 (#242 verification L-1): read the active deployment only after the Pages wait, so the rollback target and
  // the D-460 dashboard check use the state right before the write.
  const before = await activeDeployment();
  if (previousVersion && before.version !== previousVersion) throw new ReleaseError("The active Worker version changed after review.");

  let actual;
  try {
    actual = createHash("sha256").update(readFileSync(bundle)).digest("hex");
  } catch {
    actual = "";
  }
  if (actual !== bundleSha256) throw new ReleaseError("The prebuilt Worker bundle changed after verification.");
  Object.assign(record, { previousDeployment: before.id, previousVersion: before.version });
  previous = before;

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

  // D-460: a dashboard-made active version (not this pipeline's annotation, not a rollback) is checked here instead of
  // by wrangler's --strict, which would refuse every changed [vars] value. Stops before the write on anything else.
  const dashboard = before.trigger !== "rollback" && !deployedCommit(before.message);
  if (dashboard) {
    const drift = await dashboardDrift(before.version);
    if (drift.length) {
      throw new ReleaseError(`The active version has bindings that are not in the reviewed wrangler.toml (made in the dashboard): ${drift.join(", ")}. Remove them in Cloudflare (a secret must be type Secret, not Text), then release again.`);
    }
    record.dashboardChecked = true;
    console.log("The active version was made in the Cloudflare dashboard: its bindings are only secrets, reviewed [vars] and the reviewed Durable Objects (D-460). Deploying without --strict.");
  }

  // D-219: mark the write BEFORE it starts (synchronously; if this fails nothing is written). The workflows' "Stopped
  // before any write" step runs only without this mark, and only that step makes a failed run non-evidence.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "wrote=true\n");
  writeAttempted = true;
  // D-302: a write that wrangler reported as failed and that did not take effect (the same deployment AND version are
  // still active after the settle time; a timed-out write could in principle land later, but it is the same reviewed
  // bundle and annotation, so a retry cannot release anything else) is retried in this run, at most WRITE_ATTEMPTS times, and only without a Durable Object migration. The run is
  // never re-run (D-102); a re-run stays lock evidence.
  migrating = changesMigrations(before);
  const attempts = migrating ? 1 : 3;
  let deploy, after;
  for (let attempt = 1; ; attempt++) {
    deploy = spawnSync("node_modules/.bin/wrangler", [
      "deploy", bundle, "--no-bundle", "--config", "worker/wrangler.toml", "--keep-vars", ...(dashboard ? [] : ["--strict"]), "--message", message,
    ], {
      // Wrangler can print resolved variable values or upstream errors. Retain only verified metadata below.
      stdio: "ignore",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_WRITE_LOGS: "false" },
      timeout: 300_000,
    });
    record.writeAttempts = attempt;
    if (deploy.status !== 0) await wait(ms("YL_SETTLE_MS", 10_000));
    after = await activeDeployment();
    const untouched = after.id === before.id && after.version === before.version;
    if (untouched && deploy.status !== 0 && attempt < attempts) {
      console.error(`Write attempt ${attempt} did not take effect (Cloudflare still serves the previous deployment); retrying.`);
      await wait(ms("YL_RETRY_MS", 3_000) * 5 * attempt);
      continue;
    }
    break;
  }
  if (after.id === before.id || after.version === before.version) {
    record.outcome = "not-written";
    throw new ReleaseError("Cloudflare still serves the previous deployment: the write did not take effect.");
  }
  if (isThisRun(after.message)) {
    Object.assign(record, { deployment: after.id, version: after.version, outcome: "released-checks-failed" });
    released = after;
    const summary = [
      "### Cloudflare Worker deployment",
      "",
      `- Commit: \`${commit}\``,
      `- Live Pages build: \`${pages.build}\`${pagesBuild ? " (as reviewed)" : " (collected)"}`,
      `- Bundle sha256 (built without credentials): \`${bundleSha256}\``,
      `- Deployment: \`${after.id}\` (message \`${message}\`)`,
      `- Active Worker version (100%): \`${after.version}\``,
      `- Previous deployment / rollback version: \`${before.id}\` / \`${before.version}\``,
      ...(record.writeAttempts > 1 ? [`- Written on attempt ${record.writeAttempts} (earlier attempts provably not written, D-302)`] : []),
      ...(process.env.RELEASE_PAYOUT_CODE ? [`- Payout code in this release (D-300): ${process.env.RELEASE_PAYOUT_CODE.split(",").map((f) => `\`${f}\``).join(", ")}`] : []),
      "",
    ].join("\n");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    console.log(summary);
  } else {
    Object.assign(record, { outcome: "unmatched", unmatchedDeployment: after.id, unmatchedVersion: after.version });
    throw new ReleaseError("The deployment could not be matched to this run in Cloudflare.");
  }
  if (deploy.status !== 0) {
    // live and attributed, but wrangler reported an error: no rollback; D-215 reconciliation decides on the next run
    record.outcome = "released-wrangler-error";
    throw new ReleaseError("Wrangler exited unsuccessfully after the deployment was recorded.");
  }

  // D-304: a public check that fails right after the write is re-checked (propagation); if it keeps failing, the
  // release is rolled back automatically to the deployment it replaced (see rollBack()).
  for (let check = 1; ; check++) {
    try {
      await checkLive();
      break;
    } catch (error) {
      if (check >= 3 || !(error instanceof HealthError)) throw error;
      console.error(`Post-release check ${check} failed (${error.message}); checking again.`);
      await wait(ms("YL_RECHECK_MS", 30_000));
    }
  }
  record.outcome = "released";
} catch (error) {
  if (writeAttempted && record.outcome === "refused") record.outcome = "write-uncertain";
  console.error(error instanceof ReleaseError ? error.message : "The Worker release check failed.");
  if (record.outcome === "released-checks-failed" && error instanceof HealthError) {
    const result = await rollBack().catch(() => "failed unexpectedly — inspect Deployments");
    record.rollback = result;
    const text = `### Automatic rollback (D-304)\n\n- ${result}\n- Automatic releases stay stopped until a manual release (incident review first).\n`;
    console.error(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  }
  if (writeAttempted) console.error("A write was attempted. Inspect Cloudflare Deployments and follow the runbook before any retry.");
  process.exitCode = 1;
} finally {
  writeRecord();
}
