/**
 * Offline generation of the duel (real 1:1 position) puzzle overlay (DAILY-PUZZLE-PVP-1).
 *   npx tsx scripts/daily/generate-duel-puzzles.ts [--games 1200] [--workers 4] [--from 2026-12-09] [--seed 20261202] [--check]
 * Writes src/daily/puzzles/duel-bank.json. The shipped bank (bank.json) is never modified: the overlay only names the
 * replacement puzzles for dates >= --from. Deterministic: game g always produces the same candidates (own seed),
 * so the result does not depend on --workers. --check regenerates and fails when the committed overlay differs.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import manifest from "../../src/dp-manifest.json";
import { setDPTable } from "../../src/dp";
import { DUEL_GENERATOR_VERSION, buildDuelBank, collectDuelCandidates, DEFAULT_DUEL_OPTIONS, DuelContext, duelBankStats, finalizeDuelPuzzle, type DuelStats } from "../../src/daily/puzzles/duel-generate";
import type { Puzzle, PuzzleBank } from "../../src/daily/puzzles/types";

const arg = (name: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256) throw Error("DP table hash mismatch");
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const options = { ...DEFAULT_DUEL_OPTIONS, ...(arg("seed") ? { seed: Number(arg("seed")) } : {}) };

if (arg("shard")) {
  // worker mode: --shard a:b --out file
  const [a, b] = arg("shard")!.split(":").map(Number);
  const stats: DuelStats = {};
  const candidates = collectDuelCandidates(options, a, b, stats);
  writeFileSync(arg("out")!, JSON.stringify({ candidates, stats }));
  process.exit(0);
}

const games = Number(arg("games") ?? 1200), workers = Number(arg("workers") ?? 4), from = arg("from") ?? "2026-12-09";
const mainText = readFileSync("src/daily/puzzles/bank.json", "utf8");
const main = JSON.parse(mainText) as PuzzleBank;
const started = performance.now();
// shards are cached by (seed, range): an interrupted or extended run only computes what is missing
const dir = arg("cache") ?? join(tmpdir(), "duel-cache");
mkdirSync(dir, { recursive: true });
// interleaved chunks keep the workers balanced (k = 4 games are the slow ones)
const chunk = 10, chunks: [number, number][] = [];
for (let a = 0; a < games; a += chunk) chunks.push([a, Math.min(games, a + chunk)]);
const results: { candidates: Puzzle[]; stats: DuelStats }[] = new Array(chunks.length);
let next = 0;
await Promise.all(Array.from({ length: workers }, async () => {
  while (next < chunks.length) {
    const i = next++;
    const out = join(dir, `shard-${DUEL_GENERATOR_VERSION}-${options.seed}-${chunks[i][0]}-${chunks[i][1]}.json`);
    if (!existsSync(out))
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, [...process.execArgv, process.argv[1], "--shard", chunks[i].join(":"), "--out", out, ...(arg("seed") ? ["--seed", arg("seed")!] : [])], { stdio: ["ignore", "inherit", "inherit"] });
      child.on("exit", (code) => (code === 0 ? resolve() : reject(Error(`shard ${chunks[i]} failed (${code})`))));
    });
    results[i] = JSON.parse(readFileSync(out, "utf8"));
  }
}));
const stats: DuelStats = {};
const seen = new Set<string>();
const candidates: Puzzle[] = [];
for (const r of results) {
  for (const [k, v] of Object.entries(r.stats)) stats[k] = (stats[k] ?? 0) + v;
  for (const c of r.candidates) if (!seen.has(c.fingerprint)) (seen.add(c.fingerprint), candidates.push(c));
}
const bank0 = buildDuelBank(main, candidates, { seed: options.seed, from, mainBankFingerprint: createHash("sha256").update(mainText).digest("hex") });
// P(draw) split for the shipped puzzles only (the screening solve does not carry it)
const ctx = new DuelContext();
const puzzles = Object.fromEntries(Object.entries(bank0.puzzles).map(([id, p]) => [id, finalizeDuelPuzzle(ctx, p)]));
const bank = { ...bank0, puzzles };
const text = JSON.stringify(bank) + "\n";
const path = "src/daily/puzzles/duel-bank.json";
const seconds = ((performance.now() - started) / 1000).toFixed(1);
if (process.argv.includes("--check")) {
  const same = readFileSync(path, "utf8") === text;
  console.log(JSON.stringify({ reproducible: same, seconds }));
  if (!same) process.exit(1);
} else {
  writeFileSync(path, text);
  console.log(JSON.stringify({ games, candidates: candidates.length, screening: stats, ...duelBankStats(bank), bytes: text.length, seconds }, null, 1));
}
