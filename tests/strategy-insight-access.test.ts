import { describe, expect, it } from "vitest";
import { decideInsightAccess, teaserOf, type AccessContext } from "../src/strategy/insight-access";
import type { Insight } from "../src/strategy/explain";

const ok: AccessContext = { flag: "on", member: true, entitled: true, answerReleased: true, withdrawn: false };

describe("PASS-1 insight access gate (prototype, not connected)", () => {
  it("serves the full insight only to an entitled member after the answer is released", () => {
    expect(decideInsightAccess(ok)).toEqual({ access: "full" });
  });
  it("is off unless the flag is exactly 'on'", () => {
    for (const flag of [undefined, "", "ON", "true", "1", " on"]) expect(decideInsightAccess({ ...ok, flag })).toEqual({ access: "none", reason: "off" });
  });
  it("never serves guests, withdrawn puzzles, or insights before the answer is released", () => {
    expect(decideInsightAccess({ ...ok, member: false })).toEqual({ access: "none", reason: "guest" });
    expect(decideInsightAccess({ ...ok, withdrawn: true })).toEqual({ access: "none", reason: "withdrawn" });
    expect(decideInsightAccess({ ...ok, answerReleased: false })).toEqual({ access: "none", reason: "answer-not-released" });
    expect(decideInsightAccess({ ...ok, answerReleased: false, entitled: true })).toEqual({ access: "none", reason: "answer-not-released" });
  });
  it("gives non-entitled members a teaser only", () => {
    expect(decideInsightAccess({ ...ok, entitled: false })).toEqual({ access: "teaser", reason: "not-entitled" });
  });
  it("a teaser carries kinds and labels only — no text, numbers, evidence or checks", () => {
    const insight: Insight = {
      claims: [
        { id: "need", kind: "need", text: "이기려면 53점", evidence: { need: 53 }, checks: ["x"] },
        { id: "bonus", kind: "bonus", text: "보너스 확률 88.8%", evidence: { pBonusA: 0.888 }, checks: ["exact"] },
        { id: "cf", kind: "counterfactual", text: "만약 … 바뀌어요", evidence: { newBest: "s:yacht" }, checks: ["re-solved"] },
      ],
      assumptions: [], rejected: [], ms: 1,
    };
    const t = teaserOf(insight);
    expect(t.count).toBe(2);
    const json = JSON.stringify(t);
    for (const secret of ["88.8", "0.888", "s:yacht", "53", "re-solved", "만약"]) expect(json).not.toContain(secret);
  });
});
