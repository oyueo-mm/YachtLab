// MULTI-REVIEW-1 (research prototype, not imported by the product).
// Exact single-turn tableau with action values: given the value of recording category c with raw points p
// (`val[c*64 + p]`, larger is better), solve three rolls by backward induction over the 252 dice multisets.
// The same recursion as src/research-v6/turn.ts, extended to return the value of every legal choice so a
// decision can be graded (loss) and the roll that follows it can be graded (luck).
import { CHILD, FULL, HOLD_LIST, HOLD_START, OFFSET, PARTIAL, POINTS, PROB, chance } from "../../research-v5/kernel";
import kernel from "../../dp-kernel.json";

const fullKey = new Map<string, number>();
const partialKey = new Map<string, number>();
kernel.states.forEach((state, i) => {
  const key = state.join("");
  partialKey.set(key, i);
  if (i >= OFFSET) fullKey.set(key, i - OFFSET);
});
const sortedKey = (values: readonly number[]) => [...values].sort((a, b) => a - b).join("");

/** Index (0..251) of a roll of five dice, in the kernel's order. */
export function diceIndex(values: readonly number[]): number {
  const index = fullKey.get(sortedKey(values));
  if (index === undefined) throw Error("dice must be five values 1..6");
  return index;
}
/** Index (0..461) of the multiset of kept dice (empty keep = 0, keep all five = 210 + diceIndex). */
export function keepIndex(values: readonly number[]): number {
  const index = partialKey.get(sortedKey(values));
  if (index === undefined) throw Error("invalid kept dice");
  return index;
}
/** Dice values of a full multiset index (ascending). */
export const diceValues = (d: number): number[] => kernel.states[OFFSET + d] as number[];

/** Rerolls left: 0, 1 or 2. `best[r][d]` = value at dice d with r rerolls left, optimal play this turn. */
export class Tableau {
  stop = new Float64Array(FULL);
  stopCat = new Int16Array(FULL);
  best = [new Float64Array(FULL), new Float64Array(FULL), new Float64Array(FULL)];
  /** `hold[r][h]` = value of keeping partial multiset h and rerolling the rest with r rerolls left in total (r = 1, 2). */
  hold = [new Float64Array(PARTIAL), new Float64Array(PARTIAL), new Float64Array(PARTIAL)];
  start = 0;
  mask = 0;
}

export function solveTurn(mask: number, val: Float64Array, t: Tableau = new Tableau()): Tableau {
  t.mask = mask;
  for (let d = 0; d < FULL; d++) {
    let best = -Infinity, bc = -1;
    for (let c = 0; c < 12; c++) {
      if (!(mask & (1 << c))) continue;
      const v = val[c * 64 + POINTS[d * 12 + c]];
      if (v > best) { best = v; bc = c; }
    }
    t.stop[d] = best; t.stopCat[d] = bc;
  }
  t.best[0].set(t.stop);
  for (let r = 1; r <= 2; r++) {
    chance(t.best[r - 1], t.hold[r]);
    for (let d = 0; d < FULL; d++) {
      let best = t.stop[d];
      for (let i = HOLD_START[d], end = HOLD_START[d + 1] - 1; i < end; i++) {
        const v = t.hold[r][HOLD_LIST[i]];
        if (v > best) best = v;
      }
      t.best[r][d] = best;
    }
  }
  let s = 0;
  for (let d = 0; d < FULL; d++) s += PROB[d] * t.best[2][d];
  t.start = s;
  return t;
}

export type Choice = { type: "score"; category: number } | { type: "keep"; kept: number };
export type Option = { choice: Choice; value: number };

/** Every legal choice at dice d with `rerolls` rerolls left (0..2) and its value. */
export function optionsAt(t: Tableau, val: Float64Array, d: number, rerolls: number): Option[] {
  const out: Option[] = [];
  for (let c = 0; c < 12; c++) if (t.mask & (1 << c)) out.push({ choice: { type: "score", category: c }, value: val[c * 64 + POINTS[d * 12 + c]] });
  if (rerolls > 0) {
    for (let i = HOLD_START[d], end = HOLD_START[d + 1] - 1; i < end; i++) out.push({ choice: { type: "keep", kept: HOLD_LIST[i] }, value: t.hold[rerolls][HOLD_LIST[i]] });
    // Keeping all five dice spends a roll without changing the dice.
    out.push({ choice: { type: "keep", kept: OFFSET + d }, value: t.best[rerolls - 1][d] });
  }
  return out;
}
export { CHILD, PROB };
