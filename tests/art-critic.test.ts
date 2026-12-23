import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
// @ts-expect-error plain JS module
import { answerProblems, decide, loadArt, readReviews, unblind } from "../scripts/gfx/critic.mjs";

const art = loadArt();
const side = (over: Record<string, string> = {}, verdict = "pass") => ({ axes: Object.fromEntries(art.axes.map((a: string) => [a, [over[a] ?? "좋음", "보이는 근거"]])), verdict });
const answer = (A: unknown, B: unknown, winner = "B", margin = "clear") => ({ A, B, winner, margin, worst: "왼쪽 아래" });
const rec = (method: string, candidate: string, pass: boolean, weak: string[] = [], view = "pc", critic = pass ? "pass" : "revise") => ({ method, candidate, view, pass, weak, critic, worst: "x", motionSeen: true });

describe("art critic", () => {
  it("un-blinds to the candidate and computes the pass from the axes, not from the critic's word", () => {
    const key = { next: "B", current: true };
    expect(unblind(answer(side({ form: "부족" }), side()), key, art)).toMatchObject({ pass: true, ahead: "clear" });
    expect(unblind(answer(side(), side({ light: "약함" })), key, art)).toMatchObject({ pass: false, weak: ["light"] });
    expect(unblind(answer(side(), side({ color: "약함" })), key, art).pass).toBe(true);
    expect(unblind(answer(side(), side({ color: "약함", nature: "약함" })), key, art).pass).toBe(false);
    expect(unblind(answer(side(), side(), "B", "slight"), key, art).pass).toBe(false);
    expect(unblind(answer(side(), side(), "A"), key, art)).toMatchObject({ pass: false, ahead: "behind" });
    expect(unblind(answer(side(), side({}, "change-method")), key, art).pass).toBe(false);
  });
  it("refuses an answer with a missing grade or reason", () => {
    const b = side(); (b.axes.light as string[])[1] = " ";
    expect(answerProblems(answer(side(), b), ["A", "B"], art)).toEqual(["B.light: 근거 없음"]);
    expect(answerProblems(answer(side({ motion: "미확인" }), side()), ["A", "B"], art)).toEqual([]);
    expect(answerProblems(answer(side({ form: "미확인" }), side()), ["A", "B"], art)).toHaveLength(1);
  });
  it("needs both views before it passes", () => {
    expect(decide([rec("mesh", "r1", true)], art).next).toBe("need-view");
    expect(decide([rec("mesh", "r1", true), rec("mesh", "r1", true, [], "phone")], art).next).toBe("pass");
    expect(decide([rec("mesh", "r1", true), rec("mesh", "r1", false, ["read"], "phone")], art).next).toBe("revise");
  });
  it("stops value tuning: same weak axis twice, three misses, or the critic naming the method", () => {
    expect(decide([rec("a", "r1", false, ["light"]), rec("a", "r2", false, ["form"])], art).next).toBe("revise");
    expect(decide([rec("a", "r1", false, ["light"]), rec("a", "r2", false, ["light"])], art).next).toBe("change-method");
    expect(decide([rec("a", "r1", false, ["light"]), rec("a", "r2", false, ["form"]), rec("a", "r3", false, ["space"])], art).next).toBe("change-method");
    expect(decide([rec("a", "r1", false, ["light"], "pc", "change-method")], art).next).toBe("change-method");
  });
  it("ends after three methods instead of looping or claiming completion", () => {
    const m = (x: string) => rec(x, "r1", false, ["form"], "pc", "change-method");
    expect(decide([m("a"), m("b")], art).next).toBe("change-method");
    expect(decide([m("a"), m("b"), m("c")], art).next).toBe("stop");
    expect(decide([m("a"), m("b"), rec("c", "r1", true), rec("c", "r1", true, [], "phone")], art).next).toBe("pass");
  });
  it("keeps the default baselines and the stored decisions consistent", () => {
    for (const v of ["pc", "phone"]) expect(existsSync(`docs/art/baseline/${v}-${art.baseline}.webp`)).toBe(true);
    for (const d of readReviews()) expect(d.decision).toEqual(decide(d.records, art));
  });
});
