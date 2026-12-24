import { available, categories, score, upper, type Card, type Category } from "../engine";
import { comboDiceIds } from "../combo";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * RULES-TUTORIAL-2: the content of the rules lesson. Every score, "does it fit" decision and highlighted die comes from
 * the real engine (`score`, `comboDiceIds`); the text only describes what the engine already decides. The unit test
 * (tests/rules-lesson.test.ts) pins each example to its claim.
 */
export const UPPER = categories.slice(0, 6) as readonly Category[];
export const LOWER = ["choice", "four", "full", "small", "large", "yacht"] as const;
export type LowerCategory = (typeof LOWER)[number];

export const asDice = (values: number[]) => values.map((value, id) => ({ id, value }));
export const highlighted = (values: number[], category: Category) => comboDiceIds(asDice(values), category);

/** "1+3+4+5+6 = 19점" style calculation shown next to a lower-section example. */
export function calc(values: number[], category: Category): string {
  const points = score(values, category);
  const sum = values.join("+");
  if (category === "choice") return tr("{p0} = {p1}점", { p0: sum, p1: points });
  if (points === 0) return tr("조건이 안 맞아서 0점");
  if (category === "four" || category === "full") return tr("{p0} = {p1}점", { p0: sum, p1: points });
  const faceIndex = UPPER.indexOf(category);
  if (faceIndex >= 0) return tr("{p0}×{p1} = {p2}점", { p0: faceIndex + 1, p1: values.filter((v) => v === faceIndex + 1).length, p2: points });
  return tr("고정 {p0}점", { p0: points });
}

export type Example = { dice: number[]; note: string };
export type LowerLesson = { category: LowerCategory; rule: string; fits: Example[]; fails: Example[] };

export const LOWER_LESSONS: LowerLesson[] = live(() => ([
  {
    category: "choice",
    rule: tr("조건 없이 주사위 5개의 눈을 모두 더해요."),
    fits: [
      { dice: [1, 3, 4, 5, 6], note: tr("어떤 조합이든 합계가 점수예요.") },
      { dice: [1, 1, 1, 1, 1], note: tr("눈이 낮아도 기록할 수 있어요. 점수가 낮을 뿐이에요.") },
    ],
    fails: [],
  },
  {
    category: "four",
    rule: tr("같은 눈이 4개 이상이면 5개의 눈을 모두 더해요."),
    fits: [
      { dice: [5, 5, 2, 5, 5], note: tr("5가 4개예요. 남은 2도 합계에 들어가요.") },
      { dice: [6, 6, 6, 6, 6], note: tr("5개가 같아도 포커로 기록할 수 있어요.") },
    ],
    fails: [{ dice: [5, 5, 5, 2, 2], note: tr("같은 눈이 3개뿐이라 0점이에요.") }],
  },
  {
    category: "full",
    rule: tr("같은 눈 3개와 다른 같은 눈 2개가 함께 있으면 5개의 눈을 모두 더해요."),
    fits: [{ dice: [3, 6, 3, 6, 3], note: tr("3이 3개, 6이 2개예요. 순서는 상관없어요.") }],
    fails: [
      { dice: [4, 4, 4, 4, 4], note: tr("5개가 모두 같으면 풀 하우스가 아니에요. 요트예요.") },
      { dice: [3, 3, 3, 6, 5], note: tr("3개와 짝을 이룬 2개가 없어요.") },
    ],
  },
  {
    category: "small",
    rule: tr("이어지는 눈 4개(1-2-3-4, 2-3-4-5, 3-4-5-6)가 있으면 15점이에요."),
    fits: [
      { dice: [2, 3, 4, 2, 5], note: tr("2-3-4-5가 이어져요. 겹친 눈은 괜찮아요.") },
      { dice: [2, 3, 4, 5, 6], note: tr("5개가 이어져도 스몰로 기록할 수 있어요.") },
    ],
    fails: [{ dice: [1, 2, 3, 5, 6], note: tr("1-2-3 뒤가 끊겨서 4개가 안 이어져요.") }],
  },
  {
    category: "large",
    rule: tr("이어지는 눈 5개(1-2-3-4-5, 2-3-4-5-6)면 30점이에요."),
    fits: [
      { dice: [5, 2, 6, 4, 3], note: tr("순서가 섞여도 2부터 6까지 모두 있어요.") },
      { dice: [1, 2, 3, 4, 5], note: tr("1부터 5도 라지예요.") },
    ],
    fails: [{ dice: [1, 2, 3, 4, 6], note: tr("4개만 이어져요. 스몰은 되지만 라지는 안 돼요.") }],
  },
  {
    category: "yacht",
    rule: tr("주사위 5개가 모두 같은 눈이면 50점이에요."),
    fits: [{ dice: [4, 4, 4, 4, 4], note: tr("가장 높은 점수예요.") }],
    fails: [{ dice: [4, 4, 4, 4, 2], note: tr("4개뿐이에요. 포커로는 기록할 수 있어요.") }],
  },
]));

/** Stage 2: the roll the upper-section lesson explains. */
export const UPPER_DEMO = [6, 2, 6, 3, 6];

/** Stage 4: which categories fit a roll. The answer is whatever the engine scores above 0. */
export type JudgeQuestion = { dice: number[]; options: LowerCategory[]; tip: string };
export const JUDGE: JudgeQuestion[] = live(() => ([
  { dice: [2, 3, 4, 5, 6], options: ["choice", "small", "large", "yacht"], tip: tr("이어진 5개는 스몰과 라지 모두 성립해요. 초이스는 늘 성립해요.") },
  { dice: [3, 3, 3, 6, 6], options: ["choice", "four", "full", "yacht"], tip: tr("3개와 2개가 있으니 풀 하우스, 합계는 초이스로도 기록돼요.") },
  { dice: [5, 5, 5, 5, 5], options: ["choice", "four", "full", "yacht"], tip: tr("5개가 같으면 요트와 포커가 성립해요. 풀 하우스는 아니에요.") },
  { dice: [1, 2, 3, 4, 6], options: ["choice", "small", "large", "full"], tip: tr("1-2-3-4가 이어지니 스몰이에요. 라지에는 한 개가 모자라요.") },
  { dice: [2, 2, 5, 5, 6], options: ["choice", "four", "full", "small"], tip: tr("같은 눈 2개씩은 풀 하우스가 아니에요. 지금은 초이스만 성립해요.") },
]));
export const fitting = (q: JudgeQuestion) => q.options.filter((category) => score(q.dice, category) > 0);

export const WHY_NOT: Record<LowerCategory, string> = live(() => ({
  choice: tr("항상 성립해요."),
  four: tr("같은 눈이 4개 이상 필요해요."),
  full: tr("같은 눈 3개와 다른 같은 눈 2개가 필요해요."),
  small: tr("이어지는 눈 4개가 필요해요."),
  large: tr("이어지는 눈 5개가 필요해요."),
  yacht: tr("5개가 모두 같아야 해요."),
}));

/** Stage 5: situations where the sheet matters. */
export type SheetQuestion = {
  id: string;
  prompt: string;
  dice: number[];
  filled: Card;
  options: Category[];
  /** Accepted open categories; left out = every open option that scores the most. */
  answer?: Category[];
  tip: string;
  /** Shown after a wrong pick (why that cell is not the best one). */
  hint?: string;
  showUpper?: boolean;
};
export const SHEET: SheetQuestion[] = live(() => ([
  { id: "once", prompt: tr("요트는 이미 적었어요. 다섯 개가 모두 6이에요."), dice: [6, 6, 6, 6, 6], filled: { yacht: 50 }, options: ["yacht", "sixes", "four"], hint: tr("이미 적은 칸이거나 더 낮은 점수예요. 아직 비어 있는 칸 중 가장 높은 점수를 찾아요."), tip: tr("한 칸은 한 번만 쓸 수 있어요. 이미 쓴 요트 대신 헥사·초이스·포커 30점에 적어요.") },
  { id: "zero", prompt: tr("점수가 나는 칸이 없어요. 0점을 어디에 적을까요?"), dice: [1, 2, 2, 4, 6], filled: { aces: 3, deuces: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, small: 15, full: 21 }, options: ["four", "large", "yacht"], answer: ["yacht"], hint: tr("그 칸은 앞으로 점수를 낼 수 있어요. 점수가 날 가능성이 낮은 칸에 0점을 버려요."), tip: tr("맞는 족보가 없어도 한 칸에는 적어야 해요. 0점은 앞으로 만들기 가장 어려운 요트에 적어요.") },
  { id: "bonus", prompt: tr("지금 초이스가 20점으로 가장 높아요. 어디에 적을까요?"), dice: [5, 5, 5, 2, 3], filled: { aces: 3, deuces: 6, threes: 9, fours: 12 }, options: ["fives", "choice", "sixes"], answer: ["fives"], hint: tr("지금은 높아 보여도 상단 63점 보너스(+35)를 놓칠 수 있어요. 상단 칸을 눈 3개씩 채우는 쪽이 이득이에요."), showUpper: true, tip: tr("펜타 15점을 적으면 헥사 3개(18점)만 더해도 63점이에요. 점수가 낮아도 보너스를 노려 적는 게 이득이에요.") },
]));
export const isOpen = (q: Pick<SheetQuestion, "filled">, category: Category) => available(q.filled).includes(category);
export function acceptedAnswers(q: SheetQuestion): Category[] {
  const open = available(q.filled);
  if (q.answer) return q.answer.filter((category) => open.includes(category));
  const top = Math.max(...open.map((category) => score(q.dice, category)));
  return open.filter((category) => score(q.dice, category) === top);
}
export const upperSoFar = (q: Pick<SheetQuestion, "filled">) => upper(q.filled);

/** Stage 5, keep practice: the dice to keep for a goal (the dice that make the combination, by id). */
export const KEEP_DEMO = { dice: [5, 5, 2, 5, 3], goal: "four" as Category, rollsLeft: 2 };
/** The dice that already make the goal (three 5s): keep them, roll the rest. */
export const keepAnswer = () => KEEP_DEMO.dice.map((value, id) => (value === 5 ? id : -1)).filter((id) => id >= 0);

/** Stage 5, "one roll, many categories": the roll shown against the whole sheet. */
export const MULTI_DEMO = [4, 4, 4, 4, 2];
