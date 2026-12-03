import kernel from "../../dp-kernel.json";
import { dpFutureValue } from "../../dp";
import { categories, total, upper, type Card } from "../../engine";
import { keepKey, scoreKey, type ValuedAction } from "./types";
import { keepLabel, keepOptions, maskOf, scoreLabel } from "./solver";

/**
 * Exact two-sided endgame solver (DAILY-PUZZLE-PVP-1). Both players still have open categories and take turns
 * (seat 0 moves first each round). Every value is the **win-score rate** P(win) + ½·P(draw) for "me".
 *
 * Two opponent models, always reported separately:
 *  - "minimax": the opponent also maximises his own win-score rate (zero-sum, perfect play on both sides).
 *    Parameter-free: nothing about the opponent is assumed. This is the primary key of a duel puzzle.
 *  - "dp-opponent": the opponent plays DP Expert (maximises his expected final total, ignores the score). An
 *    assumption-based best response, used for robustness checks and explanation lines.
 *
 * Exact: dice are enumerated with the same 252-multiset kernel as the rest of the engine (no sampling, no RNG
 * look-ahead). A position's value depends on the two score cards only through (my total − opponent total), the
 * open categories and the upper subtotals. Cost grows quickly with the open categories: meant for ≤ 4 each.
 */
export type DuelModel = "minimax" | "dp-opponent";
export type Side = { mask: number; u: number; s: number };

const BONUS = 35;
const EPS = 1e-12;
const D = 252, H = 462;
const popcount = (m: number) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};
const fullIndex = new Map(kernel.states.slice(210).map((v, i) => [v.join(""), i]));
const partialIndex = new Map(kernel.states.map((v, i) => [v.join(""), i]));
const sortKey = (faces: readonly number[]) => [...faces].sort((a, b) => a - b).join("");

/* flat copies of the kernel for the hot loops */
const PTS = new Int16Array(D * 12);
const CH = new Int16Array(210 * 6);
const HOLD_AT = new Int32Array(D + 1);
const HOLD_LIST: number[] = [];
const PROB = Float64Array.from(kernel.probabilities);
/** Distinct point values per category and, per roll, the index of its value. */
const DISTINCT: number[][] = Array.from({ length: 12 }, () => []);
const PIDX = new Int8Array(D * 12);
const MAXPTS = new Int16Array(12);
for (let d = 0; d < D; d++) for (let c = 0; c < 12; c++) PTS[d * 12 + c] = kernel.points[d][c];
for (let h = 0; h < 210; h++) for (let f = 0; f < 6; f++) CH[h * 6 + f] = kernel.children[h][f];
for (let d = 0; d < D; d++) {
  HOLD_AT[d] = HOLD_LIST.length;
  for (const h of kernel.holds[d]) HOLD_LIST.push(h);
}
HOLD_AT[D] = HOLD_LIST.length;
const HOLDS = Int16Array.from(HOLD_LIST);
for (let c = 0; c < 12; c++) {
  const set = [...new Set(Array.from({ length: D }, (_, d) => PTS[d * 12 + c]))].sort((a, b) => a - b);
  DISTINCT[c] = set;
  MAXPTS[c] = set[set.length - 1];
  for (let d = 0; d < D; d++) PIDX[d * 12 + c] = set.indexOf(PTS[d * 12 + c]);
}
const maxGain = (mask: number, u: number) => {
  let g = 0;
  for (let c = 0; c < 12; c++) if (mask & (1 << c)) g += MAXPTS[c];
  return g + (u < 63 && mask & 63 ? BONUS : 0);
};

/** The upper subtotal only matters while an upper category is open and the bonus is still reachable. */
const canonU = (mask: number, u: number) => (u >= 63 ? 63 : mask & 63 ? u : 0);

export const sideOf = (card: Card): Side => ({ mask: maskOf(card), u: Math.min(63, upper(card)), s: total(card) });

/** Whose turn it is at the start of a turn, from the open-category counts. Seat 0 moves first each round. */
export function turnOf(nMe: number, nOpp: number, seat: 0 | 1): "me" | "opp" {
  const nSeat0 = seat === 0 ? nMe : nOpp, nSeat1 = seat === 0 ? nOpp : nMe;
  if (nSeat0 === nSeat1) return seat === 0 ? "me" : "opp";
  if (nSeat0 === nSeat1 - 1) return seat === 1 ? "me" : "opp";
  throw Error(`illegal duel counts: seat0 has ${nSeat0} open, seat1 has ${nSeat1}`);
}

/* ------------------------------------------------ DP Expert opponent: exact one-turn outcome distribution ------------------------------------------------ */
const holdOutcomes = new Map<number, [number, number][]>();
function transitions(hold: number): [number, number][] {
  if (hold >= 210) return [[hold - 210, 1]];
  const hit = holdOutcomes.get(hold);
  if (hit) return hit;
  const acc = new Map<number, number>();
  for (const child of kernel.children[hold]) for (const [d, p] of transitions(child)) acc.set(d, (acc.get(d) ?? 0) + p / 6);
  const out = [...acc.entries()];
  holdOutcomes.set(hold, out);
  return out;
}
export type DpOutcome = { c: number; p: number; pr: number };
const dpTurnCache = new Map<number, DpOutcome[]>();
/** Distribution of (category, points) that DP Expert records in one turn from (mask, u). Needs the DP table (setDPTable). */
export function dpTurnOutcomes(mask: number, u: number): DpOutcome[] {
  const uu = Math.min(63, u), ck = mask * 64 + uu;
  const cached = dpTurnCache.get(ck);
  if (cached) return cached;
  const stop = new Float64Array(D), stopCat = new Int16Array(D);
  for (let d = 0; d < D; d++) {
    let best = -Infinity, pick = -1;
    for (let c = 0; c < 12; c++)
      if (mask & (1 << c)) {
        const p = PTS[d * 12 + c], nu = c < 6 ? Math.min(63, uu + p) : uu;
        const v = p + (c < 6 && uu < 63 && nu === 63 ? BONUS : 0) + dpFutureValue(mask ^ (1 << c), nu);
        if (v > best) [best, pick] = [v, c];
      }
    stop[d] = best;
    stopCat[d] = pick;
  }
  const values: Float64Array[] = [stop], picks: Int16Array[] = [new Int16Array(D).fill(-1)];
  const e = new Float64Array(H);
  for (let r = 1; r <= 2; r++) {
    chance(values[r - 1], e);
    const next = new Float64Array(D), pick = new Int16Array(D).fill(-1);
    for (let d = 0; d < D; d++) {
      let best = stop[d];
      for (let i = HOLD_AT[d]; i < HOLD_AT[d + 1]; i++) {
        const h = HOLDS[i];
        if (h < 210 && e[h] > best) [best, pick[d]] = [e[h], h];
      }
      next[d] = best;
    }
    values.push(next);
    picks.push(pick);
  }
  const memo = new Map<number, Map<number, number>>();
  const outcome = (d: number, r: number): Map<number, number> => {
    const key = r * D + d, hit = memo.get(key);
    if (hit) return hit;
    let res: Map<number, number>;
    const h = picks[r][d];
    if (r === 0 || h < 0) res = new Map([[stopCat[d] * 128 + PTS[d * 12 + stopCat[d]], 1]]);
    else {
      res = new Map();
      for (const [nd, pr] of transitions(h)) for (const [code, q] of outcome(nd, r - 1)) res.set(code, (res.get(code) ?? 0) + pr * q);
    }
    memo.set(key, res);
    return res;
  };
  const dist = new Map<number, number>();
  for (let d = 0; d < D; d++) for (const [code, q] of outcome(d, 2)) dist.set(code, (dist.get(code) ?? 0) + PROB[d] * q);
  const list = [...dist.entries()].map(([code, pr]) => ({ c: Math.floor(code / 128), p: code % 128, pr }));
  dpTurnCache.set(ck, list);
  return list;
}

/** e[0..209] = value of holding that many dice (expected over the re-rolled faces), e[210..461] = the full roll itself. */
function chance(full: ArrayLike<number>, e: Float64Array) {
  for (let d = 0; d < D; d++) e[210 + d] = full[d];
  for (let h = 209; h >= 0; h--) e[h] = (e[CH[h * 6]] + e[CH[h * 6 + 1]] + e[CH[h * 6 + 2]] + e[CH[h * 6 + 3]] + e[CH[h * 6 + 4]] + e[CH[h * 6 + 5]]) / 6;
}

/* ------------------------------------------------------------------ solver ------------------------------------------------------------------ */
export type DuelAction = ValuedAction & { draw: number };

// scratch buffers: the recursion into child states always finishes before any of them is used
const eRate = new Float64Array(H), eDraw = new Float64Array(H);

export class DuelSolver {
  private rate = new Map<number, number>();
  private draw = new Map<number, number>();
  private lastDraw = 0;
  /**
   * `bonus` is the upper-section bonus (35 in the real rules). 0 is a counterfactual used to test whether the
   * bonus decides a puzzle; it is only meaningful for the minimax model (DP Expert's table has the real bonus).
   * `trackDraw` also carries P(draw) along the optimal policy (about 1.6× the cost); screening runs leave it off.
   */
  constructor(readonly model: DuelModel, readonly seat: 0 | 1, readonly bonus = BONUS, readonly trackDraw = false) {
    if (bonus !== BONUS && model !== "minimax") throw Error("bonus counterfactual requires the minimax model");
  }
  get cacheSize() {
    return this.rate.size;
  }
  clear() {
    this.rate.clear();
    this.draw.clear();
  }
  private done(diff: number): number {
    this.lastDraw = diff === 0 ? 1 : 0;
    return diff > 0 ? 1 : diff === 0 ? 0.5 : 0;
  }
  /** Value at the start of the mover's turn (before the first roll); P(draw) of that policy lands in `lastDraw` (trackDraw). */
  start(mMask: number, mU: number, oMask: number, oU: number, diff: number): number {
    mU = canonU(mMask, mU);
    oU = canonU(oMask, oU);
    if (mMask === 0 && oMask === 0) return this.done(diff);
    // certain outcomes: even all the points the other side can still collect (or none) cannot change the result
    if (diff > maxGain(oMask, oU)) {
      this.lastDraw = 0;
      return 1;
    }
    if (diff + maxGain(mMask, mU) < 0) {
      this.lastDraw = 0;
      return 0;
    }
    const key = (((mMask * 4096 + oMask) * 64 + mU) * 64 + oU) * 1024 + (diff + 512);
    const hit = this.rate.get(key);
    if (hit !== undefined) {
      this.lastDraw = this.trackDraw ? this.draw.get(key)! : 0;
      return hit;
    }
    const turn = turnOf(popcount(mMask), popcount(oMask), this.seat);
    let value: number, drawValue = 0;
    if (turn === "opp" && this.model === "dp-opponent") {
      value = 0;
      for (const { c, p, pr } of dpTurnOutcomes(oMask, oU)) {
        const nu = c < 6 ? Math.min(63, oU + p) : oU;
        const gain = p + (c < 6 && oU < 63 && nu === 63 ? this.bonus : 0);
        value += pr * this.start(mMask, mU, oMask & ~(1 << c), nu, diff - gain);
        drawValue += pr * this.lastDraw;
      }
    } else {
      const stop = this.stopTables(mMask, mU, oMask, oU, diff, turn);
      value = this.turnValue(stop.rate, stop.draw, turn === "me");
      drawValue = this.lastDraw;
    }
    this.rate.set(key, value);
    if (this.trackDraw) this.draw.set(key, drawValue);
    this.lastDraw = drawValue;
    return value;
  }
  /** Child value for the mover recording category c with points index pi. Returns [rate, draw]. */
  private stopTables(mMask: number, mU: number, oMask: number, oU: number, diff: number, turn: "me" | "opp") {
    const mover = turn === "me" ? mMask : oMask, mu = turn === "me" ? mU : oU;
    const childRate: Float64Array[] = [], childDraw: Float64Array[] = [];
    for (let c = 0; c < 12; c++) {
      if (!(mover & (1 << c))) continue;
      const pts = DISTINCT[c], r = new Float64Array(pts.length), dr = new Float64Array(pts.length);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], nu = c < 6 ? Math.min(63, mu + p) : mu;
        const gain = p + (c < 6 && mu < 63 && nu === 63 ? this.bonus : 0);
        r[i] = turn === "me" ? this.start(mMask & ~(1 << c), nu, oMask, oU, diff + gain) : this.start(mMask, mU, oMask & ~(1 << c), nu, diff - gain);
        dr[i] = this.lastDraw;
      }
      childRate[c] = r;
      childDraw[c] = dr;
    }
    const rate = new Float64Array(D), draw = new Float64Array(D), max = turn === "me";
    for (let d = 0; d < D; d++) {
      let br = max ? -Infinity : Infinity, bd = 0;
      for (let c = 0; c < 12; c++) {
        if (!(mover & (1 << c))) continue;
        const i = PIDX[d * 12 + c], r = childRate[c][i];
        if (max ? r > br + EPS : r < br - EPS) [br, bd] = [r, childDraw[c][i]];
        else if (this.trackDraw && Math.abs(r - br) <= EPS && childDraw[c][i] > bd) bd = childDraw[c][i];
      }
      rate[d] = br;
      draw[d] = bd;
    }
    return { rate, draw };
  }
  /** Value of the whole turn (start of turn, 2 rerolls left) from the "score now" values of the 252 full rolls. */
  private turnValue(stopRate: Float64Array, stopDraw: Float64Array, max: boolean): number {
    const tables = this.rollTables(stopRate, stopDraw, max);
    let r = 0, dr = 0;
    for (let d = 0; d < D; d++) {
      r += PROB[d] * tables.rate[2][d];
      dr += PROB[d] * tables.draw[2][d];
    }
    this.lastDraw = this.trackDraw ? dr : 0;
    return r;
  }
  /** tables[r][d] = value of a full roll d with r rerolls left, the mover choosing keep-sets (max for me, min for the opponent). */
  private rollTables(stopRate: Float64Array, stopDraw: Float64Array, max: boolean) {
    const rate = [stopRate], draw = [stopDraw];
    for (let r = 1; r <= 2; r++) {
      chance(rate[r - 1], eRate);
      if (this.trackDraw) chance(draw[r - 1], eDraw);
      const nr = new Float64Array(D), nd = new Float64Array(D);
      for (let d = 0; d < D; d++) {
        let br = stopRate[d], bd = stopDraw[d];
        for (let i = HOLD_AT[d]; i < HOLD_AT[d + 1]; i++) {
          const h = HOLDS[i], v = eRate[h];
          if (max ? v > br + EPS : v < br - EPS) [br, bd] = [v, this.trackDraw ? eDraw[h] : 0];
          else if (this.trackDraw && Math.abs(v - br) <= EPS && eDraw[h] > bd) bd = eDraw[h];
        }
        nr[d] = br;
        nd[d] = bd;
      }
      rate.push(nr);
      draw.push(nd);
    }
    return { rate, draw };
  }
  /** Exact value of every legal action of a rolled position where I am to move. */
  values(myCard: Card, oppCard: Card, dice: readonly number[], rollsLeft: number): DuelAction[] {
    const me = sideOf(myCard), opp = sideOf(oppCard);
    const turn = turnOf(popcount(me.mask), popcount(opp.mask), this.seat);
    if (turn !== "me") throw Error("duel: it is not my turn at these open-category counts");
    const mU = canonU(me.mask, me.u), oU = canonU(opp.mask, opp.u), diff = me.s - opp.s;
    const stop = this.stopTables(me.mask, mU, opp.mask, oU, diff, "me");
    const d = fullIndex.get(sortKey(dice))!;
    const out: DuelAction[] = [];
    for (let c = 0; c < 12; c++)
      if (me.mask & (1 << c)) {
        const p = PTS[d * 12 + c], nu = c < 6 ? Math.min(63, mU + p) : mU;
        const gain = p + (c < 6 && mU < 63 && nu === 63 ? this.bonus : 0);
        const r = this.start(me.mask & ~(1 << c), nu, opp.mask, oU, diff + gain);
        out.push({ key: scoreKey(categories[c]), label: scoreLabel(categories[c], p), value: r, draw: this.lastDraw });
      }
    if (rollsLeft > 0) {
      const tables = this.rollTables(stop.rate, stop.draw, true);
      const er = new Float64Array(H), ed = new Float64Array(H);
      chance(tables.rate[rollsLeft - 1], er);
      if (this.trackDraw) chance(tables.draw[rollsLeft - 1], ed);
      for (const kept of keepOptions(dice)) {
        const i = partialIndex.get(sortKey(kept))!;
        out.push({ key: keepKey(kept), label: keepLabel(kept), value: er[i], draw: this.trackDraw ? ed[i] : 0 });
      }
    }
    return out.sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  }
}
