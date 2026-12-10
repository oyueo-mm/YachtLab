/** Texts of the next-generation board lab (admin lab only; the game code in src/play/nextgfx carries none). */
export const QUALITY_LABEL = { low: "낮음", mid: "보통", high: "높음" } as const;
export const BOARD_TEXT: Record<string, { name: string; note: string }> = {
  "board.deep_sea": { name: "심해", note: "수면 굴절·분산, 파문이 모이는 곳의 빛무늬, 해류를 타는 플랑크톤" },
  "board.zen_garden": { name: "가산수 정원", note: "모래 높이장: 주사위가 파낸 구덩이·밀려난 둑이 흘러내리고, 갈퀴 무늬가 서서히 되살아나요" },
  "board.sakura": { name: "벚꽃길", note: "바람장 위를 구르며 떨어지는 꽃잎: 뒤집히는 낙하, 소용돌이에 따른 회전, 바닥의 그림자, 바람에 다시 떠오르는 꽃잎" },
  "board.meadow": { name: "초원", note: "풀잎 하나하나를 GPU 인스턴싱으로 그려요: 바람 물결, 주사위 아래에서 눕는 풀, 집어 올리면 되튀며 일어나요" },
  "board.ink_landscape": { name: "수묵 산수", note: "젖은 종이 위로 번지는 먹: 섬유 방향에 따라 가장자리가 갈라지고, 마르면 멈추고, 천천히 옅어져요" },
  "board.ice": { name: "얼음", note: "푸른 얼음 속 두 겹의 균열, 가장자리에서 자랐다 줄어드는 서리. 세게 부딪히면 금이 가 서서히 아물고, 착지한 자리에 서리 꽃이 피어요" },
  "board.desert": { name: "사막", note: "낮은 해에 길게 눕는 모래 언덕, 바람에 흐르는 모래결. 주사위가 파낸 구덩이는 모래가 흘러내리고 바람결이 되살아나요" },
  "board.volcano": { name: "화산", note: "흑요석 판 사이로 흐르는 용암과 아래쪽 용암 강. 부딪힌 곳이 달아오르고, 세게 떨어지면 지각이 깨져 용암 웅덩이가 열려요" },
  "board.ocean": { name: "바다", note: "얕은 물 밑 모래와 빛 그물(코스틱), 수면에 굴절되는 바닥. 떨어진 자리에 물보라와 물결이 퍼지고 빛 무늬가 휘어요" },
  "board.forest": { name: "숲", note: "이끼 낀 숲 바닥에 나뭇잎 사이 햇살이 일렁이고 반딧불이가 날아요. 착지한 자리에 새싹이 돋고 빛이 고이며 반딧불이가 흩어졌다 돌아와요" },
  "board.flower_field": { name: "꽃밭", note: "세 겹의 꽃송이가 바람에 눕고, 부딪힌 주변이 흔들려요. 멈춘 자리에서 꽃봉오리가 활짝 피어요" },
  "board.space": { name: "우주", note: "성운과 세 겹의 별(시차), 실제로 도는 행성과 궤도. 부딪힌 자리가 중력원이 되어 별빛이 휘어요" },
  "board.neon": { name: "네온", note: "분홍·청록 회로 격자 위를 신호가 달려요. 부딪힌 접점이 켜지고 빛이 선을 따라 번져요" },
  "board.aurora": { name: "오로라", note: "유체처럼 흐르는 빛 커튼과 얼음 위 반사. 착지한 자리에서 무지갯빛 고리가 퍼지고 커튼이 끌려가요" },
  "board.storm": { name: "폭풍", note: "젖은 돌바닥의 빗방울 물결, 구름 그림자, 먼 번개. 충돌에 전하가 모였다 번개로 갈라져요" },
  "board.gold_table": { name: "황금", note: "결 따라 빛이 흐르는 황금과 새긴 문양. 눌린 자리는 되튀는 물결이 되고 족보에 문양이 열려요" },
  "board.marble": { name: "대리석", note: "반투명한 돌의 깊이와 윤, 금빛 결. 부딪힌 자리에서 빛이 가까운 결을 따라서만 번져요" },
  "board.cafe": { name: "디저트 카페 식탁보", note: "짜임이 보이는 분홍 깅엄과 창가 빛. 착지하면 천이 눌려 주름이 퍼지고 멈춘 자리에 슈가파우더가 남아요" },
  "board.arcade_screen": { name: "아케이드", note: "CRT 스캔라인과 잔광, 행진하는 인베이더. 부딪힌 자리가 픽셀 블록으로 터져요" },
  "board.sea_chart": { name: "해도", note: "양피지 위 먹으로 번졌다 마르는 파도 표식, 항로를 가는 배, 나침반. 부딪히면 먹물 고리가 퍼져요" },
};
