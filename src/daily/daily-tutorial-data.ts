import type { Card, Category } from "../engine";
import type { MessageKey } from "../i18n";

/**
 * DAILY-TUTORIAL-1 (D-1161): the hand-made practice puzzles of the 오늘의 요트 guide. They are local only: nothing is
 * sent to the server, so no puzzle submission, coin, quest, achievement or record can come from them. Each one is
 * checked against the DP solver in tests/daily-tutorial.test.ts, so the "correct" key is the real optimum.
 * Texts live in src/i18n/onboarding.ts.
 */
export type PracticeQuestion = {
  id: string;
  title: MessageKey;
  prompt: MessageKey;
  card: Card;
  dice: number[];
  rollsLeft: number;
  round: number;
  /** Accepted answers (canonical action keys: "k:<kept faces>" or "s:<category>"). */
  correct: string[];
  why: MessageKey;
  /** Explanation for the typical wrong picks, keyed by action key. */
  wrong: Record<string, MessageKey>;
  fallbackWrong: MessageKey;
};

const filled = (entries: [Category, number][]): Card => Object.fromEntries(entries) as Card;

export const PRACTICE: PracticeQuestion[] = [
  {
    id: "keep", title: "dtp.keep.title", prompt: "dtp.keep.prompt", card: {}, dice: [5, 5, 5, 2, 3], rollsLeft: 2, round: 1,
    correct: ["k:555"], why: "dtp.keep.why", wrong: { "k:": "dtp.keep.wrongAll" }, fallbackWrong: "dtp.keep.fallback",
  },
  {
    id: "straight", title: "dtp.straight.title", prompt: "dtp.straight.prompt", card: {}, dice: [2, 3, 4, 5, 5], rollsLeft: 2, round: 1,
    correct: ["k:2345"], why: "dtp.straight.why", wrong: { "k:55": "dtp.straight.wrongPair", "k:": "dtp.straight.wrongAll" }, fallbackWrong: "dtp.straight.fallback",
  },
  {
    id: "category", title: "dtp.category.title", prompt: "dtp.category.prompt", card: filled([["small", 15], ["full", 25]]), dice: [2, 3, 4, 5, 6], rollsLeft: 0, round: 3,
    correct: ["s:large"], why: "dtp.category.why", wrong: { "s:choice": "dtp.category.wrongChoice" }, fallbackWrong: "dtp.category.fallback",
  },
];
