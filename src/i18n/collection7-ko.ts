/**
 * CELESTIAL-INFERNAL-3 (2026-12-14, catalog revision 12): Korean display text of the 천국 and 지옥 collections (two mythic boards, two mythic dice).
 * Kept in src/i18n so the hard-coded Hangul baseline (LANG-1) does not grow.
 */
export const COLLECTION7_KO = {
  family: { celestial: "천국·지옥" },
  name: { heaven: "천국", hell: "지옥", heavenWing: "천사", hellEmber: "악마" },
  /** [Lv.2, Lv.3] effect text per item id (dice-fx.ts / board-fx.ts show them in the shop and the inventory). */
  fx: {
    "dice.heaven_wing": ["하얀 깃털과 금빛이 따라와요", "착지하면 빛의 고리가 번지고 깃털이 흩날려요"],
    "dice.hell_ember": ["불씨와 재가 따라와요", "착지하면 불씨가 튀고 균열이 붉게 달아올라요"],
    "board.heaven": ["문 사이로 금빛이 새어 나오고 구름이 흘러요", "착지한 자리가 금빛으로 빛나고, 족보마다 문에서 다른 빛이 쏟아져요"],
    "board.hell": ["용암이 흐르고 바닥의 틈과 고리가 달아올라요", "착지한 자리가 달아오르고, 족보마다 고리에서 다른 불길이 솟아요"],
  } as Record<string, [string, string]>,
  collection: {
    heaven: { name: "천국", synergy: "굴러간 길에 빛의 깃털이 흩날리고, 멈춘 주사위들이 빛의 고리로 이어져요" },
    hell: { name: "지옥", synergy: "굴러간 길에 불씨가 튀고, 멈춘 주사위들이 붉은 균열로 이어져요" },
  },
  /** The two collections meet: a heaven die on the hell board and a hell die on the heaven board (presentation only). */
  cross: {
    heavenOnHell: "천사 주사위가 지옥 보드판에 멈추면 검은 돌 위에 별빛이 퍼져요",
    hellOnHeaven: "악마 주사위가 천국 보드판에 멈추면 대리석 위에 불꽃이 피어올라요",
  },
};
