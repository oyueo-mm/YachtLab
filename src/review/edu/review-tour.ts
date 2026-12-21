import type { CoachStep } from "../../ui/Coach";
import { tr } from "../../i18n/tm";

/**
 * REVIEW-2 §9 게임 리뷰 인터랙티브 튜토리얼 (REV-EDU, D-295).
 *
 * 강조 대상은 리뷰 화면의 안정된 앵커 `data-review-anchor="<이름>"`(REV-UI·REV-SCENE과 합의)로 찾고,
 * 앵커가 아직 없는 화면을 위해 `data-review-tour`와 현재 클래스 이름을 뒤에 붙여 둔다.
 * 단계 수·문구는 OWNER 지시문 §9 그대로이고, 경기 유형(1인/대전)에 따라 단위와 기준만 바꾼다.
 *
 * 상태: 이 기기의 `yachtlab.review-tour.v1`에 유형별로 "done"(끝까지 봄) 또는 "skipped"(건너뜀)를 저장한다.
 * 비회원도 같다. 일반 게임 튜토리얼(play/tutorial-progress)·상점 안내(coach.v1)와 따로 관리한다.
 */
export type ReviewKind = "solo" | "match";
export type TourState = Partial<Record<ReviewKind, "done" | "skipped">>;
export type TourPlan = "full" | "difference" | null;

export const TOUR_KEY = "yachtlab.review-tour.v1";

export function readTourState(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): TourState {
  try {
    const v = JSON.parse(storage?.getItem(TOUR_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function saveTourState(kind: ReviewKind, result: "done" | "skipped", storage: Pick<Storage, "getItem" | "setItem"> | undefined = safeStorage()) {
  try {
    const before = readTourState(storage);
    // Skipping a replay (사용법) does not undo having seen the whole tour once.
    if (before[kind] === "done" && result === "skipped") return;
    storage?.setItem(TOUR_KEY, JSON.stringify({ ...before, [kind]: result }));
  } catch {
    /* private mode / quota: the tour may show again next time, nothing else breaks */
  }
}
function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/**
 * What opens automatically: the full tour on the very first review, a short note about the different
 * basis and unit the first time the other kind is opened, nothing after that. 사용법 always opens the full tour.
 */
export function autoPlan(state: TourState, kind: ReviewKind): TourPlan {
  if (state[kind]) return null;
  const other: ReviewKind = kind === "solo" ? "match" : "solo";
  return state[other] ? "difference" : "full";
}

export const anchor = (name: string, ...fallbacks: string[]) =>
  [`[data-review-anchor="${name}"]`, `[data-review-tour="${name}"]`, ...fallbacks].join(", ");

export const TARGETS = {
  summary: anchor("summary", ".review-match"),
  accuracy: anchor("accuracy", ".review-player[data-me] .review-metrics > div:first-child", ".review-metrics > div:first-child"),
  luck: anchor("luck", ".review-player[data-me] .review-metrics > div:nth-child(2)", ".review-metrics > div:nth-child(2)"),
  flow: anchor("flow", ".review-flow"),
  choices: anchor("choices", ".review-choices"),
  moments: anchor("moments", ".review-moments"),
  controls: anchor("controls", ".review-actions"),
} as const;

/** The six steps of §9 for this kind of review. Step 4·6 invite the user to try the real control. */
export function fullSteps(kind: ReviewKind): CoachStep[] {
  const solo = kind === "solo";
  return [
    {
      target: TARGETS.summary,
      title: tr("게임 리뷰란?"),
      body: tr("게임 리뷰는 내가 얼마나 좋은 선택을 했는지, 주사위 운은 어땠는지 분석해 주는 기능이에요. 점수가 낮다고 반드시 못한 경기는 아니에요."),
    },
    {
      target: TARGETS.accuracy,
      title: tr("판단 정확도"),
      body: tr("AI가 추천한 선택에 가까울수록 판단 정확도가 높아져요. 주사위 결과가 좋지 않더라도 당시 상황에서 좋은 판단을 했다면 높은 평가를 받을 수 있어요. 정답률이나 승률과는 다른 값이에요."),
    },
    {
      target: TARGETS.luck,
      title: tr("주사위 운"),
      body: solo
        ? tr("주사위 결과가 평균보다 유리했는지 불리했는지 보여줘요. 주사위 운은 판단 실력과 별개로 평가돼요. +는 평균보다 유리, −는 불리했다는 뜻이고, 단위는 기대 최종점수의 점이에요.")
        : tr("주사위 결과가 평균보다 유리했는지 불리했는지 보여줘요. 주사위 운은 판단 실력과 별개로 평가돼요. +는 평균보다 유리, −는 불리했다는 뜻이고, 단위는 승리점수율의 %p예요."),
    },
    {
      target: TARGETS.flow,
      title: tr("경기 흐름"),
      body: solo
        ? tr("경기가 진행되면서 기대 최종 점수가 어떻게 달라졌는지 보여줘요. 그래프의 지점을 선택하면 해당 장면을 볼 수 있어요.")
        : tr("경기가 진행되면서 승리점수율이 어떻게 달라졌는지 보여줘요. 그래프의 지점을 선택하면 해당 장면을 볼 수 있어요. 승리점수율은 무승부를 0.5승으로 계산해요."),
      tryIt: tr("그래프의 한 지점을 직접 눌러 보세요."),
      tried: tr("좋아요! 아래 장면이 고른 지점으로 바뀌었어요."),
    },
    {
      target: TARGETS.choices,
      title: tr("실제 선택과 AI 추천"),
      body: tr("내가 남긴 주사위나 기록한 족보를 AI의 추천과 비교해 보세요. 어떤 선택이 더 유리하게 평가됐는지 확인할 수 있어요. 요트 칸 기록을 추천받았다고 해서 요트가 완성됐다는 뜻은 아니에요. 0점으로 칸을 비우는 게 나을 때도 있어요."),
    },
    {
      target: TARGETS.moments,
      title: tr("주요 장면과 경기 복기"),
      body: tr("모든 장면을 하나씩 다시 볼 필요는 없어요. 좋았던 선택, 아쉬웠던 선택, 행운과 불운의 순간부터 살펴보세요. 장면 리뷰의 이전·다음·재생 버튼으로 앞뒤 장면도 넘겨 볼 수 있어요. 이 안내는 위의 사용법 버튼으로 언제든 다시 볼 수 있어요."),
      tryIt: tr("강조된 장면 하나를 눌러 보세요."),
      tried: tr("좋아요! 장면 리뷰가 그 장면으로 바뀌었어요."),
    },
  ];
}

/** First review of the other kind: only what differs (basis and unit), not the whole tour again. */
export function differenceSteps(kind: ReviewKind): CoachStep[] {
  return kind === "solo"
    ? [{
        target: TARGETS.summary,
        title: tr("1인 플레이 리뷰는 기준이 달라요"),
        body: tr("대전 리뷰의 승리점수율 대신 기대 최종점수로 분석해요. 판단 손실과 주사위 운도 %p가 아니라 점 단위예요. 경기 흐름 그래프도 기대 최종점수의 변화를 보여줘요. 전체 안내는 사용법 버튼으로 다시 볼 수 있어요."),
      }]
    : [{
        target: TARGETS.summary,
        title: tr("대전 리뷰는 기준이 달라요"),
        body: tr("1인 플레이의 기대 최종점수 대신 승리점수율(승리 1·무승부 0.5·패배 0)로 분석해요. 판단 손실과 주사위 운도 점이 아니라 %p 단위예요. 경기 흐름 그래프도 승리점수율의 변화를 보여줘요. 전체 안내는 사용법 버튼으로 다시 볼 수 있어요."),
      }];
}
