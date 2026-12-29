#!/usr/bin/env node
/**
 * Budget-mode merge check (CI-BUDGET-1, D-1920): did the whole suite pass, outside GitHub, for exactly these files?
 *
 * Used only while the repository variable CI_BUDGET is "on" (a private repository on GitHub Free has 2,000 runner minutes
 * a month; one full hosted run needs about 130). An agent runs scripts/ci/local-suite.mjs in its own container and posts the
 * record line it prints as a PR comment:
 *   YACHTLAB-TESTS sha=<head> base=<main> tree=<tree> inputs=<hash> scope=<full|smoke> result=pass specs=… tests=… skipped=… retried=…
 * This script, run by the `ci-result` job on the branch head, accepts the head only when
 *   1. the head already contains the current main (what is tested is what main becomes),
 *   2. a record (full or smoke) exists for exactly this tree: Vitest, type check, build and the smoke specs passed on it,
 *   3. the browser suite passed: a FULL record with the same browser inputs (inputs-reuse.mjs; so files that no browser spec
 *      reads may differ from the tree of 2), or, for a change that is not
 *      high risk (pr-risk.mjs), a full record for an earlier head of the same PR whose own change is identical (only main was
 *      merged in since). High risk (login, coins, draws, online play, game rules, dice, admin, personal data, deploy) always needs 3a.
 * Records older than 72 h do not count, and the newest record for a tree wins (a later fail cancels an earlier pass).
 * A documentation-only change needs no record. Everything unreadable is a refusal, never a pass.
 *
 * What this is NOT: proof against a dishonest writer. Every agent posts from the owner's account, so a record is as strong as
 * a YACHTLAB-VERIFY record, no stronger. The independent verification record is still required by merge-readiness.mjs.
 *
 * `--push` is the main-push side: every first-parent commit since the live site must be the merge of a PR head whose newest
 * `ci-result` passed, and whatever main had that this head did not contain may only be documentation or screen-only changes
 * (the same rule merge-readiness.mjs uses for "behind").
 *
 * Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/name node scripts/ci/evidence.mjs <head sha> [--main origin/main]
 *        … node scripts/ci/evidence.mjs --push <main sha> --since <live commit>
 */
import { execFileSync } from "node:child_process";
import { classify } from "./classify-changes.mjs";
import { impact } from "./impact.mjs";
import { inputsHash } from "./inputs-reuse.mjs";
import { classifyRisk } from "./pr-risk.mjs";
import { gitFiles, screenOnly } from "./screen-lane.mjs";
import { TRUSTED } from "./verification.mjs";

export const MAX_AGE_HOURS = 72;
const LINE = /^YACHTLAB-TESTS\s+((?:[a-z_]+=\S+[ \t]*)+)$/gm;

export function parseTests(body) {
  const out = [];
  for (const m of String(body ?? "").replace(/\r/g, "").matchAll(LINE)) {
    const kv = Object.fromEntries(m[1].trim().split(/\s+/).map((p) => p.split(/=(.*)/s).slice(0, 2)));
    if (![kv.sha, kv.base, kv.tree].every((s) => /^[0-9a-f]{40}$/.test(s ?? "")) || !/^[0-9a-f]{64}$/.test(kv.inputs ?? "")) continue;
    if (!["full", "smoke"].includes(kv.scope) || !["pass", "fail"].includes(kv.result)) continue;
    out.push({ sha: kv.sha, tree: kv.tree, inputs: kv.inputs, scope: kv.scope, result: kv.result, retried: Number(kv.retried ?? 0) });
  }
  return out;
}

export function records(comments, now = Date.now()) {
  return (comments ?? []).filter((c) => TRUSTED.has(c.author_association))
    // Age runs from the first posting, so an edit cannot renew an old record. An edited comment can still report a fail, never a pass.
    .flatMap((c) => parseTests(c.body)
      .filter((r) => r.result === "fail" || (c.updated_at ?? c.created_at) === c.created_at)
      .map((r) => ({ ...r, at: Date.parse(c.created_at) })))
    .filter((r) => now - r.at <= MAX_AGE_HOURS * 3600_000 && r.at <= now + 300_000)
    .sort((a, b) => b.at - a.at);
}

/**
 * @param {{mode: string, risk: string, tree: string, inputs: string, containsMain: boolean, records: object[], sameChange: (sha: string) => boolean}} i
 */
export function judge({ mode, risk, screen = false, tree, inputs, containsMain, records: list, sameChange }) {
  const no = (why) => ({ ok: false, why });
  if (!containsMain) return no("the branch does not contain the current main: merge main in and test again");
  if (mode === "docs") return { ok: true, why: "documentation only" };
  const newest = (f) => list.find(f);
  const here = newest((r) => r.tree === tree);
  if (!here) return no("no test record for these exact files (scripts/ci/local-suite.mjs)");
  if (here.result !== "pass") return no("the newest test record for these files is a fail");
  if (screen && !newest((r) => r.scope === "full" && r.inputs === inputs && r.result === "fail")) return { ok: true, why: "screen-only change: build, unit and smoke tests passed; the full suite runs after the merge (D-1900)" };
  const exact = newest((r) => r.scope === "full" && r.inputs === inputs);
  if (exact) return exact.result === "pass" ? { ok: true, why: "the full suite passed on these files" } : no("the newest full record for these files is a fail");
  if (risk === "high") return no("high-risk change: the full suite must have passed on exactly these files");
  const earlier = newest((r) => r.scope === "full" && sameChange(r.sha));
  if (earlier?.result === "pass") return { ok: true, why: `the full suite passed on ${earlier.sha.slice(0, 12)}, the same change before main was merged in; build, unit and smoke tests passed on these files` };
  return no("no full record for this change");
}

/** One first-parent commit of main. `checks` = the merged head's ci-result check runs, `gap` = files main had and the head did not. */
export function judgeMerge({ parents, checks, gapFiles }) {
  if (parents.length !== 2) return { ok: false, why: "not a merge of a pull request" };
  const last = (checks ?? []).filter((c) => c.name === "ci-result" && c.app?.id === 15368 && c.conclusion !== "skipped").sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
  if (last?.conclusion !== "success") return { ok: false, why: `ci-result of the merged head is ${last?.conclusion ?? "missing"}` };
  if (gapFiles.length && classify(gapFiles.map((f) => f.filename)) !== "docs" && !screenOnly(gapFiles).screen) return { ok: false, why: "the merged head did not contain an earlier change of main that is not screen-only" };
  return { ok: true, why: "accepted head" };
}

/** A `diffOf` diff without line numbers and blob ids: equal text means the same change (--binary keeps the content of images, sounds and models). */
export function changeText(diff) {
  return diff.split("\n").filter((l) => !/^(index |@@ )/.test(l)).join("\n");
}

const git = (...a) => gitIn(undefined, ...a);
const gitIn = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", maxBuffer: 512 << 20 });
const succeeds = (...a) => { try { execFileSync("git", a, { stdio: "ignore" }); return true; } catch { return false; } };
export const diffOf = (from, to, cwd) => gitIn(cwd, "-c", "core.quotePath=false", "diff", "--binary", "--full-index", "--no-textconv", "--no-renames", "--no-color", "--no-ext-diff", from, to);
async function get(path) {
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`GET ${path}: ${r.status}`);
  return r.json();
}

async function headResult(head, main) {
  const prs = (await get(`commits/${head}/pulls?per_page=100`)).filter((p) => p.state === "open" && p.head?.sha === head && p.base?.ref === "main" && p.head?.repo?.full_name === process.env.GITHUB_REPOSITORY);
  if (prs.length !== 1) throw new Error(`${prs.length} open pull requests to main have this head`);
  const comments = [];
  for (let page = 1; ; page++) {
    if (page > 20) throw new Error("too many comments to read them all");
    const batch = await get(`issues/${prs[0].number}/comments?per_page=100&page=${page}`);
    comments.push(...batch);
    if (batch.length < 100) break;
  }
  const own = (sha) => diffOf(git("merge-base", main, sha).trim(), sha);
  const files = gitFiles(main, head);
  // the risk class, raised for game rules, dice and online play (impact level 3): those need an exact full pass too
  const risk = impact(files.map((f) => f.filename), []).level >= 3 ? "high" : classifyRisk(files).risk;
  const screen = screenOnly(files).screen;
  console.log(`PR #${prs[0].number} risk=${risk} screen=${screen}`);
  return judge({
    mode: classify(files.map((f) => f.filename)), risk, screen, tree: git("rev-parse", `${head}^{tree}`).trim(),
    inputs: inputsHash(git("ls-tree", "-r", "--full-tree", head)),
    containsMain: succeeds("merge-base", "--is-ancestor", main, head), records: records(comments),
    sameChange: (sha) => sha !== head && succeeds("merge-base", "--is-ancestor", sha, head) && changeText(own(sha)) === changeText(own(head)),
  });
}

export async function pushResult(head, since) {
  // Without the live commit the merges that are not live yet are unknown: checking only the last one would let the others out unchecked.
  if (!SHA.test(since)) return { ok: false, why: "the commit of the live site is unknown: run again when version.json can be read" };
  const commits = git("rev-list", "--first-parent", "--parents", `${since}..${head}`).trim().split("\n").filter(Boolean);
  if (!commits.length || commits.length > 60) throw new Error(`${commits.length} commits to check`);
  for (const line of commits) {
    const [sha, ...parents] = line.split(" ");
    let r = { ok: false, why: "not a merge of a pull request" };
    if (parents.length === 2) {
      const checks = (await get(`commits/${parents[1]}/check-runs?check_name=ci-result&per_page=100`)).check_runs;
      r = judgeMerge({ parents, checks, gapFiles: gitFiles(parents[1], parents[0]) });
    }
    console.log(`${sha.slice(0, 12)}: ${r.why}`);
    if (!r.ok) return { ok: false, why: `${sha.slice(0, 12)}: ${r.why}` };
  }
  return { ok: true, why: `${commits.length} merge(s), all from accepted heads` };
}

const SHA = /^[0-9a-f]{40}$/;
if (import.meta.url === `file://${process.argv[1]}`) {
  let result;
  try {
    const args = process.argv.slice(2);
    const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] ?? "" : "");
    const head = args.includes("--push") ? value("--push") : args[0] ?? "";
    if (!SHA.test(head)) throw new Error("bad head sha");
    result = args.includes("--push") ? await pushResult(head, value("--since")) : await headResult(head, value("--main") || "origin/main");
  } catch (error) {
    result = { ok: false, why: `error: ${error.message}` };
  }
  console.log(`${result.ok ? "accepted" : "refused"}: ${result.why}`);
  process.exit(result.ok ? 0 : 1);
}
