import { describe, expect, it } from "vitest";
import { createGame, transition, type Game } from "../src/engine";
import type { Assessment, Position, ReviewMatch, Situation } from "../src/review/model";
import { createReviewReport } from "../src/review/report";
import { grades } from "../src/review/quality";
import { momentCards, momentTarget, rankedChoices, sceneKind, sceneRationale } from "../src/review/scene-model";

// REVIEW-2 REV-SCENE: key-scene cards and replay text are read from the report and the engine's options only.
const pos = ({ cards, dice, player, rolls, round }: Game): Position => ({ cards, dice, player, rolls, round });

function match(): ReviewMatch {
  let game = transition(createGame(5, true), { type: "roll" });
  const steps: Situation[] = [];
  steps.push({ before: pos(game), action: { type: "score", category: "choice" } });
  game = transition(game, { type: "score", category: "choice" });
  game = transition(game, { type: "roll" });
  steps.push({ before: pos(game), action: { type: "score", category: "aces" } });
  return { id: "m", players: ["가", "나"], scores: [10, 3], winners: [0], steps };
}

const value = (index: number, step: Situation, actual: number, ...others: [Situation["action"], number][]): Assessment => {
  const chosen = { action: step.action, expected: 0, winCredit: actual };
  return { index, options: [chosen, ...others.map(([action, winCredit]) => ({ action, expected: 0, winCredit }))], actual: chosen, loss: 0, exactness: "estimate" };
};
const yacht = { type: "score" as const, category: "yacht" as const };
const sixes = { type: "score" as const, category: "sixes" as const };

describe("REV-SCENE key scenes", () => {
  it("builds one list per type from the report and leaves a type without entries empty", () => {
    const m = match();
    const values = [value(0, m.steps[0], 0.7, [yacht, 0.4]), value(1, m.steps[1], 0.2, [yacht, 0.5])];
    const report = createReviewReport(m, values);
    const first = momentCards(m, report, values, 0);
    expect(first.good).toHaveLength(1);
    expect(first.good[0]).toMatchObject({ kind: "good", index: 0, round: 1 });
    expect(first.good[0].delta).toBeCloseTo(30, 8);
    expect(first.mistake).toEqual([]);
    // No rolls were assessed, so no luck scene is shown (not a 0-valued one).
    expect(first.lucky).toEqual([]);
    expect(first.unlucky).toEqual([]);
    const second = momentCards(m, report, values, 1);
    expect(second.good).toEqual([]);
    expect(second.mistake).toHaveLength(1);
    expect(second.mistake[0].delta).toBeCloseTo(-30, 8);
    expect(second.mistake[0].recommended).toContain("요트");
    expect(second.mistake[0].choice).toContain("에이스");
  });

  it("opens a first roll without its own action at the seat's first step of that round", () => {
    const m = match();
    expect(momentTarget(m, { index: 1, round: 1 }, 1)).toBe(1);
    expect(momentTarget(m, { index: null, round: 1 }, 1)).toBe(1);
    expect(momentTarget(m, { index: null, round: 9 }, 1)).toBeNull();
  });
});

describe("REV-SCENE replay text", () => {
  it("states the engine's comparison only: alternatives compared, gap and rank", () => {
    const m = match();
    const best = value(0, m.steps[0], 0.7, [yacht, 0.4], [sixes, 0.65]);
    const report = createReviewReport(m, [best]);
    const action = report.players[0].rounds[0].actions[0];
    const lines = sceneRationale(best, action, m.steps[0].before, m.steps[0].action, false);
    expect(lines[0]).toBe("AI가 비교한 선택 3가지 중 가장 유리한 선택이었어요.");
    expect(lines[1]).toMatch(/^다음으로 좋은 선택\(헥사 \(6\) \d+점\)보다 승리점수율이 5\.00%p 높아요\.$/);

    const worse = value(0, m.steps[0], 0.4, [yacht, 0.7], [sixes, 0.5]);
    const mistake = createReviewReport(m, [worse]).players[0].rounds[0].actions[0];
    const text = sceneRationale(worse, mistake, m.steps[0].before, m.steps[0].action, false);
    expect(text[0]).toBe("추천 선택이 승리점수율을 30.00%p 더 높게 평가받았어요.");
    expect(text[1]).toBe("AI가 비교한 선택 3가지 중 내 선택은 3번째였어요.");
  });

  it("says a recommended 0-point category is not a completed combination", () => {
    const m = match();
    const dice = m.steps[0].before.dice.map(({ value }) => value);
    const row = value(0, m.steps[0], 0.4, [yacht, 0.7]);
    const action = createReviewReport(m, [row]).players[0].rounds[0].actions[0];
    const lines = sceneRationale(row, action, m.steps[0].before, m.steps[0].action, false);
    if (new Set(dice).size > 1) expect(lines.at(-1)).toBe("추천은 요트 칸에 0점을 기록하는 선택이에요. 요트 족보가 완성됐다는 뜻은 아니에요.");
  });

  it("says nothing without an assessment and merges equal keeps", () => {
    const m = match();
    expect(sceneRationale(undefined, undefined, m.steps[0].before, m.steps[0].action, true)).toEqual([]);
    const position = m.steps[0].before;
    const [a, b] = position.dice;
    const row: Assessment = { index: 0, loss: 0, actual: { action: { type: "reroll", ids: [a.id] }, expected: 100 }, options: [
      { action: { type: "reroll", ids: [a.id] }, expected: 100 },
      { action: { type: "reroll", ids: [b.id] }, expected: 101 },
    ] };
    expect(rankedChoices(row, position, true)).toHaveLength(a.value === b.value ? 1 : 2);
    expect(sceneKind({ type: "score", category: "aces" })).toBe("점수 기록");
    expect(sceneKind({ type: "reroll", ids: [] })).toBe("주사위 재굴림");
  });

  it("keeps the grade symbols and uses the REVIEW-2 Korean names", () => {
    expect(Object.keys(grades)).toEqual(["!!", "!", "★", "✓", "?!", "?", "??"]);
    expect(Object.values(grades).map(({ label }) => label)).toEqual(["탁월한 판단", "훌륭한 판단", "최선의 선택", "좋은 선택", "아쉬운 선택", "실수", "큰 실수"]);
  });
});
