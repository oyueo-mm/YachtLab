/**
 * yahtzee-13@1: 미국식 13칸 규칙(플레이테스트 요청). 12칸 `engine.ts`와 완전히 분리된 순수 모듈이며
 * 점수·AI 수치를 12칸과 섞지 않는다(AGENTS §6). 아직 UI·AI에 연결되지 않았다(`rulesets.ts`는 available:false).
 */
export const categories13 = [
  "aces", "deuces", "threes", "fours", "fives", "sixes",
  "three", "four", "full", "small", "large", "yahtzee", "chance",
] as const;
export type Category13 = (typeof categories13)[number];
export type Card13 = Partial<Record<Category13, number>> & { yahtzeeBonus?: number };

const UPPER = categories13.slice(0, 6);
const counts = (v: readonly number[]) => {
  if (v.length !== 5 || v.some((x) => !Number.isInteger(x) || x < 1 || x > 6)) throw Error("dice values must be integers 1-6");
  const c = Array<number>(7).fill(0);
  v.forEach((x) => c[x]++);
  return c;
};
const sumOf = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
const run = (c: number[], len: number) => [1, 2, 3, 4, 5, 6].some((s) => s + len - 1 <= 6 && Array.from({ length: len }, (_, n) => c[s + n]).every((x) => x > 0));
const isYahtzee = (v: readonly number[]) => counts(v).includes(5);

/** 조커 없이 칸 자체의 기본 점수 */
export function score13(values: readonly number[], category: Category13): number {
  const c = counts(values), sum = sumOf(values), i = UPPER.indexOf(category as (typeof UPPER)[number]);
  if (i >= 0) return c[i + 1] * (i + 1);
  switch (category) {
    case "three": return Math.max(...c) >= 3 ? sum : 0;
    case "four": return Math.max(...c) >= 4 ? sum : 0;
    case "full": return c.includes(3) && c.includes(2) ? 25 : 0;
    case "small": return run(c, 4) ? 30 : 0;
    case "large": return run(c, 5) ? 40 : 0;
    case "yahtzee": return c.includes(5) ? 50 : 0;
    case "chance": return sum;
    default: throw Error("unknown category");
  }
}

export const open13 = (card: Card13): Category13[] => categories13.filter((c) => card[c] === undefined);

/** 두 번째 이후 야추가 굴려졌고 야추 칸이 이미 채워진 상태인가(조커 규칙 적용 대상) */
export const isExtraYahtzee = (card: Card13, values: readonly number[]) => isYahtzee(values) && card.yahtzee !== undefined;

/**
 * 선택 가능한 칸. 정식 조커 규칙: 추가 야추는 ①같은 눈의 상단 칸이 비어 있으면 그 칸만, ②아니면 하단 빈 칸 전부,
 * ③하단도 없으면 상단 빈 칸 전부.
 */
export function legal13(card: Card13, values: readonly number[]): Category13[] {
  const open = open13(card);
  if (!isExtraYahtzee(card, values)) return open;
  const match = UPPER[values[0] - 1];
  if (open.includes(match)) return [match];
  const lower = open.filter((c) => !(UPPER as readonly string[]).includes(c));
  return lower.length ? lower : open;
}

/** 칸에 기록될 점수(조커 적용: 풀하우스 25·스몰 30·라지 40 고정) */
export function recordScore13(card: Card13, values: readonly number[], category: Category13): number {
  if (isExtraYahtzee(card, values) && !(UPPER as readonly string[]).includes(category)) {
    if (category === "full") return 25;
    if (category === "small") return 30;
    if (category === "large") return 40;
  }
  return score13(values, category);
}

/** 기록: 불법 칸이면 오류. 야추 칸이 50이면 추가 야추마다 보너스 +1(=100점)을 쌓는다. */
export function record13(card: Card13, values: readonly number[], category: Category13): Card13 {
  if (!legal13(card, values).includes(category)) throw Error("category not selectable");
  const next: Card13 = { ...card, [category]: recordScore13(card, values, category) };
  if (isExtraYahtzee(card, values) && card.yahtzee === 50) next.yahtzeeBonus = (card.yahtzeeBonus ?? 0) + 1;
  return next;
}

export const upper13 = (card: Card13) => UPPER.reduce((s, c) => s + (card[c] ?? 0), 0);
export const bonus13 = (card: Card13) => (upper13(card) >= 63 ? 35 : 0);
export const yahtzeeBonus13 = (card: Card13) => (card.yahtzeeBonus ?? 0) * 100;
export const total13 = (card: Card13) => categories13.reduce((s, c) => s + (card[c] ?? 0), 0) + bonus13(card) + yahtzeeBonus13(card);
export const isFinished13 = (card: Card13) => open13(card).length === 0;
