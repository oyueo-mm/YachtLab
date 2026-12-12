/**
 * ART-NEXT-GENERATION-1 §5 (catalog revision 11): Korean display text of the 바다 collection (split from 심해). Kept in src/i18n
 * so the hard-coded Hangul baseline (LANG-1) does not grow.
 */
export const COLLECTION5_KO = {
  family: { sea: "바다" },
  name: { seaPearl: "진주 조개" },
  /** [Lv.2, Lv.3] effect text per item id. */
  fx: {
    "dice.sea_pearl": ["물방울과 푸른 반짝임이 따라와요", "착지하면 물살이 일고 포말이 번져요"],
  } as Record<string, [string, string]>,
  collection: {
    sea: { name: "바다", synergy: "굴러간 길에 맑은 물결이 일고, 멈춘 주사위 사이로 포말이 흘러요" },
  },
};
