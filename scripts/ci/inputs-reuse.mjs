#!/usr/bin/env node
/**
 * Reuse of a browser-suite pass when the browser's inputs did not change (DEVOPS-7, D-1200).
 *
 * The 6-shard browser suite is the cost of a CI run (about 65 of its 77 runner-minutes). Its result depends on the
 * files the app, the servers and the specs are built from — not on documentation, task records or the Vitest-only
 * test files. A run that passed the whole suite uploads an artifact `ci-browser-pass-<hash>`, where <hash> covers
 * every tracked file EXCEPT those few paths (`BROWSER_INDEPENDENT`). A later run whose files differ only in those
 * paths has the same hash, finds the artifact, and takes lane `inputs`: Vitest and the build still run in full, the
 * browser shards run only the smoke specs. A follow-up commit that fixes a task record, or a docs PR merged into
 * main while another PR waits, therefore no longer starts a second 15-minute suite.
 *
 * Fail-closed: any error, a missing/expired artifact, an artifact from another workflow file, another repository, an
 * unsuccessful run or a run of a different event kind gives `inputs=false` and the run takes the lane it would have
 * taken without this check. The hash includes the workflow files, the lockfile and every config, so a change to how
 * the suite runs can never match an older pass. Changing BROWSER_INPUTS_VERSION or the allowlist invalidates all
 * earlier passes.
 *
 * Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/name node scripts/ci/inputs-reuse.mjs [--hash-only]
 *        prints `inputs_hash=<sha256>` and (unless --hash-only) `inputs=<true|false>` and `inputs_run=<id>`.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

export const BROWSER_INPUTS_VERSION = "v2";
const WORKFLOW = ".github/workflows/deploy.yml";
const EVENTS = new Set(["pull_request", "push", "schedule"]);
/** A pass older than this is not reused: results can depend on the date (season sales, KST day rollover). The nightly full run covers the rest. */
export const MAX_AGE_HOURS = 72;

/**
 * Paths that the browser suite and the build it runs against cannot read. Deliberately short: documentation, task
 * records, root-level markdown and the top-level Vitest files. Markdown is an allowlist, not a deny list: src/**\/*.md
 * is bundled (?raw) and other folders (training/, benchmarks/, site/ ...) are read by src, scripts or tests, so only
 * `docs/**` and markdown files directly in the repository root count (v2, independent-verification finding on v1).
 * docs/operations/policy-approvals.json guards releases, so it always counts.
 */
export function browserIndependent(path) {
  if (path === "docs/operations/policy-approvals.json") return false;
  if (/^docs\//.test(path)) return true;
  if (/^tests\/[\w.-]+\.test\.ts$/.test(path)) return true;
  return /^[^/]+\.md$/i.test(path);
}

/** `git ls-tree -r` output → sha256 over the sorted "mode sha path" lines of the browser-relevant files. */
export function inputsHash(lsTree) {
  const lines = lsTree.split("\n").filter(Boolean).filter((l) => {
    const tab = l.indexOf("\t");
    return tab > 0 && !browserIndependent(l.slice(tab + 1));
  });
  lines.sort();
  return createHash("sha256").update(`${BROWSER_INPUTS_VERSION}\n${lines.join("\n")}\n`).digest("hex");
}

/** Finds a trusted, unexpired pass artifact for the hash. `get` is an authenticated GET returning parsed JSON. */
export async function findInputsPass({ hash, repo, get, now = Date.now() }) {
  if (!/^[0-9a-f]{64}$/.test(hash) || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return { inputs: false, why: "bad input" };
  const name = `ci-browser-pass-${hash}`;
  const arts = await get(`/repos/${repo}/actions/artifacts?name=${name}&per_page=10`);
  for (const a of arts.artifacts ?? []) {
    if (a.name !== name || a.expired !== false || !a.workflow_run?.id) continue;
    if (!(now - Date.parse(a.created_at ?? "") <= MAX_AGE_HOURS * 3600_000)) continue;
    const run = await get(`/repos/${repo}/actions/runs/${a.workflow_run.id}`);
    if (run.conclusion !== "success" || run.status !== "completed" || run.path !== WORKFLOW) continue;
    if (!EVENTS.has(run.event) || run.head_repository?.full_name !== repo || run.repository?.full_name !== repo) continue;
    return { inputs: true, run: run.id, why: `browser inputs ${hash.slice(0, 12)} passed the full suite in run ${run.id} (${run.event})` };
  }
  return { inputs: false, why: "no trusted pass for these browser inputs" };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let hash = "";
  let result = { inputs: false, why: "not computed" };
  try {
    hash = inputsHash(execFileSync("git", ["ls-tree", "-r", "--full-tree", "HEAD"], { encoding: "utf8", maxBuffer: 256 << 20 }));
    if (!process.argv.includes("--hash-only")) {
      const get = async (path) => {
        const r = await fetch(`https://api.github.com${path}`, {
          headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json" },
          signal: AbortSignal.timeout(20_000),
        });
        if (!r.ok) throw new Error(`GET ${path}: ${r.status}`);
        return r.json();
      };
      result = await findInputsPass({ hash, repo: process.env.GITHUB_REPOSITORY ?? "", get });
    }
  } catch (error) {
    result = { inputs: false, why: `error: ${error.message}` };
  }
  console.error(`inputs reuse: ${result.why}`);
  console.log(`inputs_hash=${hash}`);
  if (!process.argv.includes("--hash-only")) {
    console.log(`inputs=${result.inputs ? "true" : "false"}`);
    if (result.run) console.log(`inputs_run=${result.run}`);
  }
}
