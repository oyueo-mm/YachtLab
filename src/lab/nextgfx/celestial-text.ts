/** Texts of the heaven / hell prototypes in the next-generation board lab (CELESTIAL-INFERNAL-1; admin lab only). */
export const CELESTIAL_TEXT: Record<string, { name: string; note: string }> = {
  "board.heaven": { name: "천국 (시제품)", note: "구름바다 위 대리석 신전과 떠 있는 섬, 폭포, 황금빛 햇살. Lv.2는 구름·폭포·비둘기·깃털이 움직이고, Lv.3은 착지에 빛의 파문이 구름을 가르고 멈춘 주사위에 후광이 켜져요" },
  "board.hell": { name: "지옥 (시제품)", note: "흑요석 요새와 심연, 거대한 사슬, 바닥에 새긴 고대 봉인. Lv.2는 사슬·불씨·날개 달린 그림자가 움직이고, Lv.3은 착지에서 균열이 가지를 치며 번지고 봉인의 룬이 차례로 켜져요" },
};
export const CELESTIAL_VARIANT_TEXT: Record<string, { name: string; note: string }[]> = {
  "board.heaven": [
    { name: "A 정오의 대리석 신전", note: "높은 해, 푸른 하늘, 기둥 여섯 개의 신전. 풀하우스는 신전 문이 열려 비둘기가 날아올라요" },
    { name: "B 황혼의 공중 정원", note: "낮은 해와 장밋빛 구름, 빛의 문과 후광 고리. 같은 섬과 구름바다에 저녁빛을 입힌 안" },
  ],
  "board.hell": [
    { name: "A 흑요석 요새", note: "검은 일식 아래 고딕 첨탑 요새, 하늘을 가로지르는 사슬, 날개 달린 그림자" },
    { name: "B 봉인의 심연", note: "하늘에 걸린 거대한 봉인(룬 고리가 서로 반대로 돌아요)과 사슬. 바닥 봉인이 켜지면 하늘의 고리도 차례로 켜져요" },
  ],
};
/** The dice collection the dice on the table are imagined to belong to (no dice catalogue entry exists yet): the synergy and the cross synergy. */
export const AFFINITY_LABEL = ["주사위 조합 없음", "천국 주사위", "지옥 주사위"] as const;
export const AFFINITY_NOTE: Record<string, string[]> = {
  "board.heaven": ["", "같은 테마 시너지: 빛의 파문과 후광이 더 커져요", "교차 시너지: 지옥 주사위가 닿은 대리석에 불씨 균열이 번지고 빛이 붉게 물들어요"],
  "board.hell": ["", "교차 시너지: 천국 주사위의 금빛이 균열을 타고 흐르고 봉인이 금색으로 켜져요", "같은 테마 시너지: 균열이 더 사납게 달아올라요"],
};
