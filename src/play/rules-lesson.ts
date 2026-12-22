import { available, score, upper, type Card, type Category } from "../engine";
import { tr } from "../i18n/tm";

/**
 * RULES-TUTORIAL-1: the "pick the category" trial of the rules lesson. Every question is a fixed roll plus a score
 * sheet with some categories already filled; the learner chooses where to write the roll. Scores always come from the
 * real engine (`score`), so what the lesson says is what a game does. `answer` lists the accepted categories; when it
 * is left out, every open option that scores the most is accepted.
 */
export type TrialQuestion = {
  id: string;
  prompt: string;
  dice: number[];
  /** Categories already written on the sheet (cannot be used again). */
  filled: Card;
  /** The categories offered, locked ones included (they teach "one write per category"). */
  options: Category[];
  answer?: Category[];
  /** One sentence on why, shown after the right pick. */
  tip: string;
  /** Shown when a locked category is tapped. */
  showUpper?: boolean;
};

export const TRIAL: TrialQuestion[] = [
  { id: "straight", prompt: tr("5개가 이어진 눈이에요. 어디에 적을까요?"), dice: [2, 3, 4, 5, 6], filled: {}, options: ["small", "large", "choice"], tip: tr("5개 연속은 라지 스트레이트 30점이에요. 스몰은 4개만 이어져도 15점이에요.") },
  { id: "full", prompt: tr("3개와 2개가 같아요. 어디에 적을까요?"), dice: [3, 3, 5, 5, 5], filled: {}, options: ["fives", "full", "four"], tip: tr("같은 눈 3개와 2개는 풀 하우스, 합계 21점이에요. 포커는 같은 눈이 4개 이상이어야 해서 지금은 0점이에요.") },
  { id: "once", prompt: tr("요트는 이미 적었어요. 다섯 개가 모두 6이에요."), dice: [6, 6, 6, 6, 6], filled: { yacht: 50 }, options: ["yacht", "sixes", "four"], tip: tr("한 칸은 한 번만 쓸 수 있어요. 이미 쓴 요트 대신 6의 합 30점이나 포커 30점에 적어요.") },
  { id: "zero", prompt: tr("점수가 나는 칸이 없어요. 0점을 어디에 적을까요?"), dice: [1, 2, 2, 4, 6], filled: { aces: 3, deuces: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, small: 15, full: 21 }, options: ["four", "large", "yacht"], answer: ["yacht"], tip: tr("족보가 안 맞아도 한 칸에는 적어야 해요. 0점을 적을 땐 앞으로 만들기 가장 어려운 요트를 버려요.") },
  { id: "bonus", prompt: tr("상단 합계가 63점이 되면 보너스 35점이에요. 어디에 적을까요?"), dice: [5, 5, 5, 2, 3], filled: { aces: 3, deuces: 6, threes: 9, fours: 12 }, options: ["fives", "choice", "sixes"], answer: ["fives"], showUpper: true, tip: tr("초이스가 20점으로 더 높지만, 5를 3개 적어 15점이면 6을 3개(18점)만 더해도 63점이에요. 보너스를 노리고 적어요.") },
];

export const isOpen = (q: TrialQuestion, category: Category) => available(q.filled).includes(category);

/** Open options that count as the right pick. */
export function acceptedAnswers(q: TrialQuestion): Category[] {
  const open = q.options.filter((category) => isOpen(q, category));
  if (q.answer) return q.answer.filter((category) => open.includes(category));
  const top = Math.max(...open.map((category) => score(q.dice, category)));
  return open.filter((category) => score(q.dice, category) === top);
}

export const upperSoFar = (q: TrialQuestion) => upper(q.filled);
