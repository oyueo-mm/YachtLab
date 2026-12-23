import { describe, expect, it } from "vitest";
import { createGame13, choices13, transition13, type Action13, type Game13 } from "../src/rules/game13";
import { appendAction13, newReplay13, parseReplay13, seek13, validateReplay13 } from "../src/rules/replay13";
import { total13 } from "../src/rules/yahtzee13";

/** Plays a whole game: roll once, take the first legal category. */
function play(count: number, seed: number) {
  let state: Game13 = createGame13(count, seed);
  let replay = newReplay13(state, Array.from({ length: count }, (_, i) => "P" + (i + 1)), "t");
  const act = (a: Action13) => { state = transition13(state, a); replay = appendAction13(replay, a); };
  while (!state.done) { act({ type: "roll" }); act({ type: "score", category: choices13(state)[0] }); }
  return { state, replay };
}

describe("YachtLab-13-v1 기보", () => {
  it("끝까지 둔 기보는 검증을 통과하고 JSON 왕복 뒤에도 같다", () => {
    const { state, replay } = play(2, 7);
    expect(replay.metadata.ruleVersion).toBe("YachtLab-13-v1");
    const back = parseReplay13(JSON.stringify(replay));
    expect(back.finalState).toEqual(state);
    expect(back.finalState.cards.map(total13)).toEqual(state.cards.map(total13));
  });
  it("seek13: 처음은 빈 판, 끝은 최종 상태, 중간은 행동 수만큼", () => {
    const { state, replay } = play(3, 11);
    expect(seek13(replay, 0).cards.every((c) => Object.keys(c).length === 0)).toBe(true);
    expect(seek13(replay, replay.actions.length)).toEqual(state);
    expect(seek13(replay, 1).rolls).toBe(1);
    expect(() => seek13(replay, replay.actions.length + 1)).toThrow();
  });
  it("조작된 기보는 거절한다(최종 상태·행동·규칙 버전·형식)", () => {
    const { replay } = play(2, 3);
    const clone = () => JSON.parse(JSON.stringify(replay));
    const a = clone(); a.finalState.cards[0].aces = 5; expect(() => validateReplay13(a)).toThrow();
    const b = clone(); b.actions[1] = { type: "score", category: "nope" }; expect(() => validateReplay13(b)).toThrow();
    const c = clone(); c.metadata.ruleVersion = "YachtLab-12-multi-v2"; expect(() => validateReplay13(c)).toThrow();
    const d = clone(); d.format = "YachtLabMultiReplay"; expect(() => validateReplay13(d)).toThrow();
    const e = clone(); e.actions.reverse(); expect(() => validateReplay13(e)).toThrow();
    expect(() => parseReplay13("not json")).toThrow();
  });
  it("12칸 기보 형식은 13칸 검증기가 받지 않는다", () => {
    expect(() => validateReplay13({ format: "YachtLabMultiReplay", version: 2, metadata: { ruleVersion: "YachtLab-12-multi-v2" } })).toThrow();
  });
});
