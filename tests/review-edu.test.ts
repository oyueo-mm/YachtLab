import { describe, expect, it } from "vitest";
import { autoPlan, differenceSteps, fullSteps, readTourState, saveTourState, TOUR_KEY, TARGETS } from "../src/review/edu/review-tour";
import { termText, type Term } from "../src/review/edu/glossary";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

describe("REVIEW-2 §9 review tutorial plan", () => {
  it("opens the full tour on the very first review, then only the difference note for the other kind", () => {
    expect(autoPlan({}, "solo")).toBe("full");
    expect(autoPlan({}, "match")).toBe("full");
    expect(autoPlan({ solo: "done" }, "solo")).toBeNull();
    expect(autoPlan({ solo: "skipped" }, "solo")).toBeNull();
    expect(autoPlan({ solo: "done" }, "match")).toBe("difference");
    expect(autoPlan({ match: "skipped" }, "solo")).toBe("difference");
    expect(autoPlan({ solo: "done", match: "skipped" }, "match")).toBeNull();
  });

  it("stores done and skipped per kind on this device, separately from other tours", () => {
    const store = memory();
    saveTourState("solo", "skipped", store);
    saveTourState("match", "done", store);
    expect(readTourState(store)).toEqual({ solo: "skipped", match: "done" });
    expect([...store.data.keys()]).toEqual([TOUR_KEY]);
    expect(TOUR_KEY).not.toBe("yachtlab.coach.v1");
  });

  it("keeps done when a later replay is skipped", () => {
    const store = memory();
    saveTourState("solo", "done", store);
    saveTourState("solo", "skipped", store);
    expect(readTourState(store)).toEqual({ solo: "done" });
  });

  it("survives broken or unavailable storage", () => {
    expect(readTourState({ getItem: () => "{oops" })).toEqual({});
    expect(readTourState({ getItem: () => { throw new Error("denied"); } })).toEqual({});
    expect(() => saveTourState("solo", "done", { getItem: () => null, setItem: () => { throw new Error("quota"); } })).not.toThrow();
  });

  it("has six steps in the §9 order, each pointing at an agreed anchor with a fallback", () => {
    for (const kind of ["solo", "match"] as const) {
      const steps = fullSteps(kind);
      expect(steps.map((s) => s.title)).toEqual(["게임 리뷰란?", "판단 정확도", "주사위 운", "경기 흐름", "실제 선택과 AI 추천", "주요 장면과 경기 복기"]);
      expect(steps.map((s) => s.target)).toEqual([TARGETS.summary, TARGETS.accuracy, TARGETS.luck, TARGETS.flow, TARGETS.choices, TARGETS.moments]);
      for (const s of steps) expect(s.target).toMatch(/^\[data-review-anchor="[a-z]+"\], \[data-review-tour="[a-z]+"\], /);
      // steps 4 and 6 let the user try the real control
      expect(steps.filter((s) => s.tryIt).map((s) => s.title)).toEqual(["경기 흐름", "주요 장면과 경기 복기"]);
    }
  });

  it("uses the unit and basis of the review kind", () => {
    const solo = fullSteps("solo"), match = fullSteps("match");
    expect(solo[2].body).toContain("점");
    expect(solo[2].body).not.toContain("%p");
    expect(match[2].body).toContain("%p");
    expect(solo[3].body).toContain("기대 최종 점수");
    expect(match[3].body).toContain("승리점수율");
    expect(match[3].body).toContain("0.5승");
    expect(differenceSteps("solo")).toHaveLength(1);
    expect(differenceSteps("solo")[0].body).toContain("기대 최종점수");
    expect(differenceSteps("match")[0].body).toContain("무승부 0.5");
  });

  it("never shows internal model names in the tutorial", () => {
    const text = JSON.stringify([fullSteps("solo"), fullSteps("match"), differenceSteps("solo"), differenceSteps("match")]);
    expect(text).not.toMatch(/DP Expert|v4-D|v5-R|Win DP/);
  });
});

describe("REVIEW-2 §8 glossary", () => {
  const terms: Term[] = ["accuracy", "luck", "loss", "expected", "winCredit", "estimate", "exact", "grades", "modelGap"];
  it("defines every term for both kinds without internal model names", () => {
    for (const solo of [true, false]) for (const term of terms) {
      const { title, body } = termText(term, solo);
      expect(title.length).toBeGreaterThan(0);
      expect(body.length).toBeGreaterThan(0);
      expect(body.join(" ")).not.toMatch(/DP Expert|v4-D|v5-R|Win DP/);
    }
  });
  it("switches the unit with the review kind", () => {
    expect(termText("luck", true).body.join(" ")).toContain("점");
    expect(termText("luck", true).body.join(" ")).not.toContain("%p");
    expect(termText("luck", false).body.join(" ")).toContain("%p");
    expect(termText("loss", false).body.join(" ")).toContain("승리점수율");
  });
  it("keeps the accuracy and win-credit meanings precise", () => {
    expect(termText("accuracy", true).body.join(" ")).toContain("승률이 아니에요");
    const win = termText("winCredit", false).body.join(" ");
    expect(win).toContain("무승부 0.5");
    expect(win).toContain("순수한 승리 확률과는 달라요");
  });
  it("lists every grade symbol", () => {
    const text = termText("grades", true).body.join(" ");
    for (const symbol of ["!!", "!", "★", "✓", "?!", "?", "??"]) expect(text).toContain(symbol);
  });
});
