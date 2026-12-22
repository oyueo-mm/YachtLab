import { names, score, total, type Category } from "../engine";
import type { Assessment, Position, ReviewMatch, Value } from "./model";
import { grades } from "./quality";
import type { ReviewedAction, ReviewedRoll, ReviewReport } from "./report";
import { aiSeatName, legacyServerAiName } from "../ai-display";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * Pure view model for the A5 review screen. Everything here is read from the C2 report
 * (`yachtlab-review-a5-v1`), the engine's per-action assessments or the public positions of the
 * replay. Nothing is re-estimated: missing values stay `null`/absent.
 */

export type Grade = keyof typeof grades;
export type Filter = "all" | "good" | "mistake" | "lucky" | "unlucky";
export const filterLabels: Record<Filter, string> = live(() => ({ all: tr("전체"), good: tr("좋은 판단"), mistake: tr("실수"), lucky: tr("행운"), unlucky: tr("불운") }));
export const goodGrades: readonly Grade[] = ["!!", "!", "★", "✓"];
export const mistakeGrades: readonly Grade[] = ["?!", "?", "??"];
export const gradeOrder: readonly Grade[] = ["!!", "!", "★", "✓", "?!", "?", "??"];

export type SeatInfo = {
  seat: 0 | 1;
  name: string;
  /** Seat role shown next to every name so equal names stay distinct. */
  role: string;
  /** Name with the role appended when both seats share a display name. */
  display: string;
  me: boolean;
  tone: "me" | "opp";
};

export function seatInfo(match: ReviewMatch): SeatInfo[] {
  const seats = (match.solo ? [0] : [0, 1]) as (0 | 1)[];
  const simultaneous = !match.solo && match.steps.some(({ before }) => before.simultaneous);
  const shown = (seat: 0 | 1) => (match.players[seat] === legacyServerAiName ? aiSeatName(legacyServerAiName) : match.players[seat]).trim();
  const duplicate = !match.solo && shown(0) === shown(1);
  return seats.map((seat) => {
    const role = match.solo ? tr("1인") : simultaneous ? tr("{p0}번 좌석", { p0: seat + 1 }) : seat === 0 ? tr("선공") : tr("후공");
    // Archived server-AI matches carry the server's pre-1-G label; show it in the common "AI · 보통" format.
    const stored = match.players[seat] === legacyServerAiName ? aiSeatName(legacyServerAiName) : match.players[seat];
    const name = stored || (match.solo ? tr("플레이어") : tr("플레이어 {p0}", { p0: seat + 1 }));
    return {
      seat, name, role, display: duplicate ? `${name} (${role})` : name, me: match.me === seat,
      // D-060 seat colours: me red, opponent blue; without a known seat, seat 0 red and seat 1 blue.
      tone: match.me === undefined ? (seat === 0 ? "me" : "opp") : seat === match.me ? "me" : "opp",
    };
  });
}

/** Identity of a choice independent of die ids (equal eyes are the same keep). */
export function choiceKey(action: Value["action"], position: Position) {
  if (action.type === "score") return "s:" + action.category;
  return "k:" + position.dice.filter(({ id }) => action.ids.includes(id)).map(({ value }) => value).sort().join("");
}

export function choiceLabel(action: Value["action"], position: Position) {
  if (action.type === "score") return names[action.category];
  const kept = position.dice.filter(({ id }) => action.ids.includes(id)).map(({ value }) => value).sort();
  if (kept.length === 5) return tr("모두 킵");
  return kept.length ? tr("{p0} 킵", { p0: kept.join("·") }) : tr("모두 굴림");
}

export const scoreOf = (position: Position, category: Category) => score(position.dice.map(({ value }) => value), category);

export function rollTags(rolls: readonly ReviewedRoll[]) {
  const tags: Filter[] = [];
  if (rolls.some(({ swing }) => swing > 0)) tags.push("lucky");
  if (rolls.some(({ swing }) => swing < 0)) tags.push("unlucky");
  return tags;
}

export function actionTags(action: ReviewedAction | undefined): Filter[] {
  if (!action) return [];
  const tags: Filter[] = [];
  if (action.evaluation.state === "assessed") {
    if (goodGrades.includes(action.evaluation.grade)) tags.push("good");
    if (mistakeGrades.includes(action.evaluation.grade)) tags.push("mistake");
  }
  return [...tags, ...rollTags(action.rolls)];
}

export type TimelineItem =
  | { kind: "action"; index: number; seat: 0 | 1; round: number; position: Position; choice: Value["action"]; reviewed?: ReviewedAction; tags: Filter[] }
  | { kind: "opening"; seat: 0 | 1; round: number; position: Position; roll: ReviewedRoll | null; tags: Filter[] };

export type TimelineRound = { round: number; items: TimelineItem[] };

/** Rounds in play order. Works before analysis (no grades yet) and with a finished report. */
export function timeline(match: ReviewMatch, report?: ReviewReport): TimelineRound[] {
  const reviewed = new Map<number, ReviewedAction>();
  const openings: TimelineItem[] = [];
  for (const player of report?.players ?? []) {
    for (const round of player.rounds) {
      for (const action of round.actions) reviewed.set(action.index, action);
      for (const { position, roll } of round.unpairedFirstRolls) openings.push({
        kind: "opening", seat: player.seat as 0 | 1, round: position.round, position, roll, tags: roll ? rollTags([roll]) : [],
      });
    }
  }
  if (!report) for (const position of match.unpairedFirstRolls ?? []) openings.push({
    kind: "opening", seat: position.player as 0 | 1, round: position.round, position, roll: null, tags: [],
  });
  const items: TimelineItem[] = match.steps.map(({ before, action }, index) => ({
    kind: "action", index, seat: before.player as 0 | 1, round: before.round, position: before, choice: action,
    reviewed: reviewed.get(index), tags: actionTags(reviewed.get(index)),
  }));
  // Openings without a confirmed action go after that seat's actions in the same round.
  for (const opening of openings) {
    let at = 0;
    items.forEach((item, i) => {
      if (item.round < opening.round || (item.round === opening.round && item.seat <= opening.seat)) at = i + 1;
    });
    items.splice(at, 0, opening);
  }
  const rounds: TimelineRound[] = [];
  for (const item of items) {
    const last = rounds[rounds.length - 1];
    if (last?.round === item.round) last.items.push(item);
    else rounds.push({ round: item.round, items: [item] });
  }
  return rounds;
}

export function matches(item: TimelineItem, filter: Filter, seat: 0 | 1 | "all") {
  return (seat === "all" || item.seat === seat) && (filter === "all" || item.tags.includes(filter));
}

export function gradeCounts(report: ReviewReport, seat: number) {
  const counts = Object.fromEntries(gradeOrder.map((grade) => [grade, 0])) as Record<Grade, number>;
  for (const round of report.players[seat]?.rounds ?? []) for (const { evaluation } of round.actions)
    if (evaluation.state === "assessed") counts[evaluation.grade]++;
  return counts;
}

/**
 * Good decisions worth showing: the actual choice is (one of) the best and the engine's own
 * values put the next distinct choice clearly behind. The margin is read from the same option
 * values the report uses; actions without a distinct runner-up are skipped.
 */
export function goodMoments(match: ReviewMatch, report: ReviewReport, values: readonly Assessment[], seat: number, limit = 3) {
  const byIndex = new Map(values.map((row) => [row.index, row]));
  const value = (option: Value) => match.solo ? option.expected : option.winCredit === undefined ? undefined : option.winCredit * 100;
  const rows = (report.players[seat]?.rounds ?? []).flatMap(({ actions }) => actions).flatMap((action) => {
    const { evaluation, index } = action;
    if (evaluation.state !== "assessed" || !["!!", "!", "★"].includes(evaluation.grade)) return [];
    const row = byIndex.get(index);
    const position = match.steps[index].before;
    if (!row) return [];
    const own = choiceKey(row.actual.action, position);
    const others = row.options.filter((option) => choiceKey(option.action, position) !== own).map(value)
      .filter((v): v is number => v !== undefined);
    const actual = value(row.actual);
    if (!others.length || actual === undefined) return [];
    const margin = actual - Math.max(...others);
    return margin > 1e-8 ? [{ index, margin, grade: evaluation.grade }] : [];
  });
  return rows.sort((a, b) => gradeOrder.indexOf(a.grade) - gradeOrder.indexOf(b.grade) || b.margin - a.margin).slice(0, limit);
}

/** `exactness` is set only where the series mixes exact and estimated values (2인 승리점수율). */
export type SeriesPoint = { x: number; index: number; round: number; value: number; exactness?: "exact" | "estimate" };

/** Running total after each recorded category, from the public card of that moment. */
export function scoreSeries(match: ReviewMatch, seat: number): SeriesPoint[] {
  return match.steps.flatMap(({ before, action }, index) => {
    if (before.player !== seat || action.type !== "score") return [];
    const card = { ...before.cards[seat], [action.category]: scoreOf(before, action.category) };
    return [{ x: index, index, round: before.round, value: total(card) }];
  });
}

/**
 * Win credit after each action from the reference seat's side. In 1:1 the two seats' credits
 * (win 1, draw 0.5) sum to 1, so the other seat's value is shown as 100 − value.
 */
export function winSeries(match: ReviewMatch, values: readonly Assessment[], reference: number): SeriesPoint[] {
  return values.flatMap((row) => {
    const credit = row.actual.winCredit;
    if (credit === undefined) return [];
    const { player, round } = match.steps[row.index].before;
    return [{ x: row.index, index: row.index, round, value: player === reference ? credit * 100 : 100 - credit * 100,
      exactness: row.exactness === "exact" ? "exact" as const : "estimate" as const }];
  });
}

/** 1인: DP Expert expected final score after each action. */
export function expectedSeries(match: ReviewMatch, values: readonly Assessment[]): SeriesPoint[] {
  return values.map((row) => ({ x: row.index, index: row.index, round: match.steps[row.index].before.round, value: row.actual.expected }));
}

export type RoundBar = { round: number; loss: number | null; luck: number | null; index: number | null };

export function roundBars(match: ReviewMatch, report: ReviewReport, seat: number): RoundBar[] {
  return (report.players[seat]?.rounds ?? []).map(({ round, totals, actions }) => ({
    round, loss: totals.loss, luck: totals.luck,
    index: actions[0]?.index ?? match.steps.findIndex(({ before }) => before.round === round && before.player === seat),
  })).map((bar) => ({ ...bar, index: bar.index === -1 ? null : bar.index }));
}

export function signed(value: number, digits = 2) {
  const fixed = Math.abs(value) < 0.5 * 10 ** -digits ? (0).toFixed(digits) : value.toFixed(digits);
  return value > 0 && Number(fixed) !== 0 ? "+" + fixed : fixed.replace(/^-(0\.0+)$/, "$1");
}

export const unassessedReason = live(() => ({
  automatic: tr("자동 기록"),
  "no-distinct-choice": tr("선택 차이 없음"),
  "model-unavailable": tr("분석 값 없음"),
} as const));

/** Running decision loss of one seat after each of its assessed actions (the report's own cumulative value). */
export function lossSeries(report: ReviewReport, seat: number): SeriesPoint[] {
  return (report.players[seat]?.rounds ?? []).flatMap(({ round, actions }) => actions.flatMap((action) =>
    action.evaluation.state === "assessed" && action.cumulativeLoss !== null
      ? [{ x: action.index, index: action.index, round, value: action.cumulativeLoss }] : []));
}

/* ---------------------------------------------------------------- plain-language text (1-G) ---------------------------------------------------------------- */

const metricName = (solo: boolean) => solo ? tr("기대 최종점수") : tr("승리점수율");
const unitOf = (solo: boolean) => solo ? tr("점") : "%p";

/**
 * One sentence comparing the actual choice with the recommendation. It only restates the report's own numbers
 * (loss = best − actual in the review criterion); nothing is re-estimated.
 */
export function decisionText(evaluation: ReviewedAction["evaluation"] | undefined, solo: boolean, same: boolean) {
  if (!evaluation) return undefined;
  if (evaluation.state === "unassessed") return {
    automatic: tr("자동으로 기록된 행동이라 평가하지 않아요."),
    "no-distinct-choice": tr("어떤 선택을 해도 결과가 같아 평가하지 않아요."),
    "model-unavailable": tr("이 장면은 분석 값이 없어 평가하지 않아요."),
  }[evaluation.reason];
  if (evaluation.loss <= 1e-8) return same ? tr("추천과 같은 선택이에요.") : tr("추천과 다른 선택이지만 평가는 같아요.");
  return tr("추천 선택이 {p0}{p1} {p2}{p3} 더 높았어요.", { p0: metricName(solo), p1: solo ? tr("가") : tr("이"), p2: evaluation.loss.toFixed(2), p3: unitOf(solo) });
}

/** How one roll moved the criterion, separately from the decision before it. */
export function rollText(roll: ReviewedRoll) {
  const what = roll.kind === "first" ? tr("첫 굴림") : tr("재굴림");
  if (Math.abs(roll.swing) < 0.005) return tr("{what}은 평균 수준이었어요.", { what });
  return roll.swing > 0 ? tr("{what} 결과가 평균보다 좋았어요.", { what }) : tr("{what} 결과가 평균보다 나빴어요.", { what });
}

export const metricHelp = live(() => ({
  accuracy: tr("추천 선택에 가까울수록 100에 가까워요."),
  luck: (solo: boolean) => tr("주사위가 {p0}{p1} 평균보다 얼마나 올리거나 내렸는지예요.", { p0: metricName(solo), p1: solo ? tr("를") : tr("을") }),
  value: (solo: boolean) => solo
    ? tr("기대 최종점수: 지금부터 최선을 다했을 때 예상되는 최종 점수예요.")
    : tr("승리점수율: 승리 1, 무승부 0.5로 계산한 기대값이에요. 50%보다 높으면 유리해요. 단순 승리 확률과는 달라요."),
}));

/* ---------------------------------------------------------------- score difference distribution ---------------------------------------------------------------- */

export type DistributionBin = { from: number; to: number; mass: number; side: "behind" | "tie" | "lead" };
export type DistributionView = { bins: DistributionBin[]; width: number; lead: number; tie: number; behind: number; hidden: number };

/**
 * Groups the final score difference distribution (mover's final − opponent's final) into a readable bar chart:
 * the tails holding at most `tail` of the mass on each side are left out (reported as `hidden`), a draw keeps its own
 * bar and the rest is grouped into equal-width bins on each side of 0 so that no bar mixes a lead with a deficit.
 * `lead`/`tie`/`behind` are read from the full distribution.
 */
export function distributionBins(distribution: readonly { difference: number; mass: number }[], tail = 0.0025, maxBins = 30): DistributionView | undefined {
  const rows = distribution.filter(({ mass }) => mass > 0 && Number.isFinite(mass)).sort((a, b) => a.difference - b.difference);
  const sum = rows.reduce((total, { mass }) => total + mass, 0);
  if (!rows.length || !(sum > 0)) return undefined;
  const share = (pick: (difference: number) => boolean) => rows.reduce((total, row) => total + (pick(row.difference) ? row.mass : 0), 0) / sum;
  let lo = 0, hi = rows.length - 1, cutLow = 0, cutHigh = 0;
  while (lo < hi && cutLow + rows[lo].mass / sum <= tail) cutLow += rows[lo++].mass / sum;
  while (hi > lo && cutHigh + rows[hi].mass / sum <= tail) cutHigh += rows[hi--].mass / sum;
  const kept = rows.slice(lo, hi + 1);
  const from = kept[0].difference, to = kept[kept.length - 1].difference;
  // Bin k on the losing side covers [−k·w, −(k−1)·w−1]; on the winning side [(k−1)·w+1, k·w]; a draw is its own bar.
  const ranges = (w: number) => ({
    behind: from < 0 ? [to < 0 ? Math.ceil(-to / w) : 1, Math.ceil(-from / w)] as const : null,
    tie: from <= 0 && to >= 0,
    lead: to > 0 ? [from > 0 ? Math.ceil(from / w) : 1, Math.ceil(to / w)] as const : null,
  });
  const count = (w: number) => {
    const r = ranges(w);
    return (r.behind ? r.behind[1] - r.behind[0] + 1 : 0) + Number(r.tie) + (r.lead ? r.lead[1] - r.lead[0] + 1 : 0);
  };
  const width = [1, 2, 5, 10, 20, 25, 50, 100, 200].find((w) => count(w) <= maxBins) ?? 400;
  const bins: DistributionBin[] = [];
  const add = (a: number, b: number, side: DistributionBin["side"]) => {
    const mass = kept.reduce((total, row) => total + (row.difference >= a && row.difference <= b ? row.mass : 0), 0) / sum;
    bins.push({ from: a, to: b, mass, side });
  };
  const { behind, tie, lead } = ranges(width);
  if (behind) for (let k = behind[1]; k >= behind[0]; k--) add(-k * width, -(k - 1) * width - 1, "behind");
  if (tie) add(0, 0, "tie");
  if (lead) for (let k = lead[0]; k <= lead[1]; k++) add((k - 1) * width + 1, k * width, "lead");
  return { bins, width, lead: share((d) => d > 0), tie: share((d) => d === 0), behind: share((d) => d < 0), hidden: cutLow + cutHigh };
}
