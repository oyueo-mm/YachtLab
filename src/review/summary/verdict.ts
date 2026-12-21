import { categories } from "../../engine";
import type { ReviewMatch } from "../model";
import type { ReviewReport } from "../report";
import { tr } from "../../i18n/tm";

/**
 * REV-UI (REVIEW-2 §3): one deterministic sentence about a seat's match. Rules and thresholds are the REV-MATH
 * contract (docs/review/REVIEW2-METRICS.md §4): the first matching rule wins and it only reads accuracy A, own dice
 * luck L and decision loss D from the report — never the score, so score and skill are not treated as the same.
 * Sentences describe; they do not claim that luck or a choice caused the result, and never blame the player.
 */
export type Verdict = { text: string; rule: number; estimated?: boolean };

export const verdictThresholds = {
  /** A ≥ this: "대부분 좋은 판단". */
  accuracy: 95,
  /** |L| ≥ this: a big luck swing (1인 points, 대전 %p). */
  luck: { solo: 20, duel: 15 },
  /** D ≥ this: decision loss worth pointing at. */
  loss: 10,
  /** Fewer assessed decisions than this: no verdict. */
  minAssessed: 6,
} as const;

/** Both cards were not filled: resign, disconnect or timeouts ended the match early. */
export const endedEarly = (match: ReviewMatch) =>
  match.steps.filter(({ action }) => action.type === "score").length < (match.solo ? 1 : 2) * categories.length;

export function verdict(match: ReviewMatch, report: ReviewReport, seat: number): Verdict {
  const totals = report.players[seat]?.totals;
  if (!totals || totals.accuracy === null || totals.assessedActions < verdictThresholds.minAssessed)
    return { text: tr("평가할 수 있는 장면이 적어요."), rule: 1 };
  if (endedEarly(match)) return { text: tr("경기가 중간에 끝나 마지막 장면까지의 판단과 운만 분석했어요."), rule: 2 };
  const A = totals.accuracy, L = totals.luck ?? 0, D = totals.loss ?? 0;
  const T = match.solo ? verdictThresholds.luck.solo : verdictThresholds.luck.duel;
  const estimated = !match.solo && totals.estimatedActions + totals.estimatedRolls > 0;
  const pick = (rule: number, text: string): Verdict => ({ text, rule, estimated });
  if (A >= verdictThresholds.accuracy && L <= -T) return pick(3, tr("대부분 좋은 판단을 했지만 주사위 운이 불리했던 경기였어요."));
  if (A >= verdictThresholds.accuracy && L >= T) return pick(4, tr("좋은 판단에 행운까지 함께한 경기였어요."));
  if (A >= verdictThresholds.accuracy) return pick(5, tr("대부분 추천에 가까운 판단을 한 경기였어요."));
  if (L >= T && D >= verdictThresholds.loss) return pick(6, tr("좋은 주사위 결과를 더 효과적으로 활용할 수 있었어요."));
  if (L <= -T) return pick(7, tr("주사위 운이 따르지 않은 경기였어요. 아쉬웠던 선택도 함께 살펴보세요."));
  return pick(8, tr("아쉬웠던 선택을 다시 살펴보면 다음 경기에서 도움이 될 거예요."));
}
