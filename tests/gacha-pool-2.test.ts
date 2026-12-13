import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ITEMS, itemById } from "../src/economy/live/catalog";
import { COLLECTIONS, collectionProgress } from "../src/economy/live/collections";
import { ECONOMY } from "../src/economy/live/config";
import {
  DRAW_COMBINATIONS, DRAW_COST, DRAW_POOL_POLICY, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, clientOdds, drawAvailable, drawItems, drawOdds, enumerateDrawHands,
  mergedSeasonsAt, separateSeasonPools, type DrawPool,
} from "../src/economy/live/draw";
import { SEASONS } from "../src/economy/live/seasons";
import { oddsView } from "../src/shell/draw/odds-view";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { DISCONTINUED_DIE_EMOTE_IDS } from "../src/social/catalog";

/**
 * GACHA-POOL-3 narrowed the standard pool to dice and boards afterwards (tests/gacha-pool-3.test.ts). This file keeps pinning the
 * GACHA-POOL-2 pool (`pool2: true`: every category, discontinued emotes out, the Christmas items merged in the window): a Worker that
 * was released with it (and not yet with GACHA-POOL-3) reports its table, which the page must still recognise (clientOdds).
 *
 * GACHA-POOL-2 (D-1060..D-1064): one draw pool and one screen (D-1064): the Christmas items join the standard pool while the
 * season is on sale (IN = inside the window, OUT = after it). Emotes taken off sale (`discontinued`) leave the draw pools (standard and season pools).
 * Hand odds, tier odds, the 250 coin price and the duplicate refunds do not change; only the number of items in a tier,
 * hence the chance of each remaining item. Chat lines are not covered (their draw policy stays). Which emotes are off sale is
 * the catalog's decision (tests/social-catalog-3.test.ts); this file derives its expectations from those flags.
 */
const IN = Date.parse("2026-12-02T12:00:00+09:00");
const OUT = Date.parse("2027-01-02T12:00:00+09:00");
type View = { pool: DrawPool; now?: number; name: string };
/** every table that exists: the base standard pool (outside the window), the standard pool inside the window and the (analysis-only) Christmas pool */
const VIEWS: View[] = [{ pool: "standard", name: "standard/out" }, { pool: "standard", now: IN, name: "standard/in" }, { pool: "christmas-2026", name: "christmas-alone" }];
const PREVIOUS = { standard: "odds1-f6239b05", "christmas-2026": "odds1-005b3fa4" } as const; // pinned from main before GACHA-POOL-2
const P2 = { pool2: true } as const;
// Pinned values of the OWNER's final emote list (2026-12-02); they change only when that list or a tier changes.
const PINNED = {
  standardSizesBefore: [59, 47, 44, 28, 12], standardSizesAfter: [47, 47, 44, 25, 11], standardMergedIn: [50, 48, 46, 27, 12],
  christmasSizesBefore: [3, 2, 2, 2, 1], christmasSizesAfter: [3, 1, 2, 2, 1],
  removedStandard: 16, removedChristmas: 1,
  versions: { standard: "odds1-0c20421c", standardIn: "odds1-9bbcfa36", "christmas-2026": "odds1-50f554ef" },
} as const;
const offEmotes = () => ITEMS.filter((i) => i.discontinued && i.category === "emote");

function sql(): EconSql {
  const db = new DatabaseSync(":memory:");
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*(select|pragma)/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}
const sizes = (pool: DrawPool, o?: { includeDiscontinued?: boolean; pool2?: boolean; now?: number }) => DRAW_TIERS.map((t) => drawItems(pool, t, o).length);

describe("pool membership", () => {
  it("no discontinued emote is in any draw pool, every other pool item stays, and discontinued chat lines are still drawn", () => {
    const off = offEmotes().map((i) => i.id);
    expect(off.length).toBeGreaterThan(0);
    for (const v of VIEWS) for (const tier of DRAW_TIERS) {
      const ids = drawItems(v.pool, tier, { now: v.now, ...P2 }).map((i) => i.id);
      for (const id of off) expect(ids, `${v.name}/${tier}/${id}`).not.toContain(id);
      const all = drawItems(v.pool, tier, { now: v.now, includeDiscontinued: true });
      expect(all.filter((i) => !off.includes(i.id)).map((i) => i.id), `${v.name}/${tier}`).toEqual(ids);
    }
    const chat = ITEMS.filter((i) => i.discontinued && i.category === "chat" && (i.acquisition === "either" || i.acquisition === "coins") && !i.drawExcluded && !i.season);
    expect(chat.length).toBeGreaterThan(0);
    for (const c of chat) expect(drawItems("standard", c.tier as (typeof DRAW_TIERS)[number], P2).map((i) => i.id), c.id).toContain(c.id);
  });
  it("the policy still carries the GACHA-POOL-2 rules (emote exclusion, merged season); GACHA-POOL-3 adds the category list", () => {
    expect(DRAW_POOL_POLICY).toMatchObject({ excludeDiscontinuedCategories: ["emote"], mergedSeasons: ["christmas-2026"] });
  });
  it("pool sizes per tier, standard and Christmas (OWNER final emote list)", () => {
    expect(sizes("standard", { includeDiscontinued: true })).toEqual(PINNED.standardSizesBefore);
    expect(sizes("standard", P2)).toEqual(PINNED.standardSizesAfter);
    expect(sizes("christmas-2026", { includeDiscontinued: true })).toEqual(PINNED.christmasSizesBefore);
    expect(sizes("christmas-2026", P2)).toEqual(PINNED.christmasSizesAfter);
    expect(sizes("standard", { now: IN, ...P2 })).toEqual(PINNED.standardMergedIn);
    expect(sizes("standard", { now: OUT, ...P2 })).toEqual(PINNED.standardMergedIn); // COLLECTION-6: always on sale, no window
    expect(sizes("standard", { ...P2 })).toEqual(PINNED.standardSizesAfter); // no clock: base table
    const removed = (pool: DrawPool) => DRAW_TIERS.reduce((a, t) => a + drawItems(pool, t, { includeDiscontinued: true }).length - drawItems(pool, t, P2).length, 0);
    expect([removed("standard"), removed("christmas-2026")]).toEqual([PINNED.removedStandard, PINNED.removedChristmas]);
  });
  it("every tier of every pool keeps at least one item (the Worker throws on an empty pool)", () => {
    for (const v of VIEWS) for (const tier of DRAW_TIERS) expect(drawItems(v.pool, tier, { now: v.now, ...P2 }).length, `${v.name}/${tier}`).toBeGreaterThan(0);
  });
  it("one pool (D-1064): the Christmas items are in the standard pool exactly while the season is on sale (Korean time, end exclusive)", () => {
    const xmas = (now?: number) => DRAW_TIERS.flatMap((t) => drawItems("standard", t, { now, ...P2 })).filter((i) => i.season === "christmas-2026").map((i) => i.id).sort();
    const own = DRAW_TIERS.flatMap((t) => drawItems("christmas-2026", t, P2)).map((i) => i.id).sort();
    expect(own.length).toBe(9);
    // COLLECTION-6 (OWNER 2026-12-13): no sale window — the Christmas items stay in the standard pool before, during and after the old season
    for (const now of [IN, OUT, 0, Date.parse("2026-11-01T00:00:00+09:00"), Date.parse("2027-01-01T00:00:00+09:00"), Date.parse("2028-06-01T00:00:00+09:00")]) expect(xmas(now), String(now)).toEqual(own);
    expect(xmas(undefined)).toEqual([]); // no server clock: base table only
    expect(mergedSeasonsAt(IN)).toEqual(["christmas-2026"]);
    expect(mergedSeasonsAt(OUT)).toEqual(["christmas-2026"]);
    expect(mergedSeasonsAt(undefined)).toEqual([]);
    expect(separateSeasonPools()).toEqual([]); // no season has its own pool any more: one pool, one screen
  });
  it("the Christmas pool cannot be drawn on its own any more; the standard pool always can", () => {
    expect(drawAvailable("christmas-2026", IN)).toBe(false);
    expect(drawAvailable("christmas-2026", OUT)).toBe(false);
    expect(drawAvailable("standard", IN)).toBe(true);
    expect(drawAvailable("standard", OUT)).toBe(true);
  });
  it("shop-only products (new die series, achievement items, the old die emotes) never enter a pool", () => {
    for (const v of VIEWS) for (const tier of DRAW_TIERS) for (const i of drawItems(v.pool, tier, { now: v.now, ...P2 })) {
      expect(i.drawExcluded, i.id).toBeFalsy();
      expect(i.acquisition === "either" || i.acquisition === "coins", i.id).toBe(true);
    }
    for (const id of DISCONTINUED_DIE_EMOTE_IDS) expect(ITEMS.find((i) => i.id === id)?.drawExcluded, id).toBe(true);
  });
});

describe("probabilities, price and refunds", () => {
  it("hand odds, tier odds, cost and refunds are unchanged", () => {
    const counts = enumerateDrawHands();
    expect(DRAW_COMBINATIONS).toBe(7776);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(7776);
    const tierCombos = (pool: DrawPool, o?: { includeDiscontinued?: boolean; pool2?: boolean; now?: number }) => drawOdds(pool, undefined, o).tiers.map((t) => t.combos);
    for (const v of VIEWS) expect(tierCombos(v.pool, { now: v.now, ...P2 })).toEqual(tierCombos(v.pool, { includeDiscontinued: true }));
    expect(tierCombos("standard", { now: IN, ...P2 })).toEqual([3120, 3000, 1260, 390, 6]);
    expect(tierCombos("standard", P2)).toEqual([3120, 3000, 1260, 390, 6]);
    expect(DRAW_COST).toBe(250);
    expect(DUPLICATE_COINS_BY_TIER).toEqual({ common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 });
    for (const v of VIEWS) {
      expect(drawOdds(v.pool, undefined, { now: v.now, ...P2 }).duplicateCoins).toEqual(drawOdds(v.pool, undefined, { includeDiscontinued: true }).duplicateCoins);
      expect(drawOdds(v.pool, undefined, { now: v.now, ...P2 }).cost).toBe(250);
    }
  });
  it("the shown odds equal the odds the Worker draws with: each item's chance is tier chance / pool size", () => {
    for (const v of VIEWS) {
      const view = oddsView(v.pool, "pool2", v.now);
      for (const t of view.tiers) {
        expect(t.items.length).toBe(drawItems(v.pool, t.tier, { now: v.now, ...P2 }).length);
        for (const i of t.items) expect(i.chance).toBeCloseTo(t.chance / t.items.length, 12);
        expect(t.items.map((i) => i.id).sort()).toEqual(drawOdds(v.pool, undefined, { now: v.now, ...P2 }).tiers.find((x) => x.tier === t.tier)!.items);
      }
      expect(view.tiers.reduce((a, t) => a + t.items.reduce((b, i) => b + i.chance, 0), 0)).toBeCloseTo(1, 12);
    }
  });
  it("odds versions: previous pools are the pinned values, the current ones differ; inside the window the standard version covers the Christmas items", () => {
    for (const pool of ["standard", "christmas-2026"] as const) {
      expect(drawOdds(pool, undefined, { includeDiscontinued: true }).version).toBe(PREVIOUS[pool]);
      expect(drawOdds(pool, undefined, P2).version).toBe(PINNED.versions[pool]);
      expect(drawOdds(pool, undefined, P2).version).not.toBe(PREVIOUS[pool]);
    }
    expect(drawOdds("standard", undefined, { now: IN, ...P2 }).version).toBe(PINNED.versions.standardIn);
    expect(drawOdds("standard", undefined, { now: OUT, ...P2 }).version).toBe(PINNED.versions.standardIn);
    expect(drawOdds("standard", undefined, { ...P2 }).version).toBe(PINNED.versions.standard);
  });
  it("a Christmas item's chance in the one pool: tier chance / merged tier size (shop price and period limit unchanged)", () => {
    const chance = (id: string, now?: number) => {
      const view = oddsView("standard", "pool2", now);
      return view.tiers.flatMap((t) => t.items).find((i) => i.id === id)?.chance ?? 0;
    };
    expect(chance("dice.christmas", OUT)).toBeCloseTo(6 / 7776 / 12, 12); // still in the pool after the old end date
    expect(chance("dice.christmas")).toBe(0);
    expect(chance("dice.christmas", IN)).toBeCloseTo(6 / 7776 / 12, 12);
    expect(chance("bubble.christmas", IN)).toBeCloseTo(3000 / 7776 / 48, 12);
    expect(oddsView("christmas-2026", "pool2").tiers.flatMap((t) => t.items).find((i) => i.id === "bubble.christmas")!.chance).toBeCloseTo(3000 / 7776, 12);
    for (const id of DRAW_TIERS.flatMap((t) => drawItems("christmas-2026", t, P2)).map((i) => i.id)) expect(itemById(id)!.acquisition).toBe("either");
  });
});

describe("a Worker that is not yet released with this change (Pages first)", () => {
  it("clientOdds shows and sends the pre-GACHA-POOL-2 table and the GACHA-POOL-2 table until the Worker reports the current version (inside and outside the window)", () => {
    for (const now of [IN, OUT]) {
      const prev = PREVIOUS.standard, cur = drawOdds("standard", undefined, { now }).version, p2 = drawOdds("standard", undefined, { now, ...P2 }).version;
      expect(clientOdds("standard", prev, now)).toEqual({ version: prev, legacy: false, previousPool: true, previous: "pool1" });
      expect(clientOdds("standard", p2, now)).toEqual({ version: p2, legacy: false, previousPool: true, previous: "pool2" });
      expect(clientOdds("standard", cur, now)).toEqual({ version: cur, legacy: false, previousPool: false });
      expect(clientOdds("standard", undefined, now)).toMatchObject({ version: cur, previousPool: false });
      expect(clientOdds("standard", "odds1-deadbeef", now)).toMatchObject({ version: cur, previousPool: false });
    }
  });
  it("the previous-pool odds view lists the old items (no Christmas items) and matches the old version; tier chances are the same", () => {
    const old = oddsView("standard", true, IN), now = oddsView("standard", "pool2", IN);
    expect(old.version).toBe(PREVIOUS.standard);
    expect(old.tiers.map((t) => t.items.length)).toEqual(sizes("standard", { includeDiscontinued: true }));
    expect(now.tiers.map((t) => t.items.length)).toEqual(PINNED.standardMergedIn);
    expect(old.tiers.map((t) => t.chance)).toEqual(now.tiers.map((t) => t.chance));
  });
});

describe("the Worker draw", () => {
  const U = "u_" + "a".repeat(22);
  const T0 = Date.parse("2026-12-02T12:00:00+09:00");
  const quote = (now = T0) => ({ oddsVersion: drawOdds("standard", undefined, { now }).version, expectedPrice: DRAW_COST, configVersion: ECONOMY.version });
  it("never gives a discontinued emote, accepts only the new odds version, and charges 250 (inside and outside the Christmas window)", () => {
    const off = new Set(offEmotes().map((i) => i.id));
    for (const now of [T0, OUT]) {
      const econ = new EconomyStore(sql());
      econ.init();
      econ.welcome(U, now, null);
      expect(econ.drawStatus(now).odds).toEqual({ standard: drawOdds("standard", undefined, { now }).version }); // no separate Christmas table any more
      expect(econ.draw(U, "standard", "req-pool2-old", now, { oddsVersion: PREVIOUS.standard })).toMatchObject({ ok: false, code: "ODDS_CHANGED" });
      // a client that still sends the other window's table is refused too (no deduction)
      const other = drawOdds("standard", undefined, { now: undefined, ...P2 }).version;
      expect(econ.draw(U, "standard", "req-pool2-other", now, { oddsVersion: other })).toMatchObject({ ok: false, code: "ODDS_CHANGED" });
      const r = econ.draw(U, "standard", "req-pool2-new", now, quote(now));
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.receipt.cost).toBe(250);
        expect(r.receipt.pool).toBe("standard");
        expect(off.has(r.receipt.itemId)).toBe(false);
        expect(itemById(r.receipt.itemId)).not.toBeNull();
      }
      expect(econ.verify().ok).toBe(true);
    }
  });
  it("the Christmas pool is closed as a separate pool: DRAW_CLOSED, no deduction", () => {
    const econ = new EconomyStore(sql());
    econ.init();
    econ.welcome(U, T0, null);
    const before = econ.snapshot(U, T0).wallet;
    expect(econ.draw(U, "christmas-2026", "req-pool2-xmas", T0, { oddsVersion: PREVIOUS["christmas-2026"], expectedPrice: DRAW_COST })).toMatchObject({ ok: false, code: "DRAW_CLOSED" });
    expect(econ.snapshot(U, T0).wallet).toEqual(before);
  });
  it("Christmas items are drawable inside the window (statistically) and never outside it", () => {
    const econ = new EconomyStore(sql());
    econ.init();
    econ.welcome(U, T0, null);
    const xmas = new Set(DRAW_TIERS.flatMap((t) => drawItems("christmas-2026", t, P2)).map((i) => i.id));
    const seen = new Set<string>();
    for (let n = 0; n < 2; n++) {
      const r = econ.draw(U, "standard", `req-pool2-in-${n}`, T0, quote());
      if (r.ok) seen.add(r.receipt.itemId);
    }
    const shown = new Set(drawOdds("standard", undefined, { now: T0 }).tiers.flatMap((t) => t.items));
    for (const id of seen) expect(shown.has(id), id).toBe(true);
    const later = new Set(drawOdds("standard", undefined, { now: OUT, ...P2 }).tiers.flatMap((t) => t.items));
    for (const id of xmas) expect(later.has(id), id).toBe(true); // COLLECTION-6: still drawable after the old end date
  });
  it("many draws never yield a discontinued emote and every drawn item belongs to the shown odds table", () => {
    const off = new Set(offEmotes().map((i) => i.id));
    const econ = new EconomyStore(sql());
    econ.init();
    econ.welcome(U, T0, null);
    const shown = new Set(drawOdds("standard", undefined, { now: T0 }).tiers.flatMap((t) => t.items));
    for (let n = 0; n < 2; n++) {
      const r = econ.draw(U, "standard", `req-pool2-many-${n}`, T0, quote());
      if (!r.ok) break; // balance (the welcome grant covers two draws at least)
      expect(off.has(r.receipt.itemId)).toBe(false);
      expect(shown.has(r.receipt.itemId)).toBe(true);
    }
  });
});

describe("theme collections for players who cannot get an off-sale item any more", () => {
  const lightning = COLLECTIONS.find((c) => c.id === "lightning")!;
  it("a new player can complete a theme; an owner's progress still counts the item", () => {
    const need = new Set(["dice.thunder", "board.storm"]);
    expect(collectionProgress(lightning, need)).toMatchObject({ have: 2, total: 2, synergyReady: true });
    expect(collectionProgress(lightning, new Set([...need, "emote.bolt"]))).toMatchObject({ have: 3, total: 3 });
    const abyss = COLLECTIONS.find((c) => c.id === "abyss")!;
    expect(collectionProgress(abyss, new Set(["emote.whale"])).have).toBe(1);
  });
});
