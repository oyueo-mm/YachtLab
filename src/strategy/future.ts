import kernel from "../dp-kernel.json";
import { forwardTurn, solveTurn, points, type TieBreak } from "./turn";
import { MAX_FUTURE, type Rules, type Table } from "./solve";

/**
 * Exact statistics of the FUTURE points (bonus included) from a card state (open mask, upper sum u) when every
 * remaining turn follows the table's expected-score-optimal policy: mean, second moment, bonus probability and —
 * for small remaining card sizes — the full distribution (PMF). All by exact probability propagation.
 */
export type Outcome = { c: number; p: number; prob: number };
export type Stats = { mean: number; m2: number; pBonus: number };

export const bonusGain = (c: number, u: number, p: number, rules: Rules) =>
  c < 6 && u < rules.threshold && Math.min(rules.threshold, u + p) === rules.threshold ? rules.bonus : 0;
export const nextU = (c: number, u: number, p: number, rules: Rules) => (c < 6 ? Math.min(rules.threshold, u + p) : u);

/** Value (future points) of recording category c now with multiset d, under table F. */
export const afterValue = (F: Table, rules: Rules, mask: number, u: number, d: number, c: number) => {
  const p = points(d, c);
  return p + bonusGain(c, u, p, rules) + F[(mask ^ (1 << c)) * 64 + nextU(c, u, p, rules)];
};

export class FutureModel {
  private stats = new Map<number, Stats>();
  private pmfs = new Map<number, Float64Array>();
  constructor(readonly table: Table, readonly rules: Rules, readonly tie: TieBreak = "first") {}

  policy(mask: number, u: number) {
    return solveTurn(mask, (d, c) => afterValue(this.table, this.rules, mask, u, d, c), this.tie);
  }

  /** Exact distribution of what a turn records, given the kept multiset and rerolls left AFTER the next roll. */
  outcomes(mask: number, u: number, keptIdx: number, levels: number): { list: Outcome[]; end: Float64Array; stopCat: Int8Array } {
    const pol = this.policy(mask, u);
    const end = forwardTurn(pol, keptIdx, levels);
    const agg = new Map<number, Outcome>();
    for (let d = 0; d < end.length; d++) {
      if (!end[d]) continue;
      const c = pol.stopCat[d], p = points(d, c), k = c * 64 + p;
      const o = agg.get(k);
      if (o) o.prob += end[d];
      else agg.set(k, { c, p, prob: end[d] });
    }
    return { list: [...agg.values()], end, stopCat: pol.stopCat };
  }

  /** Statistics of future points at the START of a turn (before its first roll). */
  state(mask: number, u: number): Stats {
    if (mask === 0) return { mean: 0, m2: 0, pBonus: u >= this.rules.threshold ? 1 : 0 };
    const key = mask * 64 + u;
    const hit = this.stats.get(key);
    if (hit) return hit;
    let mean = 0, m2 = 0, pBonus = 0;
    for (const o of this.outcomes(mask, u, 0, 2).list) {
      const nu = nextU(o.c, u, o.p, this.rules), x = o.p + bonusGain(o.c, u, o.p, this.rules);
      const s = this.state(mask ^ (1 << o.c), nu);
      mean += o.prob * (x + s.mean);
      m2 += o.prob * (x * x + 2 * x * s.mean + s.m2);
      pBonus += o.prob * s.pBonus;
    }
    if (u >= this.rules.threshold) pBonus = 1;
    const out = { mean, m2, pBonus };
    this.stats.set(key, out);
    return out;
  }

  /** Full distribution of future points at the start of a turn. Call only for small cards (≤ maxCats open). */
  pmf(mask: number, u: number): Float64Array {
    if (mask === 0) { const z = new Float64Array(MAX_FUTURE); z[0] = 1; return z; }
    const key = mask * 64 + u;
    const hit = this.pmfs.get(key);
    if (hit) return hit;
    const out = new Float64Array(MAX_FUTURE);
    for (const o of this.outcomes(mask, u, 0, 2).list) {
      const sub = this.pmf(mask ^ (1 << o.c), nextU(o.c, u, o.p, this.rules));
      const shift = o.p + bonusGain(o.c, u, o.p, this.rules);
      for (let i = 0; i + shift < MAX_FUTURE; i++) if (sub[i]) out[i + shift] += o.prob * sub[i];
    }
    this.pmfs.set(key, out);
    return out;
  }
}

export const popcount = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
export const kernelPoints = kernel.points;
