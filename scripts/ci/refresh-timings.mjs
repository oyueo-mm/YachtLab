#!/usr/bin/env node
/**
 * Refresh the browser-shard time table from real CI runs (DEVOPS-7, Phase 2).
 *
 * `scripts/ci/playwright-timings.json` only balances the shards; it never changes what runs. It had gone stale twice
 * (96 files measured on 11-30, 148 files by 12-07, so ~50 specs fell back to the median and the shards ended up 3 min
 * apart at p50). This reads the browser-job logs of the last successful full-lane runs of deploy.yml, sums every
 * spec file's test durations per run, drops a file's value from any run in which one of its tests failed (a timeout
 * would inflate it), and writes the median over the runs. Run it by hand or from a scheduled job; the table is data.
 *
 *   node scripts/ci/refresh-timings.mjs [--runs 5] [--repo owner/name] [--apply] [--dry-json]
 *
 * Without --apply it prints the result and the predicted shard balance. Needs `gh` (REST read access to Actions).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ghGet, mapPool } from "./delivery-api.mjs";
import { assertPartition, plan, shardWall, specFiles } from "./shard-plan.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TIMINGS = join(root, "scripts/ci/playwright-timings.json");

const LINE = /([✓✘])\s+\d+\s+\[[\w-]+\] › tests\/ui\/([^:]+):\d+:\d+ › .* \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

/** One run's logs → { seconds per spec file, failed: files with a failing test }. */
export function parseRunLogs(texts) {
  const seconds = {}, failed = new Set();
  for (const text of texts) for (const line of text.split("\n")) {
    const m = LINE.exec(line);
    if (!m) continue;
    const s = m[4] === "ms" ? +m[3] / 1000 : m[4] === "m" ? +m[3] * 60 : +m[3];
    seconds[m[2]] = (seconds[m[2]] ?? 0) + s;
    if (m[1] === "✘") failed.add(m[2]);
  }
  return { seconds, failed };
}

/** Median over runs per file; a run in which the file had a failing test does not count. Files in no clean run are left out. */
export function mergeRuns(runs, files) {
  const out = {};
  for (const f of files) {
    const xs = runs.filter((r) => r.seconds[f] !== undefined && !r.failed.has(f)).map((r) => r.seconds[f]).sort((a, b) => a - b);
    if (xs.length) out[f] = Math.round(xs[Math.floor(xs.length / 2)]);
  }
  return out;
}

/**
 * Shard totals (seconds) when the plan is made with `planned` timings but the files really cost `actual`. A file
 * missing from `actual` costs the median of the others, like the planner's own fallback.
 */
export function balance(files, planned, actual, shards) {
  const bins = plan(files, planned, shards);
  assertPartition(files, bins);
  const known = files.map((f) => actual[f]).filter(Number.isFinite).sort((a, b) => a - b);
  const median = known.length ? known[Math.floor(known.length / 2)] : 1;
  const totals = bins.map((b) => Math.round(b.files.reduce((s, f) => s + (Number.isFinite(actual[f]) ? actual[f] : median), 0)));
  return { totals, spread: Math.max(...totals) - Math.min(...totals) };
}

/** The shard count deploy.yml really uses (`SHARDS: N` in the workflow env), so the prediction scores the real plan. */
export function workflowShards(text = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8")) {
  const m = /^\s*SHARDS:\s*(\d+)\s*$/m.exec(text);
  if (!m) throw new Error("SHARDS not found in deploy.yml");
  return Number(m[1]);
}

function fullLaneRuns(repo, want) {
  const picked = [];
  for (let page = 1; page <= 6 && picked.length < want; page += 1) {
    const runs = ghGet(`repos/${repo}/actions/workflows/deploy.yml/runs?status=success&per_page=50&page=${page}`).workflow_runs ?? [];
    for (const run of runs) {
      if (!["pull_request", "schedule", "push"].includes(run.event) || run.head_branch === "automation/context-sync") continue;
      const jobs = ghGet(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`).jobs ?? [];
      const shards = jobs.filter((j) => /^browser \(\d+\)$/.test(j.name) && j.conclusion === "success");
      if (shards.length >= 4 && jobs.some((j) => j.name === "unit" && j.conclusion === "success")) picked.push({ run, shards });
      if (picked.length >= want) break;
    }
  }
  return picked;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name, d) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : d; };
  const repo = arg("--repo", "oyueo-mm/YachtLab"), want = Number(arg("--runs", "5"));
  const files = specFiles();
  const picked = fullLaneRuns(repo, want);
  if (picked.length < 2) { console.error(`only ${picked.length} usable full-lane run(s); need at least 2`); process.exit(1); }
  const runs = await mapPool(picked, 3, async ({ run, shards }) => {
    const texts = shards.map((j) => execFileSync("gh", ["api", `repos/${repo}/actions/jobs/${j.id}/logs`], { encoding: "utf8", maxBuffer: 256 << 20 }));
    return parseRunLogs(texts);
  });
  const merged = mergeRuns(runs, files);
  const old = JSON.parse(readFileSync(TIMINGS, "utf8")).files ?? {};
  const n = workflowShards();
  const wall = (planned) => shardWall(files, planned, merged, n);
  const before = wall(old), after = wall(merged);
  const spread = (xs) => Math.max(...xs) - Math.min(...xs);
  const covered = files.filter((f) => merged[f] !== undefined).length;
  console.log(`runs used: ${picked.map((p) => p.run.id).join(", ")}`);
  console.log(`spec files: ${files.length}, measured: ${covered}, stale-table coverage: ${files.filter((f) => old[f] !== undefined).length}`);
  // wall per shard = parallel specs / 2 workers + gfx and perf specs alone (the real shape of the browser step)
  console.log(`${n}-shard plan scored on the NEW measurements (est. wall s per shard = parallel/2 + gfx + perf) — planned with the old table: ${before.join(" ")} (max ${Math.max(...before)}, spread ${spread(before)}); planned with the new table: ${after.join(" ")} (max ${Math.max(...after)}, spread ${spread(after)})`);
  if (process.argv.includes("--apply")) {
    const doc = JSON.parse(readFileSync(TIMINGS, "utf8"));
    const keep = Object.fromEntries(files.filter((f) => merged[f] === undefined && old[f] !== undefined).map((f) => [f, old[f]]));
    const note = `Median seconds per spec file (desktop+mobile, 2 workers) over ${picked.length} full-lane CI runs (${picked.map((p) => p.run.id).join(", ")}); a run where one of the file's tests failed is ignored. Only used to balance shards; a missing or stale entry changes balance, never coverage. Refresh: node scripts/ci/refresh-timings.mjs --apply`;
    writeFileSync(TIMINGS, JSON.stringify({ ...doc, "//": note, files: { ...keep, ...merged } }, null, 1) + "\n");
    console.log("timings written");
  }
}
