/**
 * COSMETIC-COLLECTION-2 (2026-12-03): Korean display text of the 고요한 정원 / 디저트 카페 items. Kept here (src/i18n)
 * so the hard-coded Hangul baseline (LANG-1) does not grow; the catalog, effect and collection tables import it.
 */
export const COLLECTION2_KO = {
  family: { dessert: "디저트", garden: "정원" },
  name: { cookie: "스프링클 쿠키", pebble: "조약돌 석재", cafe: "카페 식탁보", zen: "가산수 정원" },
  /** [Lv.2, Lv.3] effect text per item id (shop, catalog, server). */
  fx: {
    "dice.cookie": ["설탕 가루와 스프링클이 흩날리며 따라와요", "착지하면 스프링클이 튀고 따뜻한 김이 올라요"],
    "dice.pebble": ["조약돌 가루가 또르르 굴러 따라와요", "착지하면 잔물결이 번지고 작은 돌 알갱이가 튀어요"],
    "board.cafe": ["식탁보 위로 설탕 가루가 내리고 커피 김이 피어올라요", "부딪힌 자리에 설탕이 튀고 가까운 마카롱이 달각거려요"],
    "board.zen_garden": ["나뭇잎 사이 햇빛이 모래 위를 천천히 지나고 꽃잎이 내려앉아요", "부딪힌 자리에 모래결이 눌려 물결치고 가까운 꽃잎이 밀려나요"],
  } as Record<string, [string, string]>,
  collection: {
    zen: { name: "고요한 정원", synergy: "굴러간 길에 갈퀴 자국이 그려지고, 멈춘 주사위 사이로 모래 물결이 이어져요" },
    cafe: { name: "디저트 카페", synergy: "굴러간 자리에 스프링클이 떨어지고, 멈춘 주사위 사이로 설탕 가루 줄이 이어져요" },
  },
};
