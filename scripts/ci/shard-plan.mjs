#!/usr/bin/env node
/**
 * Duration-balanced Playwright shards (DEVOPS-3, D-580).
 *
 * `playwright --shard=i/N` splits by test count, skipped tests included, so with desktop-only and mobile-only
 * tests the slowest shard took twice the fastest (15.5 vs 7.7 min, 2026-11-30). This assigns whole spec files to
 * shards by measured time (longest first, onto the lightest shard), so every shard ends at about the same time.
 *
 * Fail-closed coverage: every tests/ui/*.spec.ts file is assigned to exactly one shard. A file without a timing
 * gets the median and still runs; the timings only change balance, never what runs. `--check` asserts the
 * partition for all shards (CI runs it before the browser jobs).
 *
 * ONLY (environment, space-separated tests/ui/… paths) restricts the plan to those files (draft fast lane, D-581);
 * a listed path that is not a spec file stops the plan (exit 1) rather than being dropped.
 *
 * Frame-time comparisons (PERF_SPECS) are only meaningful when the machine does nothing else: with two workers the
 * sibling worker's browser and Worker startup landed in the "with" phase of a2-online and doubled its frame time
 * (21 → 37 ms in CI, 21 → 26 ms locally with a sibling, +1 ms alone). They are still assigned to a shard like every
 * other spec, but run last in that shard, alone (one worker).
 *
 * Usage: node scripts/ci/shard-plan.mjs <index 1..N> <N>          → the shard's parallel specs, one per line (may be empty)
 *        node scripts/ci/shard-plan.mjs --perf <index 1..N> <N>   → the shard's frame-time specs, to run alone afterwards
 *        node scripts/ci/shard-plan.mjs --gfx <index 1..N> <N>    → the shard's WebGL2 specs (GFX_SPECS), to run alone afterwards
 *        node scripts/ci/shard-plan.mjs --check <N>         → exits 1 unless the shards partition all spec files
 *        node scripts/ci/shard-plan.mjs --refresh <log...>  → rewrites the timings from Playwright list-reporter logs
 *          (logs of runs sharded by this planner, where each file runs whole in one shard; median per file)
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TIMINGS = join(root, "scripts/ci/playwright-timings.json");

/** Every file Playwright's default testMatch would pick up under tests/ui (subfolders included), relative paths. */
/** Specs that compare frame times and must run alone (see the header). */
export const PERF_SPECS = ["a2-online.spec.ts"];
/**
 * DEVOPS-8: specs whose pages run the WebGL2 board on the CI software renderer (SwiftShader). It is CPU-bound and takes every
 * core, so a sibling worker's ordinary spec (the emote shop thumbnail, next1-thumb-update:19) never got a rendered frame for
 * the whole 45 s test timeout while 5 of them ran back to back in the other worker (ENGINE-NEXT-3, 3 runs, always the same
 * test at 55.1 s; it passes alone in 9 s). The same happened to onboarding-shop:6 in the next run with no ENGINE-NEXT-3 spec
 * present, right after the crane lab specs (each opens the 3D lab, 16-50 s of software rendering).
 * product-ai.spec.ts is the same kind of CPU hog from the other side: its first decision needs the WASM analysis bank built
 * in the page (11-31 s across 24 CI runs, the 34 s wait failed 2 of 2 at 38-39 s on shard 4; 16 s alone on a 2-core limit),
 * so it is both a victim of the sibling worker and a starver of it.
 * draw-stage3d.spec.ts (12-15): its 3D reveal stage keeps a three.js canvas on SwiftShader for ~25 s a test. With 12 shards it landed beside
 * economy.spec.ts, and economy:117 [mobile] (the shop rail adds 12 cards per commit; 8 → 20 → 32 of 45 in the 10 s window) overlapped two of its tests exactly
 * and failed in 3 of 3 runs of that shard (two PRs and a Dependabot PR); the shop commits took seconds each. These run last in their shard, alone (one worker), like PERF_SPECS; the planner
 * counts their time double because the second worker does not help them. Add a spec here when it drives WebGL2 on CI.
 */
export const GFX_SPECS = ["draw-stage3d.spec.ts", "gacha-crane-lab.spec.ts", "next-board-prod.spec.ts", "nextgfx-lab-boards.spec.ts", "nextgfx-lab-levels.spec.ts", "nextgfx-lab.spec.ts", "product-ai.spec.ts"];
const phaseOf = (f) => (PERF_SPECS.includes(f) ? "perf" : GFX_SPECS.includes(f) ? "gfx" : "parallel");

export function specFiles(dir = join(root, "tests/ui")) {
  return readdirSync(dir, { recursive: true })
    .map((f) => String(f).split("\\").join("/"))
    .filter((f) => /\.(spec|test)\.[cm]?[jt]sx?$/.test(f) && !f.split("/").includes("node_modules"))
    .sort();
}

/** The ONLY subset of `all` (unset or blank = all). Throws on a path that is not one of the spec files. */
export function selected(all, only) {
  if (!only || !only.trim()) return all;
  const want = [...new Set(only.trim().split(/\s+/).map((p) => p.replace(/^tests\/ui\//, "")))];
  const unknown = want.filter((f) => !all.includes(f));
  if (unknown.length) throw new Error(`ONLY lists files that are not spec files: ${unknown.join(" ")}`);
  return all.filter((f) => want.includes(f));
}

export function readTimings(path = TIMINGS) {
  try {
    return JSON.parse(readFileSync(path, "utf8")).files ?? {};
  } catch {
    return {};
  }
}

/** Longest-processing-time-first assignment. Deterministic for the same inputs. */
export function plan(files, timings, shards) {
  if (!Number.isInteger(shards) || shards < 1) throw new Error(`bad shard count: ${shards}`);
  const known = files.map((f) => timings[f]).filter((s) => Number.isFinite(s)).sort((a, b) => a - b);
  const fallback = known.length ? known[Math.floor(known.length / 2)] : 1;
  // timings come from two-worker runs; a spec that runs alone gets no help from the second worker
  const cost = (f) => (Number.isFinite(timings[f]) ? Math.max(timings[f], 1) : fallback) * (phaseOf(f) === "parallel" ? 1 : 2);
  const order = [...files].sort((a, b) => cost(b) - cost(a) || a.localeCompare(b));
  const bins = Array.from({ length: shards }, () => ({ total: 0, files: [] }));
  for (const f of order) {
    let best = 0;
    for (let i = 1; i < shards; i++) if (bins[i].total < bins[best].total) best = i;
    bins[best].files.push(f);
    bins[best].total += cost(f);
  }
  return bins.map((b) => ({ total: b.total, files: b.files.sort() }));
}

/**
 * Estimated minutes-of-work per shard in seconds of wall time (DEVOPS-7, 2nd analysis): the parallel specs share two workers
 * (sum / 2), then the WebGL2 and frame-time specs run alone (their measured seconds count in full). `planned` makes the plan,
 * `actual` is what the files really cost; a file missing from `actual` costs the median of the others. Unlike plan()'s own
 * `total` (which is the cost the planner balances) this is the wall-clock shape of the shard's "Browser checks" step.
 */
export function shardWall(files, planned, actual, shards) {
  const bins = plan(files, planned, shards);
  assertPartition(files, bins);
  const known = files.map((f) => actual[f]).filter(Number.isFinite).sort((a, b) => a - b);
  const median = known.length ? known[Math.floor(known.length / 2)] : 1;
  const sec = (f) => (Number.isFinite(actual[f]) ? actual[f] : median);
  return bins.map((b) => {
    const sum = (phase) => b.files.filter((f) => phaseOf(f) === phase).reduce((t, f) => t + sec(f), 0);
    return Math.round(sum("parallel") / 2 + sum("gfx") + sum("perf"));
  });
}

/** Throws unless the bins hold every file exactly once and nothing else. */
export function assertPartition(files, bins) {
  const seen = new Map();
  for (const b of bins) for (const f of b.files) seen.set(f, (seen.get(f) ?? 0) + 1);
  const missing = files.filter((f) => !seen.has(f));
  const twice = [...seen].filter(([, n]) => n !== 1).map(([f]) => f);
  const extra = [...seen.keys()].filter((f) => !files.includes(f));
  if (missing.length || twice.length || extra.length || bins.some((b) => b.files.length === 0 && files.length >= bins.length * 2))
    throw new Error(`shard plan is not a partition: missing=${missing} duplicated=${twice} unknown=${extra}`);
}

export function parseListLog(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const m = line.match(/[✓✘]\s+\d+\s+\[[\w-]+\] › tests\/ui\/([^:]+):\d+:\d+ › .* \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/);
    if (m) out[m[1]] = (out[m[1]] ?? 0) + (m[3] === "ms" ? +m[2] / 1000 : m[3] === "m" ? +m[2] * 60 : +m[2]);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let [a, b, ...rest] = process.argv.slice(2);
  const phase = a === "--perf" ? "perf" : a === "--gfx" ? "gfx" : "parallel";
  if (phase !== "parallel") [a, b] = [b, rest[0]];
  const files = selected(specFiles(), process.env.ONLY);
  if (a === "--refresh") {
    const runs = [b, ...rest].filter(Boolean).map((p) => parseListLog(readFileSync(p, "utf8")));
    const merged = {};
    for (const f of files) {
      const xs = runs.map((r) => r[f]).filter((s) => s !== undefined).sort((x, y) => x - y);
      if (xs.length) merged[f] = Math.round(xs[Math.floor(xs.length / 2)]);
    }
    const doc = JSON.parse(readFileSync(TIMINGS, "utf8"));
    writeFileSync(TIMINGS, JSON.stringify({ ...doc, files: merged }, null, 1) + "\n");
  } else if (a === "--check") {
    const n = Number(b);
    const bins = plan(files, readTimings(), n);
    assertPartition(files, bins);
    for (const [i, bin] of bins.entries()) console.log(`shard ${i + 1}/${n}: ${bin.files.length} files, ~${Math.round(bin.total)} s`);
  } else {
    const i = Number(a), n = Number(b);
    if (!Number.isInteger(i) || i < 1 || i > n) throw new Error(`bad shard index: ${a}/${b}`);
    const bins = plan(files, readTimings(), n);
    assertPartition(files, bins);
    const mine = bins[i - 1].files.filter((f) => phaseOf(f) === phase);
    if (mine.length) console.log(mine.map((f) => `tests/ui/${f}`).join("\n"));
  }
}
