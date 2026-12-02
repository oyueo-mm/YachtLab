import kernel from "../dp-kernel.json";
import { chanceValues } from "../dp";
import { N_FULL } from "./solve";

/**
 * One turn under a stated policy, enumerated exactly (no sampling).
 *
 * A policy is defined by `valueAfter(d, c)` = value of recording category c with the final dice multiset d
 * (any objective: expected score, win probability, …). The turn solver derives the best stop/hold choice at every
 * multiset and reroll level by backward induction; `forwardTurn` then propagates probability mass through the
 * 3-roll tree and returns the exact distribution of the dice at the moment of recording.
 *
 * Tie-breaking (stated assumption): values within TIE_EPS count as equal; among equals stopping beats holding and the
 * lowest-index category/hold wins ("first"). "last" reverses that. Tie-breaks never change the VALUE of a position but
 * may change distributions (spread, reach, bonus probability) — tests/research measure how much.
 */
export const TIE_EPS = 1e-9;
export type TieBreak = "first" | "last";
const partialIndex = new Map(kernel.states.map((v, i) => [v.join(""), i]));
export const partialIdx = (faces: readonly number[]) => partialIndex.get([...faces].sort((a, b) => a - b).join(""))!;
export const fullIdx = (faces: readonly number[]) => partialIdx(faces) - 210;

/** R[h] = distribution of the 5-dice multiset after rerolling every die not in the kept multiset h. */
const R: Float64Array[] = (() => {
  const out: Float64Array[] = new Array(kernel.states.length);
  const dist = (h: number): Float64Array => {
    if (out[h]) return out[h];
    const v = new Float64Array(N_FULL);
    if (h >= 210) v[h - 210] = 1;
    else for (let f = 0; f < 6; f++) { const c = dist(kernel.children[h][f]); for (let d = 0; d < N_FULL; d++) v[d] += c[d] / 6; }
    return (out[h] = v);
  };
  for (let h = 0; h < kernel.states.length; h++) dist(h);
  return out;
})();
export const rollDistribution = (h: number) => R[h];

export type TurnPolicy = {
  stopCat: Int8Array;
  /** hold[L][d]: -1 = record now; 210+d = keep everything (identical to level L-1); otherwise the kept partial multiset. */
  hold: Int32Array[];
  value: Float64Array[];
};

export function solveTurn(mask: number, valueAfter: (d: number, c: number) => number, tie: TieBreak = "first"): TurnPolicy {
  const stopCat = new Int8Array(N_FULL);
  const stop = new Float64Array(N_FULL);
  const vals = new Float64Array(12);
  for (let d = 0; d < N_FULL; d++) {
    let max = -Infinity;
    for (let c = 0; c < 12; c++) {
      vals[c] = mask & (1 << c) ? valueAfter(d, c) : -Infinity;
      if (vals[c] > max) max = vals[c];
    }
    let bc = -1;
    for (let c = 0; c < 12; c++) if (vals[c] >= max - TIE_EPS && (bc < 0 || tie === "last")) bc = c;
    stop[d] = max; // the value is always the true maximum; the tie rule only picks WHICH equal-valued action is played
    stopCat[d] = bc;
  }
  const value = [stop];
  const hold = [new Int32Array(N_FULL).fill(-1)];
  for (let L = 1; L <= 2; L++) {
    const e = chanceValues(value[L - 1]);
    const next = new Float64Array(N_FULL);
    const ch = new Int32Array(N_FULL).fill(-1);
    for (let d = 0; d < N_FULL; d++) {
      let max = stop[d];
      for (const h of kernel.holds[d]) if (e[h] > max) max = e[h];
      next[d] = max;
      // candidates in order: stop, then holds; "first" plays the earliest within TIE_EPS of the maximum, "last" the latest
      let pick = stop[d] >= max - TIE_EPS ? -1 : -2;
      if (pick === -2 || tie === "last") for (const h of kernel.holds[d]) if (e[h] >= max - TIE_EPS && (pick === -2 || tie === "last")) pick = h;
      ch[d] = pick;
    }
    value.push(next);
    hold.push(ch);
  }
  return { stopCat, hold, value };
}

/** Exact distribution of the recorded dice, starting by rerolling everything outside `kept` with `levels` rerolls left afterwards. */
export function forwardTurn(policy: TurnPolicy, keptIdx: number, levels: number): Float64Array {
  let mass = Float64Array.from(R[keptIdx]);
  const end = new Float64Array(N_FULL);
  for (let L = levels; L >= 0; L--) {
    const next = new Float64Array(N_FULL);
    for (let d = 0; d < N_FULL; d++) {
      const m = mass[d];
      if (!m) continue;
      const ch = policy.hold[L][d];
      if (ch === -1) end[d] += m;
      else if (ch === 210 + d) next[d] += m;
      else { const r = R[ch]; for (let k = 0; k < N_FULL; k++) next[k] += m * r[k]; }
    }
    mass = next;
  }
  return end;
}

export const points = (d: number, c: number): number => kernel.points[d][c];
export const diceOf = (d: number): number[] => kernel.states[210 + d];
