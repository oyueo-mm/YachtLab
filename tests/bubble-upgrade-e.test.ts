import { describe, expect, it } from "vitest";
import { CATALOG_REV, itemById, lookAt, priceOf, upgradeCost, upgradeSupportedOn } from "../src/economy/live/catalog";
import { UPGRADE_COINS } from "../src/economy/live/config";

/** ECONOMY-2 BAL option E (OWNER adoption 2026-11-29): four bubbles gain Lv.2 / Lv.3 at the existing tier costs. */
describe("말풍선 강화 지원 확대 (BAL E안)", () => {
  const ids = ["bubble.gold", "bubble.cloud", "bubble.dots", "bubble.christmas"];
  // bubbles are priced at 70 % of the tier list (M3i-W30@4 tier list R / GEM-15; option E changed no price)
  const prices: Record<string, (number | null)[]> = { "bubble.gold": [1260, 84], "bubble.cloud": [490, 31], "bubble.dots": [null, 31], "bubble.christmas": [490, 31] };

  it("네 말풍선은 3단계까지 강화되고, 비용은 기존 강화 비용 규칙 그대로다", () => {
    for (const id of ids) {
      const item = itemById(id)!;
      expect(item.maxLevel).toBe(3);
      expect(item.levels).toEqual(["기본 말풍선", "테마 장식", "테마 등장·움직임"]);
      // the tier's UPGRADE_COINS at the bubble category rate, exactly like the bubbles that were already upgradable
      const tier = item.tier as keyof typeof UPGRADE_COINS;
      expect([upgradeCost(item, 1), upgradeCost(item, 2)]).toEqual(UPGRADE_COINS[tier].map((c) => Math.floor((c * 70) / 100 / 5) * 5));
      if (tier === "epic") expect([upgradeCost(item, 1), upgradeCost(item, 2)]).toEqual([upgradeCost(itemById("bubble.frost")!, 1), upgradeCost(itemById("bubble.frost")!, 2)]);
      const css = item.look.css!;
      expect(lookAt(item, 2).css).toBe(css + " bubble-lv2");
      expect(lookAt(item, 3).css).toBe(css + " bubble-lv3");
    }
  });

  it("가격·등급·획득 방식은 바뀌지 않는다", () => {
    expect(ids.map((id) => itemById(id)!.tier)).toEqual(["epic", "rare", "rare", "rare"]);
    expect(itemById("bubble.dots")!.acquisition).toBe("gems");
    for (const id of ids) {
      const item = itemById(id)!;
      expect([priceOf(item, "coins"), priceOf(item, "gems")]).toEqual(prices[id]);
    }
  });

  it("카탈로그 4판을 파는 서버에서만 강화를 보여 준다(이전 서버에서는 Lv.1 그대로)", () => {
    expect(CATALOG_REV).toBeGreaterThanOrEqual(4);
    for (const id of ids) {
      const item = itemById(id)!;
      expect(upgradeSupportedOn(item, 3)).toBe(false);
      expect(upgradeSupportedOn(item, 4)).toBe(true);
    }
    // the bubbles that were already upgradable are unaffected
    expect(upgradeSupportedOn(itemById("bubble.frost")!, 3)).toBe(true);
  });
});
