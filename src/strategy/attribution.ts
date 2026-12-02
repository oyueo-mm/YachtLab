import { categories } from "../engine";
import { actionValues, bestSet, posMask, posU, type ActionProfile, type Pos } from "./position";
import { FutureModel } from "./future";
import { solveTable, STANDARD_RULES, type Rules } from "./solve";
import { forEachBit } from "./util";

/**
 * Two kinds of "why" statements, kept strictly apart:
 *
 *  1. ACCOUNTING (arithmetic identity). The value gap between two actions is split by the category the turn ends up
 *     recording. The parts add up to the gap exactly (checked). It says WHERE the difference comes from; it does not
 *     claim that removing that part would change the decision.
 *  2. COUNTERFACTUAL (intervention on the model). Re-solve the game with one factor changed — the upper bonus set to
 *     0, or one open category already closed — and re-rank the actions. If the best action changes, the factor is
 *     DECISIVE for this decision under the model. Only this kind may be worded as "if … were not …, the best would be …".
 */
export type Driver = {
  c: number;
  probA: number;
  probB: number;
  /** Contribution to (qA − qB), measured against B's mean so the parts do not cancel trivially. */
  contribution: number;
};

export function drivers(A: ActionProfile, B: ActionProfile): { drivers: Driver[]; gap: number; residual: number } {
  const refB = B.q - B.base;
  const acc = (p: ActionProfile) => {
    const m = new Map<number, { prob: number; sum: number }>();
    for (const t of p.turn) {
      const e = m.get(t.c) ?? { prob: 0, sum: 0 };
      e.prob += t.prob;
      e.sum += t.prob * (t.value - refB);
      m.set(t.c, e);
    }
    return m;
  };
  const a = acc(A), b = acc(B);
  const out: Driver[] = [];
  for (const c of new Set([...a.keys(), ...b.keys()]))
    out.push({ c, probA: a.get(c)?.prob ?? 0, probB: b.get(c)?.prob ?? 0, contribution: (a.get(c)?.sum ?? 0) - (b.get(c)?.sum ?? 0) });
  out.sort((x, y) => Math.abs(y.contribution) - Math.abs(x.contribution));
  const gap = A.q - B.q;
  return { drivers: out, gap, residual: out.reduce((s, d) => s + d.contribution, 0) - gap };
}

export type Counterfactual = { factor: "bonus" | "close"; category?: number; best: string[]; changed: boolean };

/** Lazily-solved model with the upper bonus removed (one 13 s solve, shared). */
let noBonus: FutureModel | null = null;
export const noBonusModel = () => (noBonus ??= new FutureModel(solveTable({ ...STANDARD_RULES, bonus: 0 }), { ...STANDARD_RULES, bonus: 0 }));

export function bonusCounterfactual(pos: Pos, originalBest: string[]): Counterfactual {
  const v = actionValues(noBonusModel(), pos);
  const best = bestSet(v);
  return { factor: "bonus", best, changed: !best.some((k) => originalBest.includes(k)) };
}

/** "What if lower category c were already closed with 0 points?" — only cells the original best action does not itself record into. */
export function closeCounterfactuals(model: FutureModel, pos: Pos, originalBest: string[]): Counterfactual[] {
  const out: Counterfactual[] = [];
  const mask = posMask(pos);
  forEachBit(mask, (i) => {
    const c = categories[i];
    if (i < 6) return; // an upper cell closed with 0 points mostly destroys the bonus: that is the bonus counterfactual's job
    if (originalBest.includes("s:" + c)) return;
    if ((mask & (mask - 1)) === 0) return; // single open category: nothing left to compare
    // closing with 0 points leaves the upper sum unchanged, so only the open set differs
    const closed = { ...pos, card: { ...pos.card, [c]: 0 } };
    const values = actionValues(model, closed);
    if (!values.length) return;
    const best = bestSet(values);
    out.push({ factor: "close", category: i, best, changed: !best.some((k) => originalBest.includes(k)) });
  });
  return out;
}
