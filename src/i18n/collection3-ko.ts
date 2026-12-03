/**
 * COSMETIC-COLLECTION-2 (catalog revision 9): Korean display text of the 수묵화 items. Kept here (src/i18n) so the
 * hard-coded Hangul baseline (LANG-1) does not grow; the catalog, effect and collection tables import it.
 */
export const COLLECTION3_KO = {
  family: { ink: "수묵" },
  name: { hanji: "먹물 한지", landscape: "수묵 산수" },
  /** [Lv.2, Lv.3] effect text per item id (shop, catalog, server). */
  fx: {
    "dice.ink_hanji": ["먹이 번지며 따라와요", "착지하면 먹이 번지고 안개가 한 줄기 지나가요"],
    "board.ink_landscape": ["안개 띠가 산자락을 천천히 지나가요", "두루미가 날아가고, 부딪힌 자리에 먹이 번져요"],
  } as Record<string, [string, string]>,
  collection: {
    ink: { name: "수묵화", synergy: "굴러간 길에 붓 자국이 남고, 멈춘 주사위 사이로 먹선이 번지며 이어져요" },
  },
};
