// MULTI-REVIEW-1 prototype (src/research-multi): not wired into the product. These tests pin the model
// the 3-4 seat review is built on: it must be the 1:1 product review generalised, exact where it claims to be.
import { readFileSync } from "node:fs";
import { beforeAll, expect, test } from "vitest";
import { dpFutureValue, setDPTable } from "../src/dp";
import { categories, total, upper } from "../src/engine";
import type { V5Config } from "../src/research-v5/apex";
import { bankFromWasm, buildBankWasm } from "../src/research-v6/wasm-pmf";
import { analyzeProductSituation } from "../src/review/product-analysis";
import type { Situation } from "../src/review/model";
import { loadDPTable } from "../scripts/research-v5/load-dp";
import { aiReplayGame, onlineGame } from "./helpers/review-decomposition";
import { GaussianPmf, LastKPmf } from "../src/research-multi/approx";
import { Playout, playGame, rng } from "../src/research-multi/sim";
import { TurnCache, evaluateStep, gradable, summarizeSeat, type PmfSource, type SeatState, type Step } from "../src/research-multi/review";
import { opponentUtility, standings, type FinalDist } from "../src/research-multi/utility";
import kernel from "../src/dp-kernel.json";

let config: V5Config, source: PmfSource;
beforeAll(async () => {
  const table = loadDPTable();
  setDPTable(table.buffer as ArrayBuffer);
  const wasm = readFileSync(new URL("../training/v6-wasm/pmf.wasm", import.meta.url));
  const bank = bankFromWasm(await buildBankWasm(wasm, table, { f32: true }));
  config = { bank, dpValue: dpFutureValue, endgame: "none" };
  source = { get: (m, u) => bank.get(m, u) };
}, 60_000);

const fresh = (): SeatState => ({ mask: 4095, upper: 0, total: 0 });
const dist = (s: SeatState): FinalDist => ({ base: s.total, pmf: source.get(s.mask, Math.min(63, s.upper)) });

test("initial standings match the independent AI-MULTI-1 C harness (sole 32.94% / 24.64%, mean 191.7609, sd 37.854)", () => {
  for (const [n, sole, share, rank] of [[3, 0.3294, 1 / 3, 2], [4, 0.2464, 0.25, 2.5]] as const) {
    const s = standings(Array.from({ length: n }, () => dist(fresh())))[0];
    expect(s.sole).toBeCloseTo(sole, 3);
    expect(s.share).toBeCloseTo(share, 6);
    expect(s.expectedRank).toBeCloseTo(rank, 6);
    expect(s.mean).toBeCloseTo(191.7609, 3);
    expect(s.sd).toBeCloseTo(37.854, 2);
  }
});

test("share credit sums to 1 and expected ranks to N(N+1)/2 for any table; rank distributions sum to 1", () => {
  for (const n of [2, 3, 4]) {
    const game = playGame({ players: n, seed: 40 + n, eps: Array(n).fill(0.15) });
    for (const step of game.steps.filter((s) => s.rollsDone === 1 && s.seat === 0).slice(0, 12)) {
      const st = standings(step.seats.map(dist));
      expect(st.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 5);
      expect(st.reduce((a, s) => a + s.expectedRank, 0)).toBeCloseTo((n * (n + 1)) / 2, 5);
      for (const s of st) { expect(s.rank.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5); expect(s.sole + s.shared).toBeCloseTo(s.rank[0], 6); }
    }
  }
});

test("utility: ties share credit, sole ignores ties, rank averages ties", () => {
  const point = (x: number): FinalDist => ({ base: x, pmf: [1] });
  const u = (m: "share" | "sole" | "half" | "rank", opp: FinalDist[]) => opponentUtility(opp, m);
  expect(u("share", [point(100), point(100)])[100]).toBeCloseTo(1 / 3, 12);
  expect(u("sole", [point(100), point(100)])[100]).toBe(0);
  expect(u("half", [point(100), point(100)])[100]).toBeCloseTo(0.5, 12);
  expect(u("rank", [point(100), point(90)])[100]).toBeCloseTo(-1.5, 12);
  expect(u("rank", [point(100), point(110)])[100]).toBeCloseTo(-2.5, 12);
  expect(u("share", [point(100)])[101]).toBe(1);
});

test("a recorded best choice has zero loss; losses are never negative; luck uses the pre-reroll expectation", () => {
  const game = playGame({ players: 3, seed: 7, eps: [0, 0.2, 0.2] });
  const cache = new TurnCache();
  let first = 0;
  for (const step of game.steps) {
    const row = evaluateStep(step, { metric: "share", bank: source }, cache);
    expect(row.loss).toBeGreaterThanOrEqual(0);
    expect(row.best.value).toBeGreaterThanOrEqual(row.actual.value - 1e-12);
    if (row.firstLuck !== undefined) {
      first++;
      // best value after the first roll minus the value of the turn before it
      expect(row.firstLuck).toBeCloseTo(cache.tableau.best[2][kernel.states.slice(210).findIndex((d) => d.join("") === [...step.dice].sort().join(""))] - row.preRoll!, 12);
    }
  }
  expect(first).toBe(36);
});

test("exact values agree with dice-level Monte Carlo (3 seats mid-game)", () => {
  const game = playGame({ players: 3, seed: 21, eps: [0.1, 0.1, 0.1] });
  const step = game.steps.filter((s) => s.rollsDone === 1)[13]; // round 5
  const st = standings(step.seats.map(dist));
  const playout = new Playout(), rand = rng(5);
  const n = 12_000, wins = [0, 0, 0], share = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const totals = playout.run(step.seats, rand), top = Math.max(...totals), k = totals.filter((t) => t === top).length;
    totals.forEach((t, s) => { if (t === top) { share[s] += 1 / k; if (k === 1) wins[s]++; } });
  }
  st.forEach((s, i) => {
    const se = Math.sqrt(0.25 / n);
    expect(Math.abs(share[i] / n - s.share)).toBeLessThan(4.5 * se);
    expect(Math.abs(wins[i] / n - s.sole)).toBeLessThan(4.5 * se);
  });
}, 120_000);

test("with two seats the prototype reproduces the product 1:1 review (estimate rows) to float precision", () => {
  const toStep = (s: Situation): Step => {
    const p = s.before;
    const seat = (card: Record<string, number | undefined>): SeatState => ({
      mask: categories.reduce((m, c, i) => m | (card[c] === undefined ? 1 << i : 0), 0), upper: upper(card as never), total: total(card as never),
    });
    return {
      seat: p.player, round: p.round, seats: p.cards.map((c) => seat(c as never)), dice: p.dice.map((d) => d.value), rollsDone: p.rolls as 1 | 2 | 3,
      action: s.action.type === "score" ? { type: "score", category: categories.indexOf(s.action.category) }
        : { type: "keep", values: p.dice.filter((d) => (s.action as { ids: number[] }).ids.includes(d.id)).map((d) => d.value) },
      ...(s.afterRoll ? { after: s.afterRoll.dice.map((d) => d.value) } : {}),
    };
  };
  const cache = new TurnCache();
  let compared = 0;
  for (const match of [onlineGame(3, [0.1, 0.15], "turns"), aiReplayGame(4, [0.1, 0.1])]) {
    match.steps.forEach((situation, index) => {
      if (situation.automatic) return;
      const row = analyzeProductSituation(situation, index, config);
      if (row.exactness === "exact") return;
      const mine = evaluateStep(toStep(situation), { metric: "share", bank: source }, cache);
      const best = Math.max(...row.options.map((o) => o.winCredit ?? -1));
      expect(mine.best.value).toBeCloseTo(best, 5);
      expect(mine.loss).toBeCloseTo(Math.max(0, best - (row.actual.winCredit ?? 0)), 5);
      if (row.winLuck !== undefined && mine.rerollLuck !== undefined) expect(mine.rerollLuck).toBeCloseTo(row.winLuck, 5);
      compared++;
    });
  }
  expect(compared).toBeGreaterThan(80);
}, 120_000);

test("a skilled 4-seat game grades higher than an erratic one; summaries are finite", () => {
  const cache = new TurnCache();
  const grade = (eps: number) => {
    const accuracies: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const game = playGame({ players: 4, seed: 300 + seed, eps: [eps, eps, eps, eps] });
      const rows = game.steps.map((s) => evaluateStep(s, { metric: "share", bank: source }, cache));
      for (let s = 0; s < 4; s++) {
        const x = summarizeSeat(rows, s);
        expect(Number.isFinite(x.luck) && Number.isFinite(x.loss)).toBe(true);
        accuracies.push(x.accuracy!);
      }
      expect(rows.filter(gradable).length).toBeGreaterThan(80);
    }
    return accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
  };
  expect(grade(0)).toBeGreaterThan(grade(0.15));
  expect(grade(0.15)).toBeGreaterThan(grade(0.5));
});

test("approximate sources keep valid distributions", () => {
  const g = new GaussianPmf(source), k = new LastKPmf(source, 4);
  for (const [mask, u] of [[4095, 0], [0b101010101010, 30], [0b11, 0]] as const) {
    for (const src of [g, k]) {
      const p = src.get(mask, u);
      let s = 0; for (let i = 0; i < p.length; i++) s += p[i];
      expect(s).toBeCloseTo(1, 5);
    }
  }
  expect(k.get(0b11, 0)).toBe(source.get(0b11, 0));
});
