import { describe, expect, it } from "vitest";
import { CATALOG_REV, ITEMS, itemById, lookAt, priceOf, upgradeCost } from "../src/economy/live/catalog";
import { COLLECTIONS, collectionsOf, synergyOf } from "../src/economy/live/collections";
import { DRAW_TIERS, drawItems } from "../src/economy/live/draw";
import { DICE_FX } from "../src/dice3d/dice-fx";
import { BOARD_FX } from "../src/board-fx";
import { DICE_FX_TEXT, BOARD_FX_TEXT } from "../src/fx-texts";
import { SCENE_IDS } from "../src/play/board-scene";
import { contrast } from "../src/dice3d/face-paint";
import { diceMaterialSpec } from "../src/dice3d/dice-material";

/** COSMETIC-COLLECTION-2 (2026-12-03): 고요한 정원 · 디저트 카페, catalog revision 7, shop only. */
const NEW = [
  { id: "dice.cookie", tier: "common", peer: "dice.pastel_pink" },
  { id: "dice.pebble", tier: "rare", peer: "dice.wood_oak" },
  { id: "board.cafe", tier: "rare", peer: "board.wood_oak" },
  { id: "board.zen_garden", tier: "epic", peer: "board.marble" },
] as const;

describe("COSMETIC-COLLECTION-2: 고요한 정원·디저트 카페", () => {
  it("네 상품은 카탈로그 7판의 신상품(상점 먼저, GACHA-POOL-3@2부터 뽑기 포함)이고, 가격·강화비는 등급표 그대로다", () => {
    expect(CATALOG_REV).toBeGreaterThanOrEqual(7);
    for (const n of NEW) {
      const i = itemById(n.id)!;
      expect(i, n.id).toBeTruthy();
      expect(i.tier).toBe(n.tier);
      expect(i.rev).toBe(7);
      expect(i.drawExcluded).toBeFalsy(); // joined the draw pool with GACHA-POOL-3@2
      expect(i.maxLevel).toBe(3);
      expect(priceOf(i, "coins")).toBe(priceOf(itemById(n.peer)!, "coins")); // same category and tier = same price
      expect([upgradeCost(i, 1), upgradeCost(i, 2)]).toEqual([upgradeCost(itemById(n.peer)!, 1), upgradeCost(itemById(n.peer)!, 2)]);
    }
    for (const n of NEW) expect(DRAW_TIERS.some((tier) => drawItems("standard", tier).some((i) => i.id === n.id)), n.id).toBe(true);
  });

  it("각 단계 효과(주사위 입자·보드 장면·반응)와 설명 문구가 모두 있다", () => {
    for (const id of ["dice.cookie", "dice.pebble"]) {
      expect(DICE_FX[id], id).toBeTruthy();
      expect(DICE_FX_TEXT[id]).toEqual([DICE_FX[id].lv2, DICE_FX[id].lv3]);
      expect(lookAt(itemById(id), 3).dice!.glow, id).toBeUndefined(); // pips keep their contrast, effects only
    }
    for (const id of ["board.cafe", "board.zen_garden"]) {
      expect(BOARD_FX[id], id).toBeTruthy();
      expect(BOARD_FX_TEXT[id]).toEqual([BOARD_FX[id].lv2, BOARD_FX[id].lv3]);
      expect(SCENE_IDS, id).toContain(id);
      expect(itemById(id)!.levels).toHaveLength(3);
      expect(lookAt(itemById(id), 3).css).toContain("bd-lv3");
    }
  });

  it("컬렉션 2개가 짝으로 묶이고 시너지가 켜진다(다른 조합은 꺼진다)", () => {
    expect(COLLECTIONS.map((c) => c.id)).toEqual(expect.arrayContaining(["zen", "cafe"]));
    expect(synergyOf("dice.pebble", "board.zen_garden")?.kind).toBe("zen");
    expect(synergyOf("dice.cookie", "board.cafe")?.kind).toBe("cafe");
    expect(synergyOf("dice.cookie", "board.zen_garden")).toBeNull();
    for (const n of NEW) expect(collectionsOf(n.id).length, n.id).toBe(1);
  });

  it("주사위는 면과 눈의 대비가 충분하고 새 문양·소재를 쓴다", () => {
    for (const id of ["dice.cookie", "dice.pebble"]) {
      const d = itemById(id)!.look.dice!;
      expect(contrast(d.face, d.pip), id).toBeGreaterThan(4.5);
    }
    expect(itemById("dice.cookie")!.look.dice!.pattern).toBe("cookie");
    expect(itemById("dice.pebble")!.look.dice!.pattern).toBe("pebble");
    expect(diceMaterialSpec(itemById("dice.pebble")!.look.dice, "dice.pebble").sound).toBe("stone");
  });

  it("기존 상품의 가격·등급은 바뀌지 않았다(새 상품 4종만 늘었다)", () => {
    const added = ITEMS.filter((i) => i.rev === 7).map((i) => i.id);
    for (const n of NEW) expect(added).toContain(n.id);
    expect(itemById("dice.sakura")!.tier).toBe("legendary");
    expect(itemById("board.volcano")!.tier).toBe("mythic");
  });
});
