import { chanceValues } from "../dp";
import { available, categories, names, score, total, upper, type Card } from "../engine";
import { EndgameWin, keepLabel, keepOptions, maskOf, scoreLabel } from "../daily/puzzles/solver";
import { keepKey, scoreKey, type ActionKey } from "../daily/puzzles/types";
import { afterValue, bonusGain, FutureModel, nextU, popcount, type Outcome } from "./future";
import { forwardTurn, fullIdx, partialIdx, points, solveTurn } from "./turn";
import { MAX_FUTURE, type Rules } from "./solve";

/** A decision position: the card, the rolled dice and rerolls still allowed this turn (0 = must record). */
export type Pos = { card: Card; dice: number[]; rollsLeft: number };

/** Largest open-category count for which full score distributions are computed (memory/time bound). */
export const PMF_MAX_CATS = 8;

export type Realized = { c: number; p: number; prob: number; /** points + bonus + expected future from the next state */ value: number };
export type ActionProfile = {
  key: ActionKey;
  label: string;
  /** Expected FINAL total (card total so far included) under the continuation policy. */
  q: number;
  /** Standard deviation of the final total. */
  sd: number;
  /** Probability the upper bonus is (or becomes) earned. */
  pBonus: number;
  /** Distribution of FUTURE points (index = points, incl. bonus); null when the card is too large. */
  pmf: Float64Array | null;
  /** What this turn ends up recording (exact), most likely first. */
  turn: Realized[];
  /** Distribution of the 5 dice multiset at the moment of recording (index = multiset). */
  endDice: Float64Array | null;
  /** Total points already on the card. */
  base: number;
};

export const posMask = (p: Pos) => maskOf(p.card);
export const posU = (p: Pos) => Math.min(63, upper(p.card));

/** Legal action keys of a position, in the order of the shipped solver. */
export function legalActions(pos: Pos): { key: ActionKey; label: string; cat?: number; kept?: number[] }[] {
  const out: { key: ActionKey; label: string; cat?: number; kept?: number[] }[] = [];
  categories.forEach((c, i) => {
    if (pos.card[c] === undefined) out.push({ key: scoreKey(c), label: scoreLabel(c, score(pos.dice, c)), cat: i });
  });
  if (pos.rollsLeft > 0) for (const kept of keepOptions(pos.dice)) out.push({ key: keepKey(kept), label: keepLabel(kept), kept });
  return out;
}

/** Expected final totals of every legal action under table/rules (same numbers as expectedValues() with the shipped table). */
export function actionValues(model: FutureModel, pos: Pos) {
  const mask = posMask(pos), u = posU(pos), base = total(pos.card), F = model.table, rules = model.rules;
  const d = fullIdx(pos.dice);
  const pol = model.policy(mask, u);
  const e = pos.rollsLeft > 0 ? chanceValues(pol.value[pos.rollsLeft - 1]) : null;
  return legalActions(pos)
    .map((a) => ({
      key: a.key, label: a.label,
      value: base + (a.cat !== undefined ? afterValue(F, rules, mask, u, d, a.cat) : e![partialIdx(a.kept!)]),
    }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
}
export const bestSet = (values: { key: string; value: number }[], eps = 1e-9) => values.filter((v) => v.value >= values[0].value - eps).map((v) => v.key);

function fromOutcomes(model: FutureModel, mask: number, u: number, base: number, key: string, label: string, list: Outcome[], end: Float64Array | null, withPmf: boolean): ActionProfile {
  const rules = model.rules;
  let mean = 0, m2 = 0, pBonus = 0;
  const turn: Realized[] = [];
  const small = withPmf && popcount(mask) <= PMF_MAX_CATS + 1; // the card AFTER recording has one cell fewer
  let pmf: Float64Array | null = small ? new Float64Array(MAX_FUTURE) : null;
  for (const o of list) {
    const nu = nextU(o.c, u, o.p, rules), x = o.p + bonusGain(o.c, u, o.p, rules), rest = mask ^ (1 << o.c);
    const s = model.state(rest, nu);
    mean += o.prob * (x + s.mean);
    m2 += o.prob * (x * x + 2 * x * s.mean + s.m2);
    pBonus += o.prob * (nu >= rules.threshold ? 1 : s.pBonus);
    turn.push({ c: o.c, p: o.p, prob: o.prob, value: x + s.mean });
    if (pmf) {
      const sub = model.pmf(rest, nu);
      for (let i = 0; i + x < MAX_FUTURE; i++) if (sub[i]) pmf[i + x] += o.prob * sub[i];
    }
  }
  turn.sort((a, b) => b.prob - a.prob);
  return { key, label, q: base + mean, sd: Math.sqrt(Math.max(0, m2 - mean * mean)), pBonus, pmf, turn, endDice: end, base };
}

/** Exact profile of one action under the model's (expected-score-optimal) continuation. */
export function profileAction(model: FutureModel, pos: Pos, key: ActionKey, opts: { pmf?: boolean } = {}): ActionProfile {
  const withPmf = opts.pmf !== false;
  const mask = posMask(pos), u = posU(pos), base = total(pos.card);
  const act = legalActions(pos).find((a) => a.key === key);
  if (!act) throw Error("illegal action " + key);
  if (act.cat !== undefined) {
    const d = fullIdx(pos.dice);
    const list: Outcome[] = [{ c: act.cat, p: points(d, act.cat), prob: 1 }];
    const end = new Float64Array(252);
    end[d] = 1;
    return fromOutcomes(model, mask, u, base, key, act.label, list, end, withPmf);
  }
  const { list, end } = model.outcomes(mask, u, partialIdx(act.kept!), pos.rollsLeft - 1);
  return fromOutcomes(model, mask, u, base, key, act.label, list, end, withPmf);
}

/* ------------------------------------------------------------------ win objective ------------------------------------------------------------------ */

export type WinProfile = { key: ActionKey; label: string; win: number; pWin: number; pTie: number; mean: number; sd: number; final: Map<number, number> };

/** Exact final-total distribution when every continuation turn maximizes the win probability against a finished opponent total. */
export class WinDistributions {
  private memo = new Map<string, Map<number, number>>();
  readonly solver: EndgameWin;
  constructor(readonly opponentTotal: number, readonly rules: Rules) {
    this.solver = new EndgameWin(opponentTotal);
  }
  private startDist(mask: number, u: number, s: number): Map<number, number> {
    const k = `${mask}:${u}:${s}`;
    const hit = this.memo.get(k);
    if (hit) return hit;
    const pol = solveTurn(mask, (d, c) => this.solver.after(mask, u, s, d, c));
    const out = this.fold(mask, u, s, forwardTurn(pol, 0, 2), pol.stopCat);
    this.memo.set(k, out);
    return out;
  }
  private fold(mask: number, u: number, s: number, end: Float64Array, stopCat: Int8Array) {
    const out = new Map<number, number>();
    for (let d = 0; d < end.length; d++) {
      if (!end[d]) continue;
      const c = stopCat[d], p = points(d, c), nu = c < 6 ? Math.min(63, u + p) : u;
      const ns = s + p + (c < 6 && u < 63 && nu === 63 ? 35 : 0), rest = mask & ~(1 << c);
      if (rest === 0) out.set(ns, (out.get(ns) ?? 0) + end[d]);
      else for (const [t, pr] of this.startDist(rest, nu, ns)) out.set(t, (out.get(t) ?? 0) + end[d] * pr);
    }
    return out;
  }
  profile(pos: Pos, key: ActionKey): WinProfile {
    const mask = posMask(pos), u = posU(pos), s = total(pos.card);
    const act = legalActions(pos).find((a) => a.key === key)!;
    const T = this.opponentTotal;
    let final: Map<number, number>;
    if (act.cat !== undefined) {
      const d = fullIdx(pos.dice), c = act.cat, p = points(d, c), nu = c < 6 ? Math.min(63, u + p) : u;
      const ns = s + p + (c < 6 && u < 63 && nu === 63 ? 35 : 0), rest = mask & ~(1 << c);
      final = rest === 0 ? new Map([[ns, 1]]) : this.startDist(rest, nu, ns);
    } else {
      const pol = solveTurn(mask, (d, c) => this.solver.after(mask, u, s, d, c));
      final = this.fold(mask, u, s, forwardTurn(pol, partialIdx(act.kept!), pos.rollsLeft - 1), pol.stopCat);
    }
    let pWin = 0, pTie = 0, mean = 0, m2 = 0;
    for (const [t, pr] of final) {
      if (t > T) pWin += pr; else if (t === T) pTie += pr;
      mean += pr * t; m2 += pr * t * t;
    }
    return { key, label: act.label, win: pWin + pTie / 2, pWin, pTie, mean, sd: Math.sqrt(Math.max(0, m2 - mean * mean)), final };
  }
}

export const openCategories = (card: Card) => available(card).map((c) => names[c]);
