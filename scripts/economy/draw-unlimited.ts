/**
 * DRAW-UNL (OWNER 2026-11-29T21:59Z): effect of removing the 5-per-day draw limit.
 * Exact hand odds (6^5 enumeration), real standard pool and catalog prices, BAL incomes from
 * docs/economy/results/econ2.json (eval seeds, 365-day mean coins per persona).
 * Each simulated player spends every coin on the standard draw ("all-in drawer", the upper bound of
 * the limit's effect) with and without the daily limit. Run: npx tsx scripts/economy/draw-unlimited.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { hashSeed, mulberry32 } from "../../src/economy/rng";
import { priceOf } from "../../src/economy/live/catalog";
import { DRAW_COST, LEGACY_DRAW_DAILY_LIMIT, DRAW_TIERS, DUPLICATE_COINS, HANDS, drawItems, enumerateDrawHands, type DrawTier } from "../../src/economy/live/draw";

const counts = enumerateDrawHands();
const tierP = Object.fromEntries(DRAW_TIERS.map((t) => [t, 0])) as Record<DrawTier, number>;
for (const [h, n] of Object.entries(counts)) tierP[HANDS[h as keyof typeof HANDS].tier] += n / 7776;
const pool = Object.fromEntries(DRAW_TIERS.map((t) => [t, drawItems("standard", t)])) as Record<DrawTier, ReturnType<typeof drawItems>>;
const listValue = (t: DrawTier) => pool[t].reduce((a, i) => a + (priceOf(i, "coins") ?? 0), 0) / Math.max(1, pool[t].length);
const evList = DRAW_TIERS.reduce((a, t) => a + tierP[t] * listValue(t), 0);
const poolSize = DRAW_TIERS.reduce((a, t) => a + pool[t].length, 0);

const econ2 = JSON.parse(readFileSync("docs/economy/results/econ2.json", "utf8"));
const personas = ["t15", "t60", "t120", "t240", "new", "guest"].map((id) => ({ id, perDay: econ2.summary.eval[id].BAL.coins["365"].mean / 365 }));
// start balances: welcome 200 for a new account; an existing 1-hour member also gets the ACHIEVE-2 retro grant (econ2 §, 3,958)
const starts = [{ id: "new", coins: 200 }, { id: "retro", coins: 200 + 3958 }, { id: "saver10k", coins: 10_000 }, { id: "saver50k", coins: 50_000 }];
const N = 400, DAYS = 365;
const checkpoints = [1, 7, 30, 90, 365];

function run(perDay: number, start: number, limited: boolean, seed: number) {
  const rnd = mulberry32(seed);
  const owned = new Set<string>();
  let coins = start, draws = 0, refunds = 0, maxDraws = 0;
  const firstTier: Partial<Record<DrawTier, number>> = {};
  const snap: Record<number, { draws: number; owned: number; refunds: number }> = {};
  for (let d = 1; d <= DAYS; d++) {
    coins += perDay;
    let today = 0;
    while (coins >= DRAW_COST && (!limited || today < LEGACY_DRAW_DAILY_LIMIT)) {
      coins -= DRAW_COST;
      today++;
      draws++;
      let r = rnd(), tier: DrawTier = "common";
      for (const t of DRAW_TIERS) { if (r < tierP[t]) { tier = t; break; } r -= tierP[t]; }
      const item = pool[tier][Math.floor(rnd() * pool[tier].length)];
      if (owned.has(item.id)) { coins += DUPLICATE_COINS; refunds += DUPLICATE_COINS; } else owned.add(item.id);
      firstTier[tier] ??= d;
    }
    maxDraws = Math.max(maxDraws, today);
    if (checkpoints.includes(d)) snap[d] = { draws, owned: owned.size, refunds };
  }
  return { snap, firstTier, maxDraws };
}
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const rows: unknown[] = [];
for (const p of personas) for (const s of starts) {
  if ((p.id === "new" || p.id === "guest") && s.id !== "new") continue;
  for (const limited of [true, false]) {
    const rs = Array.from({ length: N }, (_, i) => run(p.perDay, s.coins, limited, hashSeed(7301, p.id + s.id, i)));
    rows.push({
      persona: p.id, perDay: Math.round(p.perDay), start: s.id, limit: limited ? LEGACY_DRAW_DAILY_LIMIT : null,
      at: Object.fromEntries(checkpoints.map((c) => [c, { draws: Math.round(mean(rs.map((r) => r.snap[c].draws))), ownedPct: +(100 * mean(rs.map((r) => r.snap[c].owned)) / poolSize).toFixed(1), refundCoins: Math.round(mean(rs.map((r) => r.snap[c].refunds))) }])),
      firstLegendaryDayP50: q(rs.map((r) => r.firstTier.legendary ?? 999), 0.5),
      firstMythicWithin365: +mean(rs.map((r) => (r.firstTier.mythic ? 1 : 0))).toFixed(3),
      maxDrawsOneDayP90: q(rs.map((r) => r.maxDraws), 0.9),
    });
  }
}
const out = {
  generatedBy: "scripts/economy/draw-unlimited.ts", players: N, days: DAYS,
  odds: tierP, poolSize, poolByTier: Object.fromEntries(DRAW_TIERS.map((t) => [t, pool[t].length])),
  listValueByTier: Object.fromEntries(DRAW_TIERS.map((t) => [t, Math.round(listValue(t))])),
  expectedListValuePerDraw: Math.round(evList), cost: DRAW_COST, duplicateCoins: DUPLICATE_COINS,
  rows,
};
writeFileSync("docs/economy/results/draw-unlimited.json", JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify({ odds: out.odds, poolByTier: out.poolByTier, listValueByTier: out.listValueByTier, ev: out.expectedListValuePerDraw }));
for (const r of rows as any[]) console.log(r.persona, r.perDay, r.start, r.limit ?? "∞", "d1", r.at[1].draws, r.at[1].ownedPct + "%", "d30", r.at[30].draws, r.at[30].ownedPct + "%", "d365", r.at[365].draws, r.at[365].ownedPct + "%", "leg", r.firstLegendaryDayP50, "myth", r.firstMythicWithin365, "maxDay", r.maxDrawsOneDayP90);
