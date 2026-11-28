import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { deployedCommit } from "./worker-release-plan.mjs";
import { PAGES_URL, WORKER_URL, publicChecks } from "./worker-public-checks.mjs";

class ReleaseError extends Error {}

const worker = "yachtlab-online";
const pagesUrl = PAGES_URL;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const commit = process.env.GITHUB_SHA;
const pagesBuild = process.env.PAGES_BUILD;
const previousVersion = process.env.EXPECTED_WORKER_VERSION;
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

function mainHead() {
  const result = spawnSync("git", ["ls-remote", "origin", "refs/heads/main"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 15_000,
  });
  return result.status === 0 ? result.stdout.trim().split(/\s+/)[0] : undefined;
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
  if (currentPages?.build !== pagesBuild) throw new ReleaseError("The Pages build changed during the release. Check its compatibility.");
  console.log("Public Worker health and feature checks passed.");
}

let writeAttempted = false;
try {
  if (!/^[0-9a-f]{32}$/.test(account) || !token) throw new ReleaseError("The production environment credentials are required.");
  if (!/^[0-9a-f]{40}$/.test(commit) || !uuid.test(previousVersion) || !/^[0-9a-f]{7,40}-[0-9a-z]+$/.test(pagesBuild)) {
    throw new ReleaseError("The approved commit, rollback version and Pages build are required.");
  }

  if (!bundle || !/^[0-9a-f]{64}$/.test(bundleSha256 ?? "")) throw new ReleaseError("A verified prebuilt Worker bundle is required.");
  const before = await activeDeployment();
  if (before.version !== previousVersion) throw new ReleaseError("The active Worker version changed after review.");
  const pages = await getJson(pagesUrl, "the live Pages build", { "Cache-Control": "no-cache" });
  if (pages?.build !== pagesBuild) throw new ReleaseError("The live Pages build changed after review.");
  if (mainHead() !== commit) throw new ReleaseError("The reviewed commit is no longer the tip of main, or main could not be verified.");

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
      `- Reviewed Pages build: \`${pagesBuild}\``,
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
