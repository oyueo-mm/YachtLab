/**
 * GACHA-POOL-3 + GACHA-PRICE-1 (OWNER directive 2026-12-03 §3, §4): the draw pool becomes dice and boards only, and the draw price
 * is studied (research only: the 250 price, refunds, discounts and ceilings are NOT changed by this change).
 *
 * "before" = what main draws after GACHA-POOL-2 (`drawItems(pool, tier, { pool2: true, now })`), "after" = this change (`drawItems(pool, tier, { now })`).
 * Everything about the pool is exact (closed form / numerical integral of the coupon collector). The price study is a fixed-seed
 * simulation: income per persona comes from the ECONOMY-3 BAL-HYBRID simulation (docs/economy/results/econ3.json, M3i-W30@4, a
 * SIMULATION of assumed play behaviour, not measured users). No operational (real player) data was available to this task: the
 * output says so (`operationalData: null`) and lists what has to be measured.
 *
 * Run: npx tsx scripts/economy/gacha-pool-3.ts  → docs/economy/results/gacha-pool-3.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { hashSeed, mulberry32 } from "../../src/economy/rng";
import { ITEMS, isOnSale, priceOf, type ItemDef } from "../../src/economy/live/catalog";
import { DRAW_COST, DRAW_POOL_POLICY, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, HANDS, drawItems, drawOdds, enumerateDrawHands, type DrawTier } from "../../src/economy/live/draw";
import { SEASONS, seasonActive } from "../../src/economy/live/seasons";

const IN = Date.parse("2026-12-10T12:00:00+09:00"); // inside the Christmas window
const OUT = Date.parse("2027-01-02T12:00:00+09:00"); // after it
const counts = enumerateDrawHands();
const tierP = Object.fromEntries(DRAW_TIERS.map((t) => [t, 0])) as Record<DrawTier, number>;
for (const [h, n] of Object.entries(counts)) tierP[HANDS[h as keyof typeof HANDS].tier] += n / 7776;

type Pool = Record<DrawTier, ItemDef[]>;
// GACHA-POOL-3@1 = wave 0 (the 43-item pool this study describes); the new-product wave is studied in gacha-pool-3-wave1.ts
const wave0 = (opts: { pool2?: boolean; now?: number }) => (opts.pool2 ? opts : { ...opts, waves: 0 });
const pool = (opts: { pool2?: boolean; now?: number }): Pool => Object.fromEntries(DRAW_TIERS.map((t) => [t, drawItems("standard", t, wave0(opts))])) as Pool;
const size = (p: Pool) => DRAW_TIERS.reduce((a, t) => a + p[t].length, 0);
const pItem = (p: Pool, t: DrawTier) => (p[t].length ? tierP[t] / p[t].length : 0);
const H = (n: number) => { let s = 0; for (let i = 1; i <= n; i++) s += 1 / i; return s; };
const round = (x: number, d = 2) => +x.toFixed(d);
const listAvg = (p: Pool, t: DrawTier) => p[t].reduce((a, i) => a + (priceOf(i, "coins") ?? 0), 0) / Math.max(1, p[t].length);
const evList = (p: Pool) => DRAW_TIERS.reduce((a, t) => a + tierP[t] * listAvg(p, t), 0);
const tierComplete = (p: Pool, t: DrawTier) => (p[t].length ? (p[t].length * H(p[t].length)) / tierP[t] : 0);
/** Expected draws to own every item of the pool: E = ∫ (1 − Π_t (1 − e^{−q_t s})^{need_t}) ds, q_t = chance of one item of tier t. */
function poolComplete(p: Pool, need: (t: DrawTier) => number = (t) => p[t].length) {
  const f = (s: number) => 1 - DRAW_TIERS.reduce((a, t) => a * Math.pow(1 - Math.exp(-pItem(p, t) * s), need(t)), 1);
  let sum = 0, s = 0, prev = f(0), step = 1;
  while (s < 5e7) { const next = s + step, v = f(next); sum += ((prev + v) / 2) * step; s = next; prev = v; if (v < 1e-12) break; if (s > 100 * step) step *= 2; }
  return sum;
}
const distinctAfter = (p: Pool, n: number) => DRAW_TIERS.reduce((a, t) => a + p[t].length * (1 - Math.pow(1 - pItem(p, t), n)), 0);
const ownedFracAfter = (p: Pool, n: number) => Object.fromEntries(DRAW_TIERS.map((t) => [t, p[t].length ? 1 - Math.pow(1 - pItem(p, t), n) : 0])) as Record<DrawTier, number>;
type Refunds = Record<DrawTier, number>;
const refundNext = (own: Record<DrawTier, number>, r: Refunds = DUPLICATE_COINS_BY_TIER) => DRAW_TIERS.reduce((a, t) => a + tierP[t] * own[t] * r[t], 0);
const sameFrac = (f: number) => Object.fromEntries(DRAW_TIERS.map((t) => [t, f])) as Record<DrawTier, number>;

const out: Record<string, unknown> = {
  generatedBy: "scripts/economy/gacha-pool-3.ts", policy: DRAW_POOL_POLICY, cost: DRAW_COST, duplicateCoins: DUPLICATE_COINS_BY_TIER, tierChance: tierP,
  operationalData: null,
  operationalDataNote: "No measured player data was available to this task (the admin statistics need an admin passkey). Every number below is exact catalog arithmetic or a simulation of assumed behaviour. Metrics the admin stats API already records and that should replace the assumptions: shop.draw (draws per day), draw.duplicate, draw.hand.* (hands); still missing as aggregates: draws per drawing user, share of users who drew at least once, first-draw delay, coins spent on the shop vs the draw per user, coin balance distribution.",
};

// ───────────────────────── 1. pool before/after
const windowRows = (label: string, now: number | undefined) => {
  const before = pool({ pool2: true, now }), after = pool({ now });
  const byCategory = (p: Pool) => {
    const r: Record<string, Record<string, number>> = {};
    for (const t of DRAW_TIERS) for (const i of p[t]) { r[i.category] ??= {}; r[i.category][t] = (r[i.category][t] ?? 0) + 1; }
    return r;
  };
  return {
    window: label,
    sizeBefore: size(before), sizeAfter: size(after),
    versionBefore: drawOdds("standard", undefined, { pool2: true, now }).version, versionAfter: drawOdds("standard", undefined, wave0({ now })).version,
    tiers: DRAW_TIERS.map((t) => ({
      tier: t, chancePct: round(tierP[t] * 100, 4), itemsBefore: before[t].length, itemsAfter: after[t].length,
      itemChanceBeforePct: round(pItem(before, t) * 100, 4), itemChanceAfterPct: round(pItem(after, t) * 100, 4), itemChanceChangePct: round((pItem(after, t) / pItem(before, t) - 1) * 100, 1),
      completeTierDrawsBefore: Math.round(tierComplete(before, t)), completeTierDrawsAfter: Math.round(tierComplete(after, t)),
      listAvgBefore: Math.round(listAvg(before, t)), listAvgAfter: Math.round(listAvg(after, t)),
      // coins an unlucky-neutral player pays on average to hit one SPECIFIC item of the tier (gross, no refunds) against its shop price
      drawCoinsForSpecificItemBefore: Math.round(DRAW_COST / pItem(before, t)), drawCoinsForSpecificItemAfter: Math.round(DRAW_COST / pItem(after, t)),
      shopPriceAvgAfter: Math.round(listAvg(after, t)), ratioSpecificToShopAfter: round(DRAW_COST / pItem(after, t) / Math.max(1, listAvg(after, t)), 1),
    })),
    categoriesBefore: byCategory(before), categoriesAfter: byCategory(after),
    completeWholePoolDrawsBefore: Math.round(poolComplete(before)), completeWholePoolDrawsAfter: Math.round(poolComplete(after)),
    completeWholePoolCoinsAfter: Math.round(poolComplete(after) * DRAW_COST),
    listValuePerDrawBefore: Math.round(evList(before)), listValuePerDrawAfter: Math.round(evList(after)),
    itemsAfter: DRAW_TIERS.flatMap((t) => after[t].map((i) => ({ id: i.id, name: i.name, category: i.category, tier: t, shopCoins: priceOf(i, "coins"), shopGems: priceOf(i, "gems"), season: i.season ?? null }))),
  };
};
out.windows = { outsideChristmas: windowRows("2027-01-02 (outside the Christmas window)", OUT), insideChristmas: windowRows("2026-12-10 (inside the Christmas window)", IN) };

// ───────────────────────── 2. acquisition-path audit over the whole catalog (OWNER: "no item loses its acquisition path")
const poolIds = (now: number, p2: boolean) => new Set(DRAW_TIERS.flatMap((t) => drawItems("standard", t, wave0({ now, pool2: p2 })).map((i) => i.id)));
const seasonItemWindow = (i: ItemDef) => !i.season || seasonActive(i.season, IN);
function path(i: ItemDef): string {
  if (i.retired) return "retired";
  if (i.acquisition === "default") return "default (everyone owns it)";
  if (i.tier === "special" || i.acquisition === "achievement" || i.acquisition === "symbolic") return "achievement/symbolic";
  if (i.discontinued) return "off sale (owners only)";
  const coins = priceOf(i, "coins") !== null, gems = priceOf(i, "gems") !== null;
  const where = i.season ? "shop during the season window" : "shop";
  return coins ? `${where}: coins${gems ? " or gems" : ""}` : gems ? `${where}: gems only` : "none";
}
{
  const beforeIds = new Set([...poolIds(IN, true), ...poolIds(OUT, true)]), afterIds = new Set([...poolIds(IN, false), ...poolIds(OUT, false)]);
  const rows = ITEMS.map((i) => ({ id: i.id, category: i.category, tier: i.tier, path: path(i), drawnBefore: beforeIds.has(i.id), drawnAfter: afterIds.has(i.id), season: i.season ?? null, discontinued: !!i.discontinued, drawExcluded: !!i.drawExcluded }));
  const summary: Record<string, Record<string, number>> = {};
  for (const r of rows) { const k = `${r.category}`; summary[k] ??= {}; summary[k][r.path] = (summary[k][r.path] ?? 0) + 1; }
  const removed = rows.filter((r) => r.drawnBefore && !r.drawnAfter);
  const removedNoShop = removed.filter((r) => !r.path.startsWith("shop"));
  out.catalogAudit = {
    totalItems: ITEMS.length,
    removedFromDraw: removed.length,
    removedWithShopPath: removed.length - removedNoShop.length,
    removedWithoutShopPath: removedNoShop.map((r) => ({ id: r.id, category: r.category, tier: r.tier, path: r.path })),
    removedSeasonItemsShopWindowOnly: removed.filter((r) => r.season).map((r) => r.id),
    removedByCategory: Object.fromEntries([...new Set(removed.map((r) => r.category))].map((c) => [c, removed.filter((r) => r.category === c).length])),
    drawnAfterWithoutShopPath: rows.filter((r) => r.drawnAfter && !r.path.startsWith("shop")).map((r) => r.id),
    pathSummaryByCategory: summary,
    note: "removed = drawn before (inside or outside the Christmas window), not drawn after. A removed item with a shop path keeps its acquisition path (coins at the shop price; season items only while the season is on sale, as before). Off-sale chat lines were drawable only; they follow the discontinued-emote rule (no new acquisition, owners keep them).",
  };
}

// ───────────────────────── 3. exact economics of the narrower pool (outside the Christmas window, the long-term pool)
{
  const before = pool({ pool2: true, now: OUT }), after = pool({ now: OUT });
  const checkpoints = [10, 30, 100, 300, 1000, 3000];
  const newUser = checkpoints.map((n) => ({
    draws: n,
    distinctBefore: round(distinctAfter(before, n), 1), poolPctBefore: round((distinctAfter(before, n) / size(before)) * 100, 1),
    distinctAfter: round(distinctAfter(after, n), 1), poolPctAfter: round((distinctAfter(after, n) / size(after)) * 100, 1),
    refundNextBefore: round(refundNext(ownedFracAfter(before, n)), 2), refundNextAfter: round(refundNext(ownedFracAfter(after, n)), 2),
    netCostNextBefore: round(DRAW_COST - refundNext(ownedFracAfter(before, n)), 2), netCostNextAfter: round(DRAW_COST - refundNext(ownedFracAfter(after, n)), 2),
  }));
  // a player who already owns a fraction f of every tier of the pool (existing owners of many dice and boards): per draw
  const owner = [0, 0.25, 0.5, 0.75, 0.9, 1].map((f) => {
    const refund = refundNext(sameFrac(f));
    const newChance = DRAW_TIERS.reduce((a, t) => a + tierP[t] * (1 - f), 0);
    // items still missing per tier: rounded up (never 0 while the player does not own everything; 1 − 0.9 is 0.0999… in floating point)
    const remaining = (p: Pool) => (t: DrawTier) => Math.max(0, Math.ceil(p[t].length * (1 - f) - 1e-9));
    return {
      ownedPct: f * 100, newItemChancePerDraw: round(newChance, 3), refundPerDraw: round(refund, 2), netCostPerDraw: round(DRAW_COST - refund, 2),
      drawsToFinishRemainingBefore: Math.round(poolComplete(before, remaining(before))), drawsToFinishRemainingAfter: Math.round(poolComplete(after, remaining(after))),
    };
  });
  // dice and boards a typical shop buyer owns are not known (no operational data) → scenario only
  const pNewIn10 = (f: number) => round(1 - Math.pow(f, 10), 4);
  out.poolEconomics = {
    note: "outside the Christmas window; owner rows = a player who already owns fraction f of every tier of the pool (scenario, not measured)",
    refundIfAllOwnedPerDraw: round(refundNext(sameFrac(1)), 2),
    newUser, owner, pAtLeastOneNewIn10: Object.fromEntries([0, 0.25, 0.5, 0.75, 0.9].map((f) => [`own${f * 100}%`, pNewIn10(f)])),
    // Shop price of the whole narrower pool vs. what a draw returns
    poolShopCoinsTotal: Object.values(after).flat().reduce((a, i) => a + (priceOf(i, "coins") ?? 0), 0),
  };
}

// ───────────────────────── 4. GACHA-PRICE-1: price candidates, simulated with BAL-HYBRID personas
const econ3 = JSON.parse(readFileSync("docs/economy/results/econ3.json", "utf8"));
const PERSONAS = ["m15", "m30", "m60", "m120", "offN", "friendN", "w2"];
const DAYS_GRID = (econ3.grids.days as number[]).filter((d) => d <= 365);
function income(personaId: string) {
  const c = econ3.earn.eval[personaId]["BAL-HYBRID"].coinsAtDays as Record<string, { mean: number }>;
  const pts: [number, number][] = [[0, 500], ...DAYS_GRID.filter((d) => c[String(d)]).map((d) => [d, c[String(d)].mean] as [number, number])];
  // cumulative coins earned by day d (linear between the simulated grid points, welcome 500 on day 0)
  const cum = (d: number) => {
    for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + ((y1 - y0) * (d - x0)) / (x1 - x0); }
    return pts[pts.length - 1][1];
  };
  return { cum, perYear: cum(365) };
}
const PRICES = [100, 150, 200, 250, 300];
const REFUND_RULES: Record<string, (price: number) => Refunds> = {
  "fixed 25/50/100/250/500 (today)": () => DUPLICATE_COINS_BY_TIER,
  // the same share of the price as at 250: 10 / 20 / 40 / 100 / 200 %
  "proportional 10/20/40/100/200% of price": (price) => Object.fromEntries(DRAW_TIERS.map((t) => [t, Math.round((DUPLICATE_COINS_BY_TIER[t] / 250) * price)])) as Refunds,
};
const N = 300, DAYS = 365, SNAP = [7, 30, 90, 365];
function run(p: Pool, price: number, refund: Refunds, cum: (d: number) => number, drawShare: number, seed: number) {
  const rnd = mulberry32(seed);
  const owned = new Set<string>();
  let coins = 0, draws = 0, refunds = 0, prevCum = 0, firstDrawDay = -1;
  const snap: Record<number, { draws: number; distinct: number; refunds: number; spent: number; poolPct: number }> = {};
  const total = size(p);
  for (let d = 0; d <= DAYS; d++) {
    const c = cum(d); coins += (c - prevCum) * drawShare; prevCum = c;
    while (coins >= price) {
      coins -= price; draws++;
      if (firstDrawDay < 0) firstDrawDay = d;
      let r = rnd(), tier: DrawTier = "common";
      for (const t of DRAW_TIERS) { if (r < tierP[t]) { tier = t; break; } r -= tierP[t]; }
      const item = p[tier][Math.floor(rnd() * p[tier].length)];
      if (owned.has(item.id)) { coins += refund[tier]; refunds += refund[tier]; } else owned.add(item.id);
    }
    if (SNAP.includes(d)) snap[d] = { draws, distinct: owned.size, refunds, spent: draws * price - refunds, poolPct: (100 * owned.size) / total };
  }
  return { snap, firstDrawDay };
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const after = pool({ now: OUT });
const priceStudy = PRICES.map((price) => {
  const rules = Object.entries(REFUND_RULES).map(([ruleName, mk]) => {
    const refund = mk(price);
    const perDraw = [0, 0.5, 0.9].map((f) => ({ ownedPct: f * 100, refundPerDraw: round(refundNext(sameFrac(f), refund), 2), netCostPerDraw: round(price - refundNext(sameFrac(f), refund), 2), returnPct: round((refundNext(sameFrac(f), refund) / price) * 100, 1), netCostPerNewItem: f === 1 ? null : round((price - refundNext(sameFrac(f), refund)) / (1 - f), 1) }));
    return {
      rule: ruleName, refund,
      perDraw,
      // gross coins to hit ONE specific item (no refund) against its average shop price, per tier
      specificItem: DRAW_TIERS.map((t) => ({ tier: t, grossCoins: Math.round(price / pItem(after, t)), shopAvg: Math.round(listAvg(after, t)), ratio: round(price / pItem(after, t) / listAvg(after, t), 1) })),
      listValuePerCoin: round(evList(after) / price, 2),
      personas: PERSONAS.flatMap((id) => {
        const inc = income(id);
        return [1, 0.5].map((drawShare) => {
          const rs = Array.from({ length: N }, (_, i) => run(after, price, refund, inc.cum, drawShare, hashSeed(9403, `${id}:${price}:${ruleName}:${drawShare}`, i)));
          return {
            persona: id, coinsPerYear: Math.round(inc.perYear), drawShareOfIncome: drawShare,
            firstDrawDayMean: round(mean(rs.map((r) => r.firstDrawDay)), 1),
            at: Object.fromEntries(SNAP.map((d) => [d, { draws: Math.round(mean(rs.map((r) => r.snap[d].draws))), poolPct: round(mean(rs.map((r) => r.snap[d].poolPct)), 1), refundCoins: Math.round(mean(rs.map((r) => r.snap[d].refunds))), netSpentCoins: Math.round(mean(rs.map((r) => r.snap[d].spent))) }])),
          };
        });
      }),
    };
  });
  return { price, rules };
});
out.priceStudy = { players: N, days: DAYS, poolSize: size(after), incomeSource: "docs/economy/results/econ3.json earn.eval[persona].BAL-HYBRID.coinsAtDays (SIMULATED incomes, M3i-W30@4, includes the 500 welcome coins)", personas: PERSONAS, incomeNote: "offline-reward (OFFLINE-REWARD-2) and same-opponent (ECON-PAIR-3) changes are not in these incomes; see incomeSensitivity", priceStudy };

// income sensitivity: if the offline / friend-match changes raise coin income by 25% / 50%, at today's 250 price
out.incomeSensitivity = [1, 1.25, 1.5].map((mult) => ({
  incomeMultiplier: mult,
  rows: PERSONAS.map((id) => {
    const inc = income(id);
    const cum = (d: number) => inc.cum(d) * mult;
    const rs = Array.from({ length: N }, (_, i) => run(after, 250, DUPLICATE_COINS_BY_TIER, cum, 1, hashSeed(9404, `${id}:${mult}`, i)));
    return { persona: id, draws365: Math.round(mean(rs.map((r) => r.snap[365].draws))), poolPct30: round(mean(rs.map((r) => r.snap[30].poolPct)), 1), poolPct90: round(mean(rs.map((r) => r.snap[90].poolPct)), 1), poolPct365: round(mean(rs.map((r) => r.snap[365].poolPct)), 1) };
  }),
}));
// same, for the pool as it is on main today (before this change), at the price 250: how much faster the narrower pool fills
{
  const beforePool = pool({ pool2: true, now: OUT });
  out.poolComparisonAt250 = PERSONAS.map((id) => {
    const inc = income(id);
    const f = (p: Pool) => { const rs = Array.from({ length: N }, (_, i) => run(p, 250, DUPLICATE_COINS_BY_TIER, inc.cum, 1, hashSeed(9405, id, i))); return { distinct30: round(mean(rs.map((r) => r.snap[30].distinct)), 1), distinct90: round(mean(rs.map((r) => r.snap[90].distinct)), 1), distinct365: round(mean(rs.map((r) => r.snap[365].distinct)), 1), poolPct365: round(mean(rs.map((r) => r.snap[365].poolPct)), 1), refund365: Math.round(mean(rs.map((r) => r.snap[365].refunds))), netSpent365: Math.round(mean(rs.map((r) => r.snap[365].spent))) }; };
    return { persona: id, before: f(beforePool), after: f(after) };
  });
}

// ───────────────────────── 5. pool size sensitivity: what widening the dice/board pool would do (new series are shop-only today)
{
  const synth = (prefix: string, per: Record<DrawTier, number>) => Object.fromEntries(DRAW_TIERS.map((t) => [t, Array.from({ length: per[t] }, (_, i) => ({ id: `${prefix}.${t}.${i}`, tier: t, category: "dice", name: `${prefix}-${t}-${i}` }) as unknown as ItemDef)])) as Pool;
  const shopOnly = ITEMS.filter((i) => (i.category === "dice" || i.category === "board") && i.drawExcluded && i.tier !== "special" && (i.acquisition === "either" || i.acquisition === "coins") && !i.retired && !i.discontinued && !i.season);
  const shopOnlyPer = Object.fromEntries(DRAW_TIERS.map((t) => [t, shopOnly.filter((i) => i.tier === t).length])) as Record<DrawTier, number>;
  const merge = (a: Pool, b: Pool) => Object.fromEntries(DRAW_TIERS.map((t) => [t, [...a[t], ...b[t]]])) as Pool;
  const variants: Record<string, Pool> = {
    "A: today (43 dice and boards)": after,
    "B: + the existing shop-only series (DIE-DESIGN-3 / BOARD-ART, drawExcluded)": merge(after, synth("shopOnly", shopOnlyPer)),
    "C: B + 10 new items (COSMETIC-COLLECTION-2 scale: epic 4, legendary 3, mythic 3 - assumption)": merge(merge(after, synth("shopOnly", shopOnlyPer)), synth("new", { common: 0, rare: 0, epic: 4, legendary: 3, mythic: 3 })),
  };
  out.poolSizeSensitivity = {
    shopOnlyItems: shopOnly.map((i) => ({ id: i.id, tier: i.tier, shopCoins: priceOf(i, "coins") })),
    note: "variant B/C add items without changing tier chances; only the number of items per tier and so the chance of each. C's new items are an assumption, not a plan.",
    variants: Object.entries(variants).map(([name, p]) => ({
      name, size: size(p), perTier: Object.fromEntries(DRAW_TIERS.map((t) => [t, p[t].length])),
      itemChancePct: Object.fromEntries(DRAW_TIERS.map((t) => [t, round(pItem(p, t) * 100, 4)])),
      completeWholePoolDraws: Math.round(poolComplete(p)),
      personas: ["m15", "m30", "m60", "m120"].map((id) => {
        const inc = income(id);
        const rs = Array.from({ length: N }, (_, i) => run(p, 250, DUPLICATE_COINS_BY_TIER, inc.cum, 1, hashSeed(9406, `${id}:${name}`, i)));
        return { persona: id, poolPct30: round(mean(rs.map((r) => r.snap[30].poolPct)), 1), poolPct90: round(mean(rs.map((r) => r.snap[90].poolPct)), 1), poolPct365: round(mean(rs.map((r) => r.snap[365].poolPct)), 1), distinct365: round(mean(rs.map((r) => r.snap[365].distinct)), 1), refund365: Math.round(mean(rs.map((r) => r.snap[365].refunds))) };
      }),
    })),
  };
}

writeFileSync("docs/economy/results/gacha-pool-3.json", JSON.stringify(out, null, 1) + "\n");
const w = (out.windows as any).outsideChristmas;
console.log(JSON.stringify({ sizeBefore: w.sizeBefore, sizeAfter: w.sizeAfter, vBefore: w.versionBefore, vAfter: w.versionAfter, evBefore: w.listValuePerDrawBefore, evAfter: w.listValuePerDrawAfter, wholeBefore: w.completeWholePoolDrawsBefore, wholeAfter: w.completeWholePoolDrawsAfter }));
console.table(w.tiers.map((t: any) => ({ tier: t.tier, nB: t.itemsBefore, nA: t.itemsAfter, pB: t.itemChanceBeforePct, pA: t.itemChanceAfterPct, chg: t.itemChanceChangePct, specB: t.drawCoinsForSpecificItemBefore, specA: t.drawCoinsForSpecificItemAfter, shop: t.shopPriceAvgAfter })));
const a = out.catalogAudit as any;
console.log("audit", JSON.stringify({ removed: a.removedFromDraw, withShop: a.removedWithShopPath, noShop: a.removedWithoutShopPath.length, byCat: a.removedByCategory, drawnAfterNoShop: a.drawnAfterWithoutShopPath }));
void SEASONS; void isOnSale; void seasonItemWindow; void tierComplete;
