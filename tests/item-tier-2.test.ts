/**
 * ITEM-2 (NEXT-2 §4): the owner's tier change of five dice / boards (docs/economy/ITEM-TIER-2.md, D-340..D-344).
 * Only `tier` moves; the list price, upgrade cost and draw pool follow from it. Ids, sale channel (board.aurora
 * stays gems-only), levels, ownership and equips are unchanged; nothing is charged or refunded.
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { ITEMS, itemById, priceOf, upgradeCost } from "../src/economy/live/catalog";
import { DRAW_COST, drawItems, drawOdds } from "../src/economy/live/draw";
import { buildPriceSheet } from "../src/economy/live/price-sheet";
import { EconomyStore, type EconSql } from "../worker/src/economy";

const U = "u_" + "i".repeat(22);
const T0 = Date.UTC(2026, 10, 29, 14, 0, 0);

/** id → [before, after, acquisition]. The owner's confirmed list (NEXT-2 §4, 2026-11-29). */
const ITEM_2: Record<string, [string, string, string]> = {
  "dice.aurora": ["legendary", "mythic", "either"],
  "dice.abyss": ["legendary", "mythic", "either"],
  "dice.sakura": ["mythic", "legendary", "either"],
  "board.aurora": ["legendary", "mythic", "gems"],
  "board.sakura": ["mythic", "legendary", "either"],
};

/** Expected list prices after the change: [coins, gems, Lv.1→2, Lv.2→3] (null = not sold that way). */
const PRICES: Record<string, (number | null)[]> = {
  // M3i-W30@4 (D-562/D-565): tier price R, GEM-15, tiered upgrade ratios
  "dice.aurora": [11000, 730, 5500, 11000],
  "dice.abyss": [11000, 730, 5500, 11000],
  "dice.sakura": [4500, 300, 2250, 4500],
  "board.aurora": [null, 657, 4950, 9900],
  "board.sakura": [4050, 270, 2025, 4050],
};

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

describe("ITEM-2 등급 조정 (주사위·보드판 5종)", () => {
  it("다섯 상품이 새 등급이고 ID·분류·획득 방식·최대 단계는 그대로다 (주사위 오로라와 보드판 오로라는 다른 ID)", () => {
    expect(itemById("dice.aurora")!.category).toBe("dice");
    expect(itemById("board.aurora")!.category).toBe("board");
    for (const [id, [, after, acq]] of Object.entries(ITEM_2)) {
      const item = itemById(id)!;
      expect(item, id).toBeTruthy();
      expect(item.tier, id).toBe(after);
      expect(item.acquisition, id).toBe(acq);
      expect(item.maxLevel, id).toBe(3);
      expect(item.price, id).toBeUndefined(); // 등급 기본가를 따른다(개별 덮어쓰기 없음)
    }
  });

  it("같은 이름의 다른 상품군은 바뀌지 않는다", () => {
    expect(itemById("bubble.aurora")!.tier).toBe("legendary");
    expect(itemById("nameFx.aurora")!.tier).toBe("legendary");
    expect(itemById("board.deep_sea")!.tier).toBe("mythic");
  });

  it("가격·강화비는 새 등급 기본가에서 파생되고, 서버 가격표(PRICE-SNAP)도 같은 값이다", () => {
    const sheet = buildPriceSheet();
    for (const [id, [c, g, u1, u2]] of Object.entries(PRICES)) {
      const item = itemById(id)!;
      expect([priceOf(item, "coins"), priceOf(item, "gems"), upgradeCost(item, 1), upgradeCost(item, 2)], id).toEqual([c, g, u1, u2]);
      const row = sheet.items[id];
      expect(row.c ?? null, id).toBe(c);
      expect(row.g ?? null, id).toBe(g);
      expect(row.u, id).toEqual([u1, u2]);
    }
  });

  it("뽑기: 족보 확률·비용은 그대로, 풀 구성만 바뀐다 (보석 전용·판매 준비 중 상품은 계속 제외)", () => {
    const mythic = drawItems("standard", "mythic").map((i) => i.id);
    const legendary = drawItems("standard", "legendary").map((i) => i.id);
    expect(mythic).toContain("dice.aurora");
    expect(legendary).not.toContain("dice.aurora");
    for (const id of ["board.aurora", "dice.abyss", "dice.sakura", "board.sakura"]) expect([...mythic, ...legendary], id).not.toContain(id);
    expect([legendary.length, mythic.length]).toEqual([8, 9]); // CELESTIAL-INFERNAL-3: 천국·지옥 신화 4종 (5 before); ART-NEXT-GENERATION-1: 바다 보드판, BOARD-TUNING-2: 아케이드 보드판이 전설로; GACHA-POOL-3: only dice and boards are drawn (25 / 11 under GACHA-POOL-2, 28 / 12 before)
    expect(DRAW_COST).toBe(250);
    expect(drawOdds("standard").version).toBe("odds1-42b4c6f5"); // CELESTIAL-INFERNAL-3 천국·지옥 (odds1-0bd5ba45 before) · BOARD-TUNING-2 (아케이드 전설; odds1-620b2403 before) · ART-NEXT-GENERATION-1 (바다 전설; odds1-7eeb5bff before); GACHA-POOL-3@2 (dice and boards plus the new-product wave; odds1-54b40018 under @1); odds1-0c20421c under GACHA-POOL-2, odds1-f6239b05 before (D-566)
  });

  it("신화는 코인·보석 선택(D-035)이 원칙이고, 기존 보석 전용 한정인 보드판 오로라만 예외로 판매 수단을 유지한다", () => {
    expect(ITEMS.filter((i) => i.tier === "mythic" && i.acquisition !== "either").map((i) => i.id)).toEqual(["board.aurora"]);
  });

  it("기존 보유·강화 단계·장착은 그대로이고, 차감·환급 없이 다음 강화부터 새 비용이 적용된다", () => {
    const db = sql();
    const store = new EconomyStore(db);
    store.init();
    store.welcome(U, T0, null);
    db.db.exec("UPDATE econ SET coins = 100000, gems = 5000");
    // Owned before the change: aurora die Lv.1 (was legendary), sakura die Lv.2 (was mythic), aurora board Lv.1 (gems).
    db.db.exec("INSERT INTO inventory VALUES ('dice.aurora', 1, 'coins', 0)");
    db.db.exec("INSERT INTO inventory VALUES ('dice.sakura', 2, 'coins', 0)");
    db.db.exec("INSERT INTO inventory VALUES ('board.aurora', 1, 'gems', 0)");
    const equip = store.setLoadout(U, { ...store.snapshot(U, T0).loadout, dice: "dice.aurora", board: "board.aurora" }, T0);
    expect(equip.ok).toBe(true);
    const before = store.snapshot(U, T0);
    expect(before.wallet).toEqual({ coins: 100000, gems: 5000 });
    expect(before.inventory).toContainEqual({ id: "dice.aurora", at: 0, via: "coins", level: 1 });
    expect(before.inventory).toContainEqual({ id: "dice.sakura", at: 0, via: "coins", level: 2 });
    expect(before.inventory).toContainEqual({ id: "board.aurora", at: 0, via: "gems", level: 1 });
    expect(before.loadout).toMatchObject({ dice: "dice.aurora", board: "board.aurora" });

    const aurora = store.upgrade(U, "dice.aurora", "item2-up-aurora", T0, { expectedPrice: 5500 });
    expect(aurora.ok).toBe(true);
    const sakura = store.upgrade(U, "dice.sakura", "item2-up-sakura", T0, { expectedPrice: 4500 });
    expect(sakura.ok).toBe(true);
    const after = store.snapshot(U, T0);
    expect(after.wallet).toEqual({ coins: 100000 - 5500 - 4500 + achCoins(after), gems: 5000 + achGems(after) });
    expect(after.loadout).toMatchObject({ dice: "dice.aurora", board: "board.aurora" });
    // The old (legendary) upgrade price is refused without a charge.
    const stale = store.upgrade(U, "board.aurora", "item2-up-board-stale", T0, { expectedPrice: 4500 });
    expect(stale.ok).toBe(false);
    expect(store.snapshot(U, T0).wallet).toEqual(after.wallet);
  });
});
