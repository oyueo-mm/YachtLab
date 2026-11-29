import { categories } from "../../engine";
import { reviewModel, type Assessment, type ReviewMatch } from "../model";
import type { ReviewedRoll, ReviewReport } from "../report";

/**
 * REV-VIZ (REVIEW-2 §4): how a seat's result is formed, read from the review report and the engine's per-action
 * values only. The decomposition follows the REV-MATH metric contract (docs/review/REVIEW2-METRICS.md §2, D-285~287):
 *
 * 1인 (points), closes exactly:
 *   start (first roll's pre-roll value, 191.76) − loss + first-roll luck + reroll luck = final score
 * 대전, turn by turn (win credit ×100, %p), from the game start seen from this seat:
 *   start − my loss + my luck + opponent's loss − opponent's luck + model gap (turn handovers) = 100 / 50 / 0
 * 대전, simultaneous rounds: per-seat chain
 *   my first turn − my loss − automatic-record loss + my luck + "opponent's play and model gap" = result
 * A forfeit adds "기권으로 결정"; anything still left (unanalysed scenes) is its own row. No row is rescaled or folded
 * into another to make the sum close (§4.3).
 */
export type BreakdownKey = "start" | "loss" | "firstLuck" | "rerollLuck" | "other" | "final";
export type BreakdownStep = { key: BreakdownKey; label: string; kind: "total" | "delta"; value: number; from: number; to: number };
export type ContributionKey = "loss" | "firstLuck" | "rerollLuck" | "automatic" | "oppLoss" | "oppAutomatic" | "oppLuck" | "outside" | "modelGap" | "forfeit" | "unexplained";
export type Contribution = { key: ContributionKey; label: string; value: number; group: "me" | "opponent" | "other" };
export type Breakdown =
  | { state: "ready"; kind: "solo"; unit: "점"; steps: BreakdownStep[]; residual: number }
  | { state: "ready"; kind: "duel"; unit: "%p"; start: number; end: number; outcome: "승리" | "무승부" | "패배"; rows: Contribution[];
      simultaneous: boolean; forfeited: boolean; estimated: boolean }
  | { state: "unavailable"; reason: "unfinished" | "no-start" | "no-analysis" | "fallback" };

/** 1인 residual below this is floating-point/display rounding (2 decimals, points). */
export const residualTolerance = 0.005;
/** 대전 rows smaller than this (in %p) are not shown (contract §2.2: model gap shown from 0.05%p). */
export const duelRowTolerance = 0.05;

/** All categories of every seat were recorded (not resigned, disconnected or cut short). */
export function finished(match: ReviewMatch) {
  const seats = match.solo ? [0] : [0, 1];
  return seats.every((seat) => new Set(match.steps.flatMap(({ before, action }) =>
    before.player === seat && action.type === "score" ? [action.category] : [])).size === categories.length);
}

export function finalValue(match: ReviewMatch, seat: number) {
  if (match.solo) return match.scores[0];
  if (!match.winners.length) return undefined;
  return match.winners.length === 2 ? 50 : match.winners.includes(seat as 0 | 1) ? 100 : 0;
}

function soloBreakdown(match: ReviewMatch, report: ReviewReport): Breakdown {
  const player = report.players[0];
  if (!finished(match)) return { state: "unavailable", reason: "unfinished" };
  if (!player || player.totals.assessedActions + player.totals.assessedRolls === 0) return { state: "unavailable", reason: "no-analysis" };
  const first = player.rounds[0]?.actions[0]?.rolls.find(({ kind }) => kind === "first");
  if (!first) return { state: "unavailable", reason: "no-start" };
  const { loss, firstLuck, rerollLuck } = player.totals;
  const start = first.expectedValue, final = match.scores[0];
  const deltas: [BreakdownKey, string, number][] = [
    ["loss", "판단 손실", -(loss ?? 0)],
    ["firstLuck", "첫 굴림 운", firstLuck ?? 0],
    ["rerollLuck", "재굴림 운", rerollLuck ?? 0],
  ];
  const residual = final - deltas.reduce((total, [, , value]) => total + value, start);
  if (Math.abs(residual) >= residualTolerance) deltas.push(["other", "분석하지 못한 장면", residual]);
  const steps: BreakdownStep[] = [{ key: "start", label: "시작 기대 점수", kind: "total", value: start, from: 0, to: start }];
  let level = start;
  for (const [key, label, value] of deltas) {
    steps.push({ key, label, kind: "delta", value, from: level, to: level + value });
    level += value;
  }
  steps.push({ key: "final", label: "최종 점수", kind: "total", value: final, from: 0, to: final });
  return { state: "ready", kind: "solo", unit: "점", steps, residual };
}

const bestCredit = (row: Assessment) => Math.max(...row.options.map(({ winCredit }) => winCredit ?? -Infinity));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const rollsOf = (report: ReviewReport, seat: number) => (report.players[seat]?.rounds ?? []).flatMap((round) => [
  ...round.actions.map(({ index, rolls }) => ({ index, rolls })),
  ...round.unpairedFirstRolls.flatMap(({ position, roll }) => roll ? [{ index: null as number | null, round: position.round, rolls: [roll] as ReviewedRoll[] }] : []),
]);

function duelBreakdown(match: ReviewMatch, report: ReviewReport, values: readonly Assessment[], seat: 0 | 1): Breakdown {
  if (report.modelVersion === reviewModel.version) return { state: "unavailable", reason: "fallback" };
  const end = finalValue(match, seat);
  if (end === undefined) return { state: "unavailable", reason: "unfinished" };
  const own = report.players[seat]?.totals, opp = report.players[1 - seat]?.totals;
  if (!own || !opp || !values.length || own.assessedActions === 0) return { state: "unavailable", reason: "no-analysis" };
  const simultaneous = match.steps.some(({ before }) => before.simultaneous);
  const forfeited = match.steps.filter(({ action }) => action.type === "score").length < 2 * categories.length;
  const outcome = end === 100 ? "승리" : end === 50 ? "무승부" : "패배";
  const estimated = own.estimatedActions + own.estimatedRolls + opp.estimatedActions + opp.estimatedRolls > 0;
  const mine: Contribution[] = [
    { key: "loss", label: "내 판단 손실", value: -(own.loss ?? 0), group: "me" },
    { key: "firstLuck", label: "내 첫 굴림 운", value: own.firstLuck ?? 0, group: "me" },
    { key: "rerollLuck", label: "내 재굴림 운", value: own.rerollLuck ?? 0, group: "me" },
  ];
  const ready = (start: number, rows: Contribution[]): Breakdown => {
    const remainder = end - rows.reduce((total, { value }) => total + value, start);
    const shown = rows.filter(({ key, group, value }) => (group === "me" && key !== "automatic") || Math.abs(value) >= duelRowTolerance);
    if (Math.abs(remainder) >= duelRowTolerance) shown.push({ key: "unexplained", label: "분석하지 못한 장면", value: remainder, group: "other" });
    return { state: "ready", kind: "duel", unit: "%p", start, end, outcome, rows: shown, simultaneous, forfeited, estimated };
  };

  if (!simultaneous) {
    // Game start from this seat's side and the handover gaps between consecutive turns (contract §2.2).
    const pov = (mover: number, value: number) => mover === seat ? value : 1 - value;
    const ordered = [...values].sort((a, b) => a.index - b.index);
    if (ordered[0]?.preRollValue === undefined) return { state: "unavailable", reason: "no-start" };
    let modelGap = 0;
    ordered.forEach((row, i) => {
      const next = ordered[i + 1];
      if (next && match.steps[row.index].action.type === "score" && next.preRollValue !== undefined && row.actual.winCredit !== undefined)
        modelGap += pov(match.steps[next.index].before.player, next.preRollValue) - pov(match.steps[row.index].before.player, row.actual.winCredit);
    });
    const start = pov(match.steps[ordered[0].index].before.player, ordered[0].preRollValue) * 100;
    // Automatic records (server timeouts) are unassessed, so their value change is in nobody's loss; read it from the
    // engine's own option values (contract §2.3) for both seats, mine as −, the opponent's as + for me.
    const automatic = (mover: number) => sum(ordered.filter((row) => match.steps[row.index].automatic && match.steps[row.index].before.player === mover &&
      row.actual.winCredit !== undefined).map((row) => bestCredit(row) - row.actual.winCredit!)) * 100;
    const rows: Contribution[] = [...mine,
      { key: "automatic", label: "시간 초과 자동 기록", value: -automatic(seat), group: "me" },
      { key: "oppLoss", label: "상대 판단 손실", value: opp.loss ?? 0, group: "opponent" },
      { key: "oppAutomatic", label: "상대 시간 초과 자동 기록", value: automatic(1 - seat), group: "opponent" },
      { key: "oppLuck", label: "상대 주사위 운", value: -((opp.firstLuck ?? 0) + (opp.rerollLuck ?? 0)), group: "opponent" },
      { key: "modelGap", label: "모델 차이", value: modelGap * 100, group: "other" },
    ];
    // A forfeit decides the result after the last analysed scene: result − value there (contract §2.4). Anything else
    // left over stays in "분석하지 못한 장면".
    if (forfeited) {
      const last = ordered[ordered.length - 1];
      let arrival = last.actual.winCredit === undefined ? undefined
        : pov(match.steps[last.index].before.player, last.actual.winCredit + (match.steps[last.index].action.type === "reroll" ? last.winLuck ?? 0 : 0));
      const lastRound = match.steps[last.index].before.round;
      for (const mover of [0, 1]) for (const entry of rollsOf(report, mover)) if (entry.index === null && "round" in entry && entry.round >= lastRound
        && !(entry.round === lastRound && match.steps[last.index].before.player === mover))
        arrival = pov(mover, entry.rolls[0].realizedValue / 100);
      if (arrival !== undefined) rows.push({ key: "forfeit", label: "기권으로 결정", value: end - arrival * 100, group: "other" });
    }
    return ready(start, rows);
  }

  // Simultaneous rounds: this seat's own chain (contract §2.3).
  const ownRows = values.filter((row) => match.steps[row.index].before.player === seat).sort((a, b) => a.index - b.index);
  const chainStart = ownRows[0]?.preRollValue;
  if (chainStart === undefined) return { state: "unavailable", reason: "no-start" };
  const automaticLoss = sum(ownRows.filter((row) => match.steps[row.index].automatic && row.actual.winCredit !== undefined)
    .map((row) => bestCredit(row) - row.actual.winCredit!));
  let outside = 0, arrival: number | null = null;
  for (const row of ownRows) {
    if (row.preRollValue !== undefined && row.firstWinLuck !== undefined) {
      if (arrival !== null) outside += row.preRollValue - arrival;
      outside += bestCredit(row) - (row.preRollValue + row.firstWinLuck);
    } else if (arrival !== null) outside += bestCredit(row) - arrival;
    arrival = row.actual.winCredit! + (match.steps[row.index].action.type === "reroll" ? row.winLuck ?? 0 : 0);
  }
  // First rolls the match ended on (no confirmed action) are in the report with their pre-roll value and luck.
  const lastRound = ownRows.length ? match.steps[ownRows.at(-1)!.index].before.round : 0;
  for (const entry of rollsOf(report, seat)) if (entry.index === null && "round" in entry && entry.round > lastRound) {
    const roll = entry.rolls[0];
    if (arrival !== null) outside += roll.expectedValue / 100 - arrival;
    arrival = roll.realizedValue / 100;
  }
  const tail = arrival === null ? 0 : end / 100 - arrival;
  const rows: Contribution[] = [...mine,
    { key: "automatic", label: "시간 초과 자동 기록", value: -automaticLoss * 100, group: "me" },
    { key: "outside", label: "상대 진행·모델 차이", value: (outside + (forfeited ? 0 : tail)) * 100, group: "other" },
  ];
  if (forfeited) rows.push({ key: "forfeit", label: "기권으로 결정", value: tail * 100, group: "other" });
  if (automaticLoss === 0) rows.splice(rows.findIndex(({ key }) => key === "automatic"), 1);
  return ready(chainStart * 100, rows);
}

export function resultBreakdown(match: ReviewMatch, report: ReviewReport, seat: number, values: readonly Assessment[] = []): Breakdown {
  return match.solo ? soloBreakdown(match, report) : duelBreakdown(match, report, values, seat as 0 | 1);
}
