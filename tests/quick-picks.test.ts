import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { categories, type Card } from "../src/engine";
import { QuickPicks, quickPickPlan, zeroPickHint } from "../src/QuickPicks";

// MOBILE-UX: the phone quick-pick row shows 0-point options when nothing scores.
const allBut = (...open: string[]): Card => Object.fromEntries(categories.filter((c) => !open.includes(c)).map((c) => [c, 0]));

describe("quickPickPlan", () => {
  it("keeps the scoring picks when something scores (highest first, at most 3)", () => {
    const plan = quickPickPlan([6, 6, 6, 6, 6], {}, 1, true);
    expect(plan.mode).toBe("score");
    expect(plan.options).toEqual([
      { c: "yacht", points: 50 },
      { c: "sixes", points: 30 },
      { c: "choice", points: 30 },
    ]);
  });

  it("never mixes 0-point options into a scoring row", () => {
    // aces open (scores 1) plus zero-only categories open
    const card = allBut("aces", "sixes", "yacht");
    const plan = quickPickPlan([1, 2, 2, 3, 3], card, 2, true);
    expect(plan).toEqual({ mode: "score", options: [{ c: "aces", points: 1 }] });
  });

  it("lists up to 3 open categories in sheet order for a 0 when nothing scores", () => {
    const card = allBut("sixes", "yacht", "fives", "large");
    const plan = quickPickPlan([1, 1, 2, 2, 3], card, 1, true);
    expect(plan.mode).toBe("zero");
    expect(plan.options).toEqual([
      { c: "fives", points: 0 },
      { c: "sixes", points: 0 },
      { c: "large", points: 0 },
    ]);
  });

  it("excludes recorded categories and shows fewer than 3 when fewer are open", () => {
    const plan = quickPickPlan([1, 1, 2, 2, 3], allBut("sixes"), 3, true);
    expect(plan).toEqual({ mode: "zero", options: [{ c: "sixes", points: 0 }] });
  });

  it("offers nothing before the first roll or off-turn", () => {
    expect(quickPickPlan([1, 1, 2, 2, 3], allBut("sixes"), 0, true).options).toEqual([]);
    expect(quickPickPlan([1, 1, 2, 2, 3], allBut("sixes"), 2, false).options).toEqual([]);
  });

  it("hints a re-roll while one is left, otherwise a forced 0", () => {
    expect(zeroPickHint(1)).toContain("다시 굴리거나");
    expect(zeroPickHint(2)).toContain("다시 굴리거나");
    expect(zeroPickHint(3)).not.toContain("다시 굴리");
    expect(zeroPickHint(3)).toContain("빈 족보에 0점");
  });
});

describe("QuickPicks markup", () => {
  const render = (values: number[], card: Card, rolls: number) => renderToStaticMarkup(createElement(QuickPicks, { values, card, rolls, canScore: true, onScore: () => {} }));

  it("renders the 0-point group with its note and labelled buttons, separate from the scoring group", () => {
    const html = render([1, 1, 2, 2, 3], allBut("sixes", "yacht"), 3);
    expect(html).toContain('aria-label="0점 기록 가능한 족보"');
    expect(html).toContain("quick-picks-zero");
    expect(html).toContain(zeroPickHint(3));
    expect(html).toContain("0점 기록");
    expect(html).not.toContain("추천 점수 바로 기록");
  });

  it("keeps the scoring group unchanged and without the note", () => {
    const html = render([6, 6, 6, 6, 6], {}, 1);
    expect(html).toContain('aria-label="추천 점수 바로 기록"');
    expect(html).not.toContain("quick-picks-hint");
  });

  it("reserves the empty row before a roll", () => {
    expect(render([1, 1, 2, 2, 3], {}, 0)).toContain("quick-picks-empty");
  });
});
