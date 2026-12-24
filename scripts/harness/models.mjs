#!/usr/bin/env node
/**
 * Model-independent assignment (HARNESS-ENGINEERING-1, D-1610, OWNER 12-21). No model name is written into rules or code: a task maps to a
 * capability CLASS (deep|standard|efficient|light) by difficulty, risk and kind, and `harness/policy.json` `models.registry` maps a class to
 * the models that may serve it. A new model release is ONE registry entry with status "trial"; `compare` then judges it against the default on
 * this project's own task records, and promotion/rollback is flipping `status`. Nothing here switches a model: it only recommends, and the
 * levers the platform really offers are listed in `models.platform` (a thread's model is fixed when it starts).
 *
 *   resolve({difficulty, risk, kind, taskId, usage})  → {class, model, effort, trial, fallback, reasons[], levers}
 *   compare(records, candidate, baseline)             → per-model metrics + verdict promote|hold|rollback|insufficient-data|continue-trial
 *   check(policy)                                     → registry problems (a class without a default, a trial without fallback/sources…)
 *   CLI  policy.mjs models list | resolve --risk R --difficulty D --kind K [--task ID] [--usage ok|warning|limit] | compare <candidate> [baseline] | check
 *
 * Measured only from records: `model_assignment` (+ optional `outcome` {verify_failures, rework_rounds, minutes, tokens}). A metric nobody
 * recorded is "미측정", never a guess, and a verdict without enough tasks stays "insufficient-data".
 */
import { loadPolicy } from "./engine.mjs";

const RISK = ["low", "medium", "high"];
const EFFORT = ["low", "medium", "high", "xhigh", "max"];
const cfg = (policy) => policy.models;
const riskRank = (r) => Math.max(0, RISK.indexOf(r));
// A caller-supplied label is normalised, and anything outside low|medium|high is treated as HIGH (fail closed): a typo, "High" or "critical" must never open the trial path.
const normRisk = (r) => { if (r === undefined) return { value: "medium", valid: true }; const v = String(r).trim().toLowerCase(); return RISK.includes(v) ? { value: v, valid: true } : { value: "high", valid: false }; };
// kinds are matched as keywords inside the normalised label ("auth-admin", "Online Server", "payments" all hit), also failing closed
const normKind = (k) => String(k ?? "").trim().toLowerCase();
const isDeepKind = (k, kinds) => kinds.some((kw) => k === kw || k.includes(kw));
// stable 0..99 from a task id so the same task always lands in the same arm
const bucket = (id) => { let h = 2166136261; for (const c of String(id ?? "")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h % 100; };
const med = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const rate = (n, d) => (d ? Math.round((n / d) * 1000) / 1000 : null);

/** Capability class of a task. Risk and kind decide first (security etc. are never "efficient"), then difficulty. */
export function classify({ difficulty = "medium", risk = "medium", kind = "" } = {}, policy = loadPolicy()) {
  const s = cfg(policy).selection, reasons = [];
  const k = normKind(kind), r = normRisk(risk);
  risk = r.value; difficulty = String(difficulty ?? "medium").trim().toLowerCase();
  // highRisk = security/auth/economy/online-server… by KIND or risk "high": decided here once, because a trial model must never serve it
  // whatever the caller wrote in `risk` (a security task labelled risk "low" is still high-risk work).
  if (risk === "high" || isDeepKind(k, s.deepRiskKinds)) { reasons.push(!r.valid ? "위험도 표기를 알 수 없어 high로 취급" : risk === "high" ? "위험도 high" : `고위험 종류 ${k}`); return { class: "deep", highRisk: true, reasons }; }
  if (difficulty === s.difficultyToDeep) { reasons.push("난이도 high"); return { class: "deep", highRisk: false, reasons }; }
  if (s.lightKinds.includes(k) && risk === "low") { reasons.push(`가벼운 종류 ${k}`); return { class: "light", highRisk: false, reasons }; }
  if (s.efficientKinds.includes(k) && risk === "low") { reasons.push(`효율 종류 ${k}`); return { class: "efficient", highRisk: false, reasons }; }
  if (difficulty === "low" && risk === "low") { reasons.push("난이도·위험도 low"); return { class: "efficient", highRisk: false, reasons }; }
  reasons.push("일반 작업"); return { class: "standard", highRisk: false, reasons };
}

const entries = (policy) => Object.entries(cfg(policy).registry).map(([id, e]) => ({ id, ...e }));

/**
 * Pick a model for a task. The default of the class unless a trial model's scope covers this task (class, risk ceiling) and the task falls into
 * its exposure share (deterministic by task id, so a trial reaches only `sharePct`% of eligible tasks). A "hold" or "retired" model is never chosen.
 */
export function resolve(task = {}, policy = loadPolicy()) {
  const c = cfg(policy), cl = classify(task, policy), reasons = [...cl.reasons];
  const pool = entries(policy).filter((m) => m.classes.includes(cl.class));
  // the default of a class = the NEWEST "default" entry that serves it (so promoting a candidate is only flipping its status; the old one stays as the fallback)
  const base = pool.filter((m) => m.status === "default").sort((a, b) => String(b.since).localeCompare(String(a.since)) || a.rank - b.rank)[0] ?? null;
  const risk = normRisk(task.risk).value;
  let pick = base, trial = false;
  // a trial model needs an EXPLICIT risk label within its ceiling, a task that is not high-risk by kind, and a ceiling below "high" (check() enforces the latter too)
  const eligible = task.risk !== undefined && !cl.highRisk;
  if (!eligible) reasons.push(cl.highRisk ? "고위험 작업은 시험 모델에 배정하지 않는다" : "위험도 표기가 없어 시험 모델에 배정하지 않는다");
  const trials = !eligible ? [] : pool.filter((m) => m.status === "trial" && m.trial?.classes?.includes(cl.class) && riskRank(risk) <= Math.min(riskRank(m.trial.maxRisk), riskRank("medium"))).sort((a, b) => a.rank - b.rank);
  for (const t of trials) {
    if (task.taskId !== undefined && bucket(`${t.id}:${task.taskId}`) < (t.trial.sharePct ?? 0)) { pick = t; trial = true; reasons.push(`시험 모델 ${t.id}(범위 ${t.trial.classes.join("/")}, 위험도 ≤${t.trial.maxRisk}, 노출 ${t.trial.sharePct}%)`); break; }
  }
  if (!trial && trials.length) reasons.push(`시험 모델 ${trials.map((t) => t.id).join(", ")} 범위에는 들지만 이 작업은 기준 모델(노출 몫 밖${task.taskId === undefined ? ", taskId 없음" : ""})`);
  if (!pick) reasons.push(`등급 ${cl.class}의 기본 모델이 레지스트리에 없다: models check`);
  // usage: tune effort and parallelism by the existing thresholds (AI-RESOURCE-POLICY §4); never below the class floor for high risk
  let effort = c.classes[cl.class].effort, parallel = "기본";
  const usage = task.usage ?? "unknown";
  if ((usage === "warning" || usage === "limit") && risk !== "high" && cl.class !== "deep") { effort = EFFORT[Math.max(0, EFFORT.indexOf(effort) - 1)]; parallel = "줄임(신규 고비용 보류)"; reasons.push(`사용량 ${usage}: effort 한 단계 낮춤`); }
  if (usage === "limit") parallel = "P0·마무리만";
  return { class: cl.class, model: pick?.id ?? null, effort, trial, fallback: pick?.fallback ?? null, parallel, reasons, levers: c.platform.levers.map((l) => `${l.lever}(${l.who})`) };
}

const ok = (r) => r?.model_assignment?.verified === "confirmed";
const terminal = (r) => ["done", "abandoned"].includes(r.status);
/** Per-model measures from task records. Only tasks whose model was confirmed against the served model are attributable. */
export function modelMetrics(records, modelId, { classes = null, policy = loadPolicy() } = {}) {
  const legacy = cfg(policy).legacyTiers;
  // classes: compare like with like (the baseline is measured only on the classes the candidate is trialled on)
  const mine = records.filter((r) => ok(r) && r.model_assignment.model === modelId && (!classes || classes.includes(legacy[r.model_assignment.tier])));
  const closed = mine.filter(terminal), withOut = mine.filter((r) => r.model_assignment.outcome);
  const out = (r) => r.model_assignment.outcome;
  const sum = (k) => withOut.filter((r) => Number.isFinite(out(r)[k]));
  return {
    model: modelId, classes, tasks: mine.length, closed: closed.length, with_outcome: withOut.length,
    critical_incidents: withOut.reduce((n, r) => n + (out(r).critical_incidents ?? 0), 0),
    completion_rate: rate(closed.filter((r) => r.status === "done").length, closed.length),
    escalation_rate: rate(mine.filter((r) => r.model_assignment.escalations?.length).length, mine.length),
    verify_failure_rate: rate(withOut.filter((r) => out(r).verify_failures > 0).length, sum("verify_failures").length),
    verify_failure_n: sum("verify_failures").length, rework_n: sum("rework_rounds").length,
    rework_rate: rate(withOut.filter((r) => out(r).rework_rounds > 0).length, sum("rework_rounds").length),
    minutes_median: med(sum("minutes").map((r) => out(r).minutes)),
    tokens_median: med(sum("tokens").map((r) => out(r).tokens)),
  };
}

/**
 * Verdict for a candidate against the baseline, on tasks of the candidate's trial classes only. Measured values only: "promote" needs every
 * quality metric measured on BOTH sides with enough closed tasks and outcomes; a critical incident or a clearly worse small sample stops it.
 */
export function compare(records, candidate, baseline, policy = loadPolicy()) {
  const ev = cfg(policy).evaluation, reg = cfg(policy).registry, e = reg[candidate];
  // a default model that still has a fallback (promoted without or before a comparison) keeps being monitored against that fallback
  const monitored = e?.status === "default" && !!e.fallback;
  const base = baseline ?? (monitored ? e.fallback : null) ?? Object.entries(reg).find(([id, x]) => x.status === "default" && x.family === e?.family && id !== candidate)?.[0] ?? null;
  const classes = e?.trial?.classes ?? e?.classes ?? null;
  const c = modelMetrics(records, candidate, { classes, policy }), b = base ? modelMetrics(records, base, { classes, policy }) : null;
  const min = e?.trial?.minTasks ?? ev.minTasks;
  const diffs = {}, worse = [], unmeasured = [];
  const lim = { verify_failure_rate: ev.maxFailureRateDelta, rework_rate: ev.maxReworkRateDelta, escalation_rate: ev.maxEscalationRateDelta };
  for (const k of ["verify_failure_rate", "rework_rate", "escalation_rate", "completion_rate"]) {
    if (c[k] === null || !b || b[k] === null) { diffs[k] = "미측정"; if (k !== "escalation_rate") unmeasured.push(k); continue; }
    diffs[k] = Math.round((c[k] - b[k]) * 1000) / 1000;
    if (k === "completion_rate" ? -diffs[k] > ev.maxFailureRateDelta : diffs[k] > lim[k]) worse.push(k);
  }
  let verdict, why;
  if (!e) { verdict = "unknown-model"; why = "레지스트리에 없다: 항목을 추가한다"; }
  else if (e.status === "default" && !monitored) { verdict = "continue-default"; why = "이미 기본 모델"; }
  else if (c.critical_incidents > 0) { verdict = "hold"; why = `보안·재화·인증 사건 ${c.critical_incidents}건이 이 모델 배정 작업에 기록됨: 표본과 무관하게 hold`; }
  else if (c.with_outcome >= ev.rollbackMinTasks && worse.length) { verdict = "rollback"; why = `기준 대비 나쁨: ${worse.join(", ")} (outcome ${c.with_outcome}건)`; }
  else if (c.closed < min) { verdict = "insufficient-data"; why = `완료·중단으로 끝난 확인된 작업 ${c.closed}건 < 최소 ${min}건: 시험 범위를 유지한다`; }
  else if (!b || b.closed < ev.rollbackMinTasks || c.with_outcome < ev.rollbackMinTasks || b.with_outcome < ev.rollbackMinTasks) { verdict = "insufficient-data"; why = `비교할 기준이 부족하다(기준 모델 ${b?.closed ?? 0}건·outcome ${b?.with_outcome ?? 0}건, 후보 outcome ${c.with_outcome}건, 각 최소 ${ev.rollbackMinTasks}건)`; }
  else if (unmeasured.length) { verdict = "insufficient-data"; why = `측정되지 않은 지표가 있어 승격하지 않는다: ${unmeasured.join(", ")}`; }
  else if (worse.length) { verdict = "hold"; why = `기준보다 나쁨: ${worse.join(", ")}`; }
  else { verdict = "promote"; why = "표본 충분, 모든 지표가 측정됐고 실패·재작업·상향·완료율이 기준 대비 허용 범위 안"; }
  if (monitored && verdict === "promote") { verdict = "continue-default"; why = `기본 모델 유지: ${why}`; }
  if (monitored && verdict === "insufficient-data") why += " (기본 모델이므로 유지하며 outcome을 계속 기록한다. 이 승격은 측정이 아니라 OWNER 결정이다)";
  return { candidate: c, baseline: b, diffs, verdict, why, note: "작업 기록 기반 proxy, 같은 등급의 작업끼리만 비교. 공개 벤치마크는 승격 근거가 아니다. 토큰·시간은 outcome에 기록된 경우만 보고하고 승격 판정에는 쓰지 않는다." };
}

/** Registry problems (pure). */
export function check(policy = loadPolicy()) {
  const c = cfg(policy), p = [], reg = c.registry;
  for (const cl of Object.keys(c.classes)) if (!entries(policy).some((m) => m.status === "default" && m.classes.includes(cl))) p.push(`등급 ${cl}에 기본(default) 모델이 없다`);
  for (const m of entries(policy)) {
    if (!["default", "trial", "hold", "reserve", "retired"].includes(m.status)) p.push(`${m.id}: status ${m.status}`);
    if (m.fallback && !reg[m.fallback]) p.push(`${m.id}: fallback ${m.fallback}이 레지스트리에 없다`);
    else if (m.fallback && (["hold", "retired"].includes(reg[m.fallback].status) || !reg[m.fallback].classes.some((x) => m.classes.includes(x)))) p.push(`${m.id}: fallback ${m.fallback}은 쓸 수 없는 상태이거나 같은 등급을 맡지 않는다`);
    if (m.status === "trial") {
      if (!m.fallback) p.push(`${m.id}: trial은 복귀할 fallback이 필요하다`);
      if (!Array.isArray(m.sources) || m.sources.length < 2) p.push(`${m.id}: trial은 공식 출처 2곳 이상(모델 표·릴리스 노트)이 필요하다`);
      if (!m.trial || !Array.isArray(m.trial.classes) || !RISK.includes(m.trial.maxRisk)) p.push(`${m.id}: trial 범위(classes·maxRisk)가 없다`);
      if (m.trial && m.trial.classes?.some((x) => !m.classes.includes(x))) p.push(`${m.id}: trial 범위가 classes 밖이다`);
      if (m.trial && riskRank(m.trial.maxRisk) > riskRank("medium")) p.push(`${m.id}: trial.maxRisk는 medium 이하여야 한다(고위험 작업은 시험 모델에 배정하지 않는다)`);
      if (m.trial && !(Number.isFinite(m.trial.sharePct) && m.trial.sharePct >= 0 && m.trial.sharePct <= 100)) p.push(`${m.id}: trial.sharePct는 0~100 숫자여야 한다`);
      if (m.trial && !(Number.isFinite(m.trial.minTasks) && m.trial.minTasks >= 1)) p.push(`${m.id}: trial.minTasks가 없다`);
    }
  }
  return p;
}

const argv = (a, f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
export function cli(args, policy = loadPolicy(), readTasks = () => []) {
  const [cmd, ...rest] = args;
  if (cmd === "list") {
    for (const m of entries(policy)) console.log(`${m.status.padEnd(8)} ${m.id.padEnd(20)} ${m.classes.join("/").padEnd(18)} 복귀→${m.fallback ?? "-"}${m.trial ? ` · 시험 ${m.trial.classes.join("/")} 위험도≤${m.trial.maxRisk} ${m.trial.sharePct}%` : ""}`);
    console.log("플랫폼 수단: " + policy.models.platform.levers.map((l) => `${l.lever}[${l.who}]`).join(" · "));
    return 0;
  }
  if (cmd === "resolve") { console.log(JSON.stringify(resolve({ difficulty: argv(rest, "--difficulty"), risk: argv(rest, "--risk"), kind: argv(rest, "--kind"), taskId: argv(rest, "--task"), usage: argv(rest, "--usage") }, policy), null, 2)); return 0; }
  if (cmd === "compare") { const cand = rest.find((x) => !x.startsWith("--")); if (!cand) { console.error("usage: policy.mjs models compare <candidate> [baseline]"); return 2; } const base = rest.filter((x) => !x.startsWith("--"))[1]; const r = compare(readTasks(), cand, base, policy); console.log(JSON.stringify(r, null, 2)); return r.verdict === "rollback" ? 3 : 0; }
  if (cmd === "check") { const p = check(policy); console.log(p.length ? p.map((x) => `- ${x}`).join("\n") : "모델 레지스트리 정상"); return p.length ? 1 : 0; }
  console.error("usage: policy.mjs models list | resolve --risk R --difficulty D --kind K [--task ID] [--usage U] | compare <candidate> [baseline] | check");
  return 2;
}
