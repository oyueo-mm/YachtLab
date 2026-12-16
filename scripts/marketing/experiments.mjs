#!/usr/bin/env node
/**
 * Growth experiment backlog (docs/growth/marketing/EXPERIMENTS.json): ranking, locked hypotheses and an honest verdict.
 *   node scripts/marketing/experiments.mjs rank        # order of what to run next (capacity-aware)
 *   node scripts/marketing/experiments.mjs validate    # structure checks (exit 1 when something is wrong)
 *   node scripts/marketing/experiments.mjs conclude X10 --n 120 --value 130   # verdict for a measured experiment
 * Nothing here talks to a network or spends money. A verdict with too few observations is always "보류".
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const STATUSES = ["backlog", "design", "ready", "running", "concluded", "hold"];
const SCORE_KEYS = ["impact", "confidence", "measurability", "dev", "risk"];

export const load = (file = path.join(ROOT, "docs/growth/marketing/EXPERIMENTS.json")) => JSON.parse(readFileSync(file, "utf8"));

/** impact × confidence × measurability ÷ (dev burden + risk), each 1..5. Higher = run sooner. */
export function score(e) {
  const s = e.scores;
  return Math.round(((s.impact * s.confidence * s.measurability) / (s.dev + s.risk)) * 10) / 10;
}

export function validate(data) {
  const bad = [];
  const seen = new Set();
  for (const e of data.experiments) {
    const at = e.id ?? "?";
    if (!/^X\d{2}$/.test(e.id ?? "")) bad.push(`${at}: id must look like X10`);
    if (seen.has(e.id)) bad.push(`${at}: duplicate id`);
    seen.add(e.id);
    if (!STATUSES.includes(e.status)) bad.push(`${at}: status ${e.status}`);
    for (const k of SCORE_KEYS) if (!Number.isInteger(e.scores?.[k]) || e.scores[k] < 1 || e.scores[k] > 5) bad.push(`${at}: scores.${k} must be 1..5`);
    if (!e.hypothesis || !e.predicted?.startsWith("[추정]")) bad.push(`${at}: predicted must be a labeled estimate ([추정])`);
    if (!e.rule || !Number.isFinite(e.rule.min_n)) bad.push(`${at}: rule.min_n missing`);
    if (e.cost?.cash !== "0") bad.push(`${at}: cash cost must be 0 for now`);
    const finished = e.status === "concluded";
    if (finished && !(e.result && e.learning)) bad.push(`${at}: concluded needs result and learning`);
    if (!finished && (e.result || e.learning)) bad.push(`${at}: result/learning only after it is concluded`);
    if (e.status === "running" && !e.started) bad.push(`${at}: running needs started`);
  }
  const running = data.experiments.filter((e) => e.status === "running").length;
  if (running > data.capacity) bad.push(`running ${running} > capacity ${data.capacity}`);
  return bad;
}

/** Ready experiments by score; says how many slots are free (one person runs few experiments at once). */
export function rank(data) {
  const running = data.experiments.filter((e) => e.status === "running");
  const free = Math.max(0, data.capacity - running.length);
  const rows = data.experiments.filter((e) => ["ready", "design", "backlog"].includes(e.status)).map((e) => ({ id: e.id, title: e.title, status: e.status, score: score(e), gate: e.gate })).sort((a, b) => b.score - a.score);
  const order = { ready: 0, design: 1, backlog: 2 };
  const next = rows.filter((r) => r.status === "ready").slice(0, free);
  return { free, running: running.map((e) => e.id), next, queue: rows.sort((a, b) => order[a.status] - order[b.status] || b.score - a.score) };
}

/** Verdict from the locked rule. Too few observations → hold, whatever the value looks like. */
export function conclude(e, { n, value }) {
  const r = e.rule;
  if (!Number.isFinite(n) || !Number.isFinite(value)) return { verdict: "보류", reason: "측정값 없음(미측정)" };
  if (n < r.min_n) return { verdict: "보류", reason: `표본 부족(${n}/${r.min_n}): 결론을 내리지 않는다` };
  if (value >= r.expand_at) return { verdict: "확대", reason: `기준 ${r.expand_at} 이상(${value}), 단 관찰 결과이며 원인 확정이 아님` };
  if (value < r.stop_below) return { verdict: "중단", reason: `기준 ${r.stop_below} 미만(${value})` };
  return { verdict: "유지", reason: `중단선(${r.stop_below})과 확대선(${r.expand_at}) 사이(${value})` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, id, ...rest] = process.argv.slice(2);
  const data = load();
  const arg = (k) => { const i = rest.indexOf(k); return i >= 0 ? Number(rest[i + 1]) : NaN; };
  if (cmd === "validate") { const bad = validate(data); console.log(bad.length ? bad.join("\n") : `ok: ${data.experiments.length} experiments`); process.exit(bad.length ? 1 : 0); }
  else if (cmd === "rank") console.log(JSON.stringify(rank(data), null, 1));
  else if (cmd === "conclude") { const e = data.experiments.find((x) => x.id === id); if (!e) { console.error("unknown id"); process.exit(1); } console.log(JSON.stringify(conclude(e, { n: arg("--n"), value: arg("--value") }))); }
  else { console.error("usage: rank | validate | conclude <id> --n <observations> --value <measured>"); process.exit(1); }
}
