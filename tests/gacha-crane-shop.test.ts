import { describe, expect, it } from "vitest";
import { classicDraw, craneResult, craneResults } from "../src/shell/draw/crane/crane-flow";
import type { DrawReceipt } from "../src/economy/live/draw";

const receipt = (over: Partial<DrawReceipt> = {}): DrawReceipt => ({ requestId: "r1", at: 1, pool: "standard", dice: [2, 2, 4, 1, 6], hand: "pair", itemId: "dice.mint", cost: 250, duplicateCoins: 0, ...over });

describe("claw machine presentation of server receipts", () => {
  it("takes new / duplicate / refund from the receipt, not from the rarity table", () => {
    const fresh = craneResult(receipt())!; expect(fresh.dup).toBe(false); expect(fresh.refund).toBe(0);
    const dup = craneResult(receipt({ duplicateCoins: 37 }))!; expect(dup.dup).toBe(true); expect(dup.refund).toBe(37);
  });
  it("a closed capsule's colour depends only on its place, never on the hand / rarity inside", () => {
    const hands = ["none", "pair", "triple", "full", "yacht"] as const;
    const colours = (hand: (typeof hands)[number]) => craneResults(Array.from({ length: 10 }, (_, i) => receipt({ requestId: "r" + i, hand })))!.map((r) => r.colorIndex).join();
    expect(new Set(hands.map(colours)).size).toBe(1);
  });
  it("items the machine cannot show (not a die or a board, or unknown) make it step aside for the earlier reveal", () => {
    expect(craneResult(receipt({ itemId: "bubble.mint" }))).toBeNull();
    expect(craneResult(receipt({ itemId: "no.such.item" }))).toBeNull();
    expect(craneResults([receipt(), receipt({ itemId: "bubble.mint" })])).toBeNull();
    expect(craneResults([])).toBeNull();
  });
  it("the emergency switch: ?draw=classic or the stored flag", () => {
    expect(classicDraw("", { getItem: () => null })).toBe(false);
    expect(classicDraw("?draw=classic", { getItem: () => null })).toBe(true);
    expect(classicDraw("", { getItem: (k) => (k === "yachtlab.draw.classic" ? "1" : null) })).toBe(true);
  });
});
