import type { Card, Category } from "../engine";

/**
 * DAILY-TUTORIAL-1 (D-1161): the hand-made practice puzzles of the 오늘의 요트 guide. They are local only: nothing is
 * sent to the server, so no puzzle submission, coin, quest, achievement or record can come from them. Each one is
 * checked against the DP solver in tests/daily-tutorial.test.ts, so the "correct" key is the real optimum.
 */
export type PracticeQuestion = {
  id: string;
  title: string;
  prompt: string;
  card: Card;
  dice: number[];
  rollsLeft: number;
  round: number;
  /** Accepted answers (canonical action keys: "k:<kept faces>" or "s:<category>"). */
  correct: string[];
  /** Short reason per answer kind, shown after answering. */
  why: string;
  /** Explanation for the typical wrong picks, keyed by action key. */
  wrong: Record<string, string>;
  fallbackWrong: string;
};

const filled = (entries: [Category, number][]): Card => Object.fromEntries(entries) as Card;

export const PRACTICE: PracticeQuestion[] = [
  {
    id: "keep",
    title: "남길 주사위 고르기",
    prompt: "굴림이 2번 남았어요. 어떤 주사위를 남기고 다시 굴릴까요?",
    card: {},
    dice: [5, 5, 5, 2, 3],
    rollsLeft: 2,
    round: 1,
    correct: ["k:555"],
    why: "같은 눈 5가 3개나 있어요. 이 셋을 남기고 나머지 둘을 굴리면 포커·풀 하우스·요트까지 노릴 수 있어요.",
    wrong: {
      "k:": "다섯 개를 모두 다시 굴리면 이미 가진 5 세 개를 버리게 돼요. 이미 모인 같은 눈은 남기는 편이 좋아요.",
    },
    fallbackWrong: "5 세 개가 가장 큰 기회예요. 필요 없는 2와 3만 다시 굴리는 편이 점수 기대치가 더 높아요.",
  },
  {
    id: "straight",
    title: "스트레이트 노리기",
    prompt: "굴림이 2번 남았어요. 어떤 주사위를 남길까요?",
    card: {},
    dice: [2, 3, 4, 5, 5],
    rollsLeft: 2,
    round: 1,
    correct: ["k:2345"],
    why: "2·3·4·5가 이어져 있어요. 5 하나만 다시 굴려 1이나 6이 나오면 라지 스트레이트(30점)가 되고, 지금도 스몰 스트레이트예요.",
    wrong: {
      "k:55": "5 한 쌍만 남기면 이미 이어진 2·3·4·5를 버리게 돼요.",
      "k:": "모두 다시 굴리면 이어진 네 개를 놓쳐요.",
    },
    fallbackWrong: "이어진 숫자 네 개(2·3·4·5)를 남기고 남는 한 개만 굴리는 편이 라지 스트레이트에 가장 가까워요.",
  },
  {
    id: "category",
    title: "기록할 칸 고르기",
    prompt: "굴림이 끝났어요. 어느 칸에 기록할까요? 아래 점수판에서 눌러 보세요.",
    card: filled([["small", 15], ["full", 25]]),
    dice: [2, 3, 4, 5, 6],
    rollsLeft: 0,
    round: 3,
    correct: ["s:large"],
    why: "2~6 다섯 개가 이어지면 라지 스트레이트 30점이에요. 스몰·풀 하우스는 이미 기록한 칸이에요.",
    wrong: {
      "s:choice": "초이스는 합계 20점이에요. 라지 스트레이트가 30점이라 더 높아요.",
    },
    fallbackWrong: "가장 높은 점수를 주는 칸은 라지 스트레이트(30점)예요.",
  },
];
