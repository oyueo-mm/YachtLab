// MULTI-REVIEW-1 (research prototype): N-seat game generator with seeded dice and ε-deviating DP Expert players.
// Produces the decision records (`Step`) the review consumes. The dice RNG is independent per seat and never read by a policy.
import { UPPER_CAP, canonicalUpper } from "../research-v5/kernel";
import kernel from "../dp-kernel.json";
import { dpFutureValue } from "../dp";
import { Tableau, diceIndex, optionsAt, solveTurn, type Option } from "../review/multi/turn-values";
import { gain, type SeatState, type Step } from "../review/multi/review";
import { POINTS } from "../research-v5/kernel";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rawPoints: number[][] = (() => {
  const sets: Set<number>[] = Array.from({ length: 12 }, () => new Set());
  for (let d = 0; d < 252; d++) for (let c = 0; c < 12; c++) sets[c].add(POINTS[d * 12 + c]);
  return sets.map((s) => [...s]);
})();

/** DP Expert (expected-score optimal) leaf values: gain + DP value of the successor state. */
export function soloLeaf(me: SeatState, val = new Float64Array(12 * 64)): Float64Array {
  val.fill(-Infinity);
  for (let c = 0; c < 12; c++) {
    if (!(me.mask & (1 << c))) continue;
    const next = me.mask ^ (1 << c);
    for (const p of rawPoints[c]) {
      const upper = c < 6 ? Math.min(UPPER_CAP, me.upper + p) : me.upper;
      val[c * 64 + p] = gain(c, p, me.upper) + dpFutureValue(next, canonicalUpper(next, upper));
    }
  }
  return val;
}

export type Picker = (seat: number, step: Omit<Step, "action" | "after">, options: Option[], tab: Tableau, val: Float64Array, rand: () => number) => Option;

export type SimOptions = {
  players: number;
  seed: number;
  /** Probability per decision that seat i plays a uniformly random legal choice instead of its policy. */
  eps: number[];
  simultaneous?: boolean;
  /** Custom policy per seat (default DP Expert). */
  picker?: (Picker | undefined)[];
};

export type Played = { steps: Step[]; totals: number[]; winners: number[] };

export function playGame(o: SimOptions): Played {
  const n = o.players;
  const dice = Array.from({ length: n }, (_, i) => rng((o.seed * 7919 + i * 104729) >>> 0));
  const noise = rng((o.seed ^ 0x9e3779b9) >>> 0);
  const seats: SeatState[] = Array.from({ length: n }, () => ({ mask: 4095, upper: 0, total: 0 }));
  const steps: Step[] = [];
  const tab = new Tableau();
  const val = new Float64Array(12 * 64);
  const roll = (r: () => number) => 1 + Math.floor(r() * 6);
  for (let round = 1; round <= 12; round++) {
    const snapshot = seats.map((s) => ({ ...s }));
    for (let seat = 0; seat < n; seat++) {
      const view = o.simultaneous ? snapshot.map((s) => ({ ...s })) : seats.map((s) => ({ ...s }));
      const me = seats[seat];
      soloLeaf(me, val);
      solveTurn(me.mask, val, tab);
      let current = Array.from({ length: 5 }, () => roll(dice[seat]));
      for (let rollsDone: 1 | 2 | 3 = 1; ; rollsDone = (rollsDone + 1) as 2 | 3) {
        const base = { seat, round, seats: view, dice: current, rollsDone };
        const options = optionsAt(tab, val, diceIndex(current), 3 - rollsDone);
        let pick: Option;
        const custom = o.picker?.[seat];
        if (custom) pick = custom(seat, base, options, tab, val, noise);
        else {
          pick = options[0];
          for (const x of options) if (x.value > pick.value) pick = x;
        }
        if (noise() < o.eps[seat]) pick = options[Math.floor(noise() * options.length)];
        if (pick.choice.type === "score") {
          const c = pick.choice.category, p = POINTS[diceIndex(current) * 12 + c];
          steps.push({ ...base, action: { type: "score", category: c } });
          me.total += gain(c, p, me.upper);
          if (c < 6) me.upper = Math.min(UPPER_CAP, me.upper + p);
          me.mask ^= 1 << c;
          break;
        }
        const kept = pick.choice.kept < 210 ? (kernel.states[pick.choice.kept] as number[]) : (kernel.states[pick.choice.kept] as number[]);
        const next = [...kept, ...Array.from({ length: 5 - kept.length }, () => roll(dice[seat]))];
        steps.push({ ...base, action: { type: "keep", values: [...kept] }, after: next });
        current = next;
      }
    }
  }
  const totals = seats.map((s) => s.total), top = Math.max(...totals);
  return { steps, totals, winners: totals.flatMap((t, i) => (t === top ? [i] : [])) };
}

/** Dice-level playout of the remaining game with every seat playing DP Expert (used to verify exact values by Monte Carlo). */
export class Playout {
  private cache = new Map<number, { tab: Tableau; val: Float64Array }>();
  private solved(mask: number, upper: number) {
    const key = mask * 64 + canonicalUpper(mask, Math.min(UPPER_CAP, upper));
    let hit = this.cache.get(key);
    if (!hit) {
      if (this.cache.size > 6000) this.cache.clear();
      const val = soloLeaf({ mask, upper, total: 0 });
      hit = { tab: solveTurn(mask, val), val };
      this.cache.set(key, hit);
    }
    return hit;
  }
  /** Final totals when every seat continues as DP Expert; `rand` is a uniform generator. */
  run(start: SeatState[], rand: () => number): number[] {
    const seats = start.map((s) => ({ ...s }));
    const left = Math.max(...seats.map((s) => popcount12(s.mask)));
    for (let turn = 0; turn < left; turn++) for (const me of seats) {
      if (!me.mask) continue;
      const { tab, val } = this.solved(me.mask, me.upper);
      let dice = Array.from({ length: 5 }, () => 1 + Math.floor(rand() * 6));
      for (let done = 1; ; done++) {
        const options = optionsAt(tab, val, diceIndex(dice), 3 - done);
        let pick = options[0];
        for (const x of options) if (x.value > pick.value) pick = x;
        if (pick.choice.type === "score") {
          const c = pick.choice.category, p = POINTS[diceIndex(dice) * 12 + c];
          me.total += gain(c, p, me.upper);
          if (c < 6) me.upper = Math.min(UPPER_CAP, me.upper + p);
          me.mask ^= 1 << c;
          break;
        }
        const kept = kernel.states[pick.choice.kept] as number[];
        dice = [...kept, ...Array.from({ length: 5 - kept.length }, () => 1 + Math.floor(rand() * 6))];
      }
    }
    return seats.map((s) => s.total);
  }
}
const popcount12 = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
