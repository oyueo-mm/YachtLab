/**
 * GACHA-POOL-3@2 (OWNER 2026-12-03: expand the pool together with new products): the eight new dice and boards of COSMETIC-COLLECTION-2
 * (garden/cafe #481, arcade/nautical #483) join the standard pool. Exact numbers (closed form / numerical coupon-collector integral),
 * no simulation, no operational data (`operationalData: null`). Compares wave 0 (GACHA-POOL-3@1, 43 items) with wave 1 (51 items).
 *
 * Run: npx tsx scripts/economy/gacha-pool-3-wave1.ts → docs/economy/results/gacha-pool-3-wave1.json
 */
import { writeFileSync } from "node:fs";
import { priceOf, type ItemDef } from "../../src/economy/live/catalog";
import { DRAW_COST, DRAW_POOL_WAVES, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, HANDS, drawItems, drawOdds, enumerateDrawHands, type DrawTier } from "../../src/economy/live/draw";

const IN = Date.parse("2026-12-10T12:00:00+09:00"), OUT = Date.parse("2027-01-02T12:00:00+09:00");
const counts = enumerateDrawHands();
const tierP = Object.fromEntries(DRAW_TIERS.map((t) => [t, 0])) as Record<DrawTier, number>;
for (const [h, n] of Object.entries(counts)) tierP[HANDS[h as keyof typeof HANDS].tier] += n / 7776;
type Pool = Record<DrawTier, ItemDef[]>;
const pool = (now: number, waves?: number): Pool => Object.fromEntries(DRAW_TIERS.map((t) => [t, drawItems("standard", t, { now, ...(waves === undefined ? {} : { waves }) })])) as Pool;
const H = (n: number) => { let s = 0; for (let i = 1; i <= n; i++) s += 1 / i; return s; };
const round = (x: number, d = 2) => +x.toFixed(d);
const size = (p: Pool) => DRAW_TIERS.reduce((a, t) => a + p[t].length, 0);
const pItem = (p: Pool, t: DrawTier) => tierP[t] / p[t].length;
function poolComplete(p: Pool) {
  const f = (s: number) => 1 - DRAW_TIERS.reduce((a, t) => a * Math.pow(1 - Math.exp(-pItem(p, t) * s), p[t].length), 1);
  let sum = 0, prev = 0, s = 0, step = 5;
  while (s < 5e7) { const next = s + step, v = f(next); sum += ((prev + v) / 2) * step; s = next; prev = v; if (v < 1e-12) break; if (s > 100 * step) step *= 2; }
  return sum;
}
const ev = (p: Pool) => DRAW_TIERS.reduce((a, t) => a + tierP[t] * (p[t].reduce((b, i) => b + (priceOf(i, "coins") ?? 0), 0) / p[t].length), 0);
const wave = new Set(DRAW_POOL_WAVES[0].ids);

function windowRows(now: number) {
  const a = pool(now, 0), b = pool(now);
  const perTier = DRAW_TIERS.map((t) => ({
    tier: t, tierChance: round(tierP[t] * 100, 3), sizeBefore: a[t].length, sizeAfter: b[t].length, newItems: b[t].filter((i) => wave.has(i.id)).length,
    itemChanceBeforePct: round(pItem(a, t) * 100, 4), itemChanceAfterPct: round(pItem(b, t) * 100, 4), changePct: round((pItem(b, t) / pItem(a, t) - 1) * 100, 1),
    expectedDrawsForOneItemBefore: round(1 / pItem(a, t), 1), expectedDrawsForOneItemAfter: round(1 / pItem(b, t), 1),
    expectedDrawsToCompleteTierBefore: Math.round(a[t].length * H(a[t].length) / tierP[t]), expectedDrawsToCompleteTierAfter: Math.round(b[t].length * H(b[t].length) / tierP[t]),
    // a player who owns the whole earlier pool: chance that one draw gives something new
    newItemPerDrawForFullEarlierOwner: round((b[t].filter((i) => wave.has(i.id)).length / b[t].length) * tierP[t] * 100, 3),
  }));
  const newPerDraw = DRAW_TIERS.reduce((s, t) => s + (b[t].filter((i) => wave.has(i.id)).length / b[t].length) * tierP[t], 0);
  return {
    sizeBefore: size(a), sizeAfter: size(b),
    versionBefore: drawOdds("standard", undefined, { now, waves: 0 }).version, versionAfter: drawOdds("standard", undefined, { now }).version,
    perTier,
    completePoolDrawsBefore: Math.round(poolComplete(a)), completePoolDrawsAfter: Math.round(poolComplete(b)),
    listValueEvBefore: Math.round(ev(a)), listValueEvAfter: Math.round(ev(b)),
    newItemPerDrawForFullEarlierOwnerPct: round(newPerDraw * 100, 2),
    expectedDrawsUntilAllNewItemsForFullEarlierOwner: null as number | null,
  };
}
const out = {
  note: "GACHA-POOL-3@2 wave 1. Exact values. No operational data; how many players own the earlier pool is unmeasured (scenario values only).",
  operationalData: null,
  rev: DRAW_POOL_WAVES[0].rev, cost: DRAW_COST, refunds: DUPLICATE_COINS_BY_TIER,
  waveItems: DRAW_POOL_WAVES[0].ids.map((id) => { const i = pool(OUT)[(DRAW_TIERS.find((t) => pool(OUT)[t].some((x) => x.id === id)) ?? "common") as DrawTier].find((x) => x.id === id)!; return { id, tier: i.tier, coinPrice: priceOf(i, "coins") }; }),
  outsideChristmas: windowRows(OUT),
  insideChristmas: windowRows(IN),
};
// expected draws for a full-earlier-pool owner to collect every wave item (new items only count): independent tiers, coupon collector over the new items alone
{
  const b = pool(OUT);
  const f = (s: number) => 1 - DRAW_TIERS.reduce((acc, t) => { const n = b[t].filter((i) => wave.has(i.id)).length; return n ? acc * Math.pow(1 - Math.exp(-pItem(b, t) * s), n) : acc; }, 1);
  let sum = 0, prev = 0, s = 0, step = 5;
  while (s < 5e7) { const next = s + step, v = f(next); sum += ((prev + v) / 2) * step; s = next; prev = v; if (v < 1e-12) break; if (s > 100 * step) step *= 2; }
  out.outsideChristmas.expectedDrawsUntilAllNewItemsForFullEarlierOwner = Math.round(sum);
}
writeFileSync("docs/economy/results/gacha-pool-3-wave1.json", JSON.stringify(out, null, 2) + "\n");
const w = out.outsideChristmas;
console.log(`pool ${w.sizeBefore} -> ${w.sizeAfter}; complete ${w.completePoolDrawsBefore} -> ${w.completePoolDrawsAfter}; EV ${w.listValueEvBefore} -> ${w.listValueEvAfter}; new/draw ${w.newItemPerDrawForFullEarlierOwnerPct}%; all-new ${w.expectedDrawsUntilAllNewItemsForFullEarlierOwner}`);
for (const r of w.perTier) console.log(r.tier, r.sizeBefore, "->", r.sizeAfter, `${r.itemChanceBeforePct}% -> ${r.itemChanceAfterPct}% (${r.changePct}%)`, `tier ${r.expectedDrawsToCompleteTierBefore} -> ${r.expectedDrawsToCompleteTierAfter}`, `new/draw ${r.newItemPerDrawForFullEarlierOwner}%`);
