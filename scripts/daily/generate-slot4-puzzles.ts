/**
 * Offline generation of the 4th daily puzzle overlay (PUZZLE-4, OWNER-FEEDBACK-1216 §7: 쉬움/보통/보통/어려움).
 *   npx tsx scripts/daily/generate-slot4-puzzles.ts [--from 2026-12-17] [--seed 20261216] [--check]
 * Writes src/daily/puzzles/slot4-bank.json. bank.json and duel-bank.json are never modified. One extra 보통 puzzle per date,
 * exact key from the same solvers, no probability questions, fingerprint unique across ALL banks, kind different from the day's others
 * when possible. Deterministic for a seed and DP table.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import manifest from "../../src/dp-manifest.json";
import { setDPTable } from "../../src/dp";
import { addDays } from "../../src/daily/calendar";
import { collectCandidates, DEFAULT_OPTIONS, mulberry32 } from "../../src/daily/puzzles/generate";
import { KINDS, type DuelBank, type Puzzle, type PuzzleBank, type PuzzleKind, type Slot4Bank } from "../../src/daily/puzzles/types";

const arg = (name: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256) throw Error("DP table hash mismatch");
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

const from = arg("from") ?? "2026-12-17", seed = Number(arg("seed") ?? 20261216);
const mainText = readFileSync("src/daily/puzzles/bank.json", "utf8");
const main = JSON.parse(mainText) as PuzzleBank;
const duel = JSON.parse(readFileSync("src/daily/puzzles/duel-bank.json", "utf8")) as DuelBank;
const taken = new Set([...Object.values(main.puzzles), ...Object.values(duel.puzzles)].map((p) => p.fingerprint));
const started = performance.now();
const dates: string[] = [];
const last = Object.keys(main.schedule).sort().pop()!;
for (let d = from; d <= last; d = addDays(d, 1)) dates.push(d);

const rng = mulberry32(seed ^ 0x5bd1e995);
const pool: Puzzle[] = [];
// several seeds until the pool is deep enough; every candidate set is deterministic
for (let s = seed; pool.length < dates.length * 2 && s < seed + 6; s++) {
  for (const c of collectCandidates({ ...DEFAULT_OPTIONS, seed: s }))
    if (c.level === "normal" && c.kind !== "probability" && !taken.has(c.fingerprint)) { taken.add(c.fingerprint); pool.push(c); }
}
const order = pool.map((c, i) => ({ c, r: rng(), i })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.c);
const used = new Set<Puzzle>();
const schedule: Record<string, string> = {}, puzzles: Record<string, Puzzle> = {};
const kindOfDay = (date: string): Set<PuzzleKind> => new Set((duel.schedule[date] ?? main.schedule[date]).map((id) => (duel.puzzles[id] ?? main.puzzles[id]).kind));
for (const date of dates) {
  const day = kindOfDay(date);
  const pick = order.find((c) => !used.has(c) && !day.has(c.kind)) ?? order.find((c) => !used.has(c));
  if (!pick) throw Error(`not enough 보통 puzzles for ${date} (pool ${pool.length})`);
  used.add(pick);
  const id = `${date}-normal2`;
  schedule[date] = id;
  puzzles[id] = { ...pick, id };
}
const bank: Slot4Bank = {
  format: 1, rules: main.rules,
  generator: { version: "puzzle4-slot4@1", seed, dpSha256: manifest.sha256, generatedFrom: "scripts/daily/generate-slot4-puzzles.ts", mainBankFingerprint: createHash("sha256").update(mainText).digest("hex") },
  from, schedule, puzzles,
};
const text = JSON.stringify(bank) + "\n";
const path = "src/daily/puzzles/slot4-bank.json";
const seconds = ((performance.now() - started) / 1000).toFixed(1);
const byKind: Record<string, number> = {};
for (const p of Object.values(puzzles)) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
if (process.argv.includes("--check")) {
  const same = readFileSync(path, "utf8") === text;
  console.log(JSON.stringify({ reproducible: same, seconds }));
  if (!same) process.exit(1);
} else {
  writeFileSync(path, text);
  console.log(JSON.stringify({ days: dates.length, pool: pool.length, byKind, kinds: KINDS.length, bytes: text.length, seconds }));
}
