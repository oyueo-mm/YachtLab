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
 *   node scripts/ci/refresh-timings.mjs [--runs 9] [--repo owner/name] [--apply] [--dry-json]
 *
 * Without --apply it prints the result and the predicted shard balance. --apply is guarded (assessRefresh: enough runs, coverage, plausible total, partition, predicted slowest shard not worse; --force overrides) and records `measured` (date, runs, prediction, before-snapshot) for `shard-health.mjs compare`. Nine runs, because five moved the total by 9% within an hour. Needs `gh` (REST read access to Actions).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ghGet, mapPool } from "./delivery-api.mjs";
import { dist, runFacts } from "./ci-baseline.mjs";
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

export const REFRESH_GUARD = {
  minRuns: 3,          // medians over fewer clean runs are noise
  minCoverage: 0.9,    // share of spec files that have a timing after the merge (the rest get the median)
  minGain: 0.03,       // predicted slowest-shard gain below this is not worth a table change
  sumRatio: [0.5, 2],  // the table's total may not move outside this band (a cut-off or doubled log would)
};

/**
 * Is a refreshed table safe to write (DEVOPS-7 follow-up, D-1207)? Pure. The table only balances shards (coverage is
 * guaranteed by --check), so "safe" means: enough clean runs, nearly every spec measured, the total did not jump to
 * something implausible, the plan still partitions every file once, and the predicted slowest shard (phase-aware, real
 * shard count) is not worse. `noop` = valid but not worth changing (no new/changed specs worth the data PR).
 */
export function assessRefresh({ files, old, merged, shards, runs, guard = {} }) {
  const g = { ...REFRESH_GUARD, ...guard };
  const reasons = [];
  const keep = Object.fromEntries(files.filter((f) => merged[f] === undefined && old[f] !== undefined).map((f) => [f, old[f]]));
  const combined = { ...keep, ...merged };
  const coverage = files.length ? files.filter((f) => combined[f] !== undefined).length / files.length : 0;
  const oldCoverage = files.length ? files.filter((f) => old[f] !== undefined).length / files.length : 0;
  const total = (t) => files.reduce((s, f) => s + (Number.isFinite(t[f]) ? t[f] : 0), 0);
  const oldTotal = total(old), newTotal = total(combined);
  if (runs < g.minRuns) reasons.push(`runs: ${runs} < ${g.minRuns}`);
  if (coverage < g.minCoverage) reasons.push(`coverage: ${Math.round(coverage * 100)}% < ${Math.round(g.minCoverage * 100)}%`);
  if (oldTotal > 0 && (newTotal < oldTotal * g.sumRatio[0] || newTotal > oldTotal * g.sumRatio[1])) reasons.push(`total ${Math.round(oldTotal)} s → ${Math.round(newTotal)} s is outside ${g.sumRatio.join("–")}×`);
  let before = null, after = null;
  try {
    const b = shardWall(files, old, combined, shards), a = shardWall(files, combined, combined, shards);
    before = { max: Math.max(...b), spread: Math.max(...b) - Math.min(...b) };
    after = { max: Math.max(...a), spread: Math.max(...a) - Math.min(...a) };
  } catch (e) { reasons.push(`plan: ${e.message}`); }
  let noop = false;
  if (before && after) {
    if (after.max > before.max) reasons.push(`predicted slowest shard gets worse: ${before.max} s → ${after.max} s`);
    else if ((before.max - after.max) / before.max < g.minGain && coverage <= oldCoverage) noop = true;
  }
  return { ok: reasons.length === 0, noop: reasons.length === 0 && noop, reasons, coverage, oldCoverage, before, after, combined, keep };
}

/** Per-run facts of the picked runs under the OLD table: the "before" half of the before/after comparison. */
export function beforeSnapshot(picked) {
  const facts = picked.map(({ run, jobs }) => runFacts(run, jobs));
  const col = (k) => facts.map((f) => f[k]);
  const d = (xs) => dist(xs).p50;
  return { n: facts.length, runs: picked.map((p) => p.run.id), shards: Math.max(...col("shards")), imbalanceP50: d(facts.map((f) => f.shardMax - f.shardMin)), shardMaxP50: d(col("shardMax")), shardSpanP50: d(col("shardSpan")), wallP50: d(col("wall")) };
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
      // the `inputs` lane runs the shard jobs too, but only the smoke specs (about a minute): not a full-suite measurement
      const longest = Math.max(0, ...shards.map((j) => (Date.parse(j.completed_at) - Date.parse(j.started_at)) / 60000));
      if (shards.length >= 6 && longest >= 5 && jobs.some((j) => j.name === "unit" && j.conclusion === "success")) picked.push({ run, shards, jobs });
      if (picked.length >= want) break;
    }
  }
  return picked;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name, d) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : d; };
  const repo = arg("--repo", "oyueo-mm/YachtLab"), want = Number(arg("--runs", "9"));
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
  const verdict = assessRefresh({ files, old, merged, shards: n, runs: picked.length });
  const spread = (xs) => Math.max(...xs) - Math.min(...xs);
  const wall = (planned) => shardWall(files, planned, verdict.combined, n);
  const before = wall(old), after = wall(verdict.combined);
  const covered = files.filter((f) => merged[f] !== undefined).length;
  console.log(`runs used: ${picked.map((p) => p.run.id).join(", ")}`);
  console.log(`spec files: ${files.length}, measured: ${covered}, stale-table coverage: ${files.filter((f) => old[f] !== undefined).length}`);
  // wall per shard = parallel specs / 2 workers + gfx and perf specs alone (the real shape of the browser step)
  console.log(`${n}-shard plan scored on the NEW measurements (est. wall s per shard = parallel/2 + gfx + perf) — planned with the old table: ${before.join(" ")} (max ${Math.max(...before)}, spread ${spread(before)}); planned with the new table: ${after.join(" ")} (max ${Math.max(...after)}, spread ${spread(after)})`);
  console.log(verdict.ok ? (verdict.noop ? "guard: ok, but the gain is below 3% — a table change is not worth a data PR (noop)" : "guard: ok") : `guard: REFUSED — ${verdict.reasons.join("; ")}`);
  if (process.argv.includes("--apply")) {
    if (!verdict.ok && !process.argv.includes("--force")) { console.error("not applied (guard); --force overrides"); process.exit(1); }
    if (verdict.noop && !process.argv.includes("--force")) { console.log("not applied (noop)"); process.exit(0); }
    const doc = JSON.parse(readFileSync(TIMINGS, "utf8"));
    const keep = verdict.keep;
    // `measured` is what shard-health.mjs compare checks the prediction against after the table has been in use
    const measured = { at: new Date().toISOString().replace(/\.\d+Z$/, "Z"), runs: picked.map((p) => p.run.id), shards: n, specFiles: files.length, measuredFiles: Object.keys({ ...keep, ...merged }).length, predictedMaxSec: verdict.after?.max ?? null, predictedSpreadSec: verdict.after?.spread ?? null, predictedMaxSecOldTable: verdict.before?.max ?? null, before: beforeSnapshot(picked) };
    const note = `Median seconds per spec file (desktop+mobile, 2 workers) over ${picked.length} full-lane CI runs (${picked.map((p) => p.run.id).join(", ")}); a run where one of the file's tests failed is ignored. Only used to balance shards; a missing or stale entry changes balance, never coverage. Refresh: node scripts/ci/refresh-timings.mjs --apply`;
    writeFileSync(TIMINGS, JSON.stringify({ ...doc, "//": note, measured, files: { ...keep, ...merged } }, null, 1) + "\n");
    console.log("timings written");
  }
}
