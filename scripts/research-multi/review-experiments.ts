// MULTI-REVIEW-1 experiments. Results and interpretation: docs/review/MULTI-REVIEW-1.md.
//
//   npx tsx scripts/research-multi/review-experiments.ts <section> [N] [count] [out.json]
//
// sections: mc (exact values vs dice-level Monte Carlo), holds (keep-value index mapping), luck (E[luck]=0 and calibration games),
//           fidelity (bank-free / small-bank tiers vs exact), metrics (share/sole/half/rank/solo agreement), latency, start (initial standings)
import { writeFileSync } from "node:fs";
import { loadBank } from "./review-lib";
import { Playout, playGame, rng, soloLeaf } from "../../src/research-multi/sim";
import {
  TurnCache, decisionAccuracy, evaluateStep, gradable, summarizeSeat, seatKey,
  type Evaluated, type PmfSource, type SeatState, type Step,
} from "../../src/research-multi/review";
import { GaussianPmf, LastKPmf } from "../../src/research-multi/approx";
import { standings, type Metric } from "../../src/research-multi/utility";
import { Tableau, diceIndex, keepIndex, optionsAt, solveTurn } from "../../src/research-multi/turn-values";
import kernel from "../../src/dp-kernel.json";

const [section, nArg = "3", countArg = "1000", out] = process.argv.slice(2);
const N = Number(nArg), COUNT = Number(countArg);
const { bank, buildMs, bytes } = await loadBank();
const exact: PmfSource = { get: (m, u) => bank.get(m, u) };
const result: Record<string, unknown> = { section, players: N, count: COUNT, bankBuildMsNode: Math.round(buildMs), bankBytes: bytes };

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1);
const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1)); };
const q = (v: number[], p: number) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const dist = (v: number[]) => ({ n: v.length, mean: r4(mean(v)), sd: r4(sd(v)), p05: r4(q(v, .05)), p50: r4(q(v, .5)), p95: r4(q(v, .95)), p99: r4(q(v, .99)), max: r4(Math.max(...v)), min: r4(Math.min(...v)) });
const finalDist = (s: SeatState, b: PmfSource) => ({ base: s.total, pmf: b.get(s.mask, Math.min(63, s.upper)) });

/** Mixed-skill games: each seat deviates with its own epsilon. */
const EPS = [0, 0.05, 0.15, 0.35];
function games(n: number, count: number, seed0: number, simultaneous = false, fixedEps?: number) {
  return Array.from({ length: count }, (_, g) => {
    const eps = Array.from({ length: n }, (_, s) => fixedEps ?? EPS[(g + s * 3 + (g >> 2)) % 4]);
    return { eps, game: playGame({ players: n, seed: seed0 + g, eps, simultaneous }) };
  });
}
const evaluateAll = (steps: Step[], b: PmfSource, metric: Metric = "share") => {
  const cache = new TurnCache();
  return steps.map((s) => evaluateStep(s, { metric, bank: b }, cache));
};

if (section === "start") {
  const rows = [2, 3, 4].map((n) => {
    const s = standings(Array.from({ length: n }, () => finalDist({ mask: 4095, upper: 0, total: 0 }, exact)))[0];
    return { players: n, sole: r4(s.sole), shared: r4(s.shared), share: r4(s.share), expectedRank: r4(s.expectedRank), rank: s.rank.map(r4), meanScore: r4(s.mean), sd: r4(s.sd) };
  });
  result.start = rows;
}

if (section === "mc") {
  // Exact standings (bank) vs dice-level playouts where every seat continues as DP Expert.
  const rand = rng(777);
  const playout = new Playout();
  const sample = games(N, 60, 9000, false, 0.1).map(({ game }) => game);
  const comparisons: { round: number; seat: number; metric: string; exact: number; mc: number; se: number; z: number }[] = [];
  const PLAYOUTS = COUNT;
  for (let k = 0; k < 8; k++) {
    const g = sample[k * 7 % sample.length];
    const turn = 3 + (k * 5) % (N * 9); // somewhere in rounds 1..10
    const step = g.steps.filter((s) => s.rollsDone === 1)[Math.min(turn, 12 * N - 1)];
    const seats = step.seats;
    const ex = standings(seats.map((s) => finalDist(s, exact)));
    const acc = ex.map(() => ({ sole: [] as number[], share: [] as number[], rank: [] as number[], mean: [] as number[] }));
    const mcRand = rng(10_000 + k);
    for (let i = 0; i < PLAYOUTS; i++) {
      const totals = playout.run(seats, mcRand);
      const top = Math.max(...totals), tied = totals.filter((t) => t === top).length;
      totals.forEach((t, s) => {
        acc[s].sole.push(t === top && tied === 1 ? 1 : 0);
        acc[s].share.push(t === top ? 1 / tied : 0);
        acc[s].rank.push(1 + totals.filter((o) => o > t).length + 0.5 * (totals.filter((o) => o === t).length - 1));
        acc[s].mean.push(t);
      });
    }
    ex.forEach((e, s) => {
      for (const [metric, exactValue] of [["sole", e.sole], ["share", e.share], ["rank", e.expectedRank], ["mean", e.mean]] as const) {
        const v = acc[s][metric === "rank" ? "rank" : metric];
        const m = mean(v), se = sd(v) / Math.sqrt(v.length);
        comparisons.push({ round: step.round, seat: s, metric, exact: r4(exactValue), mc: r4(m), se: r4(se), z: se > 0 ? r4((m - exactValue) / se) : Math.abs(m - exactValue) < 1e-9 ? 0 : 99 });
      }
    });
    void rand;
  }
  const z = comparisons.map((c) => c.z);
  result.mc = { playouts: PLAYOUTS, states: 8, comparisons: comparisons.length, maxAbsZ: r4(Math.max(...z.map(Math.abs))), meanZ2: r4(mean(z.map((x) => x * x))), worst: comparisons.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 4) };
}

if (section === "holds") {
  // The value of a keep decision equals the average best-after value over physically rolled dice (index mapping check).
  const rand = rng(31337);
  const data = games(N, 40, 12000, false, 0.1).flatMap(({ game }) => game.steps.filter((s) => s.rollsDone < 3));
  const cache = new TurnCache();
  const rows: { z: number; keep: string; rerolls: number }[] = [];
  const tests = Math.min(COUNT, 60);
  for (let t = 0; t < tests; t++) {
    const step = data[Math.floor(rand() * data.length)];
    const evaluated = evaluateStep(step, { metric: "share", bank: exact }, cache);
    const tab = cache.tableau;
    const rerolls = 3 - step.rollsDone;
    const options = evaluated.options.filter((o) => o.choice.type === "keep");
    const pick = options[Math.floor(rand() * options.length)];
    if (pick.choice.type !== "keep") continue;
    const kept = kernel.states[pick.choice.kept] as number[];
    const samples: number[] = [];
    for (let i = 0; i < 20_000; i++) {
      const next = [...kept, ...Array.from({ length: 5 - kept.length }, () => 1 + Math.floor(rand() * 6))];
      samples.push(tab.best[rerolls - 1][diceIndex(next)]);
    }
    const se = sd(samples) / Math.sqrt(samples.length);
    rows.push({ z: se > 1e-9 ? (mean(samples) - pick.value) / se : Math.abs(mean(samples) - pick.value) < 1e-9 ? 0 : 99, keep: kept.join(""), rerolls }); if (se > 1e-9 && Math.abs((mean(samples) - pick.value) / se) > 6) console.error("BAD", step.rollsDone, step.dice.join(""), kept.join(""), pick.value, mean(samples), se);
  }
  void Tableau; void keepIndex; void optionsAt; void solveTurn; void soloLeaf;
  result.holds = { tests: rows.length, maxAbsZ: r4(Math.max(...rows.map((r) => Math.abs(r.z)))), meanZ2: r4(mean(rows.map((r) => r.z * r.z))) };
}

if (section === "luck") {
  // E[luck] must be 0 (a mean over many rolls within a few standard errors), and the calibration of accuracy/luck by skill.
  const metricList: Metric[] = ["share", "rank"];
  const sets = games(N, COUNT, 20000);
  const byMetric: Record<string, unknown> = {};
  for (const metric of metricList) {
    const first: number[] = [], second: number[] = [], third: number[] = [], all: number[] = [];
    const perEps = new Map<number, { accuracy: number[]; loss: number[]; luck: number[]; credit: number[] }>();
    for (const { eps, game } of sets) {
      const rows = evaluateAll(game.steps, exact, metric);
      for (const r of rows) {
        const unit = metric === "rank" ? 1 : 100;
        if (r.firstLuck !== undefined) first.push(r.firstLuck * unit);
        if (r.rerollLuck !== undefined) { (r.step.rollsDone === 1 ? second : third).push(r.rerollLuck * unit); all.push(r.rerollLuck * unit); }
      }
      if (metric !== "share") continue;
      const top = Math.max(...game.totals), tied = game.totals.filter((t) => t === top).length;
      for (let s = 0; s < N; s++) {
        const sum = summarizeSeat(rows, s);
        const slot = perEps.get(eps[s]) ?? { accuracy: [], loss: [], luck: [], credit: [] };
        if (sum.accuracy !== null) slot.accuracy.push(sum.accuracy);
        slot.loss.push(sum.loss); slot.luck.push(sum.luck); slot.credit.push(game.totals[s] === top ? 100 / tied : 0);
        perEps.set(eps[s], slot);
      }
    }
    const stat = (v: number[]) => ({ n: v.length, mean: r4(mean(v)), se: r4(sd(v) / Math.sqrt(v.length)), z: r4(mean(v) / (sd(v) / Math.sqrt(v.length))), sd: r4(sd(v)) });
    byMetric[metric] = { firstRoll: stat(first), rerollAfterFirstRoll: stat(second), rerollAfterSecondRoll: stat(third), allRerolls: stat(all) };
    if (metric === "share") {
      byMetric.skill = Object.fromEntries([...perEps].sort((a, b) => a[0] - b[0]).map(([e, v]) => [String(e), {
        seatGames: v.accuracy.length, accuracy: dist(v.accuracy), loss: dist(v.loss), luckSd: r4(sd(v.luck)), meanCredit: r4(mean(v.credit)),
      }]));
    }
  }
  result.luck = byMetric;
}

if (section === "fidelity") {
  const sets = games(N, COUNT, 40000);
  const tiers: Record<string, PmfSource> = { gaussian: new GaussianPmf(exact), last3: new LastKPmf(exact, 3), last5: new LastKPmf(exact, 5), last7: new LastKPmf(exact, 7) };
  const out: Record<string, unknown> = {};
  const grade = (lossPoints: number) => lossPoints <= 0.25 ? 0 : lossPoints <= 1.5 ? 1 : lossPoints <= 4 ? 2 : lossPoints <= 10 ? 3 : 4;
  const base = sets.map(({ game }) => evaluateAll(game.steps, exact));
  for (const [name, source] of Object.entries(tiers)) {
    const dLoss: number[] = [], dFirst: number[] = [], dRoll: number[] = [];
    const dAcc: number[] = [], dTotLoss: number[] = [], dLuck: number[] = [];
    const verdict: number[] = [], verdictAll: number[] = [];
    let gradeAgree = 0, gradeTotal = 0, bestAgree = 0, bestTotal = 0, flagMiss = 0, flagFalse = 0, flagReal = 0;
    sets.forEach(({ game }, g) => {
      const rows = evaluateAll(game.steps, source);
      rows.forEach((r, i) => {
        const b = base[g][i];
        if (!gradable(b)) return;
        dLoss.push(Math.abs(r.loss - b.loss) * 100);
        gradeTotal++; if (grade(r.loss * 100) === grade(b.loss * 100)) gradeAgree++;
        bestTotal++; if (r.best.value - r.options.find((o) => JSON.stringify(o.choice) === JSON.stringify(b.best.choice))!.value < 1e-9) bestAgree++;
        // "Mistake" flag (loss > 4 %p): did the tier flag the same decisions?
        const real = b.loss * 100 > 4, flagged = r.loss * 100 > 4;
        if (real) flagReal++;
        if (real && !flagged) flagMiss++;
        if (!real && flagged) flagFalse++;
        if (b.firstLuck !== undefined && r.firstLuck !== undefined) dFirst.push(Math.abs(r.firstLuck - b.firstLuck) * 100);
        if (b.rerollLuck !== undefined && r.rerollLuck !== undefined) dRoll.push(Math.abs(r.rerollLuck - b.rerollLuck) * 100);
      });
      for (let s = 0; s < N; s++) {
        const a = summarizeSeat(rows, s), e = summarizeSeat(base[g], s);
        if (a.accuracy !== null && e.accuracy !== null) dAcc.push(Math.abs(a.accuracy - e.accuracy));
        dTotLoss.push(Math.abs(a.loss - e.loss)); dLuck.push(Math.abs(a.luck - e.luck));
        const cls = (x: { accuracy: number | null; luck: number; loss: number }) => [x.accuracy !== null && x.accuracy >= 95 ? 1 : 0, x.luck >= 15 ? 1 : x.luck <= -15 ? -1 : 0, x.loss >= 10 ? 1 : 0];
        const ca = cls(a), ce = cls(e);
        verdict.push(ca[0] === ce[0] ? 1 : 0, ca[1] === ce[1] ? 1 : 0, ca[2] === ce[2] ? 1 : 0);
        verdictAll.push(ca.every((v, k) => v === ce[k]) ? 1 : 0);
      }
    });
    out[name] = {
      decisions: bestTotal,
      lossAbsErrPoints: dist(dLoss), firstLuckAbsErrPoints: dist(dFirst), rerollLuckAbsErrPoints: dist(dRoll),
      perSeatGame: { accuracyAbsErr: dist(dAcc), totalLossAbsErrPoints: dist(dTotLoss), totalLuckAbsErrPoints: dist(dLuck) },
      gradeAgreement: r4(gradeAgree / gradeTotal), bestActionAgreement: r4(bestAgree / bestTotal),
      mistakeFlags: { real: flagReal, missed: flagMiss, falseAlarm: flagFalse },
      verdictInputsAgreement: { accuracyAtLeast95: r4(mean(verdict.filter((_, k) => k % 3 === 0))), luckClass15: r4(mean(verdict.filter((_, k) => k % 3 === 1))), lossAtLeast10: r4(mean(verdict.filter((_, k) => k % 3 === 2))), allThree: r4(mean(verdictAll)) },
    };
  }
  result.fidelity = out;
}

if (section === "metrics") {
  // How much the choice of objective changes what is called a mistake.
  const sets = games(N, COUNT, 60000, false, 0.15);
  const list: Metric[] = ["share", "sole", "half", "rank"];
  const rows = Object.fromEntries(list.map((m) => [m, sets.map(({ game }) => evaluateAll(game.steps, exact, m))])) as Record<Metric, Evaluated[][]>;
  const agree = (a: Metric, b: Metric) => {
    let same = 0, total = 0, lossA: number[] = [];
    sets.forEach((_, g) => rows[a][g].forEach((r, i) => {
      if (!gradable(r)) return;
      total++;
      const other = rows[b][g][i];
      const pickA = r.best.choice, pickB = other.best.choice;
      if (JSON.stringify(pickA) === JSON.stringify(pickB)) same++;
      else {
        // loss (in metric `a`) of following b's recommendation
        const followed = r.options.find((o) => JSON.stringify(o.choice) === JSON.stringify(pickB))!;
        lossA.push((r.best.value - followed.value) * (a === "rank" ? 1 : 100));
      }
    }));
    return { sameBest: r4(same / total), meanLossWhenDifferent: r4(mean(lossA)), p95LossWhenDifferent: r4(q(lossA, .95)), differing: lossA.length, decisions: total };
  };
  const solo = { same: 0, total: 0, lossWhenDifferent: [] as number[] };
  sets.forEach(({ game }, g) => game.steps.forEach((step, i) => {
    const r = rows.share[g][i];
    if (!gradable(r)) return;
    const val = soloLeaf(step.seats[step.seat]);
    const tab = solveTurn(step.seats[step.seat].mask, val);
    const opts = optionsAt(tab, val, diceIndex(step.dice), 3 - step.rollsDone);
    let best = opts[0]; for (const o of opts) if (o.value > best.value) best = o;
    solo.total++;
    if (JSON.stringify(best.choice) === JSON.stringify(r.best.choice)) solo.same++;
    else {
      const followed = r.options.find((o) => JSON.stringify(o.choice) === JSON.stringify(best.choice))!;
      solo.lossWhenDifferent.push((r.best.value - followed.value) * 100);
    }
  }));
  let tiedTop = 0;
  sets.forEach(({ game }) => { if (game.winners.length > 1) tiedTop++; });
  result.metrics = {
    shareVsSole: agree("share", "sole"), shareVsHalf: agree("share", "half"), shareVsRank: agree("share", "rank"), rankVsShare: agree("rank", "share"),
    shareVsSoloPoints: { sameBest: r4(solo.same / solo.total), meanShareLossWhenDifferent: r4(mean(solo.lossWhenDifferent)), p95: r4(q(solo.lossWhenDifferent, .95)), differing: solo.lossWhenDifferent.length, decisions: solo.total },
    tiedFirstFraction: r4(tiedTop / sets.length),
  };
}

if (section === "calib") {
  // Per-decision loss distribution by skill (same epsilon for every seat) and the accuracy it gives under candidate scalings.
  const out2: Record<string, unknown> = {};
  const lossesByEps: Record<number, number[]> = {};
  for (const eps of EPS) {
    const sets = games(N, COUNT, 100000 + Math.round(eps * 1000), false, eps);
    const losses: number[] = [], perGameLoss: number[] = [], lucks: number[] = [];
    for (const { game } of sets) {
      const rows = evaluateAll(game.steps, exact);
      for (const r of rows) if (gradable(r)) losses.push(r.loss * 100);
      for (let s = 0; s < N; s++) { const x = summarizeSeat(rows, s); perGameLoss.push(x.loss); lucks.push(x.luck); }
    }
    lossesByEps[eps] = losses;
    out2[String(eps)] = { decisions: losses.length, loss: dist(losses), perSeatGameLoss: dist(perGameLoss), luckSd: r4(sd(lucks)),
      fractionAbove: { "0.25": r4(losses.filter((x) => x > 0.25).length / losses.length), "1.5": r4(losses.filter((x) => x > 1.5).length / losses.length), "4": r4(losses.filter((x) => x > 4).length / losses.length), "10": r4(losses.filter((x) => x > 10).length / losses.length) } };
  }
  // accuracy medians of per-seat-game means under scaling factor f (loss * f before the 1:1 formula)
  const accFor = (f: number) => Object.fromEntries(EPS.map((e) => [String(e), r4(mean(lossesByEps[e].map((l) => decisionAccuracy(l * f))))]));
  out2.meanDecisionAccuracy = { f1: accFor(1), fNover2: accFor(N / 2), f1_5: accFor(1.5), f2: accFor(2), f3: accFor(3) };
  result.calib = out2;
}

if (section === "identity") {
  // (1) the leaf value of the recorded cell equals the standing of the resulting table (two independent code paths);
  // (2) per turn: value after - V0 == sum(luck) - sum(loss) (telescoping), (3) model gap V0 - V_dpe(before), (4) closure over the game.
  const sets = games(N, COUNT, 120000, false, 0.1);
  const leafVsStanding: number[] = [], turnResidual: number[] = [], gaps: number[] = [], closure: number[] = [], gapRound: Record<number, number[]> = {};
  for (const { game } of sets) {
    const rows = evaluateAll(game.steps, exact);
    const cur = Array.from({ length: N }, (): SeatState => ({ mask: 4095, upper: 0, total: 0 }));
    const startV = standings(cur.map((x) => finalDist(x, exact))).map((x) => x.share);
    let last = startV.slice();
    const chain = Array.from({ length: N }, () => 0); // per seat: sum of own (value after - value before) + others' deltas
    let i = 0;
    while (i < rows.length) {
      const turn: Evaluated[] = [rows[i]];
      while (i + turn.length < rows.length && rows[i + turn.length].step.seat === rows[i].step.seat && rows[i + turn.length].step.round === rows[i].step.round) turn.push(rows[i + turn.length]);
      i += turn.length;
      const first = turn[0], lastRow = turn[turn.length - 1], m = first.step.seat;
      const before = first.step.seats;
      const vBefore = standings(before.map((x) => finalDist(x, exact))).map((x) => x.share);
      const a = lastRow.step.action; if (a.type !== "score") throw Error("turn must end with a record");
      const after = before.map((x) => ({ ...x }));
      const p = (kernel.points as number[][])[diceIndex(lastRow.step.dice)][a.category];
      const g = p + (a.category < 6 && after[m].upper < 63 && after[m].upper + p >= 63 ? 35 : 0);
      after[m].total += g; if (a.category < 6) after[m].upper = Math.min(63, after[m].upper + p); after[m].mask ^= 1 << a.category;
      const vAfter = standings(after.map((x) => finalDist(x, exact))).map((x) => x.share);
      leafVsStanding.push(Math.abs(vAfter[m] - lastRow.actual.value) * 100);
      const luck = turn.reduce((t, r) => t + (r.firstLuck ?? 0) + (r.rerollLuck ?? 0), 0), loss = turn.reduce((t, r) => t + r.loss, 0);
      const v0 = first.preRoll!;
      turnResidual.push(Math.abs((vAfter[m] - v0) - (luck - loss)) * 100);
      const gap = (v0 - vBefore[m]) * 100; gaps.push(gap); (gapRound[first.step.round] ??= []).push(gap);
      for (let sIdx = 0; sIdx < N; sIdx++) chain[sIdx] += vAfter[sIdx] - last[sIdx];
      last = vAfter;
      for (let sIdx = 0; sIdx < N; sIdx++) cur[sIdx] = after[sIdx];
    }
    const top = Math.max(...game.totals), tied = game.totals.filter((t) => t === top).length;
    for (let sIdx = 0; sIdx < N; sIdx++) closure.push(Math.abs(startV[sIdx] + chain[sIdx] - (game.totals[sIdx] === top ? 1 / tied : 0)) * 100);
  }
  result.identity = { games: sets.length, recordedLeafVsStandingAbsPoints: dist(leafVsStanding), ownTurnTelescopingResidualPoints: dist(turnResidual),
    modelGapPointsPerTurn: dist(gaps), modelGapByRound: Object.fromEntries(Object.entries(gapRound).map(([r, v]) => [r, { mean: r4(mean(v)), p95: r4(q(v, .95)) }])), gameClosureAbsPoints: dist(closure) };
}

if (section === "calibration") {
  // Predicted share credit (every seat continues as DP Expert) at round starts vs realised share credit, by skill mix.
  const mixes: Record<string, number[]> = { allExpert: Array(N).fill(0), allEps15: Array(N).fill(0.15), oneWeak: [0.35, ...Array(N - 1).fill(0)], mixed: Array.from({ length: N }, (_, i) => EPS[i % 4]) };
  const out3: Record<string, unknown> = {};
  for (const [name, eps] of Object.entries(mixes)) {
    const bins = Array.from({ length: 10 }, () => ({ n: 0, pred: 0, real: 0 }));
    const byRound: Record<number, { pred: number[]; real: number[] }> = {};
    const bySeat = eps.map(() => ({ pred: [] as number[], real: [] as number[] }));
    for (let g = 0; g < COUNT; g++) {
      const game = playGame({ players: N, seed: 140000 + g, eps });
      const top = Math.max(...game.totals), tied = game.totals.filter((t) => t === top).length;
      for (const round of [3, 6, 9]) {
        const first = game.steps.find((s) => s.round === round && s.seat === 0 && s.rollsDone === 1)!;
        const st = standings(first.seats.map((x) => finalDist(x, exact)));
        st.forEach((x, seat) => {
          const real = game.totals[seat] === top ? 1 / tied : 0;
          const b = bins[Math.min(9, Math.floor(x.share * 10))];
          b.n++; b.pred += x.share; b.real += real;
          const slot = (byRound[round] ??= { pred: [], real: [] }); slot.pred.push(x.share); slot.real.push(real);
          bySeat[seat].pred.push(x.share); bySeat[seat].real.push(real);
        });
      }
    }
    const total = bins.reduce((a, b) => a + b.n, 0);
    out3[name] = {
      eps,
      expectedCalibrationError: r4(bins.reduce((a, b) => a + (b.n ? (b.n / total) * Math.abs(b.pred / b.n - b.real / b.n) : 0), 0)),
      bins: bins.map((b, i) => ({ bin: i, n: b.n, predicted: b.n ? r4(b.pred / b.n) : null, realised: b.n ? r4(b.real / b.n) : null })),
      bySeat: bySeat.map((x, i) => ({ seat: i, eps: eps[i], predicted: r4(mean(x.pred)), realised: r4(mean(x.real)) })),
    };
  }
  result.calibration = out3;
}

if (section === "simview") {
  // Simultaneous rounds: the analysis only knows the round-start cards. How different would grades be with the cards as they really were?
  const losses: number[] = [], lucks: number[] = [], bestSame: number[] = [];
  for (let g = 0; g < COUNT; g++) {
    const eps = Array.from({ length: N }, (_, i) => EPS[(g + i) % 4]);
    const snap = playGame({ players: N, seed: 160000 + g, eps, simultaneous: true });
    const live = playGame({ players: N, seed: 160000 + g, eps, simultaneous: false });
    const a = evaluateAll(snap.steps, exact), b = evaluateAll(live.steps, exact);
    a.forEach((r, i) => {
      const t = b[i];
      if (!gradable(r) || !gradable(t)) return;
      losses.push(Math.abs(r.loss - t.loss) * 100);
      bestSame.push(JSON.stringify(r.best.choice) === JSON.stringify(t.best.choice) ? 1 : 0);
      if (r.rerollLuck !== undefined && t.rerollLuck !== undefined) lucks.push(Math.abs(r.rerollLuck - t.rerollLuck) * 100);
    });
  }
  result.simview = { decisions: losses.length, lossAbsDiffPoints: dist(losses), rerollLuckAbsDiffPoints: dist(lucks), sameBestAction: r4(mean(bestSame)) };
}

if (section === "curve") {
  // One example game: per-seat chances at the start of every round (all seats continuing as DP Expert), then the result.
  const game = playGame({ players: N, seed: COUNT, eps: [0, 0.05, 0.15, 0.35].slice(0, N) });
  const rows = evaluateAll(game.steps, exact);
  const curve = [] as unknown[];
  for (let round = 1; round <= 12; round++) {
    const first = game.steps.find((x) => x.round === round && x.seat === 0 && x.rollsDone === 1)!;
    const st = standings(first.seats.map((x) => finalDist(x, exact)));
    curve.push({ round, sole: st.map((x) => r4(x.sole)), expectedRank: st.map((x) => r4(x.expectedRank)), expectedFinal: st.map((x) => Math.round(x.mean)) });
  }
  result.curve = { seed: COUNT, finals: game.totals, winners: game.winners, curve, seats: Array.from({ length: N }, (_, s) => summarizeSeat(rows, s)) };
}

if (section === "validity") {
  // Do accuracy / luck explain the result? Mixed-skill tables; final share credit minus the fair share 1/N.
  const sets = games(N, COUNT, 180000);
  const luck: number[] = [], loss: number[] = [], credit: number[] = [], acc: number[] = [];
  for (const { game } of sets) {
    const rows = evaluateAll(game.steps, exact);
    const top = Math.max(...game.totals), tied = game.totals.filter((t) => t === top).length;
    for (let s = 0; s < N; s++) {
      const x = summarizeSeat(rows, s);
      luck.push(x.luck); loss.push(x.loss); acc.push(x.accuracy ?? 100);
      credit.push(((game.totals[s] === top ? 1 / tied : 0) - 1 / N) * 100);
    }
  }
  const corr = (a: number[], b: number[]) => { const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0; a.forEach((v, i) => { sab += (v - ma) * (b[i] - mb); saa += (v - ma) ** 2; sbb += (b[i] - mb) ** 2; }); return sab / Math.sqrt(saa * sbb); };
  const r2 = (x1: number[], x2: number[], y: number[]) => { // OLS with intercept, two predictors
    const n = y.length, m1 = mean(x1), m2 = mean(x2), my = mean(y);
    let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0, syy = 0;
    for (let i = 0; i < n; i++) { const a = x1[i] - m1, b = x2[i] - m2, c = y[i] - my; s11 += a * a; s22 += b * b; s12 += a * b; s1y += a * c; s2y += b * c; syy += c * c; }
    const det = s11 * s22 - s12 * s12, b1 = (s1y * s22 - s2y * s12) / det, b2 = (s2y * s11 - s1y * s12) / det;
    return (b1 * s1y + b2 * s2y) / syy;
  };
  result.validity = { seatGames: credit.length, corrLuckVsCredit: r4(corr(luck, credit)), corrLossVsCredit: r4(corr(loss, credit)), corrAccuracyVsCredit: r4(corr(acc, credit)),
    r2LuckAndLoss: r4(r2(luck, loss, credit)), r2LuckOnly: r4(corr(luck, credit) ** 2), r2LossOnly: r4(corr(loss, credit) ** 2) };
}

if (section === "latency") {
  const sets = games(N, COUNT, 80000);
  const cases = [{ name: "sequential", sim: false }, { name: "simultaneous", sim: true }];
  const lat: Record<string, unknown> = {};
  for (const c of cases) {
    const set = games(N, COUNT, 90000, c.sim);
    // warm-up
    for (const { game } of set.slice(0, 20)) evaluateAll(game.steps, exact);
    const times: number[] = [], solves: number[] = [], steps: number[] = [];
    for (const { game } of set) {
      const cache = new TurnCache();
      const t0 = performance.now();
      for (const s of game.steps) evaluateStep(s, { metric: "share", bank: exact }, cache);
      times.push(performance.now() - t0); solves.push(cache.solves); steps.push(game.steps.length);
    }
    lat[c.name] = { reviewMsPerGame: dist(times), turnSolvesPerGame: r4(mean(solves)), decisionsPerGame: r4(mean(steps)), msPerSolve: r4(mean(times) / mean(solves)) };
  }
  // Gaussian tier for comparison
  const g = new GaussianPmf(exact);
  const gt: number[] = [];
  for (const { game } of sets.slice(0, 200)) { const t0 = performance.now(); evaluateAll(game.steps, g); gt.push(performance.now() - t0); }
  lat.gaussianTierMsPerGame = dist(gt);
  void seatKey;
  result.latency = lat;
}

void decisionAccuracy;
const text = JSON.stringify(result, null, 1);
if (out) writeFileSync(out, text);
console.log(text);
