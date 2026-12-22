/**
 * yahtzee-13@1 경기 상태기계(1~4명, 한 기기). 12칸 `multi-engine.ts`와 분리된 별도 구현이며 난수·주사위 규칙만 `engine.ts`의 것을
 * 그대로 쓴다. 기보·보상·AI와는 아직 연결하지 않는다(D-1580 단계 ③).
 */
import { playerRngSeed, random, type Die } from "../engine";
import { categories13, isFinished13, legal13, record13, total13, type Card13, type Category13 } from "./yahtzee13";

export type Game13 = {
  dice: Die[];
  order: number[];
  cards: Card13[];
  player: number;
  round: number;
  rolls: number;
  done: boolean;
  winners: number[];
  seed: number;
  rng: number[];
  actions: number;
};
export type Action13 = { type: "roll" } | { type: "hold"; ids: number[] } | { type: "score"; category: Category13 } | { type: "order"; ids: number[] };

export const ROUNDS13 = categories13.length;

export function createGame13(count: number, seed: number): Game13 {
  if (!Number.isInteger(count) || count < 1 || count > 4) throw Error("players must be 1-4");
  return {
    dice: Array.from({ length: 5 }, (_, id) => ({ id, value: 1, held: false })),
    order: [0, 1, 2, 3, 4],
    cards: Array.from({ length: count }, () => ({})),
    player: 0, round: 1, rolls: 0, done: false, winners: [],
    seed: seed >>> 0,
    rng: Array.from({ length: count }, (_, i) => playerRngSeed(seed, i)),
    actions: 0,
  };
}

export function transition13(state: Game13, action: Action13): Game13 {
  if (state.done) throw Error("game finished");
  if (action.type === "order") {
    if (action.ids.length !== 5 || new Set(action.ids).size !== 5 || action.ids.some((id) => !Number.isInteger(id) || id < 0 || id > 4)) throw Error("invalid order");
    return { ...state, order: [...action.ids] };
  }
  const next: Game13 = { ...state, dice: state.dice.map((d) => ({ ...d })), cards: [...state.cards], rng: [...state.rng], actions: state.actions + 1 };
  if (action.type === "roll") {
    if (next.rolls >= 3) throw Error("no rolls left");
    for (const die of next.dice) {
      if (!die.held || next.rolls === 0) {
        const [r, seed] = random(next.rng[next.player]);
        next.rng[next.player] = seed;
        die.value = 1 + Math.floor(r * 6);
      }
    }
    next.rolls++;
    return next;
  }
  if (action.type === "hold") {
    if (!next.rolls) throw Error("roll first");
    if (new Set(action.ids).size !== action.ids.length || action.ids.some((id) => !Number.isInteger(id) || id < 0 || id > 4)) throw Error("unknown die");
    next.dice.forEach((d) => { d.held = action.ids.includes(d.id); });
    return next;
  }
  if (!next.rolls) throw Error("roll first");
  next.cards[next.player] = record13(next.cards[next.player], next.dice.map((d) => d.value), action.category);
  if (next.cards.every(isFinished13)) {
    next.done = true;
    next.round = ROUNDS13;
    const points = next.cards.map(total13), top = Math.max(...points);
    next.winners = points.flatMap((p, i) => (p === top ? [i] : []));
  } else {
    next.player = (next.player + 1) % next.cards.length;
    next.round = Math.floor(next.cards.reduce((s, c) => s + categories13.filter((k) => c[k] !== undefined).length, 0) / next.cards.length) + 1;
    next.rolls = 0;
    next.dice.forEach((d) => { d.held = false; });
  }
  return next;
}

/** 지금 차례가 고를 수 있는 칸(조커 규칙 반영) */
export const choices13 = (state: Game13): Category13[] => (state.rolls ? legal13(state.cards[state.player], state.dice.map((d) => d.value)) : []);
