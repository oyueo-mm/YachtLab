/**
 * ITEM-1B (NEXT-1 1-B): the owner's tier reassignment of dice, boards and emotes
 * (docs/economy/ITEM-TIER-1B.md). Ids, acquisition, levels and ownership are unchanged; only `tier` moves, and with
 * it the tier-derived list price, upgrade cost and draw pool.
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { ITEMS, itemById, priceOf, upgradeCost } from "../src/economy/live/catalog";
import { drawItems } from "../src/economy/live/draw";
import { EconomyStore, type EconSql } from "../worker/src/economy";

const U = "u_" + "t".repeat(22);
const T0 = Date.UTC(2026, 10, 29, 3, 0, 0);

/** id → [before, after]. The list is the owner's confirmed one (2026-11-27 handoff, NEXT-1 1-B). */
export const ITEM_1B: Record<string, [string, string]> = {
  // dice
  "dice.gold": ["mythic", "legendary"],
  "dice.royal": ["mythic", "legendary"],
  "dice.hologram": ["mythic", "legendary"],
  "dice.thunder": ["legendary", "mythic"],
  "dice.sakura": ["legendary", "mythic"],
  "dice.galaxy": ["legendary", "mythic"],
  "dice.lava": ["legendary", "mythic"],
  // boards
  "board.gold_table": ["mythic", "legendary"],
  "board.storm": ["legendary", "mythic"],
  "board.sakura": ["legendary", "mythic"],
  "board.space": ["legendary", "mythic"],
  "board.volcano": ["legendary", "mythic"],
  // emotes
  "emote.laugh": ["common", "rare"],
  "emote.wow": ["common", "rare"],
  "emote.cry": ["common", "rare"],
  "emote.cool": ["common", "rare"],
  "emote.think": ["common", "rare"],
  "emote.fired_up": ["common", "rare"],
  "emote.please": ["common", "rare"],
  "emote.sleepy": ["common", "legendary"],
  "emote.dice": ["rare", "common"],
  "emote.clover": ["rare", "common"],
  "emote.target": ["rare", "common"],
  "emote.hundred": ["rare", "common"],
  "emote.rocket": ["rare", "common"],
  "emote.rainbow": ["rare", "common"],
  "emote.question": ["rare", "epic"],
  "emote.exclaim": ["rare", "epic"],
  "emote.sparkles": ["epic", "common"],
  "emote.whale": ["epic", "common"],
  "emote.bolt": ["epic", "common"],
  "emote.cake": ["epic", "common"],
};

/** ITEM-2 (NEXT-2 §4) later moved two of these again; the 1-B record above stays as history (tests/item-tier-2.test.ts). */
const NOW: Record<string, string> = { "dice.sakura": "legendary", "board.sakura": "legendary" };

function sql(): EconSql & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  return {
    db,
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  } as EconSql & { db: DatabaseSync };
}

/** ACHIEVE-2: buying, upgrading and drawing can unlock achievements; their grants are separate ledger rows. */
const achCoins = (s: { ledger: { kind: string; coins: number }[] }) => s.ledger.filter((l) => l.kind === "achievement").reduce((n, l) => n + l.coins, 0);
const achGems = (s: { ledger: { kind: string; gems: number }[] }) => s.ledger.filter((l) => l.kind === "achievement").reduce((n, l) => n + l.gems, 0);

describe("ITEM-1B 등급 재조정", () => {
  it("변경 대상 32종이 새 등급이고 ID·분류·획득 방식·최대 단계는 그대로다", () => {
    expect(Object.keys(ITEM_1B)).toHaveLength(32);
    for (const [id, [, after]] of Object.entries(ITEM_1B)) {
      const item = itemById(id);
      expect(item, id).not.toBeNull();
      expect(item!.tier, id).toBe(NOW[id] ?? after);
      expect(item!.acquisition, id).toBe("either");
      expect(item!.maxLevel, id).toBe(3);
    }
  });

  it("지정되지 않은 상품은 그대로다 (심해 신화 유지, 심연은 ITEM-2에서 신화)", () => {
    expect(itemById("board.deep_sea")!.tier).toBe("mythic");
    expect(itemById("dice.abyss")!.tier).toBe("mythic"); // ITEM-2: 전설 → 신화
    expect(itemById("emote.handshake")!.tier).toBe("common");
    expect(itemById("emote.fire")!.tier).toBe("common");
    expect(itemById("emote.crown")!.tier).toBe("legendary");
    expect(itemById("emote.double_question")!.tier).toBe("epic");
  });

  it("가격·강화비는 새 등급 기본값을 따르고 개별 가격 덮어쓰기는 없다", () => {
    for (const id of Object.keys(ITEM_1B)) expect(itemById(id)!.price, id).toBeUndefined();
    expect([priceOf(itemById("dice.gold")!, "coins"), priceOf(itemById("dice.gold")!, "gems")]).toEqual([4500, 300]); // M3i-W30@4 price list R / GEM-15
    expect([priceOf(itemById("dice.lava")!, "coins"), priceOf(itemById("dice.lava")!, "gems")]).toEqual([11000, 730]);
    expect([upgradeCost(itemById("dice.lava")!, 1), upgradeCost(itemById("dice.lava")!, 2)]).toEqual([5500, 11000]);
    expect(priceOf(itemById("board.gold_table")!, "coins")).toBe(4050);
    expect(priceOf(itemById("board.space")!, "coins")).toBe(9900);
    expect(priceOf(itemById("emote.sleepy")!, "coins")).toBe(3375);
    expect(priceOf(itemById("emote.laugh")!, "coins")).toBe(525);
    expect(priceOf(itemById("emote.sparkles")!, "coins")).toBe(185);
    expect(priceOf(itemById("emote.question")!, "coins")).toBe(1350);
  });

  it("뽑기 풀은 새 등급을 따르고 판매 준비 중(drawExcluded) 상품은 계속 제외된다", () => {
    const mythic = drawItems("standard", "mythic").map((i) => i.id);
    const legendary = drawItems("standard", "legendary").map((i) => i.id);
    expect(mythic).toEqual(expect.arrayContaining(["dice.lava", "dice.galaxy", "board.space"]));
    expect(mythic).not.toEqual(expect.arrayContaining(["dice.gold"]));
    expect(legendary).toEqual(expect.arrayContaining(["dice.gold", "dice.royal", "dice.hologram", "board.gold_table"]));
    // GACHA-POOL-3: only dice and boards are drawn; the legendary emote stays in the shop at its (tier) price
    expect(legendary).not.toContain("emote.sleepy");
    for (const id of ["dice.thunder", "dice.sakura", "board.storm", "board.sakura", "board.volcano"]) {
      expect(itemById(id)!.drawExcluded, id).toBe(true);
      expect([...mythic, ...legendary], id).not.toContain(id);
    }
    // D-035 (mythic = coins or gems), except the gems-only board.aurora kept by ITEM-2 (D-340).
    expect(ITEMS.filter((i) => i.tier === "mythic" && i.acquisition !== "either").map((i) => i.id)).toEqual(["board.aurora"]);
  });

  it("기존 보유자의 소유권과 강화 단계는 그대로이고, 다음 강화는 새 등급 비용으로 계산된다", () => {
    const db = sql();
    const store = new EconomyStore(db);
    store.init();
    store.welcome(U, T0, null);
    db.db.exec("UPDATE econ SET coins = 100000, gems = 0");
    // Bought before the change: gold die at Lv.3 (was mythic), lava die at Lv.1 (was legendary), sleepy emote at Lv.2.
    db.db.exec("INSERT INTO inventory VALUES ('dice.gold', 3, 'coins', 0)");
    db.db.exec("INSERT INTO inventory VALUES ('dice.lava', 1, 'coins', 0)");
    db.db.exec("INSERT INTO inventory VALUES ('emote.sleepy', 2, 'coins', 0)");
    const inv = store.snapshot(U, T0).inventory;
    expect(inv).toContainEqual({ id: "dice.gold", at: 0, via: "coins", level: 3 });
    expect(inv).toContainEqual({ id: "dice.lava", at: 0, via: "coins", level: 1 });
    expect(inv).toContainEqual({ id: "emote.sleepy", at: 0, via: "coins", level: 2 });
    // Nothing is charged or refunded by the change itself.
    expect(store.snapshot(U, T0).wallet.coins).toBe(100000);
    // Next upgrades use the new tier's cost.
    const lava = store.upgrade(U, "dice.lava", "item1b-up-lava", T0);
    expect(lava.ok).toBe(true);
    if (lava.ok) {
      expect(lava.snapshot.wallet.coins).toBe(100000 - 5500 + achCoins(lava.snapshot));
      expect(lava.snapshot.inventory).toContainEqual(expect.objectContaining({ id: "dice.lava", level: 2 }));
    }
    const sleepy = store.upgrade(U, "emote.sleepy", "item1b-up-sleepy", T0);
    expect(sleepy.ok).toBe(true);
    if (sleepy.ok) expect(sleepy.snapshot.wallet.coins).toBe(100000 - 5500 - 3375 + achCoins(sleepy.snapshot));
    expect(store.upgrade(U, "dice.gold", "item1b-up-gold", T0).ok).toBe(false); // already max
  });
});
