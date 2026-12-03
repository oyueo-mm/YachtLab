/**
 * GROWTH-SEO-1: statistics behind the /research/optimal-play/ and /strategy/opening/ pages.
 * Plays the repository's DP Expert (maximises expected total, 12-category rules) alone on a fair-dice
 * simulation and enumerates its exact first-turn choices. Output: scripts/seo/optimal-play-stats.json.
 *   npx tsx scripts/seo/optimal-play-stats.ts [games=50000] [seed=20261203]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createGame, categories, score, upper, total, type Card, type Game } from "../../src/engine";
import { setDPTable, dpDecision } from "../../src/dp";
import manifest from "../../src/dp-manifest.json";

const raw = gunzipSync(readFileSync(new URL(`../../public/ai/${manifest.asset}`, import.meta.url)));
setDPTable(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);

const games = Number(process.argv[2] ?? 50000), seed0 = Number(process.argv[3] ?? 20261203);
let s = seed0 >>> 0;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const die = () => 1 + Math.floor(rnd() * 6);

const state = (card: Card, values: number[], rolls: number): Game => {
  const g = createGame(1);
  g.dice = values.map((value, id) => ({ id, value, held: false }));
  g.cards = [card, {}];
  g.rolls = rolls;
  return g;
};

const totals: number[] = [];
const catSum = Object.fromEntries(categories.map((c) => [c, 0])) as Record<string, number>;
const catZero = { ...catSum }, catMax = { ...catSum };
let bonus = 0, yacht = 0, large = 0, small = 0, upperSum = 0;
const upperHist = Array(106).fill(0);
const fillRound = Object.fromEntries(categories.map((c) => [c, Array(12).fill(0)])) as Record<string, number[]>;
const bonusByCount = Object.fromEntries(categories.slice(0, 6).map((c) => [c, Array.from({ length: 6 }, () => [0, 0])])) as Record<string, number[][]>;
for (let g = 0; g < games; g++) {
  const card: Card = {};
  for (let turn = 0; turn < 12; turn++) {
    let values = Array.from({ length: 5 }, die), rolls = 1;
    for (;;) {
      const d = dpDecision(state(card, values, rolls));
      if (d.type === "score") { card[d.category] = score(values, d.category); fillRound[d.category][turn]++; break; }
      const keep = new Set(d.ids);
      values = values.map((v, i) => (keep.has(i) ? v : die()));
      rolls++;
    }
  }
  const t = total(card);
  totals.push(t);
  upperSum += upper(card);
  upperHist[Math.min(105, upper(card))]++;
  if (upper(card) >= 63) bonus++;
  categories.slice(0, 6).forEach((c, i) => { const k = card[c]! / (i + 1); bonusByCount[c][k][0]++; if (upper(card) >= 63) bonusByCount[c][k][1]++; });
  for (const c of categories) { catSum[c] += card[c]!; if (card[c] === 0) catZero[c]++; }
  if (card.yacht === 50) yacht++;
  if (card.large === 30) large++;
  if (card.small === 15) small++;
}
totals.sort((a, b) => a - b);
const mean = totals.reduce((a, b) => a + b, 0) / games;
const sd = Math.sqrt(totals.reduce((a, b) => a + (b - mean) ** 2, 0) / (games - 1));
const q = (p: number) => totals[Math.min(games - 1, Math.floor(p * games))];
const bins: Record<string, number> = {};
for (const t of totals) { const k = Math.floor(t / 20) * 20; bins[k] = (bins[k] ?? 0) + 1; }

// Exact first-turn table: empty card, first roll, DP Expert's choice.
const facts = [1, 1, 2, 6, 24, 120];
const opening: { dice: string; prob: number; action: string; keep: string; value: number }[] = [];
const seen = new Set<string>();
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) for (let c = b; c <= 6; c++) for (let d = c; d <= 6; d++) for (let e = d; e <= 6; e++) {
  const v = [a, b, c, d, e];
  const counts = Array(7).fill(0); v.forEach((x) => counts[x]++);
  const prob = 120 / counts.slice(1).reduce((p, n) => p * facts[n], 1) / 7776;
  const dec = dpDecision(state({}, v, 1));
  const kept = dec.type === "reroll" ? v.filter((_, i) => dec.ids.includes(i)) : [];
  const key = v.join("");
  if (seen.has(key)) continue; seen.add(key);
  opening.push({ dice: v.join(""), prob, action: dec.type === "score" ? `score:${dec.category}` : "reroll", keep: kept.join(""), value: dec.value });
}
const out = {
  generated: "2026-12-03", games, seed: seed0, theoreticalExpected: manifest.initialExpectedScore, dpSha256: manifest.sha256,
  mean, sd, min: totals[0], max: totals[games - 1], p05: q(0.05), p25: q(0.25), median: q(0.5), p75: q(0.75), p95: q(0.95), p99: q(0.99),
  bonusRate: bonus / games, yachtRate: yacht / games, largeRate: large / games, smallRate: small / games, meanUpper: upperSum / games,
  bins, upperHist, fillRound, bonusByCount,
  perCategory: Object.fromEntries(categories.map((c) => [c, { mean: catSum[c] / games, zeroRate: catZero[c] / games }])),
  opening,
};
writeFileSync(new URL("./optimal-play-stats.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log({ mean, sd, bonusRate: bonus / games, yacht: yacht / games, openingCount: opening.length });
