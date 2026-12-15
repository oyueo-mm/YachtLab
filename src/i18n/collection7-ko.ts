/**
 * CELESTIAL-INFERNAL-3 (2026-12-14, catalog revision 12): Korean display text of the 천국 and 지옥 collections (two mythic boards, two mythic dice).
 * Kept in src/i18n so the hard-coded Hangul baseline (LANG-1) does not grow.
 */
export const COLLECTION7_KO = {
  family: { celestial: "천국·지옥" },
  name: { heaven: "천국", hell: "지옥", heavenWing: "천상의 날개", hellEmber: "심연의 업화" },
  /** [Lv.2, Lv.3] effect text per item id (dice-fx.ts / board-fx.ts show them in the shop and the inventory). */
  fx: {
    "dice.heaven_wing": ["하얀 깃털과 금빛이 따라와요", "착지하면 빛의 고리가 번지고 깃털이 흩날려요"],
    "dice.hell_ember": ["불씨와 재가 따라와요", "착지하면 불씨가 튀고 균열이 붉게 달아올라요"],
    "board.heaven": ["구름이 흐르고 폭포가 쏟아지며 비둘기가 날아요", "착지하면 빛의 파문이 구름을 가르고, 족보마다 신전이 응답해요"],
    "board.hell": ["사슬이 흔들리고 불씨가 오르며 날개 달린 그림자가 돌아요", "착지하면 균열이 번지고 봉인이 켜지며, 족보마다 성채가 응답해요"],
  } as Record<string, [string, string]>,
  collection: {
    heaven: { name: "천국", synergy: "굴러간 길에 빛의 깃털이 흩날리고, 멈춘 주사위들이 빛의 고리로 이어져요" },
    hell: { name: "지옥", synergy: "굴러간 길에 불씨가 튀고, 멈춘 주사위들이 붉은 균열로 이어져요" },
  },
  /** The two collections meet: a heaven die on the hell board and a hell die on the heaven board (presentation only). */
  cross: {
    heavenOnHell: "천국 주사위가 지옥 보드에 닿으면 금빛이 균열을 타고 흘러 균열이 아물고 봉인이 금색으로 켜져요",
    hellOnHeaven: "지옥 주사위가 천국 보드에 닿으면 대리석이 그을려 불씨 균열이 번지고 깃털이 타요",
  },
};
