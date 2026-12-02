/**
 * EXPLAIN-2 research run (research only — not part of CI, nothing here ships to players).
 *   npx tsx scripts/strategy/run-research.ts [--mc 20000] [--sample 60] [--out docs/research/explain-2-results.json]
 *
 * Runs the shared strategy-analysis engine (src/strategy) over every strategy puzzle of the shipped bank and measures:
 *   - which kinds of verified claims each puzzle gets (coverage per approach),
 *   - exactness: engine numbers vs. an independent Monte-Carlo simulation (z-scores, KS distance for distributions),
 *   - how often rule-of-thumb "reasons" (approach 1) would be false, tested with counterfactual re-solving,
 *   - failure cases (no claim could be backed), run time.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import kernel from "../../src/dp-kernel.json";
import manifest from "../../src/dp-manifest.json";
import { requireDPTable, setDPTable } from "../../src/dp";
import bankJson from "../../src/daily/puzzles/bank.json";
import { categories, score, type Card, type Category } from "../../src/engine";
import { FutureModel, bonusGain, nextU } from "../../src/strategy/future";
import { STANDARD_RULES } from "../../src/strategy/solve";
import { actionValues, bestSet, profileAction, type Pos } from "../../src/strategy/position";
import { explainExpected, explainWin, type ClaimKind, type Insight } from "../../src/strategy/explain";
import { bonusCounterfactual } from "../../src/strategy/attribution";
import { diceOf, fullIdx, points } from "../../src/strategy/turn";
import type { Puzzle } from "../../src/daily/puzzles/types";

const arg = (n: string, d: string) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const MC = Number(arg("mc", "20000")), SAMPLE = Number(arg("sample", "60")), OUT = arg("out", "docs/research/explain-2-results.json");

const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const model = new FutureModel(requireDPTable(), STANDARD_RULES);
const puzzles = Object.values((bankJson as any).puzzles as Record<string, Puzzle>);
const posOf = (p: Puzzle): Pos => ({ card: p.position!.card, dice: p.position!.dice, rollsLeft: p.position!.rollsLeft });
const log = (...a: unknown[]) => console.error(new Date().toISOString().slice(11, 19), ...a);

/* ------------------------------------------------------------------ 1. engine over the whole bank ------------------------------------------------------------------ */
type Row = { id: string; objective: string; kind: string; level: string; open: number; claimKinds: ClaimKind[]; rejected: Record<string, string>; ms: number; texts: string[] };
const wall0 = performance.now();
const rows: Row[] = [];
const insights = new Map<string, Insight>();
const turnPuzzles = puzzles.filter((p) => p.position && p.objective !== "probability");
let k = 0;
for (const p of turnPuzzles) {
  const pos = posOf(p);
  const ins = p.objective === "win"
    ? explainWin(model, pos, p.position!.opponent!.total, p.key.values, p.key.expected)
    : explainExpected(model, pos);
  insights.set(p.id, ins);
  rows.push({
    id: p.id, objective: p.objective, kind: p.kind, level: p.level, open: categories.filter((c) => pos.card[c] === undefined).length,
    claimKinds: ins.claims.map((c) => c.kind), rejected: Object.fromEntries(ins.rejected.map((r) => [r.kind, r.reason])), ms: ins.ms, texts: ins.claims.map((c) => c.text),
  });
  if (++k % 20 === 0) log(`explained ${k}/${turnPuzzles.length}`);
}

const bankSeconds = (performance.now() - wall0) / 1000;

/* ------------------------------------------------------------------ 2. Monte-Carlo cross-check of exact numbers ------------------------------------------------------------------ */
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const polCaches = new Map<FutureModel, Map<number, ReturnType<FutureModel["policy"]>>>();
function simulate(pos: Pos, key: string, n: number, seed: number, m: FutureModel = model) {
  const rules = m.rules;
  const cache = polCaches.get(m) ?? polCaches.set(m, new Map()).get(m)!;
  const pol = (mask: number, u: number) => { const k = mask * 64 + u; let p = cache.get(k); if (!p) cache.set(k, (p = m.policy(mask, u))); return p; };
  const r = rng(seed), roll = (m: number) => Array.from({ length: m }, () => 1 + Math.floor(r() * 6));
  const mask0 = categories.reduce((m, c, i) => (pos.card[c] === undefined ? m | (1 << i) : m), 0);
  const u0 = Math.min(63, categories.slice(0, 6).reduce((s, c) => s + (pos.card[c] ?? 0), 0));
  let sum = 0, sum2 = 0, bonus = 0;
  const finals: number[] = [];
  const reach: Record<string, number> = { yacht: 0, large: 0, small: 0, full: 0, four: 0 };
  for (let i = 0; i < n; i++) {
    let mask = mask0, u = u0, acc = 0, first = true, dice = [...pos.dice], L = pos.rollsLeft;
    if (key.startsWith("s:")) {
      const c = categories.indexOf(key.slice(2) as Category), p = score(dice, categories[c]);
      for (const t of Object.keys(reach)) if (score(dice, t as Category) > 0) reach[t]++;
      acc += p + bonusGain(c, u, p, rules); u = nextU(c, u, p, rules); mask ^= 1 << c; first = false;
      dice = roll(5); L = 2;
    } else {
      const kept = key.slice(2).split("").map(Number);
      dice = [...kept, ...roll(5 - kept.length)]; L = pos.rollsLeft - 1;
    }
    while (mask) {
      const d = fullIdx(dice), po = pol(mask, u), ch = L > 0 ? po.hold[L][d] : -1;
      if (ch === -1) {
        const c = po.stopCat[d], p = points(d, c);
        if (first) { first = false; for (const t of Object.keys(reach)) if (score(diceOf(d), t as Category) > 0) reach[t]++; }
        acc += p + bonusGain(c, u, p, rules); u = nextU(c, u, p, rules); mask ^= 1 << c;
        dice = roll(5); L = 2;
      } else if (ch === 210 + d) L -= 1;
      else { const kept = kernel.states[ch]; dice = [...kept, ...roll(5 - kept.length)]; L -= 1; }
    }
    sum += acc; sum2 += acc * acc; if (u >= 63) bonus++; finals.push(acc);
  }
  const mean = sum / n, sd = Math.sqrt(sum2 / n - mean * mean);
  return { mean, sd, pBonus: bonus / n, finals, reach: Object.fromEntries(Object.entries(reach).map(([k, v]) => [k, v / n])) };
}
const sampleIds = (() => {
  const r = rng(20261202), pool = turnPuzzles.filter((p) => p.objective === "expected").map((p) => p.id);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, SAMPLE);
})();
const zs: { what: string; z: number }[] = [];
let ksMax = 0, ksCount = 0;
let sampled = 0;
for (const id of sampleIds) {
  const p = puzzles.find((x) => x.id === id)!, pos = posOf(p);
  const best = bestSet(actionValues(model, pos));
  const second = actionValues(model, pos).find((v) => !best.includes(v.key));
  for (const key of [best[0], second?.key].filter(Boolean) as string[]) {
    const ex = profileAction(model, pos, key), sim = simulate(pos, key, MC, 7 + sampled);
    const mean0 = ex.q - ex.base;
    if (ex.sd > 1e-9) {
      zs.push({ what: "mean", z: (sim.mean - mean0) / (ex.sd / Math.sqrt(MC)) });
      zs.push({ what: "sd", z: (sim.sd - ex.sd) / (ex.sd / Math.sqrt(2 * MC)) });
    } else zs.push({ what: "deterministic", z: Math.abs(sim.mean - mean0) });
    if (ex.pBonus > 0 && ex.pBonus < 1) zs.push({ what: "pBonus", z: (sim.pBonus - ex.pBonus) / Math.sqrt((ex.pBonus * (1 - ex.pBonus)) / MC) });
    if (!key.startsWith("s:"))
      for (const t of ["yacht", "large", "small", "full", "four"] as const) {
        let e = 0;
        for (let d = 0; d < 252; d++) if (ex.endDice![d] && score(diceOf(d), t) > 0) e += ex.endDice![d];
        if (e > 0 && e < 1) zs.push({ what: "reach", z: (sim.reach[t] - e) / Math.sqrt((e * (1 - e)) / MC) });
      }
    if (ex.pmf) {
      const sorted = [...sim.finals].sort((a, b) => a - b);
      let cdf = 0, ks = 0, j = 0;
      for (let x = 0; x < ex.pmf.length; x++) {
        cdf += ex.pmf[x];
        while (j < sorted.length && sorted[j] <= x) j++;
        ks = Math.max(ks, Math.abs(j / sorted.length - cdf));
      }
      ksMax = Math.max(ksMax, ks); ksCount++;
    }
  }
  if (++sampled % 10 === 0) log(`mc ${sampled}/${sampleIds.length}`);
}
const zStat = (what: string) => {
  const v = zs.filter((z) => z.what === what).map((z) => Math.abs(z.z));
  return { n: v.length, maxAbsZ: +Math.max(...v, 0).toFixed(2), over3: v.filter((z) => z > 3).length, over4: v.filter((z) => z > 4).length };
};

/* ------------------------------------------------------------------ 3. approach 1: rule-of-thumb reasons ------------------------------------------------------------------ */
const common = (dice: number[]) => { const c = [0, 0, 0, 0, 0, 0, 0]; dice.forEach((v) => c[v]++); let f = 6; for (let v = 6; v >= 1; v--) if (c[v] > c[f]) f = v; return dice.filter((v) => v === f); };
function ruleOfThumb(positions: Pos[]) {
  const st: Record<string, { fired: number; rightAction: number; reasonHolds?: number }> = {
    "greedy-last-roll": { fired: 0, rightAction: 0 }, "keep-most-common": { fired: 0, rightAction: 0 }, "yacht-from-four": { fired: 0, rightAction: 0 }, "bonus-reason": { fired: 0, rightAction: 0, reasonHolds: 0 },
  };
  for (const pos of positions) {
    const values = actionValues(model, pos), best = bestSet(values), open = categories.filter((c) => pos.card[c] === undefined);
    if (pos.rollsLeft === 0) {
      const g = open.reduce((a, b) => (score(pos.dice, b) > score(pos.dice, a) ? b : a));
      st["greedy-last-roll"].fired++;
      if (values.find((v) => v.key === "s:" + g)!.value >= values[0].value - 1e-9) st["greedy-last-roll"].rightAction++;
    } else {
      const kept = common(pos.dice);
      st["keep-most-common"].fired++;
      if (best.includes("k:" + [...kept].sort((a, b) => a - b).join(""))) st["keep-most-common"].rightAction++;
      if (kept.length === 4 && pos.card.yacht === undefined) { st["yacht-from-four"].fired++; if (best.includes("k:" + kept.join(""))) st["yacht-from-four"].rightAction++; }
    }
    // "the answer is about the upper bonus" — premise: the best action records/keeps an upper face while the bonus is still open
    const u = categories.slice(0, 6).reduce((s2, c) => s2 + (pos.card[c] ?? 0), 0);
    const upperOpen = categories.slice(0, 6).some((c) => pos.card[c] === undefined) && u < 63;
    const touchesUpper = best.some((k2) => (k2.startsWith("s:") && categories.indexOf(k2.slice(2) as Category) < 6) || (k2.startsWith("k:") && k2.length > 2 && new Set(k2.slice(2)).size === 1 && pos.card[categories[Number(k2[2]) - 1]] === undefined));
    if (upperOpen && touchesUpper) {
      st["bonus-reason"].fired++;
      st["bonus-reason"].rightAction++; // the action IS what the optimum does; the question is whether the stated reason holds
      if (bonusCounterfactual(pos, best).changed) st["bonus-reason"].reasonHolds!++;
    }
  }
  return Object.fromEntries(Object.entries(st).map(([k2, v]) => [k2, { fired: v.fired, actionOptimal: v.fired ? +(v.rightAction / v.fired).toFixed(3) : null, ...(v.reasonHolds !== undefined ? { statedReasonHolds: v.fired ? +(v.reasonHolds / v.fired).toFixed(3) : null } : {}) }]));
}
const bankExpectedPos = turnPuzzles.filter((x) => x.objective === "expected").map(posOf);
const ruleBank = ruleOfThumb(bankExpectedPos);

/* ------------------------------------------------------------------ 3b. natural positions (unbiased by puzzle selection) ------------------------------------------------------------------ */
function naturalPositions(n: number, seed: number): Pos[] {
  const r = rng(seed), roll = (m: number) => Array.from({ length: m }, () => 1 + Math.floor(r() * 6)), out: Pos[] = [];
  while (out.length < n) {
    const turns = Math.floor(r() * 12), card: Card = {};
    let mask = 4095, u = 0;
    for (let t = 0; t < turns; t++) {
      let dice = roll(5), L = 2;
      for (;;) {
        const d = fullIdx(dice), po = model.policy(mask, u), ch = L > 0 ? po.hold[L][d] : -1;
        if (ch === -1) { const c = po.stopCat[d], p = points(d, c); card[categories[c]] = p; u = nextU(c, u, p, STANDARD_RULES); mask ^= 1 << c; break; }
        if (ch === 210 + d) L--; else { const kept = kernel.states[ch]; dice = [...kept, ...roll(5 - kept.length)]; L--; }
      }
    }
    const pos: Pos = { card, dice: roll(5), rollsLeft: Math.floor(r() * 3) };
    if (actionValues(model, pos).length >= 2) out.push(pos);
  }
  return out;
}
const naturals = naturalPositions(Number(arg("natural", "300")), 4242);
log("natural positions ready");
const naturalInsights = naturals.map((pos) => explainExpected(model, pos));
const ruleNatural = ruleOfThumb(naturals);
const CORE: ClaimKind[] = ["accounting", "bonus", "reach", "counterfactual", "cell", "win-tradeoff", "switch-point"];
const nat = {
  n: naturals.length,
  anyClaim: +(naturalInsights.filter((i) => i.claims.length).length / naturals.length).toFixed(3),
  coreClaim: +(naturalInsights.filter((i) => i.claims.some((c) => CORE.includes(c.kind))).length / naturals.length).toFixed(3),
  byRollsLeft: Object.fromEntries([0, 1, 2].map((r2) => { const idx = naturals.map((p, i) => (p.rollsLeft === r2 ? i : -1)).filter((i) => i >= 0); return [r2, +(idx.filter((i) => naturalInsights[i].claims.some((c) => CORE.includes(c.kind))).length / Math.max(1, idx.length)).toFixed(3)]; })),
  byOpen: Object.fromEntries([["1-3", 1, 3], ["4-6", 4, 6], ["7-9", 7, 9], ["10-12", 10, 12]].map(([k2, a, b2]: any) => { const idx = naturals.map((p, i) => ({ o: categories.filter((c) => p.card[c] === undefined).length, i })).filter((x) => x.o >= a && x.o <= b2).map((x) => x.i); return [k2, { n: idx.length, core: +(idx.filter((i) => naturalInsights[i].claims.some((c) => CORE.includes(c.kind))).length / Math.max(1, idx.length)).toFixed(3) }]; })),
  claimShare: Object.fromEntries(["accounting", "bonus", "spread", "reach", "counterfactual", "cell"].map((kd) => [kd, +(naturalInsights.filter((i) => i.claims.some((c) => c.kind === kd)).length / naturals.length).toFixed(3)])),
};

/* ------------------------------------------------------------------ 3c. independent check of the re-solved "no bonus" model ------------------------------------------------------------------ */
import { noBonusModel } from "../../src/strategy/attribution";
const m0 = noBonusModel();
const z0: number[] = [];
for (const id of sampleIds.slice(0, 20)) {
  const pos = posOf(puzzles.find((x) => x.id === id)!), v0 = actionValues(m0, pos), ex = profileAction(m0, pos, v0[0].key, { pmf: false });
  if (ex.sd < 1e-9) continue;
  const sim = simulate(pos, v0[0].key, MC, 311, m0);
  z0.push(Math.abs((sim.mean - (ex.q - ex.base)) / (ex.sd / Math.sqrt(MC))));
}

/* ------------------------------------------------------------------ 3d. tie-break robustness ------------------------------------------------------------------ */
const modelLast = new FutureModel(requireDPTable(), STANDARD_RULES, "last");
const tie = { positions: 0, maxMeanDiff: 0, maxSdDiff: 0, maxBonusDiff: 0, maxReachDiff: 0, changedBeyond1pp: 0 };
for (const id of sampleIds.slice(0, 40)) {
  const pos = posOf(puzzles.find((x) => x.id === id)!), v = actionValues(model, pos), best = bestSet(v);
  const second = v.find((x) => !best.includes(x.key));
  for (const key of [best[0], second?.key].filter(Boolean) as string[]) {
    const a = profileAction(model, pos, key, { pmf: false }), b = profileAction(modelLast, pos, key, { pmf: false });
    tie.maxMeanDiff = Math.max(tie.maxMeanDiff, Math.abs(a.q - b.q));
    tie.maxSdDiff = Math.max(tie.maxSdDiff, Math.abs(a.sd - b.sd));
    tie.maxBonusDiff = Math.max(tie.maxBonusDiff, Math.abs(a.pBonus - b.pBonus));
    let rd = 0;
    for (const t of ["yacht", "large", "small", "full", "four"] as const) {
      let ra = 0, rb = 0;
      for (let d = 0; d < 252; d++) { const hit = score(diceOf(d), t) > 0; if (hit) { ra += a.endDice![d]; rb += b.endDice![d]; } }
      rd = Math.max(rd, Math.abs(ra - rb));
    }
    tie.maxReachDiff = Math.max(tie.maxReachDiff, rd);
    if (Math.abs(a.pBonus - b.pBonus) > 0.01 || rd > 0.01) tie.changedBeyond1pp++;
  }
  tie.positions++;
}

const insightBytes = JSON.stringify(Object.fromEntries([...insights].map(([id, i]) => [id, i.claims.map((c) => ({ kind: c.kind, text: c.text, evidence: c.evidence }))]))).length;

/* ------------------------------------------------------------------ 4. summary ------------------------------------------------------------------ */
const APPROACH_KINDS: Record<string, ClaimKind[]> = {
  "2-dp-numbers(existing key.explanation)": [],
  "3-distribution": ["bonus", "spread", "reach"],
  "4-counterfactual": ["counterfactual", "switch-point"],
  "5-attribution": ["accounting", "cell", "win-tradeoff"],
};
const INFORMATIVE: ClaimKind[] = ["accounting", "bonus", "spread", "reach", "counterfactual", "cell", "win-tradeoff", "switch-point"];
const CORE_KINDS: ClaimKind[] = ["accounting", "bonus", "reach", "counterfactual", "cell", "win-tradeoff", "switch-point"];
const share = (f: (r: Row) => boolean, set = rows) => +(set.filter(f).length / Math.max(1, set.length)).toFixed(3);
const coverage: Record<string, unknown> = {};
for (const [name, kinds] of Object.entries(APPROACH_KINDS)) if (kinds.length) coverage[name] = share((r) => r.claimKinds.some((x) => kinds.includes(x)));
coverage["union(3+4+5)"] = share((r) => r.claimKinds.some((x) => INFORMATIVE.includes(x)));
coverage["union without 'spread' (decision-relevant only)"] = share((r) => r.claimKinds.some((x) => CORE_KINDS.includes(x)));
const byObjective = (o: string) => rows.filter((r) => r.objective === o);
const byKind: Record<string, Record<string, number>> = {};
for (const r of rows) for (const kd of new Set(r.claimKinds)) { byKind[r.objective] ??= {}; byKind[r.objective][kd] = (byKind[r.objective][kd] ?? 0) + 1; }
const unexplained = rows.filter((r) => !r.claimKinds.some((x) => INFORMATIVE.includes(x)));
const unexplainedBy: Record<string, number> = {};
for (const r of unexplained) { const k3 = `${r.objective}, ${r.open <= 3 ? '≤3 open cells' : '4+ open cells'}`; unexplainedBy[k3] = (unexplainedBy[k3] ?? 0) + 1; }
const rejectedReasons: Record<string, number> = {};
for (const r of rows) for (const [kd, why] of Object.entries(r.rejected)) { const k2 = `${kd}: ${why.replace(/[-0-9.e]+/g, "#")}`; rejectedReasons[k2] = (rejectedReasons[k2] ?? 0) + 1; }
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);

const result = {
  generatedFrom: { bank: (bankJson as any).epoch, dpSha256: manifest.sha256, puzzles: turnPuzzles.length, nonTurnPuzzlesSkipped: puzzles.length - turnPuzzles.length },
  coverage: {
    all: coverage,
    expected: { n: byObjective("expected").length, informative: share((r) => r.claimKinds.some((x) => INFORMATIVE.includes(x)), byObjective("expected")), twoOrMore: share((r) => r.claimKinds.filter((x) => INFORMATIVE.includes(x)).length >= 2, byObjective("expected")) },
    win: { n: byObjective("win").length, informative: share((r) => r.claimKinds.some((x) => INFORMATIVE.includes(x)), byObjective("win")) },
    byClaimKind: byKind,
    byOpenCategories: Object.fromEntries([["1-3", [1, 3]], ["4-6", [4, 6]], ["7-9", [7, 9]], ["10-12", [10, 12]]].map(([k2, [a, b]]: any) => [k2, share((r) => r.claimKinds.some((x) => INFORMATIVE.includes(x)), rows.filter((r) => r.open >= a && r.open <= b))])),
    byLevel: Object.fromEntries(["intro", "normal", "advanced"].map((l) => [l, share((r) => r.claimKinds.some((x) => INFORMATIVE.includes(x)), rows.filter((r) => r.level === l))])),
  },
  unexplained: { count: unexplained.length, examples: unexplained.slice(0, 8).map((r) => ({ id: r.id, objective: r.objective, kind: r.kind, open: r.open, rejected: r.rejected })) },
  rejectedReasons,
  monteCarlo: { sims: MC, positions: sampleIds.length, mean: zStat("mean"), sd: zStat("sd"), pBonus: zStat("pBonus"), reach: zStat("reach"), pmfKsMax: +ksMax.toFixed(4), pmfKsBound99: +(1.63 / Math.sqrt(MC)).toFixed(4), pmfChecked: ksCount },
  ruleOfThumb: { shippedBank: ruleBank, naturalPositions: ruleNatural },
  naturalPositions: nat,
  noBonusModelMonteCarlo: { n: z0.length, maxAbsZ: +Math.max(...z0, 0).toFixed(2), over4: z0.filter((z) => z > 4).length },
  tieBreakRobustness: { ...tie, maxMeanDiff: +tie.maxMeanDiff.toExponential(2), maxSdDiff: +tie.maxSdDiff.toFixed(4), maxBonusDiff: +tie.maxBonusDiff.toFixed(4), maxReachDiff: +tie.maxReachDiff.toFixed(4) },
  insightBundle: { puzzles: insights.size, bytesJson: insightBytes, bytesPerPuzzle: Math.round(insightBytes / insights.size) },
  unexplainedBreakdown: unexplainedBy,
  timing: { allPuzzlesSeconds: +bankSeconds.toFixed(1), medianMs: +ms[Math.floor(ms.length / 2)].toFixed(0), p95Ms: +ms[Math.floor(ms.length * 0.95)].toFixed(0), maxMs: +ms[ms.length - 1].toFixed(0) },
  samples: Object.fromEntries(["expected|keep", "expected|category", "expected|bonus", "win|win", "win|comeback", "win|protect"].map((k2) => {
    const [o, kd] = k2.split("|"), r = rows.find((x) => x.objective === o && x.kind === kd && x.texts.length >= 2);
    return [k2, r ? { id: r.id, texts: r.texts } : null];
  })),
};
writeFileSync(OUT, JSON.stringify(result, null, 1) + "\n");
console.log(JSON.stringify(result, null, 1));
