/** Texts of the heaven / hell boards in the next-generation board lab: the product boards (CELESTIAL-INFERNAL-3) and the first-pass ".v1" drafts (CELESTIAL-INFERNAL-1; lab only). */
export const CELESTIAL_TEXT: Record<string, { name: string; note: string }> = {
  "board.heaven.v1": { name: "천국 1차 (시제품)", note: "구름바다 위 대리석 신전과 떠 있는 섬, 폭포, 황금빛 햇살. Lv.2는 구름·폭포·비둘기·깃털이 움직이고, Lv.3은 착지에 빛의 파문이 구름을 가르고 멈춘 주사위에 후광이 켜져요" },
  "board.hell.v1": { name: "지옥 1차 (시제품)", note: "흑요석 요새와 심연, 거대한 사슬, 바닥에 새긴 고대 봉인. Lv.2는 사슬·불씨·날개 달린 그림자가 움직이고, Lv.3은 착지에서 균열이 가지를 치며 번지고 봉인의 룬이 차례로 켜져요" },
  "board.heaven": { name: "천국", note: "정식 상품(2차 A안, 신화). 1차를 다시 그린 안. 기둥·삼각 박공·계단·난간을 갖춘 신전, 지층이 보이는 바위섬과 정원·폭포, 몽글몽글한 적운이 한 장의 그림으로 이어지고 대리석 바닥에 세계가 비쳐요. Lv.2는 구름·폭포·새가 움직이고, Lv.3은 족보마다 신전이 응답해요" },
  "board.hell": { name: "지옥", note: "정식 상품(2차 A안, 신화). 1차를 다시 그린 안. 석조 외벽과 첨창·장미창·공중 버팀벽을 가진 고딕 성채, 무너진 탑 아래 심연과 붉은 안개, 무게 있는 사슬, 흑요석 파편 바닥과 균열이 한 공간으로 이어져요. Lv.2는 사슬·불씨·그림자가 움직이고, Lv.3은 족보마다 성채가 응답해요" },
};
export const CELESTIAL_VARIANT_TEXT: Record<string, { name: string; note: string }[]> = {
  "board.heaven.v1": [
    { name: "A 정오의 대리석 신전", note: "높은 해, 푸른 하늘, 기둥 여섯 개의 신전. 풀하우스는 신전 문이 열려 비둘기가 날아올라요" },
    { name: "B 황혼의 공중 정원", note: "낮은 해와 장밋빛 구름, 빛의 문과 후광 고리. 같은 섬과 구름바다에 저녁빛을 입힌 안" },
  ],
  "board.hell.v1": [
    { name: "A 흑요석 요새", note: "검은 일식 아래 고딕 첨탑 요새, 하늘을 가로지르는 사슬, 날개 달린 그림자" },
    { name: "B 봉인의 심연", note: "하늘에 걸린 거대한 봉인(룬 고리가 서로 반대로 돌아요)과 사슬. 바닥 봉인이 켜지면 하늘의 고리도 차례로 켜져요" },
  ],
  "board.heaven": [
    { name: "A 정오의 대리석 신전", note: "높은 해와 푸른 하늘, 기둥 여섯 개의 신전과 바위섬 정원. 풀하우스는 문이 열리고 비둘기가 날아올라요" },
    { name: "B 황혼의 원형 신전", note: "낮은 해와 장밋빛 구름 속 둥근 지붕의 원형 신전. 같은 섬과 구름바다에 저녁빛을 입힌 안" },
  ],
  "board.hell": [
    { name: "A 흑요석 성채", note: "검은 일식 아래 고딕 성채와 무너진 탑, 붉은 안개가 피는 심연" },
    { name: "B 봉인의 심연", note: "하늘에 새겨진 거대한 봉인 아래 성채와 사슬. 바닥 봉인이 켜지면 하늘의 봉인도 응답해요" },
  ],
};
/** The dice collection the dice on the table are imagined to belong to (no dice catalogue entry exists yet): the synergy and the cross synergy. */
export const AFFINITY_LABEL = ["주사위 조합 없음", "천사 주사위", "악마 주사위"] as const;
export const AFFINITY_NOTE: Record<string, string[]> = {
  "board.heaven": ["", "같은 테마 시너지: 빛의 파문과 후광이 더 커져요", "교차 시너지: 악마 주사위가 닿은 대리석이 그을려 불씨 균열이 번지고 깃털이 타요"],
  "board.hell": ["", "교차 시너지: 천사 주사위의 금빛에 균열이 아물고 봉인이 금색으로 켜져요", "같은 테마 시너지: 균열이 더 사납게 달아올라요"],
  "board.heaven.v1": ["", "같은 테마 시너지: 빛의 파문과 후광이 더 커져요", "교차 시너지: 악마 주사위가 닿은 대리석에 불씨 균열이 번지고 빛이 붉게 물들어요"],
  "board.hell.v1": ["", "교차 시너지: 천사 주사위의 금빛이 균열을 타고 흐르고 봉인이 금색으로 켜져요", "같은 테마 시너지: 균열이 더 사납게 달아올라요"],
};
