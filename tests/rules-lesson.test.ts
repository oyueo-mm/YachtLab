import { describe, expect, it } from "vitest";
import { score } from "../src/engine";
import { TRIAL, acceptedAnswers, isOpen, upperSoFar } from "../src/play/rules-lesson";

describe("RULES-TUTORIAL-1 trial", () => {
  it("every question has a valid roll, open answers and an engine-consistent expectation", () => {
    for (const q of TRIAL) {
      expect(q.dice).toHaveLength(5);
      expect(q.dice.every((v) => v >= 1 && v <= 6)).toBe(true);
      const answers = acceptedAnswers(q);
      expect(answers.length).toBeGreaterThan(0);
      for (const a of answers) expect(isOpen(q, a)).toBe(true);
      // a question that teaches "one write per category" really offers a locked option
      if (q.id === "once") expect(q.options.some((o) => !isOpen(q, o))).toBe(true);
    }
  });
  it("matches the facts the tips state", () => {
    const by = Object.fromEntries(TRIAL.map((q) => [q.id, q]));
    expect(score(by.straight.dice, "large")).toBe(30);
    expect(score(by.straight.dice, "small")).toBe(15);
    expect(acceptedAnswers(by.straight)).toEqual(["large"]);
    expect(score(by.full.dice, "full")).toBe(21);
    expect(score(by.full.dice, "four")).toBe(0);
    expect(acceptedAnswers(by.full)).toEqual(["full"]);
    expect(isOpen(by.once, "yacht")).toBe(false);
    expect(acceptedAnswers(by.once).sort()).toEqual(["four", "sixes"]);
    expect(score(by.once.dice, "sixes")).toBe(30);
    expect(score(by.once.dice, "four")).toBe(30);
    expect(by.zero.options.map((o) => score(by.zero.dice, o))).toEqual([0, 0, 0]);
    expect(acceptedAnswers(by.zero)).toEqual(["yacht"]);
    // bonus: 30 so far, +15 fives, +18 sixes = 63
    expect(upperSoFar(by.bonus)).toBe(30);
    expect(score(by.bonus.dice, "fives")).toBe(15);
    expect(score(by.bonus.dice, "choice")).toBe(20);
    expect(upperSoFar(by.bonus) + 15 + 18).toBe(63);
  });
});
