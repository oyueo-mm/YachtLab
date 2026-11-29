import { describe, expect, it } from "vitest";
import { createGame, transition, type Game } from "../src/engine";
import type { Assessment, Position, ReviewMatch, Situation } from "../src/review/model";
import { createReviewReport } from "../src/review/report";
import { actionTags, decisionText, distributionBins, goodMoments, gradeCounts, matches, metricHelp, roundBars, scoreSeries, seatInfo, signed, timeline, winSeries } from "../src/review/view-model";
import { aiDisplayName, aiSeatName } from "../src/ai-display";
import { gameDifficulties } from "../src/GameDifficulty";
import { fromReplay } from "../src/review/sources";
import { newReplay } from "../src/replay";
import { categories as categoryList } from "../src/engine";

const pos = ({ cards, dice, player, rolls, round }: Game): Position => ({ cards, dice, player, rolls, round });

function match(names: [string, string] = ["요트", "요트"], extra: Partial<ReviewMatch> = {}): ReviewMatch {
  let game = transition(createGame(5, true), { type: "roll" });
  const steps: Situation[] = [];
  steps.push({ before: pos(game), action: { type: "score", category: "choice" } });
  game = transition(game, { type: "score", category: "choice" });
  game = transition(game, { type: "roll" });
  steps.push({ before: pos(game), action: { type: "score", category: "aces" } });
  return { id: "m", players: names, scores: [10, 3], winners: [0], steps, ...extra };
}

const value = (index: number, step: Situation, actual: number, other: number): Assessment => {
  const chosen = { action: step.action, expected: 0, winCredit: actual };
  const alt = { action: { type: "score" as const, category: step.action.type === "score" && step.action.category === "yacht" ? "aces" as const : "yacht" as const }, expected: 0, winCredit: other };
  return { index, options: [chosen, alt], actual: chosen, loss: 0, exactness: "estimate" };
};

describe("A5 review view model", () => {
  it("keeps equal names apart with seat roles and seat colours independent of grades", () => {
    const seats = seatInfo(match(["요트", "요트"], { me: 1 }));
    expect(seats.map(({ display }) => display)).toEqual(["요트 (선공)", "요트 (후공)"]);
    expect(seats.map(({ tone }) => tone)).toEqual(["opp", "me"]);
    expect(seatInfo(match(["가", "나"])).map(({ display }) => display)).toEqual(["가", "나"]);
    const solo = seatInfo({ ...match(), solo: true, players: ["혼자", ""] });
    expect(solo).toHaveLength(1);
    expect(solo[0].role).toBe("1인");
  });

  it("reads grades, filters and good moments from the report without inventing values", () => {
    const m = match();
    const values = [value(0, m.steps[0], 0.7, 0.4), value(1, m.steps[1], 0.2, 0.5)];
    const report = createReviewReport(m, values);
    const counts = gradeCounts(report, 0);
    const action0 = report.players[0].rounds[0].actions[0];
    expect(action0.evaluation.state).toBe("assessed");
    expect(actionTags(action0)).toContain("good");
    const action1 = report.players[1].rounds[0].actions[0];
    expect(actionTags(action1)).toContain("mistake");
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(1);
    const moments = goodMoments(m, report, values, 0);
    expect(moments).toHaveLength(1);
    expect(moments[0].margin).toBeCloseTo(30, 8);
    expect(goodMoments(m, report, values, 1)).toEqual([]);
    const items = timeline(m, report).flatMap(({ items }) => items);
    expect(items.filter((item) => matches(item, "mistake", "all")).map((item) => item.seat)).toEqual([1]);
    expect(items.filter((item) => matches(item, "all", 0))).toHaveLength(1);
    // Without rolls there is no luck: null, not 0.
    expect(roundBars(m, report, 0)[0].luck).toBeNull();
  });

  it("shows win credit from one seat's side and running scores from public cards", () => {
    const m = match(["가", "나"]);
    const values = [value(0, m.steps[0], 0.7, 0.4), value(1, m.steps[1], 0.2, 0.5)];
    expect(winSeries(m, values, 0).map(({ value }) => Math.round(value))).toEqual([70, 80]);
    expect(winSeries(m, values, 1).map(({ value }) => Math.round(value))).toEqual([30, 20]);
    expect(winSeries(m, values, 0).map(({ exactness }) => exactness)).toEqual(["estimate", "estimate"]);
    const exact = [{ ...values[0], exactness: "exact" as const }, values[1]];
    expect(winSeries(m, exact, 0).map(({ exactness }) => exactness)).toEqual(["exact", "estimate"]);
    expect(scoreSeries(m, 0)).toHaveLength(1);
    expect(scoreSeries(m, 0)[0].value).toBeGreaterThan(0);
  });

  it("lists timeline before analysis and formats signed values", () => {
    const m = match();
    const rounds = timeline(m);
    expect(rounds).toHaveLength(1);
    expect(rounds[0].items.every((item) => item.kind === "action" && !item.reviewed)).toBe(true);
    expect(signed(1.234)).toBe("+1.23");
    expect(signed(-0.001)).toBe("0.00");
    expect(signed(-2)).toBe("-2.00");
  });
});

describe("1-G simple review text and distribution", () => {
  it("explains a decision only from the report's own loss", () => {
    const assessed = (loss: number) => ({ state: "assessed" as const, exactness: "estimate" as const, recommended: { type: "score" as const, category: "aces" as const },
      actualValue: 40, bestValue: 40 + loss, loss, accuracy: 90, grade: "?" as const });
    expect(decisionText(assessed(0), false, true)).toBe("추천과 같은 선택이에요.");
    expect(decisionText(assessed(0), false, false)).toBe("추천과 다른 선택이지만 평가는 같아요.");
    expect(decisionText(assessed(3.456), false, false)).toBe("추천 선택이 승리점수율이 3.46%p 더 높았어요.");
    expect(decisionText(assessed(1.5), true, false)).toBe("추천 선택이 기대 최종점수가 1.50점 더 높았어요.");
    expect(decisionText({ state: "unassessed", reason: "automatic" }, false, false)).toContain("자동");
    expect(decisionText(undefined, false, false)).toBeUndefined();
    expect(metricHelp.value(false)).toContain("단순 승리 확률과는 달라요");
  });

  it("groups the score difference into bars without mixing a lead with a deficit and summarises the tails", () => {
    const dist = [{ difference: -300, mass: 1e-6 }, ...Array.from({ length: 121 }, (_, i) => ({ difference: i - 60, mass: 1 })), { difference: 280, mass: 1e-6 }];
    const view = distributionBins(dist)!;
    expect(view.bins.length).toBeLessThanOrEqual(30);
    expect(view.bins.find(({ side }) => side === "tie")).toMatchObject({ from: 0, to: 0 });
    for (const bin of view.bins) {
      if (bin.side === "behind") expect(bin.to).toBeLessThan(0);
      if (bin.side === "lead") expect(bin.from).toBeGreaterThan(0);
    }
    // The far tails are not drawn but still counted in the lead/tie/behind shares.
    expect(view.bins.some(({ from, to }) => from <= -300 && to >= -300)).toBe(false);
    expect(view.hidden).toBeGreaterThan(0);
    expect(view.lead + view.tie + view.behind).toBeCloseTo(1, 12);
    expect(view.bins.reduce((sum, { mass }) => sum + mass, 0) + view.hidden).toBeCloseTo(1, 12);
    expect(view.tie).toBeCloseTo(1 / (121 + 2e-6), 9);
    // A one-sided distribution draws only that side.
    const ahead = distributionBins([{ difference: 12, mass: 0.5 }, { difference: 14, mass: 0.5 }])!;
    expect(ahead.bins.every(({ side }) => side === "lead")).toBe(true);
    expect(ahead.lead).toBe(1);
    expect(distributionBins([])).toBeUndefined();
  });

  it("shows AI seats by difficulty, never by the internal model name", () => {
    expect(aiDisplayName("Win DP v4-D")).toBe("AI · 매우 어려움");
    expect(aiDisplayName("Greedy")).toBe("AI · 보통");
    expect(aiDisplayName("Random")).toBe("AI · 매우 쉬움");
    expect(aiDisplayName("PPO")).toBe("AI · 쉬움");
    expect(aiDisplayName("Expectimax")).toBe("AI · 어려움");
    expect(aiDisplayName("DP Expert")).toBe("AI · 매우 어려움");
    expect(aiDisplayName("어려움")).toBe("AI · 어려움");
    expect(aiDisplayName("Win DP v4")).toBe("AI");
    expect(aiSeatName("Win DP v4-D", "Win DP v4-D")).toBe("AI · 매우 어려움");
    expect(aiSeatName("AI · Greedy")).toBe("AI · 보통");
    expect(aiSeatName("AI (보통)")).toBe("AI · 보통");
    expect(seatInfo(match(["민수", "AI (보통)"])).map(({ display }) => display)).toEqual(["민수", "AI · 보통"]);
    // Every public difficulty maps to its own tier name.
    for (const { name, algorithm } of gameDifficulties) expect(aiDisplayName(algorithm)).toBe("AI · " + name);
  });

  it("names the AI seat of a device replay by difficulty", () => {
    let game = createGame(3, true);
    const replay = newReplay(game, [{ name: "나", type: "human" }, { name: "Win DP v4-D", type: "ai", algorithm: "Win DP v4-D" }]);
    while (!game.done) {
      game = transition(game, { type: "roll" });
      const open = categoryList.find((category) => game.cards[game.player][category] === undefined)!;
      game = transition(game, { type: "score", category: open });
    }
    const source = fromReplay({ ...replay, finalState: game });
    expect(typeof source).toBe("object");
    expect((source as ReviewMatch).players).toEqual(["나", "AI · 매우 어려움"]);
  });
});
