import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { ITEMS, isOnSale, itemById, priceOf, type ItemDef } from "../src/economy/live/catalog";
import { ECONOMY } from "../src/economy/live/config";
import {
  DRAW_COST, DRAW_POOL_POLICY, DRAW_POOL_WAVES, DRAW_TIERS, DUPLICATE_COINS_BY_TIER, clientOdds, drawItems, drawOdds, enumerateDrawHands, separateSeasonPools, type DrawTier,
} from "../src/economy/live/draw";
import { SEASONS, seasonActive } from "../src/economy/live/seasons";
import { oddsView } from "../src/shell/draw/odds-view";
import { EconomyStore, type EconSql } from "../worker/src/economy";

/**
 * GACHA-POOL-3 (OWNER adopted 2026-12-03, D-1070): the draw is about dice and boards. Emotes, chat lines, bubbles, profile frames,
 * titles, name effects and win effects are bought in the shop. Hand odds, tier odds, the 250 price (2,500 for ten), the refunds
 * 25/50/100/250/500, the single pool and the Christmas sale window do not change; ownership, levels and equipment are untouched.
 * The pool before this change (GACHA-POOL-2) is pinned in tests/gacha-pool-2.test.ts (`pool2: true`).
 * GACHA-POOL-3@2 (OWNER 12-03: expand the pool together with new products): the eight garden/cafe/arcade/nautical dice and boards join
 * the pool (wave 1, DRAW_POOL_WAVES). The GACHA-POOL-3@1 pool (43 items, a Worker released before the wave) is `waves: 0`.
 * GACHA-POOL-3@3 (CELESTIAL-INFERNAL-3, OWNER 12-14): the four 천국·지옥 mythic items join (wave 2): the mythic tier goes from 5 to 9 items. The table of the Worker
 * released before it is `pool6` (today's tiers, one wave fewer).
 */
const IN = Date.parse("2026-12-10T12:00:00+09:00");
// COLLECTION-6: the Christmas season has no end any more. OUT is "no server clock" (the base table without the merged season), used to pin the pre-season tables.
const OUT = undefined as unknown as number;
type Opt = { now?: number; pool2?: boolean; pool6?: boolean; waves?: number };
const sizes = (o: Opt = {}) => DRAW_TIERS.map((t) => drawItems("standard", t, o).length);
const all = (o: Opt = {}) => DRAW_TIERS.flatMap((t) => drawItems("standard", t, o));
const hasShopPath = (i: ItemDef, now: number) => isOnSale(i) && priceOf(i, "coins") !== null && (!i.season || seasonActive(i.season, now));

describe("the pool: dice and boards only", () => {
  it("the policy adds the category list and keeps the earlier rules", () => {
    expect(DRAW_POOL_POLICY).toEqual({ rev: "GACHA-POOL-3@2", categories: ["dice", "board"], excludeDiscontinuedCategories: ["emote"], mergedSeasons: ["christmas-2026"] });
  });
  it("every drawn item is a die or a board, in both windows", () => {
    for (const now of [undefined, IN, OUT]) for (const i of all({ now })) expect(["dice", "board"], i.id).toContain(i.category);
  });
  it("pool sizes per tier: outside the Christmas window 51 items, inside 53 (the holly die and the snowy-pier board); 43 / 45 before the new-product wave", () => {
    expect(sizes({ now: OUT })).toEqual([11, 14, 13, 8, 9]); // ART-NEXT-GENERATION-1: 바다 보드판, BOARD-TUNING-2: 아케이드 보드판 에픽 → 전설, CELESTIAL-INFERNAL-3: 천국·지옥 신화 4종
    expect(sizes()).toEqual([11, 14, 13, 8, 9]);
    expect(sizes({ now: IN })).toEqual([11, 14, 14, 8, 10]);
    expect(sizes({ now: OUT, pool6: true })).toEqual([11, 14, 13, 8, 5]); // before the 천국·지옥 wave
    expect(sizes({ now: IN, pool6: true })).toEqual([11, 14, 14, 8, 6]);
    expect(sizes({ now: OUT, waves: 0 })).toEqual([10, 10, 12, 6, 5]);
    expect(sizes({ now: IN, waves: 0 })).toEqual([10, 10, 13, 6, 6]);
    const inside = new Set(all({ now: IN }).map((i) => i.id)), outside = new Set(all({ now: OUT }).map((i) => i.id));
    expect([...inside].filter((id) => !outside.has(id)).sort()).toEqual(["board.christmas", "dice.christmas"]);
    expect(sizes({ now: OUT, pool2: true })).toEqual([47, 47, 44, 25, 11]); // the pool of GACHA-POOL-2 for comparison
  });
  it("the new-product waves: the eight garden/cafe/arcade/nautical items, then the four 천국·지옥 mythic items; every one has a shop price too, the older shop-only series stay out", () => {
    const wave = [...DRAW_POOL_WAVES[0].ids, ...DRAW_POOL_WAVES[1].ids];
    expect(DRAW_POOL_WAVES[0].ids.length).toBe(8);
    expect(DRAW_POOL_WAVES[1].ids).toEqual(["dice.heaven_wing", "dice.hell_ember", "board.heaven", "board.hell"]);
    for (const id of DRAW_POOL_WAVES[1].ids) expect(itemById(id)!.tier, id).toBe("mythic");
    const now = all({ now: OUT }).map((i) => i.id), before = new Set(all({ now: OUT, waves: 0 }).map((i) => i.id));
    expect(now.filter((id) => !before.has(id)).sort()).toEqual([...wave].sort());
    const beforeCelestial = new Set(all({ now: OUT, pool6: true }).map((i) => i.id));
    expect(now.filter((id) => !beforeCelestial.has(id)).sort()).toEqual([...DRAW_POOL_WAVES[1].ids].sort());
    for (const id of wave) {
      const i = itemById(id)!;
      expect(i.drawExcluded, id).toBeFalsy();
      expect(["dice", "board"]).toContain(i.category);
      expect(priceOf(i, "coins"), id).not.toBeNull();
    }
    // shop-only series of earlier collections (nature collection, DIE-DESIGN-3, BOARD-ART) are still outside the pool (D-1063)
    for (const id of ["dice.thunder", "dice.abyss", "board.storm", "board.volcano"]) expect(now.includes(id), id).toBe(false);
  });
  it("every tier of the standard pool keeps at least one item in every window (the Worker throws on an empty pool)", () => {
    for (const now of [undefined, IN, OUT, Date.parse("2027-06-01T00:00:00+09:00")]) for (const t of DRAW_TIERS) expect(drawItems("standard", t, { now }).length, `${now}/${t}`).toBeGreaterThan(0);
    // a season that would keep a pool of its own must be able to fill every tier too (none does today)
    for (const s of separateSeasonPools()) for (const t of DRAW_TIERS) expect(drawItems(s, t).length, `${s}/${t}`).toBeGreaterThan(0);
  });
  it("the Christmas items other than the die and the board are not drawn any more but sold in the shop while the season runs", () => {
    const xmas = ITEMS.filter((i) => i.season === "christmas-2026" && !i.discontinued); // (the off-sale gift box emote is gone from the pool since GACHA-POOL-2)
    expect(xmas.length).toBe(9);
    const drawn = new Set(all({ now: IN }).map((i) => i.id));
    for (const i of xmas) {
      expect(drawn.has(i.id), i.id).toBe(i.category === "dice" || i.category === "board");
      expect(hasShopPath(i, IN), i.id).toBe(true);
      expect(hasShopPath(i, Date.parse("2027-06-01T00:00:00+09:00")), `${i.id} after the old end date (COLLECTION-6: always on sale)`).toBe(true);
    }
  });
  it("shop-only products (drawExcluded), gem-only items and achievement items stay out of the pool", () => {
    for (const now of [IN, OUT]) for (const i of all({ now })) {
      expect(i.drawExcluded, i.id).toBeFalsy();
      expect(i.acquisition === "either" || i.acquisition === "coins", i.id).toBe(true);
      expect(i.tier, i.id).not.toBe("special");
    }
  });
});

describe("no item loses its acquisition path", () => {
  const before = all({ now: IN, pool2: true }).concat(all({ now: OUT, pool2: true }));
  // what GACHA-POOL-3@1 moved to the shop (the pool before the new-product wave)
  const removed = [...new Map(before.filter((i) => !all({ now: IN, waves: 0 }).some((x) => x.id === i.id) && !all({ now: OUT, waves: 0 }).some((x) => x.id === i.id)).map((i) => [i.id, i])).values()];
  it("138 items leave the pool: 115 are sold in the shop, 7 Christmas items only while the season is on sale, the rest are off-sale chat lines", () => {
    expect(removed.length).toBe(138);
    const noPath = removed.filter((i) => !hasShopPath(i, IN) && !hasShopPath(i, OUT));
    // 108 + 7 season items (in-window only) = 115 with a shop path; 23 without
    expect(removed.filter((i) => !i.season && hasShopPath(i, OUT)).length).toBe(108); // on sale all year
    expect(removed.filter((i) => i.season && hasShopPath(i, IN)).length).toBe(7);
    expect(noPath.filter((i) => i.season).length).toBe(0);
    // the only items without a shop path are the discontinued chat lines (off sale: no new acquisition, owners keep them; same rule as the discontinued emotes)
    const discontinuedChat = ITEMS.filter((i) => i.category === "chat" && i.discontinued && (i.acquisition === "either" || i.acquisition === "coins") && !i.drawExcluded && !i.season);
    expect(noPath.map((i) => i.id).sort()).toEqual(discontinuedChat.map((i) => i.id).sort());
    expect(noPath.length).toBe(23);
    expect(noPath.every((i) => i.category === "chat" && i.discontinued)).toBe(true);
  });
  it("every item the draw still gives has a shop price too (the draw is never the only path)", () => {
    for (const i of all({ now: IN })) expect(priceOf(i, "coins"), i.id).not.toBeNull();
  });
  it("the removed categories are exactly the ones moved to the shop; dice and boards keep every item they had", () => {
    expect([...new Set(removed.map((i) => i.category))].sort()).toEqual(["bubble", "chat", "emote", "fx", "nameFx", "profile", "title"]);
    const diceBoardBefore = before.filter((i) => i.category === "dice" || i.category === "board").map((i) => i.id).sort();
    const diceBoardAfter = all({ now: IN, waves: 0 }).concat(all({ now: OUT, waves: 0 })).map((i) => i.id).sort();
    expect([...new Set(diceBoardAfter)]).toEqual([...new Set(diceBoardBefore)]);
  });
  it("ownership, levels and the catalog entries of the moved items are untouched (they stay equippable and upgradable)", () => {
    for (const id of ["emote.sleepy", "chat.the_yacht", "bubble.gold", "profile.crown", "title.dicer", "nameFx.glow", "fx.confetti"]) expect(itemById(id), id).not.toBeNull();
    expect(itemById("emote.sleepy")!.maxLevel).toBe(3);
  });
});

describe("probabilities, price and refunds", () => {
  it("hand odds, tier odds, cost and refunds are unchanged; the chance of one item is the tier chance over the tier size", () => {
    expect(Object.values(enumerateDrawHands()).reduce((a, b) => a + b, 0)).toBe(7776);
    for (const now of [undefined, IN, OUT]) expect(drawOdds("standard", undefined, { now }).tiers.map((t) => t.combos)).toEqual([3120, 3000, 1260, 390, 6]);
    expect(DRAW_COST).toBe(250);
    expect(DUPLICATE_COINS_BY_TIER).toEqual({ common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 });
    for (const now of [IN, OUT]) {
      const view = oddsView("standard", false, now);
      for (const t of view.tiers) for (const i of t.items) expect(i.chance).toBeCloseTo(t.chance / t.items.length, 12);
      expect(view.tiers.reduce((a, t) => a + t.items.reduce((b, i) => b + i.chance, 0), 0)).toBeCloseTo(1, 12);
    }
    // exact chances outside the window: tier chance over 11 / 14 / 13 / 8 / 5 (10 / 10 / 12 / 6 / 5 before the new-product wave)
    const chance = (id: string, now: number, previous: false | "pool3" = false) => oddsView("standard", previous, now).tiers.flatMap((t) => t.items).find((i) => i.id === id)!.chance;
    expect(chance("dice.mint", OUT)).toBeCloseTo(3120 / 7776 / 11, 12);
    expect(chance("dice.cookie", OUT)).toBeCloseTo(3120 / 7776 / 11, 12);
    expect(chance("dice.ink", OUT)).toBeCloseTo(3000 / 7776 / 14, 12);
    expect(chance("board.sea_chart", OUT)).toBeCloseTo(1260 / 7776 / 13, 12);
    expect(chance("dice.royal", OUT)).toBeCloseTo(390 / 7776 / 8, 12);
    expect(chance("dice.lava", OUT)).toBeCloseTo(6 / 7776 / 9, 12); // CELESTIAL-INFERNAL-3: the mythic tier holds 9 items (was 5), the tier chance is unchanged
    expect(chance("dice.lava", IN)).toBeCloseTo(6 / 7776 / 10, 12);
    expect(chance("dice.heaven_wing", OUT)).toBeCloseTo(6 / 7776 / 9, 12);
    expect(chance("board.hell", OUT)).toBeCloseTo(6 / 7776 / 9, 12);
    expect(chance("dice.mint", OUT, "pool3")).toBeCloseTo(3120 / 7776 / 10, 12);
  });
  it("odds versions are pinned (the previous generations are recognised, the new one differs)", () => {
    expect(drawOdds("standard", undefined, { now: OUT }).version).toBe("odds1-42b4c6f5"); // CELESTIAL-INFERNAL-3: 천국·지옥 신화 4종 (odds1-0bd5ba45 before)
    expect(drawOdds("standard", undefined, { now: IN }).version).toBe("odds1-34ce821a");
    expect(drawOdds("standard", undefined, { now: OUT, pool6: true }).version).toBe("odds1-0bd5ba45"); // the table of the Worker live before the 천국·지옥 wave: BOARD-TUNING-2 §4: 아케이드 보드판 전설
    expect(drawOdds("standard", undefined, { now: IN, pool6: true }).version).toBe("odds1-0af5c00c");
    expect(clientOdds("standard", "odds1-0bd5ba45", OUT)).toMatchObject({ previousPool: true, previous: "pool6" });
    expect(drawOdds("standard", undefined, { now: OUT, pool5: true }).version).toBe("odds1-620b2403"); // the table of the Worker live before the 아케이드 change
    expect(drawOdds("standard", undefined, { now: IN, pool5: true }).version).toBe("odds1-690bb07a");
    expect(clientOdds("standard", "odds1-620b2403", OUT)).toMatchObject({ previousPool: true, previous: "pool5" });
    expect(drawOdds("standard", undefined, { now: OUT, pool4: true }).version).toBe("odds1-7eeb5bff"); // the table before that change (Worker not released yet)
    expect(drawOdds("standard", undefined, { now: IN, pool4: true }).version).toBe("odds1-cbd43fce");
    expect(clientOdds("standard", "odds1-7eeb5bff", OUT)).toMatchObject({ previousPool: true, previous: "pool4" });
    expect(drawOdds("standard", undefined, { now: OUT, waves: 0 }).version).toBe("odds1-54b40018"); // GACHA-POOL-3@1
    expect(drawOdds("standard", undefined, { now: IN, waves: 0 }).version).toBe("odds1-74069f77");
    expect(drawOdds("standard", undefined, { now: OUT, pool2: true }).version).toBe("odds1-0c20421c");
    expect(drawOdds("standard", undefined, { now: IN, pool2: true }).version).toBe("odds1-9bbcfa36");
    expect(drawOdds("standard", undefined, { includeDiscontinued: true }).version).toBe("odds1-f6239b05");
  });
});

describe("a Worker that is not released with this change yet (Pages first)", () => {
  it("the page shows and sends the GACHA-POOL-2 table or the older table the Worker reports, and the current one otherwise", () => {
    for (const now of [IN, OUT]) {
      const cur = drawOdds("standard", undefined, { now }).version, p2 = drawOdds("standard", undefined, { now, pool2: true }).version, p1 = drawOdds("standard", undefined, { includeDiscontinued: true }).version, p3 = drawOdds("standard", undefined, { now, waves: 0 }).version;
      expect(clientOdds("standard", p3, now)).toEqual({ version: p3, legacy: false, previousPool: true, previous: "pool3" });
      expect(clientOdds("standard", p2, now)).toEqual({ version: p2, legacy: false, previousPool: true, previous: "pool2" });
      expect(clientOdds("standard", p1, now)).toEqual({ version: p1, legacy: false, previousPool: true, previous: "pool1" });
      expect(clientOdds("standard", cur, now)).toEqual({ version: cur, legacy: false, previousPool: false });
      expect(clientOdds("standard", undefined, now)).toMatchObject({ version: cur, previousPool: false });
    }
  });
  it("the odds view of the previous generations lists their own items; tier chances are the same", () => {
    const cur = oddsView("standard", false, OUT), p3 = oddsView("standard", "pool3", OUT), p2 = oddsView("standard", "pool2", OUT), p1 = oddsView("standard", true, OUT);
    expect(cur.tiers.map((t) => t.items.length)).toEqual([11, 14, 13, 8, 9]);
    expect(p3.tiers.map((t) => t.items.length)).toEqual([10, 10, 12, 6, 5]);
    expect(p3.tiers.map((t) => t.chance)).toEqual(cur.tiers.map((t) => t.chance));
    // the Worker before the 천국·지옥 wave: today's tiers without the four new items; tier chances unchanged
    const p6 = oddsView("standard", "pool6", OUT);
    expect(p6.tiers.map((t) => t.items.length)).toEqual([11, 14, 13, 8, 5]);
    expect(p6.tiers.map((t) => t.chance)).toEqual(cur.tiers.map((t) => t.chance));
    expect(p6.tiers.flatMap((t) => t.items).map((i) => i.id)).not.toContain("board.heaven");
    expect(p2.tiers.map((t) => t.items.length)).toEqual([47, 47, 44, 25, 11]);
    expect(p1.tiers.map((t) => t.items.length)).toEqual([59, 47, 44, 28, 12]);
    expect(p2.tiers.map((t) => t.chance)).toEqual(cur.tiers.map((t) => t.chance));
    expect(p1.tiers.map((t) => t.chance)).toEqual(cur.tiers.map((t) => t.chance));
  });
});

describe("the Worker draw", () => {
  const U = "u_" + "a".repeat(22);
  const T0 = Date.parse("2026-12-10T12:00:00+09:00");
  function store() {
    const db = new DatabaseSync(":memory:");
    const sql: EconSql = {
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
    const econ = new EconomyStore(sql);
    econ.init();
    return { econ, db };
  }
  const quote = (now: number) => ({ oddsVersion: drawOdds("standard", undefined, { now }).version, expectedPrice: DRAW_COST, configVersion: ECONOMY.version });
  it("only dice and boards come out, the shown table is the drawn table, the price is 250, the old tables are refused (inside and outside the window)", () => {
    for (const now of [T0, Date.parse("2027-01-02T12:00:00+09:00")]) {
      const shown = new Set(drawOdds("standard", undefined, { now }).tiers.flatMap((t) => t.items));
      for (let k = 0; k < 30; k++) { // the welcome grant pays two draws; one fresh account per pair
        const { econ } = store();
        const user = "u_" + String(k).padStart(2, "0").repeat(11);
        econ.welcome(user, now, null);
        expect(econ.drawStatus(now).odds).toEqual({ standard: drawOdds("standard", undefined, { now }).version });
        if (k === 0) for (const old of [drawOdds("standard", undefined, { now, waves: 0 }).version, drawOdds("standard", undefined, { now, pool2: true }).version, drawOdds("standard", undefined, { includeDiscontinued: true }).version]) {
          expect(econ.draw(user, "standard", `req-p3-old-${old}`, now, { oddsVersion: old, expectedPrice: DRAW_COST })).toMatchObject({ ok: false, code: "ODDS_CHANGED" });
        }
        for (let n = 0; n < 2; n++) {
          const r = econ.draw(user, "standard", `req-p3-${k}-${n}`, now, quote(now));
          expect(r.ok).toBe(true);
          if (!r.ok) return;
          expect(r.receipt.cost).toBe(250);
          const item = itemById(r.receipt.itemId)!;
          expect(["dice", "board"]).toContain(item.category);
          expect(shown.has(item.id)).toBe(true);
        }
        expect(econ.verify().ok).toBe(true);
      }
    }
  });
  it("what a player owns of the moved categories stays: ownership, level and the ability to equip are unchanged by drawing", () => {
    const { econ, db } = store();
    econ.welcome(U, T0, null);
    db.exec("UPDATE econ SET coins = 5000");
    db.exec("INSERT INTO inventory VALUES ('emote.sleepy', 2, 'coins', 0)");
    db.exec("INSERT INTO inventory VALUES ('chat.the_yacht', 1, 'draw', 0)");
    for (let n = 0; n < 5; n++) expect(econ.draw(U, "standard", `req-p3-keep-${n}`, T0, quote(T0)).ok).toBe(true);
    const rows = db.prepare("SELECT item_id, level FROM inventory WHERE item_id IN ('emote.sleepy','chat.the_yacht') ORDER BY item_id").all() as { item_id: string; level: number }[];
    expect(rows).toEqual([{ item_id: "chat.the_yacht", level: 1 }, { item_id: "emote.sleepy", level: 2 }]);
  });
});
