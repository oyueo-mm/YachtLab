import type { CoachStep } from "./Coach";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * Short step-by-step guides for 인벤토리·강화, 퀘스트, 업적 (A4) and 출석·보상 (GUIDE-AUDIT-1). They explain and point at the real UI;
 * they never buy, upgrade, equip or move currency, give no reward for finishing, and can be skipped
 * (건너뛰기 / Esc) and replayed from the page's 사용법 button. The shop and draw guides already cover
 * buying, preview, odds and duplicates, so nothing about those is repeated here.
 * First visit is remembered per guide id on this device (Coach: `yachtlab.coach.v1`).
 */
export const INVENTORY_STEPS: CoachStep[] = live(() => ([
  { target: ".loadout-preview", title: tr("지금 장착한 모습"), body: tr("고른 주사위·보드판·닉네임이 실제 모습 그대로 보여요. 바꾸면 바로 저장돼요.") },
  { target: tr(".item-tabs[aria-label=\"상품군\"]"), title: tr("상품군별로 고르기"), body: tr("상품군 탭마다 내가 가진 상품만 모여 있어요. 상품을 누르면 장착하거나 단계별 모습을 미리 볼 수 있어요.") },
  { target: tr(".item-tabs[aria-label=\"상품군\"]"), title: tr("강화는 상세 화면에서"), body: tr("강화할 수 있는 상품은 상세 화면에서 코인으로 한 단계씩 올려요. 비용은 미리 보여 주고, 확인을 한 번 더 눌러야 진행돼요. 이미 가진 단계는 그대로예요.") },
  { target: ".loadout-save", title: tr("자동 저장"), body: tr("장착·해제는 따로 저장할 필요 없이 바로 저장돼요. 저장하지 못하면 여기에서 알려 주고 다시 시도할 수 있어요. 이모티콘·채팅은 개수와 순서도 저장돼요.") },
]));
export const QUEST_STEPS: CoachStep[] = live(() => ([
  { target: tr(".item-tabs[aria-label=\"퀘스트 종류\"]"), title: tr("일일·주간·업적"), body: tr("일일은 매일, 주간은 매주 새로 바뀌어요. 업적 탭에서는 오래 걸리는 목표를 볼 수 있어요.") },
  { target: ".quest-list", title: tr("진행도와 보상"), body: tr("퀘스트마다 진행도와 코인·보석 보상이 보여요. 빠른 대전·친구 대전·서버 AI 대전을 끝까지 마친 경기가 진행돼요. 로컬·1인 경기는 경기 수·플레이 일수 퀘스트에만 반영돼요.") },
  { target: ".quest-list", title: tr("마음에 안 드는 퀘스트"), body: tr("일일 퀘스트는 하루 한 번, 주간 퀘스트는 주에 한 번 무료로 교체할 수 있어요. 완료한 퀘스트와 받은 보상은 그대로예요.") },
]));
export const ACHIEVEMENT_STEPS: CoachStep[] = live(() => ([
  { target: tr("[role=\"tabpanel\"][aria-label=\"업적\"] .ach-summary"), title: tr("업적 목록"), body: tr("전체 달성률과 지금까지 받은 보상이 위에 보여요. 아래 카드는 누적·실력·행운·수집·숨김 도전으로 나눠 볼 수 있어요.") },
  { target: tr("[role=\"tabpanel\"][aria-label=\"업적\"] .ach-grid"), title: tr("단계와 보상"), body: tr("같은 기록을 쌓는 업적은 단계로 묶여 있어요. 카드마다 다음 단계 진행도와 코인·보석·칭호 보상이 보이고, 숨김 도전은 달성하면 이름이 공개돼요. 안내를 끝까지 본다고 보상이 따로 생기지는 않아요.") },
  { target: tr("[role=\"tabpanel\"][aria-label=\"업적\"] .ach-showcase"), title: tr("대표 업적"), body: tr("달성한 업적 카드의 별을 누르면 대표 업적으로 3개까지 고를 수 있고, 프로필에 보여요.") },
]));
export const REWARDS_STEPS: CoachStep[] = live(() => ([
  { target: ".rw-att", title: tr("출석"), body: tr("7일 한 바퀴예요. 하루 한 번 출석을 누르면 그날 보상을 받고, 결석해도 이어져요. 하루는 한국 시간 0시에 바뀌어요.") },
  { target: ".rw-act", title: tr("연속 활동"), body: tr("끝까지 마친 서버 경기나 오늘의 요트를 완료한 날이 이어져요. 주 1회는 쉬어도 이어지고, 일수별 보상은 계정당 한 번이에요.") },
  { target: ".rw-ws", title: tr("이번 주 최고 연승"), body: tr("빠른 대전에서 연승할수록 단계 보상이 쌓여요. 패배·기권하면 0으로 돌아가고 매주 월요일에 초기화돼요.") },
  { target: ".rw-inbox", title: tr("선물·교환 코드"), body: tr("받을 선물과 교환 코드는 보관함에서 받아요. 안내를 끝까지 본다고 보상이 따로 생기지는 않아요.") },
]));
