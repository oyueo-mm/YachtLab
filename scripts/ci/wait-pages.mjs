#!/usr/bin/env node
/**
 * D-461: before the OWNER is asked to approve a Worker release, wait until the live Pages build serves the
 * reviewed commit. Pages is deployed by the main pipeline ("Test and deploy YachtLab"), usually 10–20 minutes after
 * the merge; a release approved earlier stopped before writing ("Pages must be live first", run 46333568659) and
 * the OWNER had to approve again. This check runs in a job WITHOUT secrets, in parallel with `verify`; the approval
 * gate opens only after it passed. The deploy step keeps its own Pages check after the approval (and briefly
 * re-reads a lagging build, see deploy-online-worker.mjs), so nothing here relaxes a safety check.
 *
 * Compatible = the same rule as the release step without an entered build: the reviewed commit itself, an earlier
 * main commit whose diff is documentation only (docs pushes skip the Pages deploy), or a later main commit.
 *
 * Usage: node scripts/ci/wait-pages.mjs <commit> [exact-build]
 *   WAIT_PAGES_MS (default 40 min), WAIT_PAGES_INTERVAL_MS (default 30 s), GH_TOKEN + GITHUB_REPOSITORY (optional:
 *   stop early when the main pipeline for the commit finished without deploying Pages).
 */
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { livePagesBuild, pagesMatches } from "./worker-public-checks.mjs";

const BUILD = /^[0-9a-f]{7,40}-[0-9a-z]+$/;

/** Whether `build` serves `commit` (see above). `exact` = an operator-entered build that must match exactly. */
export function pagesServe(git, build, commit, exact = "") {
  if (typeof build !== "string" || !BUILD.test(build)) return false;
  if (exact) return build === exact;
  if (pagesMatches(git, build, commit)) return true;
  const prefix = build.split("-")[0];
  const resolved = git("rev-parse", "--verify", "--quiet", `${prefix}^{commit}`);
  const pages = resolved.status === 0 ? resolved.stdout.trim() : "";
  return /^[0-9a-f]{40}$/.test(pages) && pages.startsWith(prefix) &&
    git("merge-base", "--is-ancestor", commit, pages).status === 0 &&
    git("merge-base", "--is-ancestor", pages, "refs/remotes/origin/main").status === 0;
}

/**
 * Polls until Pages serves `commit`. `pipeline()` (optional) answers "running" | "deployed" | "superseded" | "failed" | "unknown"
 * for the main pipeline of the commit; "failed" ends the wait early (Pages will not come).
 * @returns {Promise<{ ok: boolean, build: string, reason?: string, polls: number }>}
 */
export async function waitForPages({ read, git, fetchMain, commit, exact = "", timeoutMs, intervalMs, pipeline, sleep, now = Date.now }) {
  const deadline = now() + timeoutMs;
  let build = "", polls = 0;
  for (;;) {
    polls++;
    build = await read();
    if (build && !pagesServe(git, build, commit, exact) && !exact) fetchMain(); // Pages may be on a newer main commit
    if (pagesServe(git, build, commit, exact)) return { ok: true, build, polls };
    const state = pipeline ? await pipeline() : "unknown";
    if (state === "failed") return { ok: false, build, polls, reason: "The main pipeline for this commit finished without deploying Pages (failed, cancelled or skipped)." };
    if (now() + intervalMs > deadline) return { ok: false, build, polls, reason: "Pages did not serve this commit in time." };
    await sleep(intervalMs);
  }
}

/** The state of the newest "Test and deploy YachtLab" push run for `commit` on main, read-only. */
async function pipelineState(commit) {
  const token = process.env.GH_TOKEN, repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) return "unknown";
  try {
    const url = `https://api.github.com/repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&event=push&head_sha=${commit}&per_page=1`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return "unknown";
    const run = (await response.json())?.workflow_runs?.[0];
    if (!run) return "unknown";
    if (run.status !== "completed") return "running";
    // a docs-only push skips the Pages deploy and still succeeds; pagesServe() accepts the earlier build then.
    // #242 verification M-1: deploy.yml cancels a main run superseded by a newer merge; that newer run deploys a later
    // main commit, which pagesServe() accepts, so a cancelled or skipped run keeps the wait going (until the deadline).
    if (run.conclusion === "success") return "deployed";
    if (run.conclusion === "cancelled" || run.conclusion === "skipped" || run.conclusion === "neutral") return "superseded";
    return "failed";
  } catch {
    return "unknown";
  }
}

async function main() {
  const [commit, exact = ""] = process.argv.slice(2);
  if (!/^[0-9a-f]{40}$/.test(commit ?? "") || (exact && !BUILD.test(exact))) {
    console.error("Usage: wait-pages.mjs <40-hex commit> [exact Pages build]");
    process.exit(2);
  }
  const git = (...args) => spawnSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });
  const fetchMain = () => git("fetch", "--quiet", "--no-tags", "origin", "+refs/heads/main:refs/remotes/origin/main");
  fetchMain();
  const result = await waitForPages({
    read: () => livePagesBuild(),
    git, fetchMain, commit, exact,
    timeoutMs: Number(process.env.WAIT_PAGES_MS ?? 40 * 60_000),
    intervalMs: Number(process.env.WAIT_PAGES_INTERVAL_MS ?? 30_000),
    pipeline: () => pipelineState(commit),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  });
  const summary = result.ok
    ? `### Live Pages (D-461)\n\n- Pages serves this commit: \`${result.build}\`. The approval can be given now.\n`
    : `### Live Pages (D-461)\n\n- **Stopped before the approval:** ${result.reason} Live build: \`${result.build || "unreadable"}\`. Nothing was written; dispatch a new run once Pages is live.\n`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
  console.log(summary);
  process.exit(result.ok ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
