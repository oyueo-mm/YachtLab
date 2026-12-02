import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ITEMS, itemById } from "../src/economy/live/catalog";
import { COLLECTIONS, collectionProgress } from "../src/economy/live/collections";
import { ECONOMY } from "../src/economy/live/config";
import {
  DRAW_COMBINATIONS, DRAW_COST, DRAW_POOL_POLICY, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, clientOdds, drawItems, drawOdds, enumerateDrawHands, type DrawPool,
} from "../src/economy/live/draw";
import { SEASONS } from "../src/economy/live/seasons";
import { oddsView } from "../src/shell/draw/odds-view";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { DISCONTINUED_DIE_EMOTE_IDS } from "../src/social/catalog";

/**
 * GACHA-POOL-2 (D-1060..D-1063): emotes taken off sale (`discontinued`) leave the draw pools (standard and season pools).
 * Hand odds, tier odds, the 250 coin price and the duplicate refunds do not change; only the number of items in a tier,
 * hence the chance of each remaining item. Chat lines are not covered (their draw policy stays). Which emotes are off sale is
 * the catalog's decision (tests/social-catalog-3.test.ts); this file derives its expectations from those flags.
 */
const POOLS: DrawPool[] = ["standard", ...(Object.keys(SEASONS) as DrawPool[])];
const PREVIOUS = { standard: "odds1-f6239b05", "christmas-2026": "odds1-005b3fa4" } as const; // pinned from main before this change
// Pinned values of the OWNER's final emote list (2026-12-02); they change only when that list or a tier changes.
const PINNED = {
  standardSizesBefore: [59, 47, 44, 28, 12], standardSizesAfter: [47, 47, 44, 25, 11],
  christmasSizesBefore: [3, 2, 2, 2, 1], christmasSizesAfter: [3, 1, 2, 2, 1],
  removedStandard: 16, removedChristmas: 1,
  versions: { standard: "odds1-0c20421c", "christmas-2026": "odds1-50f554ef" },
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
const sizes = (pool: DrawPool, o?: { includeDiscontinued?: boolean }) => DRAW_TIERS.map((t) => drawItems(pool, t, o).length);

describe("pool membership", () => {
  it("no discontinued emote is in any draw pool, every other pool item stays, and discontinued chat lines are still drawn", () => {
    const off = offEmotes().map((i) => i.id);
    expect(off.length).toBeGreaterThan(0);
    for (const pool of POOLS) for (const tier of DRAW_TIERS) {
      const ids = drawItems(pool, tier).map((i) => i.id);
      for (const id of off) expect(ids, `${pool}/${tier}/${id}`).not.toContain(id);
      const all = drawItems(pool, tier, { includeDiscontinued: true });
      expect(all.filter((i) => !off.includes(i.id)).map((i) => i.id), `${pool}/${tier}`).toEqual(ids);
    }
    const chat = ITEMS.filter((i) => i.discontinued && i.category === "chat" && (i.acquisition === "either" || i.acquisition === "coins") && !i.drawExcluded && !i.season);
    expect(chat.length).toBeGreaterThan(0);
    for (const c of chat) expect(drawItems("standard", c.tier as (typeof DRAW_TIERS)[number]).map((i) => i.id), c.id).toContain(c.id);
  });
  it("the policy names exactly the emote category", () => {
    expect(DRAW_POOL_POLICY).toEqual({ rev: "GACHA-POOL-2@2", excludeDiscontinuedCategories: ["emote"] });
  });
  it("pool sizes per tier, standard and Christmas (OWNER final emote list)", () => {
    expect(sizes("standard", { includeDiscontinued: true })).toEqual(PINNED.standardSizesBefore);
    expect(sizes("standard")).toEqual(PINNED.standardSizesAfter);
    expect(sizes("christmas-2026", { includeDiscontinued: true })).toEqual(PINNED.christmasSizesBefore);
    expect(sizes("christmas-2026")).toEqual(PINNED.christmasSizesAfter);
    const removed = (pool: DrawPool) => DRAW_TIERS.reduce((a, t) => a + drawItems(pool, t, { includeDiscontinued: true }).length - drawItems(pool, t).length, 0);
    expect([removed("standard"), removed("christmas-2026")]).toEqual([PINNED.removedStandard, PINNED.removedChristmas]);
  });
  it("every tier of every pool keeps at least one item (the Worker throws on an empty pool)", () => {
    for (const pool of POOLS) for (const tier of DRAW_TIERS) expect(drawItems(pool, tier).length, `${pool}/${tier}`).toBeGreaterThan(0);
  });
  it("shop-only products (new die series, achievement items, the old die emotes) never enter a pool", () => {
    for (const pool of POOLS) for (const tier of DRAW_TIERS) for (const i of drawItems(pool, tier)) {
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
    const tierCombos = (pool: DrawPool, o?: { includeDiscontinued?: boolean }) => drawOdds(pool, undefined, o).tiers.map((t) => t.combos);
    for (const pool of POOLS) expect(tierCombos(pool)).toEqual(tierCombos(pool, { includeDiscontinued: true }));
    expect(tierCombos("standard")).toEqual([3120, 3000, 1260, 390, 6]);
    expect(DRAW_COST).toBe(250);
    expect(DUPLICATE_COINS_BY_TIER).toEqual({ common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 });
    for (const pool of POOLS) {
      expect(drawOdds(pool).duplicateCoins).toEqual(drawOdds(pool, undefined, { includeDiscontinued: true }).duplicateCoins);
      expect(drawOdds(pool).cost).toBe(250);
    }
  });
  it("the shown odds equal the odds the Worker draws with: each item's chance is tier chance / pool size", () => {
    for (const pool of POOLS) {
      const view = oddsView(pool);
      for (const t of view.tiers) {
        expect(t.items.length).toBe(drawItems(pool, t.tier).length);
        for (const i of t.items) expect(i.chance).toBeCloseTo(t.chance / t.items.length, 12);
        expect(t.items.map((i) => i.id).sort()).toEqual(drawOdds(pool).tiers.find((x) => x.tier === t.tier)!.items);
      }
      expect(view.tiers.reduce((a, t) => a + t.items.reduce((b, i) => b + i.chance, 0), 0)).toBeCloseTo(1, 12);
    }
  });
  it("odds versions: previous pools are the pinned values, the current ones differ", () => {
    for (const pool of POOLS) {
      expect(drawOdds(pool, undefined, { includeDiscontinued: true }).version).toBe(PREVIOUS[pool as keyof typeof PREVIOUS]);
      expect(drawOdds(pool).version).toBe(PINNED.versions[pool as keyof typeof PINNED.versions]);
      expect(drawOdds(pool).version).not.toBe(PREVIOUS[pool as keyof typeof PREVIOUS]);
    }
  });
});

describe("a Worker that is not yet released with this change (Pages first)", () => {
  it("clientOdds shows and sends the previous pool's table until the Worker reports the new version, in every pool", () => {
    for (const pool of POOLS) {
      const prev = PREVIOUS[pool as keyof typeof PREVIOUS], now = drawOdds(pool).version;
      expect(clientOdds(pool, prev)).toEqual({ version: prev, legacy: false, previousPool: true });
      expect(clientOdds(pool, now)).toEqual({ version: now, legacy: false, previousPool: false });
      expect(clientOdds(pool)).toMatchObject({ version: now, previousPool: false });
      expect(clientOdds(pool, "odds1-deadbeef")).toMatchObject({ version: now, previousPool: false });
    }
  });
  it("the previous-pool odds view lists the old items and matches the old version; tier chances are the same", () => {
    for (const pool of POOLS) {
      const old = oddsView(pool, true), now = oddsView(pool);
      expect(old.version).toBe(PREVIOUS[pool as keyof typeof PREVIOUS]);
      expect(old.tiers.map((t) => t.items.length)).toEqual(sizes(pool, { includeDiscontinued: true }));
      expect(now.tiers.map((t) => t.items.length)).toEqual(sizes(pool));
      expect(old.tiers.map((t) => t.chance)).toEqual(now.tiers.map((t) => t.chance));
    }
  });
});

describe("the Worker draw", () => {
  const U = "u_" + "a".repeat(22);
  const T0 = Date.parse("2026-12-02T12:00:00+09:00");
  const quote = (pool: DrawPool) => ({ oddsVersion: drawOdds(pool).version, expectedPrice: DRAW_COST, configVersion: ECONOMY.version });
  it("never gives a discontinued emote, accepts only the new odds version, and charges 250 (standard and Christmas)", () => {
    const off = new Set(offEmotes().map((i) => i.id));
    for (const pool of POOLS) {
      const econ = new EconomyStore(sql());
      econ.init();
      econ.welcome(U, T0, null);
      expect(econ.drawStatus(T0).odds?.[pool]).toBe(drawOdds(pool).version);
      expect(econ.draw(U, pool, "req-pool2-old", T0, { oddsVersion: PREVIOUS[pool as keyof typeof PREVIOUS] })).toMatchObject({ ok: false, code: "ODDS_CHANGED" });
      const r = econ.draw(U, pool, "req-pool2-new", T0, quote(pool));
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.receipt.cost).toBe(250);
        expect(off.has(r.receipt.itemId)).toBe(false);
        expect(itemById(r.receipt.itemId)).not.toBeNull();
      }
      expect(econ.verify().ok).toBe(true);
    }
  });
  it("many draws never yield a discontinued emote and every drawn item belongs to the shown odds table", () => {
    const off = new Set(offEmotes().map((i) => i.id));
    const econ = new EconomyStore(sql());
    econ.init();
    econ.welcome(U, T0, null);
    const shown = new Set(drawOdds("standard").tiers.flatMap((t) => t.items));
    for (let n = 0; n < 2; n++) {
      const r = econ.draw(U, "standard", `req-pool2-many-${n}`, T0, quote("standard"));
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
