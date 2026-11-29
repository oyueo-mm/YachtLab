/**
 * ACHIEVE-2 — per-match event rates for the new achievement conditions, measured with the existing engine and
 * the economy study's skill-tier policies (softmax over DP Expert action values, scripts/economy/policies.ts).
 * Mirror games (same tier on both seats). Output: docs/economy/results/achieve2-events.json.
 *
 * Usage: npx tsx scripts/achieve/achieve2-events.ts [games=3000]
 * Seeds: 72,100,000 + i (ACHIEVE-2 design seeds; development only, not a holdout).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createGame, transition, total, upper, categories, type Game } from "../../src/engine";
import { loadDPTable, policyRng, softDPAction, type Tier } from "../economy/policies";

const TIERS: Tier[] = [
  { id: "beginner", label: "입문", tau: 2.5 },
  { id: "intermediate", label: "중급", tau: 1.0 },
  { id: "strong", label: "숙련", tau: 0.5 },
];
const GAMES = Number(process.argv[2] ?? 3000);
const SEED = 72_100_000;
const isYacht = (v: number[]) => v.every((x) => x === v[0]);
const isLarge = (v: number[]) => { const s = [...v].sort().join(""); return s === "12345" || s === "23456"; };
const isFull = (v: number[]) => { const c = Array(7).fill(0); v.forEach((x) => c[x]++); return c.includes(3) && c.includes(2); };

type Rec = Record<string, number>;
function play(seed: number, tau: number, rand: () => number): Rec[] {
  let s: Game = createGame(seed, true);
  const rec: Rec[] = [0, 1].map(() => ({ firstRollFull: 0, lastRollYacht: 0, yachtRolls: 0, firstRollLarge: 0, yacht6: 0 }));
  let seen = false;
  let diff11: number | null = null;
  while (!s.done) {
    const p = s.player;
    if (!s.rolls) {
      s = transition(s, { type: "roll" });
      const v = s.dice.map((d) => d.value);
      seen = false;
      if (isYacht(v)) { rec[p].yachtRolls++; seen = true; }
      if (isLarge(v)) rec[p].firstRollLarge++;
      if (isFull(v)) rec[p].firstRollFull++;
      continue;
    }
    const a = softDPAction(s, tau, rand);
    if (a.kind === "score") {
      const v = s.dice.map((d) => d.value);
      if (a.category === "yacht" && isYacht(v)) { if (s.rolls === 3) rec[p].lastRollYacht++; if (v[0] === 6) rec[p].yacht6 = 1; }
      s = transition(s, { type: "score", category: a.category });
      if (p === 1 && diff11 === null && Object.keys(s.cards[1]).length === 11) diff11 = total(s.cards[0]) - total(s.cards[1]);
    } else {
      s = transition(s, { type: "hold", ids: a.ids });
      s = transition(s, { type: "roll" });
      if (!seen && isYacht(s.dice.map((d) => d.value))) { rec[p].yachtRolls++; seen = true; }
    }
  }
  const tot = [total(s.cards[0]), total(s.cards[1])];
  return [0, 1].map((p) => {
    const c = s.cards[p], r = rec[p], m = tot[p] - tot[1 - p];
    const behind11 = diff11 === null ? 0 : p === 0 ? -diff11 : diff11;
    const win = m > 0 ? 1 : 0;
    const up = upper(c);
    return {
      win, draw: m === 0 ? 1 : 0, total: tot[p],
      upperBonus: up >= 63 ? 1 : 0, upper80: up >= 80 ? 1 : 0, upper90: up >= 90 ? 1 : 0,
      upperPar: categories.slice(0, 6).every((k, i) => (c[k] ?? 0) >= 3 * (i + 1)) ? 1 : 0,
      allSpecial: (["four", "full", "small", "large", "yacht"] as const).every((k) => (c[k] ?? 0) > 0) ? 1 : 0,
      choice28: (c.choice ?? 0) >= 28 ? 1 : 0, four28: (c.four ?? 0) >= 28 ? 1 : 0,
      noZero: categories.every((k) => (c[k] ?? 0) > 0) ? 1 : 0,
      tightWin: win && m <= 5 ? 1 : 0, winBy50: m >= 50 ? 1 : 0, winBy100: m >= 100 ? 1 : 0,
      lowWin140: win && tot[p] <= 140 ? 1 : 0, lowWin120: win && tot[p] <= 120 ? 1 : 0, upper75: up >= 75 ? 1 : 0,
      noZero250: tot[p] >= 250 && categories.every((k) => (c[k] ?? 0) > 0) ? 1 : 0,
      lastRoundComeback: win && behind11 > 0 ? 1 : 0,
      t180: tot[p] >= 180 ? 1 : 0, t220: tot[p] >= 220 ? 1 : 0, t250: tot[p] >= 250 ? 1 : 0,
      firstRollFull: r.firstRollFull, lastRollYacht: r.lastRollYacht, yacht6: r.yacht6,
      yachtRolls2: r.yachtRolls >= 2 ? 1 : 0, yachtRolls3: r.yachtRolls >= 3 ? 1 : 0, firstRollLarge3: r.firstRollLarge >= 3 ? 1 : 0,
    };
  });
}

loadDPTable();
const out: Record<string, Record<string, { p: number; hits: number; ci95: [number, number] }>> = {};
const wilson = (h: number, n: number): [number, number] => {
  const z = 1.96, p = h / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), w = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - w) / d), Math.min(1, (c + w) / d)];
};
const t0 = Date.now();
for (const tier of TIERS) {
  const rand = policyRng(SEED ^ Math.round(tier.tau * 1000));
  const sum: Rec = {};
  let n = 0;
  for (let g = 0; g < GAMES; g++) for (const r of play(SEED + g, tier.tau, rand)) { n++; for (const [k, v] of Object.entries(r)) if (k !== "total") sum[k] = (sum[k] ?? 0) + v; }
  out[tier.id] = Object.fromEntries(Object.entries(sum).map(([k, h]) => [k, { p: +(h / n).toPrecision(5), hits: h, ci95: wilson(Math.min(h, n), n).map((x) => +x.toPrecision(4)) as [number, number] }]));
  console.log(tier.id, n, ((Date.now() - t0) / 1000).toFixed(0) + "s");
}
mkdirSync("docs/economy/results", { recursive: true });
writeFileSync("docs/economy/results/achieve2-events.json", JSON.stringify({ generatedBy: "scripts/achieve/achieve2-events.ts", games: GAMES, playersPerTier: GAMES * 2, seeds: { base: SEED, note: "ACHIEVE-2 design seeds, development only" }, policy: "softmax over DP Expert (scripts/economy/policies.ts)", tiers: out }, null, 1) + "\n");
