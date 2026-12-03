// MULTI-REVIEW-1 (research prototype, not imported by the product).
// Judgment loss and dice luck for 3- and 4-seat games, on the same model as the 1:1 product review:
//   value(choice) = E[ utility(my final total vs. every other seat's final total) ]
//   where this turn is played optimally for that utility and every seat (including me) continues as DP Expert.
// Opponent and own future scores come from the DP Expert PMF bank that the 1:1 review already builds on the device.
import { BONUS, POINTS, UPPER_CAP, canonicalUpper } from "../../research-v5/kernel";
import {
  SCORE_MAX, expectUtility, opponentUtility, standings,
  type FinalDist, type Metric, type SeatStanding,
} from "./utility";
import { Tableau, diceIndex, keepIndex, optionsAt, solveTurn, type Choice, type Option } from "./turn-values";

/** Source of "future gain" distributions of a seat in state (remaining mask, upper sum). */
export interface PmfSource { get(mask: number, upper: number): ArrayLike<number>; }

export type SeatState = { mask: number; upper: number; total: number };
export const seatKey = (s: SeatState) => `${s.mask}:${Math.min(UPPER_CAP, s.upper)}:${s.total}`;

/** One decision point (one dice state of one seat). `seats` is what the analysis may see: every seat's card. */
export type Step = {
  seat: number;
  round: number;
  /** Cards visible to the analysis. Sequential: now. Simultaneous: at the start of the round (rivals' same-round move is unknown). */
  seats: SeatState[];
  dice: number[];
  /** 0: first roll just happened (2 rerolls left) ... 2: last roll (no reroll). */
  rollsDone: 1 | 2 | 3;
  action: { type: "score"; category: number } | { type: "keep"; values: number[] };
  /** Dice after the reroll that `action` triggered (undefined for a score). */
  after?: number[];
  automatic?: true;
};

export type Evaluated = {
  step: Step;
  options: Option[];
  best: Option;
  actual: Option;
  /** best - actual, in utility units (credit 0..1, rank in places). */
  loss: number;
  /** Value of the roll that followed this decision relative to the expectation before it (+ lucky). */
  rerollLuck?: number;
  /** For the first roll of a turn: value of the dice relative to the pre-roll expectation. */
  firstLuck?: number;
  preRoll?: number;
  /** Number of distinct choices; with a single choice nothing is graded. */
  choices: number;
};

export type ReviewOptions = { metric: Metric; bank: PmfSource };

const finalDist = (s: SeatState, bank: PmfSource): FinalDist => ({ base: s.total, pmf: bank.get(s.mask, Math.min(UPPER_CAP, s.upper)) });

export function gain(c: number, p: number, upper: number) {
  return p + (c < 6 && upper < UPPER_CAP && upper + p >= UPPER_CAP ? BONUS : 0);
}

const rawPoints: number[][] = (() => {
  const sets: Set<number>[] = Array.from({ length: 12 }, () => new Set());
  for (let d = 0; d < 252; d++) for (let c = 0; c < 12; c++) sets[c].add(POINTS[d * 12 + c]);
  return sets.map((s) => [...s].sort((a, b) => a - b));
})();

/** Value of recording category c with raw points p, for every reachable (c, p). */
export function leafValues(me: SeatState, util: Float64Array, bank: PmfSource, val = new Float64Array(12 * 64)): Float64Array {
  val.fill(-Infinity);
  for (let c = 0; c < 12; c++) {
    if (!(me.mask & (1 << c))) continue;
    const next = me.mask ^ (1 << c);
    for (const p of rawPoints[c]) {
      const upper = c < 6 ? Math.min(UPPER_CAP, me.upper + p) : me.upper;
      val[c * 64 + p] = expectUtility(util, me.total + gain(c, p, me.upper), bank.get(next, canonicalUpper(next, upper)));
    }
  }
  return val;
}

/** Scratch reused between decisions of one turn: the tableau only depends on (cards seen, seat, metric). */
export class TurnCache {
  key = "";
  tableau = new Tableau();
  val = new Float64Array(12 * 64);
  util = new Float64Array(SCORE_MAX + 1);
  solves = 0;
}

export function solveFor(step: Step, opts: ReviewOptions, cache: TurnCache): Tableau {
  const key = `${opts.metric}|${step.seat}|${step.seats.map(seatKey).join(",")}`;
  if (cache.key !== key) {
    const me = step.seats[step.seat];
    const others = step.seats.flatMap((s, i) => (i === step.seat ? [] : [finalDist(s, opts.bank)]));
    opponentUtility(others, opts.metric, cache.util);
    leafValues(me, cache.util, opts.bank, cache.val);
    solveTurn(me.mask, cache.val, cache.tableau);
    cache.key = key;
    cache.solves++;
  }
  return cache.tableau;
}

const sameChoice = (a: Choice, b: Choice) => a.type === b.type && (a.type === "score" ? a.category === (b as typeof a).category : a.kept === (b as typeof a).kept);

export function evaluateStep(step: Step, opts: ReviewOptions, cache: TurnCache = new TurnCache()): Evaluated {
  const tab = solveFor(step, opts, cache);
  const d = diceIndex(step.dice);
  const rerolls = 3 - step.rollsDone;
  const options = optionsAt(tab, cache.val, d, rerolls);
  let best = options[0];
  for (const o of options) if (o.value > best.value) best = o;
  const wanted: Choice = step.action.type === "score" ? { type: "score", category: step.action.category } : { type: "keep", kept: keepIndex(step.action.values) };
  const actual = options.find((o) => sameChoice(o.choice, wanted));
  if (!actual) throw Error("action is not legal at this decision");
  const out: Evaluated = { step, options, best, actual, loss: Math.max(0, best.value - actual.value), choices: options.length };
  if (step.rollsDone === 1) { out.preRoll = tab.start; out.firstLuck = tab.best[2][d] - tab.start; }
  if (step.after) out.rerollLuck = tab.best[rerolls - 1][diceIndex(step.after)] - actual.value;
  return out;
}

/** Unassessed: single choice or recorded automatically. Matches the 1:1 grading rule. */
export const gradable = (e: Evaluated) => e.choices >= 2 && !e.step.automatic;

/** 1:1 accuracy formula (REVIEW2-METRICS §2): 100 * exp(-max(0, loss - tolerance) / scale), loss in percentage points. */
export function decisionAccuracy(lossPoints: number, tolerance = 0.25, scale = 10) {
  return 100 * Math.exp(-Math.max(0, lossPoints - tolerance) / scale);
}

export type SeatReview = { decisions: number; accuracy: number | null; loss: number; firstLuck: number; rerollLuck: number; luck: number };
export function summarizeSeat(rows: Evaluated[], seat: number, unit = 100, tolerance = 0.25, scale = 10): SeatReview {
  const own = rows.filter((r) => r.step.seat === seat);
  const graded = own.filter(gradable);
  const acc = graded.map((r) => decisionAccuracy(r.loss * unit, tolerance, scale));
  const firstLuck = own.reduce((s, r) => s + (r.firstLuck ?? 0), 0) * unit;
  const rerollLuck = own.reduce((s, r) => s + (r.rerollLuck ?? 0), 0) * unit;
  return {
    decisions: graded.length, accuracy: acc.length ? acc.reduce((a, b) => a + b, 0) / acc.length : null,
    loss: graded.reduce((s, r) => s + r.loss, 0) * unit, firstLuck, rerollLuck, luck: firstLuck + rerollLuck,
  };
}

export { standings, type SeatStanding };
