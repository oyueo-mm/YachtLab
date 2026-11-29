import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { dpFutureValue, setDPTable } from "../src/dp";
import { categories } from "../src/engine";
import type { V5Config } from "../src/research-v5/apex";
import { bankFromWasm, buildBankWasm } from "../src/research-v6/wasm-pmf";
import type { ReviewMatch } from "../src/review/model";
import { analyzeProductOpening, analyzeProductSituation } from "../src/review/product-analysis";
import { createReviewReport } from "../src/review/report";
import { assessSituation } from "../src/review/solver";
import { aiSeatName } from "../src/ai-display";
import { gameDifficulties } from "../src/GameDifficulty";
import { loadDPTable } from "../scripts/research-v5/load-dp";
import { aiReplayGame, duelDecomposition, onlineGame, soloDecomposition, soloGame } from "./helpers/review-decomposition";

/**
 * REV-MATH (docs/review/REVIEW2-METRICS.md): the value decomposition the REVIEW-2 waterfall relies on.
 * 1인: start − Σloss + Σfirst-roll luck + Σre-roll luck = final score, exactly.
 * 1:1: per seat, start + own terms + the change outside its own turns + tail = result (0 / 0.5 / 1), exactly;
 * turn by turn the outside change splits into the opponent's terms and a model handover gap that is NOT zero.
 */
const table = loadDPTable();
let config: V5Config;
beforeAll(async () => {
  setDPTable(table.buffer as ArrayBuffer);
  const wasm = readFileSync(new URL("../training/v6-wasm/pmf.wasm", import.meta.url));
  config = { bank: bankFromWasm(await buildBankWasm(wasm, table, { f32: true })), dpValue: dpFutureValue, endgame: "none" };
}, 60_000);

describe("1인 value decomposition", () => {
  it("closes exactly from the DP Expert start value to the final score", () => {
    for (const [seed, eps] of [[1, 0], [2, 0.05], [3, 0.15], [4, 0.35], [77, 0.1], [128, 0.5]] as const) {
      const match = soloGame(seed, eps);
      const report = createReviewReport(match, match.steps.map(assessSituation));
      const d = soloDecomposition(match, report);
      expect(d.start).toBeCloseTo(dpFutureValue((1 << categories.length) - 1, 0), 10);
      expect(d.start).toBeCloseTo(191.76088, 5);
      expect(Math.abs(d.residual)).toBeLessThan(1e-9);
      // Only forced records (a single legal option, e.g. the last open category after the third roll) are unassessed.
      const skipped = report.players[0].rounds.flatMap(({ actions }) => actions).filter(({ evaluation }) => evaluation.state === "unassessed");
      expect(skipped.every(({ evaluation }) => evaluation.state === "unassessed" && evaluation.reason === "no-distinct-choice")).toBe(true);
      if (eps === 0) expect(d.loss).toBe(0);
    }
  });
});

describe("1:1 value decomposition (product v5-R/v6 review values)", () => {
  const analyse = (match: ReviewMatch) => {
    const values = match.steps.map((step, i) => analyzeProductSituation(step, i, config));
    const openings = (match.unpairedFirstRolls ?? []).map((position) => analyzeProductOpening(position, config));
    return { values, openings, report: createReviewReport(match, values, undefined, openings) };
  };

  it("turn by turn: own + opponent terms leave exactly the handover model gap, and both seats mirror it", () => {
    for (const match of [aiReplayGame(1001, [0.05, 0]), aiReplayGame(1003, [0.3, 0.15]), onlineGame(1002, [0.15, 0.05], "turns")]) {
      const { values, openings, report } = analyse(match);
      const [a, b] = ([0, 1] as const).map((seat) => duelDecomposition(match, values, report, seat, openings));
      for (const d of [a, b]) {
        expect(d.simultaneous).toBe(false);
        expect(d.forfeited).toBe(false);
        expect(Math.abs(d.chain.residual)).toBeLessThan(1e-6);
        expect(Math.abs(d.game!.unexplained)).toBeLessThan(1e-6);
        expect(d.game!.residual).toBeCloseTo(d.game!.modelGap, 6);
      }
      // Both seats start from the same game-start value (50 %p each) and see the same gap with opposite sign.
      expect(a.game!.start + b.game!.start).toBeCloseTo(1, 9);
      expect(a.game!.start).toBeCloseTo(0.5, 5);
      expect(a.game!.modelGap + b.game!.modelGap).toBeCloseTo(0, 9);
      // The second seat's own first value already contains the first seat's opening turn.
      expect(b.chain.start).not.toBeCloseTo(0.5, 3);
    }
  });

  it("simultaneous: only the per-seat chain closes; automatic records carry a loss the report leaves unassessed", () => {
    const match = onlineGame(2, [0.1, 0.1], "simultaneous");
    expect(match.steps.some(({ automatic }) => automatic)).toBe(true);
    const { values, openings, report } = analyse(match);
    const ds = ([0, 1] as const).map((seat) => duelDecomposition(match, values, report, seat, openings));
    for (const d of ds) {
      expect(d.simultaneous).toBe(true);
      expect(d.game).toBeNull();
      expect(Math.abs(d.chain.residual)).toBeLessThan(1e-6);
    }
    const seat = match.steps.find(({ automatic }) => automatic)!.before.player;
    expect(report.players[seat].totals.unassessedActions).toBeGreaterThan(0);
    expect(ds[seat].chain.automaticLoss).toBeGreaterThanOrEqual(0);
  });

  it("forfeit: the result is decided after the last analysed value (tail), unpaired first rolls included", () => {
    const match = onlineGame(2, [0.1, 0.1], "resign");
    expect(match.unpairedFirstRolls?.length).toBe(1);
    const { values, openings, report } = analyse(match);
    for (const seat of [0, 1] as const) {
      const d = duelDecomposition(match, values, report, seat, openings);
      expect(d.forfeited).toBe(true);
      expect(Math.abs(d.chain.residual)).toBeLessThan(1e-6);
      expect(Math.abs(d.chain.tail)).toBeGreaterThan(0.01);
    }
  });
});

it("general screens name an AI seat by its public difficulty, never by the internal model", () => {
  expect(gameDifficulties.map(({ name, algorithm }) => [algorithm, name])).toEqual([
    ["Random", "매우 쉬움"], ["PPO", "쉬움"], ["Greedy", "보통"], ["Expectimax", "어려움"], ["Win DP v4-D", "매우 어려움"],
  ]);
  expect(aiSeatName("Win DP v4-D", "Win DP v4-D")).toBe("AI · 매우 어려움");
  expect(aiSeatName("AI (보통)")).toBe("AI · 보통");
  expect(aiSeatName("DP Expert")).toBe("AI · 매우 어려움");
});
