/**
 * GACHA-POOL-2 (OWNER directive 2026-12-02 §4, final emote allowlist 22:57Z): effect of taking discontinued EMOTES out of the standard and season draw pools (chat policy unchanged).
 * Unchanged by the change: hand odds (6^5 enumeration), tier odds, 250 coins a draw, the duplicate refunds 25/50/100/250/500.
 * Changed: the number of items in a tier, hence the chance of each remaining item.
 *
 * "before" = drawItems(pool, tier, { includeDiscontinued: true }) (what the Worker draws today),
 * "after"  = drawItems(pool, tier) (what this change draws). Everything is exact (closed form / numerical integral of the
 * coupon collector) except the all-in drawer simulation, which uses fixed seeds. Run: npx tsx scripts/economy/gacha-pool-2.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { hashSeed, mulberry32 } from "../../src/economy/rng";
import { priceOf, type ItemDef } from "../../src/economy/live/catalog";
import { DRAW_COST, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, HANDS, drawItems, drawOdds, enumerateDrawHands, type DrawPool, type DrawTier } from "../../src/economy/live/draw";

const counts = enumerateDrawHands();
const tierP = Object.fromEntries(DRAW_TIERS.map((t) => [t, 0])) as Record<DrawTier, number>;
for (const [h, n] of Object.entries(counts)) tierP[HANDS[h as keyof typeof HANDS].tier] += n / 7776;

type Pool = Record<DrawTier, ItemDef[]>;
const poolOf = (pool: DrawPool, includeDiscontinued: boolean): Pool =>
  Object.fromEntries(DRAW_TIERS.map((t) => [t, drawItems(pool, t, { includeDiscontinued })])) as Pool;
const size = (p: Pool) => DRAW_TIERS.reduce((a, t) => a + p[t].length, 0);
const pItem = (p: Pool, t: DrawTier) => (p[t].length ? tierP[t] / p[t].length : 0);
const H = (n: number) => { let s = 0; for (let i = 1; i <= n; i++) s += 1 / i; return s; };

/** Expected draws to own every item of a tier (uniform coupon collector scaled by the tier chance). */
const tierComplete = (p: Pool, t: DrawTier) => (p[t].length ? (p[t].length * H(p[t].length)) / tierP[t] : 0);
/** Expected draws to own every item of the pool: E = ∫ (1 − Π_t (1 − e^{−q_t s})^{n_t}) ds, q_t = tier chance per item. */
function poolComplete(p: Pool, missingFraction?: Partial<Record<DrawTier, number>>) {
  // `missing` restricts to a number of still-missing items per tier (the others are owned already)
  const need = (t: DrawTier) => missingFraction?.[t] ?? p[t].length;
  const f = (s: number) => 1 - DRAW_TIERS.reduce((a, t) => a * Math.pow(1 - Math.exp(-pItem(p, t) * s), need(t)), 1);
  let sum = 0, s = 0, prev = f(0);
  let step = 1;
  while (s < 5e6) {
    const next = s + step, v = f(next);
    sum += ((prev + v) / 2) * step;
    s = next; prev = v;
    if (v < 1e-12) break;
    if (s > 100 * step) step *= 2;
  }
  return sum;
}
/** Expected number of distinct items owned after n draws from a fresh account. */
const distinctAfter = (p: Pool, n: number) => DRAW_TIERS.reduce((a, t) => a + p[t].length * (1 - Math.pow(1 - pItem(p, t), n)), 0);
/** Expected refund of the next draw when a fraction own_t of each tier is already owned. */
const refundNext = (own: Record<DrawTier, number>) => DRAW_TIERS.reduce((a, t) => a + tierP[t] * own[t] * DUPLICATE_COINS_BY_TIER[t], 0);
const ownedFracAfter = (p: Pool, n: number) => Object.fromEntries(DRAW_TIERS.map((t) => [t, p[t].length ? 1 - Math.pow(1 - pItem(p, t), n) : 0])) as Record<DrawTier, number>;
const listAvg = (p: Pool, t: DrawTier) => p[t].reduce((a, i) => a + (priceOf(i, "coins") ?? 0), 0) / Math.max(1, p[t].length);
const round = (x: number, d = 2) => +x.toFixed(d);

const out: Record<string, unknown> = { generatedBy: "scripts/economy/gacha-pool-2.ts", cost: DRAW_COST, duplicateCoins: DUPLICATE_COINS_BY_TIER, tierChance: tierP };

for (const pool of ["standard", "christmas-2026"] as DrawPool[]) {
  const before = poolOf(pool, true), after = poolOf(pool, false);
  const removed = DRAW_TIERS.flatMap((t) => before[t].filter((i) => !after[t].includes(i)).map((i) => ({ id: i.id, name: i.name, tier: t, listCoins: priceOf(i, "coins") })));
  const tiers = DRAW_TIERS.map((t) => ({
    tier: t, chance: round(tierP[t] * 100, 4),
    itemsBefore: before[t].length, itemsAfter: after[t].length, removed: before[t].length - after[t].length,
    itemChanceBeforePct: round(pItem(before, t) * 100, 4), itemChanceAfterPct: round(pItem(after, t) * 100, 4),
    itemChanceChangePct: round((pItem(after, t) / pItem(before, t) - 1) * 100, 1),
    completeTierDrawsBefore: Math.round(tierComplete(before, t)), completeTierDrawsAfter: Math.round(tierComplete(after, t)),
    listAvgBefore: Math.round(listAvg(before, t)), listAvgAfter: Math.round(listAvg(after, t)),
    // draws (coins) an unlucky-neutral player pays on average to hit one SPECIFIC item of the tier, against its shop price
    drawCostPerSpecificItemBefore: Math.round(DRAW_COST / pItem(before, t)), drawCostPerSpecificItemAfter: Math.round(DRAW_COST / pItem(after, t)),
  }));
  const checkpoints = [10, 30, 100, 300, 1000, 3000];
  const newUser = checkpoints.map((n) => {
    const own = ownedFracAfter(before, n), ownA = ownedFracAfter(after, n);
    return {
      draws: n,
      distinctBefore: round(distinctAfter(before, n), 1), poolPctBefore: round((distinctAfter(before, n) / size(before)) * 100, 1),
      distinctAfter: round(distinctAfter(after, n), 1), poolPctAfter: round((distinctAfter(after, n) / size(after)) * 100, 1),
      refundNextBefore: round(refundNext(own), 2), refundNextAfter: round(refundNext(ownA), 2),
      netCostNextBefore: round(DRAW_COST - refundNext(own), 2), netCostNextAfter: round(DRAW_COST - refundNext(ownA), 2),
    };
  });
  // list value of one draw (average shop list price of the drawn item)
  const evList = (p: Pool) => DRAW_TIERS.reduce((a, t) => a + tierP[t] * listAvg(p, t), 0);
  // an existing player who owns every removed item and a fraction f of the others: draws to finish the remaining items
  const owner = [0, 0.25, 0.5, 0.75].map((f) => {
    const remaining = Object.fromEntries(DRAW_TIERS.map((t) => [t, Math.max(0, Math.round((after[t].length) * (1 - f)))])) as Record<DrawTier, number>;
    const mk = (p: Pool) => {
      const need = (t: DrawTier) => remaining[t];
      const g = (s: number) => 1 - DRAW_TIERS.reduce((a, t) => a * Math.pow(1 - Math.exp(-pItem(p, t) * s), need(t)), 1);
      let sum = 0, s = 0, prev = g(0), step = 1;
      while (s < 5e6) { const next = s + step, v = g(next); sum += ((prev + v) / 2) * step; s = next; prev = v; if (v < 1e-12) break; if (s > 100 * step) step *= 2; }
      return sum;
    };
    return { ownedOthersPct: f * 100, drawsToFinishRemainingBefore: Math.round(mk(before)), drawsToFinishRemainingAfter: Math.round(mk(after)) };
  });
  out[pool] = {
    removed: removed.length, removedItems: removed,
    poolBefore: size(before), poolAfter: size(after),
    versionBefore: drawOdds(pool, undefined, { includeDiscontinued: true }).version, versionAfter: drawOdds(pool).version,
    tiers,
    completeWholePoolDrawsBefore: Math.round(poolComplete(before)), completeWholePoolDrawsAfter: Math.round(poolComplete(after)),
    completeWholePoolCoinsBefore: Math.round(poolComplete(before) * DRAW_COST), completeWholePoolCoinsAfter: Math.round(poolComplete(after) * DRAW_COST),
    listValuePerDrawBefore: Math.round(evList(before)), listValuePerDrawAfter: Math.round(evList(after)),
    newUser, ownerOfAllRemovedItems: owner,
  };
}

// GACHA-POOL-2 (D-1064, OWNER 2026-12-03): ONE pool and ONE screen. The Christmas items are drawn from the standard pool while the season is on
// sale (period limit unchanged); before this the Christmas collection had a pool of its own. Same tier odds, price 250, refunds.
{
  const NOW = Date.parse("2026-12-10T12:00:00+09:00"); // inside the window (2026-12-01 .. 2027-01-01 KST)
  const base = poolOf("standard", false), own = poolOf("christmas-2026", false);
  const merged = Object.fromEntries(DRAW_TIERS.map((t) => [t, drawItems("standard", t, { now: NOW })])) as Pool;
  const xmasIds = new Set(DRAW_TIERS.flatMap((t) => own[t].map((i) => i.id)));
  const xmasPerTier = Object.fromEntries(DRAW_TIERS.map((t) => [t, own[t].length])) as Record<DrawTier, number>;
  // expected draws until every Christmas item is owned: E = ∫ (1 − Π_t (1 − e^{−q_t s})^{c_t}) ds with q_t the per-item chance in the pool drawn from
  const collect = (q: (t: DrawTier) => number) => {
    const g = (s: number) => 1 - DRAW_TIERS.reduce((a, t) => a * Math.pow(1 - Math.exp(-q(t) * s), xmasPerTier[t]), 1);
    let sum = 0, x = 0, prev = g(0), step = 1;
    while (x < 5e7) { const next = x + step, v = g(next); sum += ((prev + v) / 2) * step; x = next; prev = v; if (v < 1e-12) break; if (x > 100 * step) step *= 2; }
    return sum;
  };
  const items = DRAW_TIERS.flatMap((t) => own[t].map((i) => ({
    id: i.id, name: i.name, tier: t, shopCoins: priceOf(i, "coins"),
    chanceSeparatePct: round(pItem(own, t) * 100, 4), chanceMergedPct: round(pItem(merged, t) * 100, 4),
    changePct: round((pItem(merged, t) / pItem(own, t) - 1) * 100, 1),
    drawsForThisItemSeparate: Math.round(1 / pItem(own, t)), drawsForThisItemMerged: Math.round(1 / pItem(merged, t)),
  })));
  const tiers = DRAW_TIERS.map((t) => ({
    tier: t, chance: round(tierP[t] * 100, 4), standardItems: base[t].length, christmasItems: own[t].length, mergedItems: merged[t].length,
    standardItemChanceBasePct: round(pItem(base, t) * 100, 4), standardItemChanceMergedPct: round(pItem(merged, t) * 100, 4),
    standardItemChangePct: round((pItem(merged, t) / pItem(base, t) - 1) * 100, 1),
  }));
  const pXmasPerDraw = DRAW_TIERS.reduce((a, t) => a + tierP[t] * (own[t].length / merged[t].length), 0);
  const shopAll = items.reduce((a, i) => a + (i.shopCoins ?? 0), 0);
  out.mergedSeasonPool = {
    now: new Date(NOW).toISOString(), versionStandardBase: drawOdds("standard").version, versionStandardMerged: drawOdds("standard", undefined, { now: NOW }).version,
    versionChristmasAloneBefore: drawOdds("christmas-2026", undefined, { includeDiscontinued: true }).version, versionChristmasAlone: drawOdds("christmas-2026").version,
    sizes: { standardBase: size(base), christmas: size(own), merged: size(merged) },
    tiers, christmasItems: items,
    probabilityChristmasItemPerDrawMergedPct: round(pXmasPerDraw * 100, 3), probabilityChristmasItemPerDrawSeparatePct: 100,
    completeAllChristmasItemsDrawsSeparate: Math.round(collect((t) => pItem(own, t))), completeAllChristmasItemsDrawsMerged: Math.round(collect((t) => pItem(merged, t))),
    completeWholeStandardPoolDrawsBase: Math.round(poolComplete(base)), completeWholeMergedPoolDraws: Math.round(poolComplete(merged)),
    listValuePerDrawBase: Math.round(DRAW_TIERS.reduce((a, t) => a + tierP[t] * listAvg(base, t), 0)), listValuePerDrawMerged: Math.round(DRAW_TIERS.reduce((a, t) => a + tierP[t] * listAvg(merged, t), 0)),
    christmasShopCoinsTotal: shopAll, christmasIds: [...xmasIds],
    // refund of the next draw for a new account that has drawn n times (same pool): the table is unchanged, only the mix of items
    newUser: [10, 30, 100, 300, 1000].map((n) => ({ draws: n, refundNextBase: round(refundNext(ownedFracAfter(base, n)), 2), refundNextMerged: round(refundNext(ownedFracAfter(merged, n)), 2) })),
  };
}

// What a NEW player can still own (shop on sale + draw + achievements), against the collection achievement targets.
import { ITEMS } from "../../src/economy/live/catalog";
{
  const live = ITEMS.filter((i) => !i.retired && i.acquisition !== "default");
  const obtainable = live.filter((i) => !i.discontinued);
  const by = (f: (i: ItemDef) => boolean) => ({ all: live.filter(f).length, newPlayerCanGet: obtainable.filter(f).length });
  out.obtainability = {
    note: "items = non-default, non-retired catalog entries; discontinued ones can only be owned by players who already have them (draw pools exclude discontinued emotes only; discontinued chat lines are still drawn)",
    items: by(() => true), emotes: by((i) => i.category === "emote"), dice: by((i) => i.category === "dice"), boards: by((i) => i.category === "board"),
    legendary: by((i) => i.tier === "legendary"), mythic: by((i) => i.tier === "mythic"),
    achievementTargets: { "c.items.100": 100, "c.emote.20": 20, "c.dice.10": 10, "c.board.5": 5, "c.legend.5": 5, "c.mythic.3": 3 },
  };
}

// New die series sensitivity (OWNER §2): the catalog convention is shop-only (`drawExcluded`) for every new social product,
// which changes nothing here. If k new items of one tier were put in the standard pool instead, a remaining item's chance falls:
const std = poolOf("standard", false);
out.newSeriesSensitivity = DRAW_TIERS.map((t) => ({
  tier: t, itemsAfter: std[t].length,
  chancePctWith: Object.fromEntries([0, 1, 3, 6].map((k) => [`+${k}`, round((tierP[t] / (std[t].length + k)) * 100, 4)])),
  changeVsAfterPct: Object.fromEntries([1, 3, 6].map((k) => [`+${k}`, round((std[t].length / (std[t].length + k) - 1) * 100, 1)])),
}));

// All-in drawer simulation (same persona incomes as draw-unlimited.ts): every coin goes to the standard draw.
const econ2 = JSON.parse(readFileSync("docs/economy/results/econ2.json", "utf8"));
const personas = ["t15", "t60", "t120", "t240", "new"].map((id) => ({ id, perDay: econ2.summary.eval[id].BAL.coins["365"].mean / 365 }));
const stdBefore = poolOf("standard", true), stdAfter = poolOf("standard", false);
const N = 400, DAYS = 365, checkpoints = [30, 90, 365];
function run(pool: Pool, perDay: number, start: number, seed: number, ownedStart: Set<string>, poolIds: Set<string>) {
  const rnd = mulberry32(seed);
  const owned = new Set(ownedStart);
  let coins = start, draws = 0, refunds = 0;
  const snap: Record<number, { draws: number; owned: number; refunds: number; spent: number; ownedInPool: number }> = {};
  for (let d = 1; d <= DAYS; d++) {
    coins += perDay;
    while (coins >= DRAW_COST) {
      coins -= DRAW_COST; draws++;
      let r = rnd(), tier: DrawTier = "common";
      for (const t of DRAW_TIERS) { if (r < tierP[t]) { tier = t; break; } r -= tierP[t]; }
      const item = pool[tier][Math.floor(rnd() * pool[tier].length)];
      if (owned.has(item.id)) { const c = DUPLICATE_COINS_BY_TIER[tier]; coins += c; refunds += c; } else owned.add(item.id);
    }
    if (checkpoints.includes(d)) snap[d] = { draws, owned: owned.size, refunds, spent: draws * DRAW_COST - refunds, ownedInPool: [...owned].filter((id) => poolIds.has(id)).length };
  }
  return snap;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const removedIds = new Set(DRAW_TIERS.flatMap((t) => stdBefore[t].filter((i) => !stdAfter[t].includes(i)).map((i) => i.id)));
const sim: unknown[] = [];
for (const p of personas) {
  for (const holder of ["new", "owns-all-removed"] as const) {
    const startOwned = holder === "new" ? new Set<string>() : new Set(removedIds);
    const rowOf = (label: "before" | "after", pool: Pool) => {
      const poolIds = new Set(DRAW_TIERS.flatMap((t) => pool[t].map((i) => i.id)));
      const rs = Array.from({ length: N }, (_, i) => run(pool, p.perDay, 200, hashSeed(9402, p.id + holder, i), startOwned, poolIds));
      return {
        label,
        at: Object.fromEntries(checkpoints.map((c) => [c, {
          draws: Math.round(mean(rs.map((r) => r[c].draws))),
          ownedOfPoolPct: round((100 * mean(rs.map((r) => r[c].ownedInPool))) / poolIds.size, 1),
          newItems: round(mean(rs.map((r) => r[c].owned - startOwned.size)), 1),
          refundCoins: Math.round(mean(rs.map((r) => r[c].refunds))),
          netSpentCoins: Math.round(mean(rs.map((r) => r[c].spent))),
        }])),
      };
    };
    sim.push({ persona: p.id, coinsPerDay: Math.round(p.perDay), holder, rows: [rowOf("before", stdBefore), rowOf("after", stdAfter)] });
  }
}
out.allInDrawerSim = { players: N, days: DAYS, start: 200, note: "ownedOfPoolPct is of the pool of that row; newItems counts items gained after the start", rows: sim };

writeFileSync("docs/economy/results/gacha-pool-2.json", JSON.stringify(out, null, 1) + "\n");
const s = out.standard as any;
console.log(JSON.stringify({ before: s.poolBefore, after: s.poolAfter, vBefore: s.versionBefore, vAfter: s.versionAfter, removed: s.removed }));
console.table(s.tiers.map((t: any) => ({ tier: t.tier, nB: t.itemsBefore, nA: t.itemsAfter, pB: t.itemChanceBeforePct, pA: t.itemChanceAfterPct, chg: t.itemChanceChangePct, doneB: t.completeTierDrawsBefore, doneA: t.completeTierDrawsAfter })));
const m = out.mergedSeasonPool as any;
console.log(JSON.stringify({ merged: m.sizes, vBase: m.versionStandardBase, vMerged: m.versionStandardMerged, pXmasPerDrawPct: m.probabilityChristmasItemPerDrawMergedPct, completeXmasSeparate: m.completeAllChristmasItemsDrawsSeparate, completeXmasMerged: m.completeAllChristmasItemsDrawsMerged }));
console.table(m.tiers); console.table(m.christmasItems);
console.log("whole pool draws", s.completeWholePoolDrawsBefore, "->", s.completeWholePoolDrawsAfter, "ev list", s.listValuePerDrawBefore, "->", s.listValuePerDrawAfter);
