import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { dpFutureValue, setDPTable } from "../src/dp";
import type { V5Config } from "../src/research-v5/apex";
import { bankFromWasm, buildBankWasm } from "../src/research-v6/wasm-pmf";
import { reviewModel, type ReviewMatch } from "../src/review/model";
import { analyzeProductOpening, analyzeProductSituation } from "../src/review/product-analysis";
import { createReviewReport, type ReviewReport } from "../src/review/report";
import { assessSituation } from "../src/review/solver";
import { duelRowTolerance, finished, residualTolerance, resultBreakdown, type Breakdown } from "../src/review/summary/breakdown";
import { verdict, verdictThresholds } from "../src/review/summary/verdict";
import { luckScale } from "../src/review/summary/Summary";
import { loadDPTable } from "../scripts/research-v5/load-dp";
import { aiReplayGame, duelDecomposition, onlineGame, soloGame } from "./helpers/review-decomposition";

/**
 * REV-UI / REV-VIZ: the summary's result breakdown and one-line verdict against the REV-MATH contract
 * (docs/review/REVIEW2-METRICS.md) and its reference oracle (tests/helpers/review-decomposition.ts).
 */
const table = loadDPTable();
let config: V5Config;
beforeAll(async () => {
  setDPTable(table.buffer as ArrayBuffer);
  const wasm = readFileSync(new URL("../training/v6-wasm/pmf.wasm", import.meta.url));
  config = { bank: bankFromWasm(await buildBankWasm(wasm, table, { f32: true })), dpValue: dpFutureValue, endgame: "none" };
}, 60_000);

const solo = (seed: number, eps: number) => {
  const match = soloGame(seed, eps);
  return { match, report: createReviewReport(match, match.steps.map(assessSituation)) };
};
const duel = (match: ReviewMatch) => {
  const values = match.steps.map((step, i) => analyzeProductSituation(step, i, config));
  const openings = (match.unpairedFirstRolls ?? []).map((position) => analyzeProductOpening(position, config));
  return { match, values, openings, report: createReviewReport(match, values, undefined, openings) };
};
const ready = <K extends "solo" | "duel">(view: Breakdown, kind: K) => {
  if (view.state !== "ready" || view.kind !== kind) throw new Error("expected a " + kind + " breakdown, got " + JSON.stringify(view));
  return view as Extract<Breakdown, { state: "ready"; kind: K }>;
};
const row = (view: Extract<Breakdown, { kind: "duel" }>, key: string) => view.rows.find((r) => r.key === key)?.value ?? 0;
const closes = (view: Extract<Breakdown, { kind: "duel" }>) => view.rows.reduce((total, { value }) => total + value, view.start) - view.end;

describe("1인 result breakdown (waterfall)", () => {
  it("start − loss + first + reroll luck = final score with no residual row", () => {
    for (const [seed, eps] of [[1, 0], [3, 0.15], [4, 0.35], [77, 0.1]] as const) {
      const { match, report } = solo(seed, eps);
      const view = ready(resultBreakdown(match, report, 0), "solo");
      expect(view.steps.map(({ key }) => key)).toEqual(["start", "loss", "firstLuck", "rerollLuck", "final"]);
      expect(view.steps[0].value).toBeCloseTo(191.76088, 5);
      expect(Math.abs(view.residual)).toBeLessThan(residualTolerance);
      expect(view.steps.at(-1)!.value).toBe(match.scores[0]);
      for (let i = 1; i < view.steps.length - 1; i++) expect(view.steps[i].from).toBeCloseTo(view.steps[i - 1].to, 10);
    }
  });

  it("shows a missing scene as its own row instead of rescaling loss or luck, and withholds unfinished matches", () => {
    const { match, report } = solo(5, 0.2);
    const missing: ReviewReport = structuredClone(report);
    const totals = missing.players[0].totals;
    totals.rerollLuck = totals.rerollLuck! - 7.5;
    const view = ready(resultBreakdown(match, missing, 0), "solo");
    expect(view.steps.find(({ key }) => key === "other")).toMatchObject({ label: "분석하지 못한 장면" });
    expect(view.residual).toBeCloseTo(7.5, 8);
    expect(view.steps.find(({ key }) => key === "rerollLuck")!.value).toBeCloseTo(totals.rerollLuck!, 10);
    const cut = { ...match, steps: match.steps.slice(0, -3) };
    expect(finished(cut)).toBe(false);
    expect(resultBreakdown(cut, report, 0)).toEqual({ state: "unavailable", reason: "unfinished" });
  });
});

describe("대전 result breakdown (contribution bars, %p)", () => {
  it("turn by turn: matches the REV-MATH oracle, keeps the model gap apart and closes at 100/50/0", () => {
    for (const match of [aiReplayGame(1001, [0.05, 0]), onlineGame(1002, [0.15, 0.05], "turns")]) {
      const { values, openings, report } = duel(match);
      for (const seat of [0, 1] as const) {
        const oracle = duelDecomposition(match, values, report, seat, openings).game!;
        const view = ready(resultBreakdown(match, report, seat, values), "duel");
        expect(view.simultaneous).toBe(false);
        expect(view.start).toBeCloseTo(oracle.start * 100, 6);
        expect(view.start).toBeCloseTo(50, 3);
        expect(row(view, "loss")).toBeCloseTo(-oracle.own.loss * 100, 6);
        expect(row(view, "oppLoss")).toBeCloseTo(oracle.opponent.loss * 100, 6);
        expect(row(view, "oppLuck")).toBeCloseTo(-(oracle.opponent.firstLuck + oracle.opponent.rerollLuck) * 100, 6);
        if (Math.abs(oracle.modelGap * 100) >= duelRowTolerance) expect(row(view, "modelGap")).toBeCloseTo(oracle.modelGap * 100, 6);
        expect(view.rows.some(({ key }) => key === "unexplained")).toBe(false);
        expect(Math.abs(closes(view))).toBeLessThan(duelRowTolerance);
        expect(view.end).toBe(match.winners.length === 2 ? 50 : match.winners.includes(seat) ? 100 : 0);
      }
    }
  }, 120_000);

  it("simultaneous rounds and forfeits: per-seat chain with the opponent's play and the forfeit as their own rows", () => {
    for (const scenario of ["simultaneous", "resign"] as const) {
      const match = onlineGame(scenario === "resign" ? 1010 : 1004, [0.1, 0.1], scenario);
      const { values, openings, report } = duel(match);
      for (const seat of [0, 1] as const) {
        const oracle = duelDecomposition(match, values, report, seat, openings);
        const view = ready(resultBreakdown(match, report, seat, values), "duel");
        expect(Math.abs(closes(view))).toBeLessThan(duelRowTolerance);
        if (scenario === "resign") {
          expect(view.forfeited).toBe(true);
          expect(view.rows.some(({ key }) => key === "forfeit")).toBe(true);
        } else {
          expect(view.simultaneous).toBe(true);
          expect(view.start).toBeCloseTo(oracle.chain.start * 100, 6);
          expect(row(view, "outside")).toBeCloseTo((oracle.chain.outside + oracle.chain.tail) * 100, 4);
          expect(row(view, "automatic")).toBeCloseTo(-oracle.chain.automaticLoss * 100, 6);
        }
      }
    }
  }, 120_000);

  it("turn by turn: timeout records get their own rows and a forfeit is result − last analysed value", () => {
    const base = aiReplayGame(1001, [0.05, 0]);
    const at = base.steps.findIndex(({ before, action }, i) => i > 20 && action.type === "score" && before.player === 0);
    const match: ReviewMatch = { ...base, steps: base.steps.map((step, i) => i === at ? { ...step, automatic: true as const } : step) };
    const { values, report } = duel(match);
    const view = ready(resultBreakdown(match, report, 0, values), "duel");
    const row0 = values[at];
    const expected = (Math.max(...row0.options.map(({ winCredit }) => winCredit ?? -Infinity)) - row0.actual.winCredit!) * 100;
    if (expected >= duelRowTolerance) expect(row(view, "automatic")).toBeCloseTo(-expected, 8);
    expect(view.rows.some(({ key }) => key === "unexplained")).toBe(false);
    const other = ready(resultBreakdown(match, report, 1, values), "duel");
    if (expected >= duelRowTolerance) expect(row(other, "oppAutomatic")).toBeCloseTo(expected, 8);
    expect(other.rows.some(({ key }) => key === "unexplained")).toBe(false);

    const resigned = duel(onlineGame(1010, [0.1, 0.1], "resign"));
    for (const seat of [0, 1] as const) {
      const v = ready(resultBreakdown(resigned.match, resigned.report, seat, resigned.values), "duel");
      if (v.simultaneous) continue;
      const oracle = duelDecomposition(resigned.match, resigned.values, resigned.report, seat, resigned.openings).game!;
      expect(row(v, "forfeit") + row(v, "unexplained")).toBeCloseTo((oracle.unexplained) * 100, 6);
      expect(v.rows.some(({ key }) => key === "unexplained")).toBe(false);
    }
  }, 120_000);

  it("hides the breakdown when the 1:1 review fell back to DP Expert or the match has no result", () => {
    const match = aiReplayGame(1001, [0.05, 0]);
    const { values, report } = duel(match);
    const fallback = createReviewReport(match, match.steps.map(assessSituation), reviewModel.version);
    expect(resultBreakdown(match, fallback, 0, values)).toEqual({ state: "unavailable", reason: "fallback" });
    expect(resultBreakdown({ ...match, winners: [] }, report, 0, values)).toEqual({ state: "unavailable", reason: "unfinished" });
  }, 120_000);
});

describe("한 줄 평가 (contract §4)", () => {
  let match: ReviewMatch, report: ReviewReport;
  beforeAll(() => ({ match, report } = solo(77, 0.1)));
  type Totals = ReviewReport["players"][number]["totals"];
  const say = (patch: Partial<Totals>, m: ReviewMatch = match) =>
    verdict(m, { ...report, players: [{ ...report.players[0], totals: { ...report.players[0].totals, ...patch } }] }, 0);

  it("takes the first matching rule from accuracy, luck and loss only", () => {
    expect(say({ accuracy: 95.2, luck: -41.8 })).toMatchObject({ rule: 3, text: "대부분 좋은 판단을 했지만 주사위 운이 불리했던 경기였어요." });
    expect(say({ accuracy: 95, luck: 20 })).toMatchObject({ rule: 4, text: "좋은 판단에 행운까지 함께한 경기였어요." });
    expect(say({ accuracy: 97, luck: 19.9 })).toMatchObject({ rule: 5 });
    expect(say({ accuracy: 80, luck: 25, loss: 10 })).toMatchObject({ rule: 6, text: "좋은 주사위 결과를 더 효과적으로 활용할 수 있었어요." });
    expect(say({ accuracy: 80, luck: 25, loss: 9.9 })).toMatchObject({ rule: 8 });
    expect(say({ accuracy: 80, luck: -20 })).toMatchObject({ rule: 7 });
    expect(say({ accuracy: 80, luck: 0 })).toMatchObject({ rule: 8, text: "아쉬웠던 선택을 다시 살펴보면 다음 경기에서 도움이 될 거예요." });
  });

  it("says nothing evaluative with too few assessed decisions or without accuracy, and uses %p thresholds in 1:1", () => {
    expect(say({ assessedActions: verdictThresholds.minAssessed - 1 })).toMatchObject({ rule: 1 });
    expect(say({ accuracy: null })).toMatchObject({ rule: 1 });
    const duelMatch: ReviewMatch = { ...match, solo: undefined, winners: [0], steps: [...match.steps, ...match.steps.map((s) => ({ ...s, before: { ...s.before, player: 1 as const } }))] };
    expect(say({ accuracy: 96, luck: -15, estimatedActions: 3 }, duelMatch)).toMatchObject({ rule: 3, estimated: true });
    expect(say({ accuracy: 96, luck: -15 }, match)).toMatchObject({ rule: 5 });
    expect(say({}, { ...duelMatch, steps: duelMatch.steps.slice(0, 30) })).toMatchObject({ rule: 2 });
  });

  it("never blames the player or equates score with skill", () => {
    for (const accuracy of [99, 85, 50]) for (const luck of [30, 0, -30]) for (const loss of [0, 40])
      expect(say({ accuracy, luck, loss }).text).not.toMatch(/못했|나쁜 판단|실력|때문|졌/);
  });
});

it("uses one symmetric luck axis for the whole match", () => {
  expect(luckScale([3, -5])).toBe(20);
  expect(luckScale([-41.8, 12])).toBe(50);
  expect(luckScale([-50.39, -30.58])).toBe(75);
  expect(luckScale([null, undefined])).toBe(20);
});
