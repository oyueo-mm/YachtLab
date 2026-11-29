import { names } from "../engine";
import type { Assessment, Position, ReviewMatch, Value } from "./model";
import type { ReviewedAction, ReviewedRoll, ReviewReport } from "./report";
import { choiceKey, choiceLabel, goodMoments, scoreOf, type Grade } from "./view-model";

/**
 * REVIEW-2 REV-SCENE (D-291~293): pure data for the key-scene cards and the integrated replay player.
 * Every number is read from the C2 report or the engine's own option values; nothing is re-estimated and
 * a scene type without a matching report entry stays empty (no invented moments).
 */

export type MomentKind = "good" | "mistake" | "lucky" | "unlucky";

export const momentTitles: Record<MomentKind, string> = {
  good: "좋았던 선택", mistake: "아쉬웠던 선택", lucky: "행운의 순간", unlucky: "불운의 순간",
};

/** What the shown difference is measured against (§5: each card states its comparison basis). */
export const momentBasis: Record<MomentKind, string> = {
  good: "차선의 선택 대비", mistake: "추천 선택 대비", lucky: "굴리기 전 기대 대비", unlucky: "굴리기 전 기대 대비",
};

export const momentEmpty: Record<MomentKind, string> = {
  good: "다른 선택보다 확실히 나았던 판단이 없어요.",
  mistake: "아쉬운 판단이 없어요.",
  lucky: "평균보다 좋았던 굴림이 없어요.",
  unlucky: "평균보다 나빴던 굴림이 없어요.",
};

export type MomentCard = {
  kind: MomentKind;
  /** Step to open; `null` only for a first roll whose seat never confirmed an action in that round. */
  index: number | null;
  round: number;
  /** Signed difference in the review unit (점 or %p). */
  delta: number;
  grade?: Grade;
  /** Actual choice and, for a mistake, the recommendation (labels only). */
  choice?: string;
  recommended?: string;
  roll?: ReviewedRoll;
};

/** Opens the seat's first step of the round when a first roll has no confirmed action of its own. */
export function momentTarget(match: ReviewMatch, card: Pick<MomentCard, "index" | "round">, seat: number) {
  if (card.index !== null) return card.index;
  const found = match.steps.findIndex(({ before }) => before.round === card.round && before.player === seat);
  return found === -1 ? null : found;
}

const choiceText = (action: Value["action"], position: Position) =>
  action.type === "score" ? `${names[action.category]} ${scoreOf(position, action.category)}점` : choiceLabel(action, position);

export function momentCards(match: ReviewMatch, report: ReviewReport, values: readonly Assessment[], seat: number): Record<MomentKind, MomentCard[]> {
  const player = report.players[seat];
  const empty = { good: [], mistake: [], lucky: [], unlucky: [] };
  if (!player) return empty;
  const reviewed = new Map(player.rounds.flatMap(({ actions }) => actions.map((action) => [action.index, action] as const)));
  const decision = (kind: "good" | "mistake", index: number, delta: number, grade?: Grade): MomentCard => {
    const { before, action } = match.steps[index];
    const evaluation = reviewed.get(index)?.evaluation;
    const suggestion = evaluation?.state === "assessed" ? evaluation.recommended : undefined;
    const differs = !!suggestion && choiceKey(suggestion, before) !== choiceKey(action, before);
    return { kind, index, round: before.round, delta, grade: grade ?? (evaluation?.state === "assessed" ? evaluation.grade : undefined),
      choice: choiceText(action, before), recommended: differs ? choiceText(suggestion!, before) : undefined };
  };
  const luck = (kind: "lucky" | "unlucky") => ({ index, round, roll }: ReviewReport["players"][number]["highlights"]["lucky"][number]): MomentCard =>
    ({ kind, index, round, delta: roll.swing, roll });
  return {
    good: goodMoments(match, report, values, seat).map(({ index, margin, grade }) => decision("good", index, margin, grade)),
    mistake: player.highlights.mistakes.map(({ index, loss }) => decision("mistake", index, -loss)),
    lucky: player.highlights.lucky.map(luck("lucky")),
    unlucky: player.highlights.unlucky.map(luck("unlucky")),
  };
}

/* ---------------------------------------------------------------- replay player ---------------------------------------------------------------- */

/** §6.3: a scoring scene and a reroll scene are told apart everywhere. */
export const sceneKind = (action: Value["action"]) => action.type === "score" ? "점수 기록" : "주사위 재굴림";

export const rollStage = (rolls: number) => `${rolls}번째 굴림`;

const optionValue = (option: Value, solo: boolean) => solo ? option.expected : option.winCredit === undefined ? undefined : option.winCredit * 100;

/** Distinct choices (equal eyes are the same keep) with the engine's value, best first. */
export function rankedChoices(row: Assessment, position: Position, solo: boolean) {
  const best = new Map<string, { action: Value["action"]; value: number }>();
  for (const option of row.options) {
    const value = optionValue(option, solo);
    if (value === undefined) continue;
    const key = choiceKey(option.action, position);
    const seen = best.get(key);
    if (!seen || value > seen.value) best.set(key, { action: option.action, value });
  }
  return [...best.entries()].map(([key, entry]) => ({ key, ...entry })).sort((a, b) => b.value - a.value);
}

/**
 * §6.5: why the recommendation was preferred, restricted to what the engine provides — the value gap,
 * the number of distinct alternatives it compared and where the actual choice ranked. No strategic reason
 * is invented; a 0-point category note only restates the score the category would record.
 */
export function sceneRationale(row: Assessment | undefined, reviewed: ReviewedAction | undefined, position: Position, actual: Value["action"], solo: boolean): string[] {
  const evaluation = reviewed?.evaluation;
  if (!row || evaluation?.state !== "assessed") return [];
  const unit = solo ? "점" : "%p";
  const metric = solo ? "기대 최종점수" : "승리점수율";
  const ranked = rankedChoices(row, position, solo);
  if (ranked.length < 2) return [];
  const own = choiceKey(actual, position);
  const top = ranked[0];
  const lines: string[] = [];
  const gap = (a: number, b: number) => (a - b).toFixed(2) + unit;
  if (top.value - (ranked.find(({ key }) => key === own)?.value ?? top.value) <= 1e-8) {
    const runnerUp = ranked.find(({ key, value }) => key !== own && top.value - value > 1e-8);
    lines.push(`AI가 비교한 선택 ${ranked.length}가지 중 가장 유리한 선택이었어요.`);
    if (runnerUp) lines.push(`다음으로 좋은 선택(${choiceText(runnerUp.action, position)})보다 ${metric}${solo ? "가" : "이"} ${gap(top.value, runnerUp.value)} 높아요.`);
  } else {
    const rank = ranked.findIndex(({ key }) => key === own) + 1;
    lines.push(`추천 선택이 ${metric}${solo ? "를" : "을"} ${evaluation.loss.toFixed(2)}${unit} 더 높게 평가받았어요.`);
    lines.push(rank > 0 ? `AI가 비교한 선택 ${ranked.length}가지 중 내 선택은 ${rank}번째였어요.` : `AI가 비교한 선택 ${ranked.length}가지 중 추천 선택이 가장 유리했어요.`);
  }
  const suggested = evaluation.recommended;
  if (suggested.type === "score" && scoreOf(position, suggested.category) === 0)
    lines.push(`추천은 ${names[suggested.category]} 칸에 0점을 기록하는 선택이에요. ${names[suggested.category]} 족보가 완성됐다는 뜻은 아니에요.`);
  return lines;
}

export type SceneSource = "chart" | "moment" | "list" | "control";

/** Lets the review tutorial notice that the viewer moved to a scene themselves (REV-EDU). */
export function announceScene(index: number, source: SceneSource) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("yachtlab:review-scene", { detail: { index, source } }));
}
