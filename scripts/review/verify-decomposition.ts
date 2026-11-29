// REV-MATH (REVIEW-2 §4.3): measures whether the review's value decomposition closes on complete game records.
// Results and the metric contract: docs/review/REVIEW2-METRICS.md. Oracle: tests/helpers/review-decomposition.ts.
//
// Usage: npx tsx scripts/review/verify-decomposition.ts [soloGames=2000] [duelGames=60] [seed=1]   (OUT=path.json to save)
import { readFileSync, writeFileSync } from "node:fs";
import { dpFutureValue, setDPTable } from "../../src/dp";
import { assessSituation } from "../../src/review/solver";
import { analyzeProductOpening, analyzeProductSituation } from "../../src/review/product-analysis";
import { createReviewReport, type ReviewReport } from "../../src/review/report";
import type { ReviewMatch } from "../../src/review/model";
import { bankFromWasm, buildBankWasm } from "../../src/research-v6/wasm-pmf";
import type { V5Config } from "../../src/research-v5/apex";
import { loadDPTable } from "../research-v5/load-dp";
import { aiReplayGame, duelDecomposition, onlineGame, soloDecomposition, soloGame } from "../../tests/helpers/review-decomposition";

const [soloGames = 2000, duelGames = 60, seed0 = 1] = process.argv.slice(2).map(Number);
const table = loadDPTable();
setDPTable(table.buffer as ArrayBuffer);

const abs = (values: number[]) => {
  const v = values.filter(Number.isFinite).map(Math.abs);
  return { n: v.length, maxAbs: Math.max(0, ...v), meanAbs: v.reduce((a, b) => a + b, 0) / (v.length || 1) };
};
const quantiles = (values: number[]) => {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  const q = (p: number) => v.length ? +v[Math.min(v.length - 1, Math.floor(p * v.length))].toFixed(2) : null;
  const mean = v.reduce((a, b) => a + b, 0) / (v.length || 1);
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length || 1));
  return { n: v.length, mean: +mean.toFixed(2), sd: +sd.toFixed(2), p05: q(0.05), p25: q(0.25), p50: q(0.5), p75: q(0.75), p95: q(0.95) };
};
const grades = (report: ReviewReport, seat: number, set: string[]) => report.players[seat].rounds.flatMap((r) => r.actions)
  .filter(({ evaluation }) => evaluation.state === "assessed" && set.includes(evaluation.grade)).length;
type Summary = { eps: number; accuracy: number; loss: number; luck: number; good: number; bad: number };
const summary = (report: ReviewReport, seat: number, eps: number): Summary => ({
  eps, accuracy: report.players[seat].totals.accuracy ?? NaN, loss: report.players[seat].totals.loss ?? NaN, luck: report.players[seat].totals.luck ?? NaN,
  good: grades(report, seat, ["!!", "!", "★", "✓"]), bad: grades(report, seat, ["?!", "?", "??"]),
});
const byEps = (rows: Summary[]) => Object.fromEntries([...new Set(rows.map((r) => r.eps))].sort().map((eps) => {
  const pick = rows.filter((r) => r.eps === eps);
  return [String(eps), Object.fromEntries((["accuracy", "loss", "luck", "good", "bad"] as const).map((k) => [k, quantiles(pick.map((r) => r[k]))]))];
}));

/* 1인 (points) */
const epsSolo = [0, 0.05, 0.15, 0.35];
const solo = { residual: [] as number[], rounding: [] as number[], start: NaN, rows: [] as Summary[] };
const r2 = (x: number) => Math.round(x * 100) / 100;
for (let g = 0; g < soloGames; g++) {
  const match = soloGame(seed0 + g, epsSolo[g % 4]);
  const report = createReviewReport(match, match.steps.map(assessSituation));
  const d = soloDecomposition(match, report);
  solo.start = d.start;
  solo.residual.push(d.residual);
  solo.rounding.push(d.end - (r2(d.start) - r2(d.loss) + r2(d.firstLuck) + r2(d.rerollLuck)));
  solo.rows.push(summary(report, 0, epsSolo[g % 4]));
}

/* 1:1 (win credit 0..1 in the oracle; reported here in %p) */
type Bucket = { games: number; steps: number; ms: number; chain: number[]; automatic: number[]; game: number[]; model: number[]; unexplained: number[]; start1: number[]; forfeitTail: number[]; rows: Summary[] };
const buckets: Record<string, Bucket> = {};
if (duelGames > 0) {
  const wasm = readFileSync(new URL("../../training/v6-wasm/pmf.wasm", import.meta.url));
  const config: V5Config = { bank: bankFromWasm(await buildBankWasm(wasm, table, { f32: true })), dpValue: dpFutureValue, endgame: "none" };
  const scenarios: [string, (seed: number, eps: [number, number]) => ReviewMatch][] = [
    ["ai-turns", aiReplayGame],
    ["online-turns", (s, e) => onlineGame(s, e, "turns")],
    ["online-simultaneous", (s, e) => onlineGame(s, e, "simultaneous")],
    ["online-resign", (s, e) => onlineGame(s, e, "resign")],
  ];
  for (let g = 0; g < duelGames; g++) {
    const eps = ([[0.05, 0], [0.15, 0.05], [0.3, 0.15]] as [number, number][])[g % 3];
    for (const [name, play] of scenarios) {
      if (name === "online-resign" && g % 2) continue;
      const b = buckets[name] ??= { games: 0, steps: 0, ms: 0, chain: [], automatic: [], game: [], model: [], unexplained: [], start1: [], forfeitTail: [], rows: [] };
      const match = play(seed0 + 1000 + g, eps);
      const t0 = performance.now();
      const values = match.steps.map((step, i) => analyzeProductSituation(step, i, config));
      const openings = (match.unpairedFirstRolls ?? []).map((position) => analyzeProductOpening(position, config));
      b.ms += performance.now() - t0;
      b.steps += values.length;
      b.games++;
      const report = createReviewReport(match, values, undefined, openings);
      for (const seat of [0, 1] as const) {
        const d = duelDecomposition(match, values, report, seat, openings);
        b.chain.push(d.chain.residual * 100);
        b.automatic.push(d.chain.automaticLoss * 100);
        if (d.forfeited) b.forfeitTail.push(d.chain.tail * 100);
        if (seat === 1) b.start1.push(d.chain.start * 100);
        if (d.game) {
          b.game.push(d.game.residual * 100);
          b.model.push(d.game.modelGap * 100);
          b.unexplained.push(d.game.unexplained * 100);
        }
        b.rows.push(summary(report, seat, eps[seat]));
      }
    }
  }
}

const out = {
  generated: { soloGames, duelGames, seed0, note: "games: DP Expert with random deviations (eps) from a private PRNG; values from the shipped review code" },
  solo: { start: solo.start, residualPoints: abs(solo.residual), roundingGapPoints: abs(solo.rounding), byEps: byEps(solo.rows) },
  duel: Object.fromEntries(Object.entries(buckets).map(([name, b]) => [name, {
    games: b.games, msPerStep: +(b.ms / b.steps).toFixed(2),
    chainResidualPP: abs(b.chain), automaticLossPP: abs(b.automatic), forfeitTailPP: abs(b.forfeitTail), secondSeatChainStartPct: quantiles(b.start1),
    gameResidualPP: abs(b.game), modelGapPP: abs(b.model), gameUnexplainedAfterModelGapPP: abs(b.unexplained),
    byEps: byEps(b.rows),
  }])),
};
const json = JSON.stringify(out, null, 2);
console.log(json);
if (process.env.OUT) writeFileSync(process.env.OUT, json + "\n");
