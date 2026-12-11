/**
 * COSMETIC-COLLECTION-4 (catalog revision 10): Korean display text of the 황금·네온 collection items. Kept here (src/i18n) so the
 * hard-coded Hangul baseline (LANG-1) does not grow; the catalog, effect and collection tables import it.
 */
export const COLLECTION4_KO = {
  family: { gold: "황금", neon: "네온", metal: "금속" },
  name: { goldRuby: "황금 루비", neonCyan: "네온 사이언", goldVault: "황금 보물창고", neonGrid: "네온 시티", silverPlate: "실버 플레이트", bronzePlate: "브론즈 플레이트" },
  /** [Lv.2, Lv.3] effect text per item id (shop, catalog, server). */
  fx: {
    "dice.gold_ruby": ["금가루와 붉은 보석 빛이 따라와요", "착지하면 금화가 튀고 루비빛 고리가 퍼져요"],
    "dice.neon_cyan": ["청록 네온 궤적과 잔상 불꽃", "충돌하면 전기가 튀고 착지하면 사이언 격자 파동이 퍼져요"],
    "board.gold_vault": ["램프 빛이 금화 더미 위를 지나가고 금화가 차례로 반짝여요", "부딪힌 자리의 금화가 튀어 올랐다 떨어지고, 족보를 만들면 금화가 쏟아져요"],
    "board.silver_plate": ["차가운 빛 띠가 거울 같은 금속 위를 빠르게 미끄러지고 마름모 무늬가 번뜩여요", "부딪힌 자리에서 얇은 거울 고리가 겹겹이 퍼지고 금속이 눌렸다 올라와요"],
    "board.bronze_plate": ["따뜻한 빛이 망치 자국 위를 천천히 지나가고 자국마다 반짝여요", "부딪힌 자리가 묵직하게 패이고 주황 불똥이 튀어요"],
    "board.neon_grid": ["도로 위로 불빛이 달리고 간판이 깜빡이며 스캔선이 지나가요", "부딪힌 자리에서 빛이 길을 따라 번져 블록을 켜고, 족보는 도시 전체를 밝혀요"],
  } as Record<string, [string, string]>,
  collection: {
    gold: { name: "황금", synergy: "주사위가 굴러간 길에 금가루가 반짝이고, 멈춘 주사위들이 금사슬로 이어지며 금화 파편이 튀어요" },
    silver: { name: "실버", synergy: "굴러간 길이 거울처럼 번뜩이고, 멈춘 주사위들이 은빛 철사로 이어지며 차가운 빛이 스쳐요" },
    bronze: { name: "브론즈", synergy: "굴러간 길에 구리빛 자국과 녹청이 번지고, 멈춘 주사위들이 리벳 띠로 이어지며 불똥이 튀어요" },
    neon: { name: "네온", synergy: "굴러간 길이 네온관처럼 켜지고, 멈춘 주사위들이 분홍·청록 네온선으로 이어지며 불꽃이 튀어요" },
  },
};
