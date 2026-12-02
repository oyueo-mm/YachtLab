import kernel from "../dp-kernel.json";
import { chanceValues } from "../dp";

/**
 * Shared strategy-analysis engine (EXPLAIN-2) — rules + exact solitaire DP.
 *
 * `solveTable` re-solves the whole-game expected-score DP for a (possibly modified) rule set so that the
 * engine can answer counterfactual rule questions ("would the best action change without the upper bonus?")
 * exactly. With the standard rules it must reproduce the shipped table (src/dp.ts) — see tests/strategy-engine.test.ts.
 * Nothing here retrains or changes any shipped model/table.
 */
export type Rules = { bonus: number; threshold: number };
export const STANDARD_RULES: Rules = { bonus: 35, threshold: 63 };
/** A future-value table: index mask * 64 + u (u = min(63, upper sum)); value = expected FUTURE points (bonus included). */
export type Table = ArrayLike<number>;

export const N_FULL = 252;
export const N_PARTIAL = 462;
export const MAX_FUTURE = 321; // 320 is the largest possible future score of an empty card

export function solveTable(rules: Rules = STANDARD_RULES): Float64Array {
  const F = new Float64Array(4096 * 64);
  const stop = new Float64Array(N_FULL);
  for (let mask = 1; mask < 4096; mask++) {
    const upperOpen = (mask & 63) !== 0;
    for (let u = 0; u < 64; u++) {
      if (!upperOpen && u > 0) {
        F[mask * 64 + u] = F[mask * 64];
        continue;
      }
      for (let d = 0; d < N_FULL; d++) {
        let best = -Infinity;
        for (let c = 0; c < 12; c++)
          if (mask & (1 << c)) {
            const p = kernel.points[d][c];
            const next = c < 6 ? Math.min(rules.threshold, u + p) : u;
            const v = p + (c < 6 && u < rules.threshold && next === rules.threshold ? rules.bonus : 0) + F[(mask ^ (1 << c)) * 64 + next];
            if (v > best) best = v;
          }
        stop[d] = best;
      }
      let values: ArrayLike<number> = stop;
      for (let r = 0; r < 2; r++) {
        const e = chanceValues(values);
        const next = new Float64Array(N_FULL);
        for (let d = 0; d < N_FULL; d++) {
          let best = stop[d];
          for (const h of kernel.holds[d]) if (e[h] > best) best = e[h];
          next[d] = best;
        }
        values = next;
      }
      F[mask * 64 + u] = chanceValues(values)[0];
    }
  }
  return F;
}
