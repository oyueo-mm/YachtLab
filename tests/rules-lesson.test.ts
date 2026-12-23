import { describe, expect, it } from "vitest";
import { score } from "../src/engine";
import { JUDGE, KEEP_DEMO, LOWER_LESSONS, MULTI_DEMO, SHEET, UPPER_DEMO, acceptedAnswers, calc, fitting, highlighted, isOpen, keepAnswer, upperSoFar } from "../src/play/rules-lesson";

describe("RULES-TUTORIAL-2 content matches the engine", () => {
  it("lower-section examples: fits score > 0, fails score 0, the OWNER table values", () => {
    for (const lesson of LOWER_LESSONS) {
      for (const e of lesson.fits) expect(score(e.dice, lesson.category), `${lesson.category} ${e.dice}`).toBeGreaterThan(0);
      for (const e of lesson.fails) expect(score(e.dice, lesson.category), `${lesson.category} ${e.dice}`).toBe(0);
    }
    const first = (c: string) => LOWER_LESSONS.find((l) => l.category === c)!.fits[0].dice;
    expect(score(first("choice"), "choice")).toBe(19);
    expect(score(first("four"), "four")).toBe(22);
    expect(score(first("full"), "full")).toBe(21);
    expect(score(first("small"), "small")).toBe(15);
    expect(score(first("large"), "large")).toBe(30);
    expect(score(first("yacht"), "yacht")).toBe(50);
    expect(calc(first("choice"), "choice")).toBe("1+3+4+5+6 = 19점");
  });
  it("highlights the dice that make each fitting example", () => {
    for (const lesson of LOWER_LESSONS) for (const e of lesson.fits) expect(highlighted(e.dice, lesson.category).length).toBeGreaterThan(0);
    expect(highlighted(UPPER_DEMO, "sixes")).toEqual([0, 2, 4]);
    expect(score(UPPER_DEMO, "sixes")).toBe(18);
  });
  it("judge questions: several categories can fit and the answer is the engine's", () => {
    expect(fitting(JUDGE[0]).sort()).toEqual(["choice", "large", "small"]);
    expect(fitting(JUDGE[2]).sort()).toEqual(["choice", "four", "yacht"]);
    expect(fitting(JUDGE[4])).toEqual(["choice"]);
    for (const q of JUDGE) expect(fitting(q).length).toBeGreaterThan(0);
  });
  it("practice situations", () => {
    expect(keepAnswer()).toEqual([0, 1, 3]);
    expect(KEEP_DEMO.dice.filter((v) => v === 5)).toHaveLength(3);
    expect(score(MULTI_DEMO, "four")).toBe(18);
    expect(score(MULTI_DEMO, "fours")).toBe(16);
    const by = Object.fromEntries(SHEET.map((q) => [q.id, q]));
    expect(isOpen(by.once, "yacht")).toBe(false);
    expect(acceptedAnswers(by.once).sort()).toEqual(["choice", "four", "sixes"]);
    expect(by.zero.options.map((o) => score(by.zero.dice, o))).toEqual([0, 0, 0]);
    expect(acceptedAnswers(by.zero)).toEqual(["yacht"]);
    expect(upperSoFar(by.bonus) + 15 + 18).toBe(63);
    expect(score(by.bonus.dice, "choice")).toBe(20);
  });
});
