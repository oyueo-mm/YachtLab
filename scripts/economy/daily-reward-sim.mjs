/**
 * DAILY-REWARD-1 research (RESEARCH ONLY — nothing here changes a live value).
 * Adds the daily-puzzle reward candidates on top of the BAL-HYBRID baseline (docs/economy/results/econ3.json, BAL, evaluation seeds)
 * and reports yearly coins per persona, the lift, and the daily mint ceiling per 1,000 participants.
 * Reproduce: node scripts/economy/daily-reward-sim.mjs [--out docs/economy/results/daily-reward.json]
 * Assumptions (not measured): clear rates, share of active days the persona opens the puzzles, active days per year (pActive in econ3-sim.ts).
 */
import { readFileSync, writeFileSync } from "node:fs";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg("out", "docs/economy/results/daily-reward.json");
const j = JSON.parse(readFileSync("docs/economy/results/econ3.json", "utf8"));
const ACTIVE = { trial: 1, m5: 0.6, m10: 0.7, m15: 0.7, m20: 0.75, m30: 0.75, m45: 0.8, m60: 0.85, m120: 0.9, m240: 0.95, friendN: 0.6, offN: 0.75 };
const ACTIVE_FIXED = { w1: 52 * 0.9, w2: 104 * 0.85, weekend: 104 * 0.9, t15_old: 365 * 0.7, t60_old: 365 * 0.85 };
const activeDays = (id) => (id in ACTIVE_FIXED ? ACTIVE_FIXED[id] : id === "trial" ? 1 : 365 * (ACTIVE[id] ?? 0.7));
/** reward candidates (coins): easy / normal / hard / all-clear bonus */
const CAND = {
  "R-OWNER": [15, 30, 50, 50],       // OWNER research candidate
  "R-MID": [10, 20, 35, 30],
  "R-LOW": [8, 15, 25, 20],
};
/** clear rate per difficulty by skill tier; P(all three) assumed as the product with a 0.75 correlation boost */
const TIER_CLEAR = { beginner: [0.8, 0.45, 0.2], casual: [0.9, 0.6, 0.35], intermediate: [0.95, 0.75, 0.5], strong: [0.98, 0.88, 0.7] };
const PART = [0.3, 0.6, 1.0]; // share of active days the player opens the puzzles
const rows = [];
for (const p of j.personas) {
  const e = j.earn.eval[p.id]?.BAL?.coinsAtDays?.["365"]?.mean;
  if (!e || !(p.id in ACTIVE || p.id in ACTIVE_FIXED)) continue;
  const days = activeDays(p.id), base = e / days;
  const [c1, c2, c3] = TIER_CLEAR[p.tier] ?? TIER_CLEAR.casual;
  const pAll = Math.min(c1, c2, c3) * 0.85 + c1 * c2 * c3 * 0.15; // correlated: ~ the hardest rate
  const out = { id: p.id, label: p.label, tier: p.tier, weight: p.weight, activeDaysPerYear: Math.round(days), baseCoinsYear: Math.round(e), baseCoinsPerActiveDay: +base.toFixed(1), lift: {} };
  for (const [k, [r1, r2, r3, rb]] of Object.entries(CAND)) {
    const perDay = r1 * c1 + r2 * c2 + r3 * c3 + rb * pAll;
    out.lift[k] = { perParticipatingDay: +perDay.toFixed(1), byParticipation: Object.fromEntries(PART.map((s) => [s, +((perDay * s * days) / e).toFixed(3)])) };
  }
  rows.push(out);
}
const wsum = rows.reduce((a, r) => a + r.weight, 0) || 1;
const weighted = {};
for (const k of Object.keys(CAND)) weighted[k] = Object.fromEntries(PART.map((s) => [s, +(rows.reduce((a, r) => a + r.weight * r.lift[k].byParticipation[s], 0) / wsum).toFixed(3)]));
const ceilings = Object.fromEntries(Object.entries(CAND).map(([k, [a, b, c, d]]) => [k, { maxPerDay: a + b + c + d, per1000PlayersAtAllClear: (a + b + c + d) * 1000 }]));
writeFileSync(OUT, JSON.stringify({ generatedBy: "scripts/economy/daily-reward-sim.mjs", assumptions: { TIER_CLEAR, PART, CAND }, ceilings, weightedLiftByParticipation: weighted, personas: rows }, null, 1) + "\n");
console.log(JSON.stringify({ ceilings, weighted }, null, 1));
for (const r of rows) console.log(r.id.padEnd(8), "base/active day", String(r.baseCoinsPerActiveDay).padStart(6), "OWNER lift@60%:", r.lift["R-OWNER"].byParticipation[0.6], " MID:", r.lift["R-MID"].byParticipation[0.6], " LOW:", r.lift["R-LOW"].byParticipation[0.6]);
