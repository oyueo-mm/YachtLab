import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ITEMS, itemById } from "../src/economy/live/catalog";
import { COLLECTIONS, collectionProgress } from "../src/economy/live/collections";
import { ECONOMY } from "../src/economy/live/config";
import {
  DRAW_COMBINATIONS, DRAW_COST, DRAW_POOL_POLICY, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, HANDS, clientOdds, drawItems, drawOdds, enumerateDrawHands, type DrawPool, type DrawTier,
} from "../src/economy/live/draw";
import { SEASONS } from "../src/economy/live/seasons";
import { oddsView } from "../src/shell/draw/odds-view";
import { EconomyStore, type EconSql } from "../worker/src/economy";
import { DISCONTINUED_CHAT_IDS, DISCONTINUED_DIE_EMOTE_IDS, DISCONTINUED_EMOTE_IDS } from "../src/social/catalog";

/**
 * GACHA-POOL-2 (D-1010..D-1013): off-sale (`discontinued`) items leave the draw pools. Hand odds, tier odds, the 250 coin
 * price and the duplicate refunds do not change; only the number of items in a tier, hence the chance of each remaining item.
 */
const POOLS: DrawPool[] = ["standard", ...(Object.keys(SEASONS) as DrawPool[])];
const OFF_SALE = [...DISCONTINUED_EMOTE_IDS, ...DISCONTINUED_CHAT_IDS, ...DISCONTINUED_DIE_EMOTE_IDS];
const PREVIOUS_STANDARD = "odds1-f6239b05"; // pinned from main before this change (same value as tests/social-catalog-3.test.ts)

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

describe("pool membership", () => {
  it("no discontinued item is in any draw pool, and every other pool item stays", () => {
    const off = ITEMS.filter((i) => i.discontinued).map((i) => i.id);
    expect(off.length).toBe(OFF_SALE.length);
    for (const pool of POOLS) for (const tier of DRAW_TIERS) {
      const ids = drawItems(pool, tier).map((i) => i.id);
      for (const id of off) expect(ids, `${pool}/${tier}/${id}`).not.toContain(id);
      const all = drawItems(pool, tier, { includeDiscontinued: true }).map((i) => i.id);
      expect(all.filter((id) => !off.includes(id)), `${pool}/${tier}`).toEqual(ids);
    }
  });
  it("the previous pool holds exactly the 36 off-sale items that were drawable, in the standard pool only", () => {
    const removed: string[] = [];
    for (const tier of DRAW_TIERS) for (const i of drawItems("standard", tier, { includeDiscontinued: true })) if (!drawItems("standard", tier).includes(i)) removed.push(i.id);
    expect(removed.length).toBe(36);
    expect(new Set(removed)).toEqual(new Set([...DISCONTINUED_EMOTE_IDS, ...DISCONTINUED_CHAT_IDS])); // the die emotes were never in a pool
    for (const tier of DRAW_TIERS) expect(drawItems("christmas-2026", tier), tier).toEqual(drawItems("christmas-2026", tier, { includeDiscontinued: true }));
  });
  it("pool sizes per tier: 59/47/44/28/12 -> 42/42/38/21/11 (190 -> 154)", () => {
    const sizes = (o?: { includeDiscontinued?: boolean }) => DRAW_TIERS.map((t) => drawItems("standard", t, o).length);
    expect(sizes({ includeDiscontinued: true })).toEqual([59, 47, 44, 28, 12]);
    expect(sizes()).toEqual([42, 42, 38, 21, 11]);
  });
  it("every tier keeps at least one item in every pool (the Worker throws on an empty pool)", () => {
    for (const pool of POOLS.filter((p) => p === "standard")) for (const tier of DRAW_TIERS) expect(drawItems(pool, tier).length, tier).toBeGreaterThan(0);
  });
  it("shop-only products (new die series, achievement items, the 25 die emotes) never enter a pool", () => {
    for (const tier of DRAW_TIERS) for (const i of drawItems("standard", tier)) {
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
    const tierCombos = (pool: DrawPool) => drawOdds(pool).tiers.map((t) => t.combos);
    for (const pool of POOLS) expect(tierCombos(pool)).toEqual(drawOdds(pool, undefined, { includeDiscontinued: true }).tiers.map((t) => t.combos));
    expect(tierCombos("standard")).toEqual([3120, 3000, 1260, 390, 6]);
    expect(DRAW_COST).toBe(250);
    expect(DUPLICATE_COINS_BY_TIER).toEqual({ common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 });
    expect(drawOdds("standard").duplicateCoins).toEqual(drawOdds("standard", undefined, { includeDiscontinued: true }).duplicateCoins);
    expect(drawOdds("standard").cost).toBe(250);
  });
  it("the shown odds equal the odds the Worker draws with: each item's chance is tier chance / pool size", () => {
    const view = oddsView("standard");
    for (const t of view.tiers) {
      expect(t.items.length).toBe(drawItems("standard", t.tier).length);
      for (const i of t.items) expect(i.chance).toBeCloseTo(t.chance / t.items.length, 12);
      expect(t.items.map((i) => i.id).sort()).toEqual(drawOdds("standard").tiers.find((x) => x.tier === t.tier)!.items);
    }
    const sum = view.tiers.reduce((a, t) => a + t.items.reduce((b, i) => b + i.chance, 0), 0);
    expect(sum).toBeCloseTo(1, 12);
  });
  it("odds versions: previous pool is the pinned value, current differs, seasons are unchanged", () => {
    expect(drawOdds("standard", undefined, { includeDiscontinued: true }).version).toBe(PREVIOUS_STANDARD);
    expect(drawOdds("standard").version).not.toBe(PREVIOUS_STANDARD);
    expect(drawOdds("christmas-2026").version).toBe("odds1-005b3fa4");
    expect(DRAW_POOL_POLICY).toEqual({ rev: "GACHA-POOL-2@1", excludeDiscontinued: true });
  });
});

describe("a Worker that is not yet released with this change (Pages first)", () => {
  it("clientOdds shows and sends the previous pool's table until the Worker reports the new version", () => {
    expect(clientOdds("standard", PREVIOUS_STANDARD)).toEqual({ version: PREVIOUS_STANDARD, legacy: false, previousPool: true });
    expect(clientOdds("standard", drawOdds("standard").version)).toEqual({ version: drawOdds("standard").version, legacy: false, previousPool: false });
    expect(clientOdds("standard")).toMatchObject({ previousPool: false });
    expect(clientOdds("standard", "odds1-deadbeef")).toMatchObject({ previousPool: false });
    // a pool the change does not touch has no "previous" table of its own
    expect(clientOdds("christmas-2026", drawOdds("christmas-2026").version)).toMatchObject({ previousPool: false });
  });
  it("the previous-pool odds view lists the old 190 items and matches the old version", () => {
    const old = oddsView("standard", true), now = oddsView("standard");
    expect(old.version).toBe(PREVIOUS_STANDARD);
    expect(old.tiers.map((t) => t.items.length)).toEqual([59, 47, 44, 28, 12]);
    expect(now.tiers.map((t) => t.items.length)).toEqual([42, 42, 38, 21, 11]);
    expect(old.tiers.map((t) => t.chance)).toEqual(now.tiers.map((t) => t.chance));
  });
});

describe("the Worker draw", () => {
  const U = "u_" + "a".repeat(22);
  const T0 = Date.parse("2026-12-02T12:00:00+09:00");
  it("never gives an off-sale item, accepts only the new odds version, and charges 250", () => {
    const econ = new EconomyStore(sql());
    econ.init();
    econ.welcome(U, T0, null);
    expect(econ.drawStatus(T0).odds?.standard).toBe(drawOdds("standard").version);
    expect(econ.draw(U, "standard", "req-pool2-old", T0, { oddsVersion: PREVIOUS_STANDARD })).toMatchObject({ ok: false, code: "ODDS_CHANGED" });
    const off = new Set(OFF_SALE);
    const wallet0 = econ.snapshot(U, T0).wallet.coins;
    expect(wallet0).toBeGreaterThanOrEqual(DRAW_COST);
    const r = econ.draw(U, "standard", "req-pool2-new", T0, { oddsVersion: drawOdds("standard").version, expectedPrice: DRAW_COST, configVersion: ECONOMY.version });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.receipt.cost).toBe(250);
      expect(off.has(r.receipt.itemId)).toBe(false);
      expect(itemById(r.receipt.itemId)).not.toBeNull();
    }
    expect(econ.verify().ok).toBe(true);
  });
  it("every pool item of every tier is a drawable, on-sale item", () => {
    for (const hand of Object.keys(HANDS) as (keyof typeof HANDS)[]) {
      const tier = HANDS[hand].tier as DrawTier;
      for (const i of drawItems("standard", tier)) {
        expect(i.discontinued, i.id).toBeFalsy();
        expect(i.retired, i.id).toBeFalsy();
      }
    }
  });
});

describe("theme collections for players who cannot get an off-sale item any more", () => {
  const lightning = COLLECTIONS.find((c) => c.id === "lightning")!;
  it("a new player can complete a theme; an owner's progress still counts the item", () => {
    const need = new Set(["dice.thunder", "board.storm"]);
    const fresh = collectionProgress(lightning, need);
    expect(fresh).toMatchObject({ have: 2, total: 2, synergyReady: true });
    const owner = collectionProgress(lightning, new Set([...need, "emote.bolt"]));
    expect(owner).toMatchObject({ have: 3, total: 3 });
    const abyss = COLLECTIONS.find((c) => c.id === "abyss")!;
    expect(collectionProgress(abyss, new Set(["emote.whale"])).have).toBe(1);
  });
});
