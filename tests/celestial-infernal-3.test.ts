import { describe, expect, it } from "vitest";
import { CATALOG_REV, ITEMS, isOnSale, itemById, lookAt, priceOf, sellableOn, upgradeCost } from "../src/economy/live/catalog";
import { COLLECTIONS, collectionsOf, crossSynergyOf, synergyOf } from "../src/economy/live/collections";
import { DRAW_COST, DRAW_TIERS, drawItems, drawOdds } from "../src/economy/live/draw";
import { DICE_FX } from "../src/dice3d/dice-fx";
import { BOARD_FX } from "../src/board-fx";
import { BOARD_FX_TEXT, DICE_FX_TEXT } from "../src/fx-texts";
import { affinity, affinityOfDice, onAffinity } from "../src/play/board-affinity";
import { hasCelestialOverlay } from "../src/play/celestial-overlay";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";

/**
 * CELESTIAL-INFERNAL-3 (OWNER 2026-12-14, D-1424…): 천국·지옥 become products. Four items only (board A direction of the second pass × 2, dice "천상의 날개" and
 * "심연의 업화"), all mythic, two independent collections with a cross synergy, always on sale. Economy policy, hand odds, tier odds, the 250 price, refunds, ownership,
 * levels and past draw records are untouched; only the mythic tier holds four more items.
 */
const NEW = ["dice.heaven_wing", "dice.hell_ember", "board.heaven", "board.hell"];

describe("the four products", () => {
  it("are mythic, three levels, always on sale (no season, no discontinuation), introduced by catalog revision 12", () => {
    expect(CATALOG_REV).toBe(12);
    for (const id of NEW) {
      const i = itemById(id)!;
      expect(i, id).not.toBeNull();
      expect(i.tier, id).toBe("mythic");
      expect(i.maxLevel, id).toBe(3);
      expect(i.rev, id).toBe(12);
      expect(i.season, id).toBeUndefined();
      expect(i.discontinued, id).toBeUndefined();
      expect(i.retired, id).toBeFalsy();
      expect(i.drawExcluded, id).toBeUndefined();
      expect(isOnSale(i), id).toBe(true);
      // an older Worker (revision < 12) does not sell them yet: Pages first, no purchase is accepted that the Worker does not know
      expect(sellableOn(i, 11), id).toBe(false);
      expect(sellableOn(i, 12), id).toBe(true);
    }
    expect(ITEMS.filter((i) => i.rev === 12).map((i) => i.id).sort()).toEqual([...NEW].sort());
  });
  it("cost the same as the other mythic dice and boards (price, upgrades): no new price list", () => {
    const refDice = itemById("dice.lava")!, refBoard = itemById("board.space")!;
    expect([refDice.tier, refBoard.tier]).toEqual(["mythic", "mythic"]);
    for (const id of ["dice.heaven_wing", "dice.hell_ember"]) {
      const i = itemById(id)!;
      expect(priceOf(i, "coins"), id).toBe(priceOf(refDice, "coins"));
      expect(priceOf(i, "gems"), id).toBe(priceOf(refDice, "gems"));
      expect([upgradeCost(i, 1), upgradeCost(i, 2)], id).toEqual([upgradeCost(refDice, 1), upgradeCost(refDice, 2)]);
    }
    for (const id of ["board.heaven", "board.hell"]) {
      const i = itemById(id)!;
      expect(priceOf(i, "coins"), id).toBe(priceOf(refBoard, "coins"));
      expect(priceOf(i, "gems"), id).toBe(priceOf(refBoard, "gems"));
      expect([upgradeCost(i, 1), upgradeCost(i, 2)], id).toEqual([upgradeCost(refBoard, 1), upgradeCost(refBoard, 2)]);
    }
  });
  it("the dice carry the existing looks (marble wings, abyssal embers); the sparkle and the pulse come with the levels", () => {
    const w = itemById("dice.heaven_wing")!, h = itemById("dice.hell_ember")!;
    expect(w.name).toBe("천사"); // renamed from "천상의 날개" (OWNER 12-15, CELESTIAL-INFERNAL-4); ids, prices and odds unchanged
    expect(h.name).toBe("악마"); // renamed from "심연의 업화"
    expect(lookAt(w, 1).dice).toMatchObject({ face: "#f3eee0", pattern: "celestial", accent: "#c9a23c", finish: "gloss" });
    expect(lookAt(h, 1).dice).toMatchObject({ face: "#0d0912", pattern: "infernal", accent: "#ff6a2a", finish: "gloss" });
    expect(lookAt(w, 1).dice?.glow).toBeUndefined();
    expect(lookAt(w, 3).dice).toMatchObject({ glow: "#ffe9a0", anim: "shimmer" });
    expect(lookAt(h, 3).dice).toMatchObject({ glow: "#ff5a2a", anim: "pulse" });
  });
  it("the lab-only looks (성광, 흑요석 봉인) are not products", () => {
    for (const id of ["dice.heaven_radiance", "dice.hell_obsidian", "dice.heaven-b", "dice.hell-a", "board.heaven.v1", "board.hell.v1", "board.heaven2", "board.hell2"]) expect(itemById(id), id).toBeNull();
  });
  it("every item has its effect profile and the level texts of the shop", () => {
    for (const id of ["dice.heaven_wing", "dice.hell_ember"]) {
      expect(DICE_FX[id], id).toBeTruthy();
      expect(DICE_FX_TEXT[id], id).toEqual([DICE_FX[id].lv2, DICE_FX[id].lv3]);
    }
    for (const id of ["board.heaven", "board.hell"]) {
      expect(BOARD_FX[id], id).toBeTruthy();
      expect(BOARD_FX_TEXT[id], id).toEqual([BOARD_FX[id].lv2, BOARD_FX[id].lv3]);
      expect(NEXT_BOARD_SCENES, id).toContain(id);
      expect(NEXT_BOARD_ROLLOUT.has(id), id).toBe(true);
      expect(hasCelestialOverlay(id), id).toBe(true);
    }
    expect(hasCelestialOverlay("board.marble")).toBe(false);
  });
});

describe("two independent collections and the cross synergy", () => {
  it("heaven = 천사 + 천국, hell = 악마 + 지옥; the items belong to no other collection", () => {
    const heaven = COLLECTIONS.find((c) => c.id === "heaven")!, hell = COLLECTIONS.find((c) => c.id === "hell")!;
    expect([heaven.dice, heaven.boards]).toEqual([["dice.heaven_wing"], ["board.heaven"]]);
    expect([hell.dice, hell.boards]).toEqual([["dice.hell_ember"], ["board.hell"]]);
    for (const id of NEW) expect(collectionsOf(id).length, id).toBe(1);
    expect(synergyOf("dice.heaven_wing", "board.heaven")?.kind).toBe("heaven");
    expect(synergyOf("dice.hell_ember", "board.hell")?.kind).toBe("hell");
    // crossed pairs are not a collection synergy
    expect(synergyOf("dice.heaven_wing", "board.hell")).toBeNull();
    expect(synergyOf("dice.hell_ember", "board.heaven")).toBeNull();
  });
  it("a heaven die on the hell board and a hell die on the heaven board react to each other; nothing else does", () => {
    expect(crossSynergyOf("dice.heaven_wing", "board.hell")).toMatchObject({ board: "hell", dice: "heaven" });
    expect(crossSynergyOf("dice.hell_ember", "board.heaven")).toMatchObject({ board: "heaven", dice: "hell" });
    expect(crossSynergyOf("dice.heaven_wing", "board.heaven")).toBeNull();
    expect(crossSynergyOf("dice.hell_ember", "board.hell")).toBeNull();
    expect(crossSynergyOf("dice.lava", "board.heaven")).toBeNull();
    expect(crossSynergyOf("dice.heaven_wing", "board.marble")).toBeNull();
    expect(crossSynergyOf(undefined, "board.hell")).toBeNull();
  });
  it("the dice tell the boards which collection is on the table (presentation only)", () => {
    expect([affinityOfDice("dice.heaven_wing"), affinityOfDice("dice.hell_ember"), affinityOfDice("dice.lava"), affinityOfDice(undefined)]).toEqual([1, 2, 0, 0]);
    let n = 0;
    const off = onAffinity(() => n++);
    affinity.set(1); affinity.set(1); affinity.set(0);
    off();
    expect(n).toBe(2); // an unchanged value redraws nothing
  });
});

describe("the draw: only the mythic pool grows", () => {
  it("the four items join the standard pool, in the mythic tier only; the price and the hand odds are unchanged", () => {
    const mythic = drawItems("standard", "mythic").map((i) => i.id);
    for (const id of NEW) expect(mythic).toContain(id);
    for (const t of DRAW_TIERS.filter((x) => x !== "mythic")) for (const id of NEW) expect(drawItems("standard", t).map((i) => i.id)).not.toContain(id);
    expect(mythic.length).toBe(9);
    expect(DRAW_COST).toBe(250);
    const now = drawOdds("standard"), before = drawOdds("standard", undefined, { pool6: true });
    expect(now.tiers.map((t) => [t.tier, t.combos])).toEqual(before.tiers.map((t) => [t.tier, t.combos])); // the number of hands per tier: unchanged
    expect(now.version).not.toBe(before.version);
  });
  it("every item that could be drawn before can still be drawn, with the same tier (past draw records stay valid)", () => {
    const before = new Set(DRAW_TIERS.flatMap((t) => drawItems("standard", t, { pool6: true }).map((i) => `${t}:${i.id}`)));
    const now = new Set(DRAW_TIERS.flatMap((t) => drawItems("standard", t).map((i) => `${t}:${i.id}`)));
    for (const k of before) expect(now.has(k), k).toBe(true);
    expect(now.size - before.size).toBe(4);
  });
});
