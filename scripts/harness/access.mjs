#!/usr/bin/env node
/**
 * Read-only-first decisions (HARNESS-ENGINEERING-1, D-1532, incident H-018, OWNER 12-16).
 *
 * 12-16: a review-mining thread stopped on a built-in browser permission prompt for plain public reading and waited for the OWNER.
 * The principle `read-only-first` says what to do; this file is the part that DECIDES and DETECTS, inside the existing harness
 * (rules live in harness/policy.json `access`, the CLI is `policy.mjs access …`, the start briefing and the metrics call `auditWaits`):
 *
 *   classifyRequest(text)  Is this an approval request the OWNER really has to answer?
 *       refuse            asks to switch off / get around a platform permission (never)
 *       delegated         marketing/promotion/user-acquisition/market-research work the OWNER pre-approved (D-1534, 12-17): do it, report outcomes
 *       ask-owner         identity, sensitive data, external posting, cost, production change, widening network/secret access (permission, written
 *                         request form), a real device/account (only the OWNER can)
 *       no-approval       read-only work (and nothing OWNER-only in the same sentence): use the no-approval tools below
 *       decide-yourself   a delegated decision named in `access.delegated` (AGENTS §3)
 *       Anything that matches none of these FAILS CLOSED to ask-owner [unclassified]: only a positive match skips the OWNER.
 *   planAfterBlock(…)      A tool, a site or a permission prompt blocked a read. What now? Never "wait":
 *       use-alternative   the next tool on the ladder that needs no approval prompt
 *       skip-source       no alternative: record the source as skipped and go on
 *       and `continueWith` always names independent work (or says there is none and why).
 *   chooseEnvironment(task) Which environment/tool class fits a task (cloud, public read tools, OWNER's local device, Claude in Chrome); D-1536.
 *   auditThreads(sessions) Thread list: working but silent for too long (`idle-working`) and `blocked` threads, to be woken or checked.
 *   auditWaits(records)    Task records that wait on the OWNER: flag the ones that were not needed (`unneeded-approval`), that left
 *                          nothing else lined up (`no-continuation`) and that have waited too long (`stale`).
 *
 * Nothing here grants a permission or changes a platform setting; it only stops the harness from asking when no judgement is
 * needed and from stopping when a way around the block (an allowed one) exists.
 */
import { reviewJudgment } from "./judgment.mjs";
import { readFileSync } from "node:fs";
import { loadPolicy } from "./engine.mjs";

const rx = (src) => new RegExp(src, "i");
const cfg = (policy) => policy.access;

/**
 * Decide whether an approval request needs the OWNER. Pure.
 * Order matters: platform bypass → refuse; prohibited marketing tactics → refuse; OWNER-only kinds → ask-owner (a standing marketing
 * delegation only lifts `publish`, never cost/legal/identity/sensitive/account-control/permission); marketing scope with nothing OWNER-only
 * → delegated; read-only → no-approval; named delegated technical decision → decide-yourself; anything else → ask-owner (fail closed).
 */
export function classifyRequest(text, policy = loadPolicy()) {
  const a = cfg(policy);
  const t = String(text ?? "");
  if (rx(a.bypass).test(t)) return { decision: "refuse", categories: [], reason: "플랫폼이 강제하는 권한·승인은 우회하거나 끄지 않는다(원칙 mandatory-approvals, D-1345)", alternatives: [] };
  const m = a.marketing;
  if (m && rx(m.prohibited).test(t)) return { decision: "refuse", categories: ["prohibited-marketing"], reason: "마케팅 위임 밖: 스팸·가짜 리뷰·인위적 추천·참여 조작·개인 계정 대리·중복 계정·자동화 제한 우회는 하지 않는다(원칙 marketing-delegation, D-1534)", alternatives: [] };
  const categories = Object.entries(a.ownerJudgment).filter(([, src]) => rx(src).test(t)).map(([k]) => k);
  const inMarketing = !!m && rx(m.scope).test(t);
  // Positive allowlist: delegation needs a KNOWN delegated action (publish, create a channel/profile, schedule, edit, register, research…)
  // next to the marketing scope; a marketing-sounding sentence with no recognised action is unclassified and goes to the OWNER.
  const knownAction = inMarketing && rx(m.actions).test(t);
  const onlyPublish = categories.every((c) => c === "publish");
  // Plain reading stays "no-approval" even inside marketing research (it names the tools to use); delegation is for acting.
  const readOnly = rx(a.readOnlyIntent).test(t);
  if (knownAction && onlyPublish && !(readOnly && !categories.length)) {
    return { decision: "delegated", categories, reason: `마케팅 포괄 위임(OWNER 12-17, D-1534): 묻지 않고 공식 계정으로 실행한다. ${m.limits}. ${m.report}`, alternatives: readOnly ? a.toolLadder.filter((x) => !a.needsApprovalPrompt.includes(x)) : [] };
  }
  if (categories.length) {
    const v = { decision: "ask-owner", categories, reason: `OWNER 판단이 필요한 종류: ${categories.join(", ")}`, alternatives: [] };
    // Widening network/environment/secret access is the OWNER's, but only in the narrow written form (D-1348), after the alternatives.
    if (categories.includes("permission")) v.route = "허용 요청 전에 승인 없는 대체 경로를 먼저 시도하고, `node scripts/harness/permission-request.mjs check <파일>` 양식(구체 호스트·읽기 전용·기간·복구 방법)으로 한 번에 묶어 요청한다";
    if (inMarketing) v.note = "마케팅 위임 범위의 일이어도 이 종류는 OWNER 몫이다(비용 $0 유지, 계약·법적 책임·민감 정보·계정 소유권·보안·본인 인증은 직접). 나머지 마케팅 작업은 계속한다";
    return v;
  }
  if (knownAction && !readOnly) return { decision: "delegated", categories: [], reason: `마케팅 포괄 위임(OWNER 12-17, D-1534): 묻지 않고 공식 계정으로 실행한다. ${m.limits}. ${m.report}`, alternatives: [] };
  if (readOnly) return { decision: "no-approval", categories: [], reason: "읽기 전용 작업: 승인 없는 도구로 처리한다", alternatives: a.toolLadder.filter((x) => !a.needsApprovalPrompt.includes(x)) };
  // Delegated decisions (AGENTS §3) are recognised by name; anything else we cannot place FAILS CLOSED to the OWNER (OWNER-judgement
  // patterns are keyword lists and will miss phrasings, so "unknown" must never mean "no approval needed").
  if (a.delegated && rx(a.delegated).test(t)) return { decision: "decide-yourself", categories: [], reason: "위임된 결정(AGENTS §3): 묻지 않고 추천안으로 진행한다", alternatives: [] };
  return { decision: "ask-owner", categories: ["unclassified"], reason: "분류하지 못함: 확실하지 않으면 OWNER 판단으로 본다(fail closed)", alternatives: [] };
}

/**
 * Pick the execution environment(s) for a task by its type (D-1536, OWNER 12-17 10:37Z). Pure. Lightest and narrowest first:
 * `steps` lists every matching class in policy order (local device, Chrome, public read, cloud dev); `primary` is the first. Several matches
 * mean "split the task" (e.g. cloud edits the video script, the local device does the file upload). Nothing matched → the cloud default.
 * It never grants anything: platform permission/app-access prompts and approval buttons are still not clicked or bypassed.
 */
export function chooseEnvironment(task, policy = loadPolicy()) {
  const a = cfg(policy);
  const t = String(task ?? "");
  // Tools never make an OWNER-only or forbidden step possible: approvals, passwords, payments, identity and permission prompts are
  // not done by computer control or any device tool, whatever else the sentence mentions (verification of 29aac3e).
  const verdict = classifyRequest(t, policy);
  const ownerOnly = (a.environments ?? []).find((e) => e.id === "owner-only");
  if (ownerOnly && (verdict.decision === "refuse" || verdict.categories.some((c) => ["identity", "sensitive", "cost", "legal", "accountControl", "permission"].includes(c)))) {
    const step = { id: ownerOnly.id, env: verdict.decision === "refuse" ? "하지 않음(금지·우회 요청)" : ownerOnly.env, tools: [], note: verdict.decision === "refuse" ? verdict.reason : ownerOnly.note };
    return { primary: step, steps: [step], split: false, matched: true, decision: verdict.decision };
  }
  const steps = (a.environments ?? []).filter((e) => rx(e.when).test(t)).map(({ id, env, tools, note }) => ({ id, env, tools, note }));
  // An OWNER-only match wins outright: no other environment is offered next to it (the step is bundled to the OWNER, other work continues).
  const owner = steps.find((e) => e.id === "owner-only");
  if (owner) return { primary: owner, steps: [owner], split: false, matched: true, decision: verdict.decision };
  const fallback = a.environmentDefault ?? { env: "클라우드 세션", tools: [], note: "" };
  return { primary: steps[0] ?? { id: "default", ...fallback }, steps, split: steps.length > 1, matched: steps.length > 0 };
}

/**
 * A read was blocked. Choose what to do next without waiting. Pure.
 * { source, blockedTool, reason, tried[], remainingSources[], independentWork[] }
 */
export function planAfterBlock({ source = "", blockedTool = "", reason = "", tried = [], attempts = {}, remainingSources = [], independentWork = [], judgment = null } = {}, policy = loadPolicy()) {
  const a = cfg(policy);
  const triedAll = new Set([...tried, blockedTool].filter(Boolean));
  const request = classifyRequest(`${source} ${reason}`, policy);
  const continueWith = independentWork[0] ? { kind: "other-work", item: independentWork[0] } : remainingSources[0] ? { kind: "next-source", item: remainingSources[0] } : { kind: "none", note: "남은 독립 작업·출처 없음: 지금까지의 결과와 건너뛴 출처를 보고하고 끝낸다" };
  if (request.decision === "refuse") return { action: "refuse", reason: request.reason, continueWith };
  // A login wall or an owner-only kind of access is an identity/sensitive matter: skip the source, bundle the ask for later.
  if (request.categories.some((c) => c === "identity" || c === "sensitive" || c === "permission")) {
    return { action: "skip-source", record: `${source || "출처"}: 건너뜀(${request.reason})`, ownerOption: request.route ?? "로그인·민감 접근이 꼭 필요한 출처면 다른 요청과 묶어 한 번에 OWNER에게 요청한다", continueWith };
  }
  // A blocked marketing ACTION (e.g. a file upload refused by one tool) walks a ladder instead of waiting. An upload that is stuck at the
  // browser's file dialog uses the upload ladder (D-1537, OWNER 12-17 11:13Z: the file already exists, so hand it over directly before asking
  // the OWNER to operate a dialog): direct file handoff → supported browser automation → official API → scheduler/draft → computer control →
  // (last) one OWNER-assisted step. Any other block uses the action ladder (D-1535). Never "wait"; other work continues.
  const m = a.marketing;
  const isUpload = !!m?.uploadBlock && rx(m.uploadBlock).test(`${source} ${blockedTool} ${reason}`);
  const ladder = isUpload && Array.isArray(m.uploadLadder) ? m.uploadLadder : m?.actionLadder;
  if (request.decision === "delegated" && Array.isArray(ladder) && ladder.length) {
    const last = ladder[ladder.length - 1];
    const notes = (isUpload && m.uploadLadderNotes) || {};
    const rung = ladder.find((r) => !triedAll.has(r));
    if (rung === undefined || rung === last) {
      // The OWNER is asked only with a concrete reason for every earlier step (tried and why it cannot work), never because the first tool failed.
      const earlier = ladder.slice(0, -1);
      const missing = earlier.filter((r) => !String(attempts?.[r] ?? "").trim());
      if (missing.length) return { action: "document-attempts", missing, ladder, ownerOption: "OWNER에게 넘기기 전에 아래 단계를 실제로 시도하고, 시도한 것과 안 되는 구체적 이유를 단계별로 적는다", continueWith };
      // D-1538 (H-021): "every route is impossible" is itself a judgment. When a judgment record is supplied it must survive review first
      // (fresh primary sources, change history, 2+ independent sources, 3+ routes, independent re-review); a weak one is re-checked, not forwarded.
      if (judgment) {
        const rv = reviewJudgment(judgment, { policy });
        if (!rv.mayStop) return { action: "recheck-judgment", status: rv.status, issues: rv.issues.filter((x) => x.level === "block").map((x) => x.code), nextChecks: rv.nextChecks, ownerOption: "불가능 판단이 검사를 통과하기 전에는 OWNER에게 넘기지 않는다: nextChecks를 실제로 수행하고 다시 검사한다", continueWith };
      }
      return { action: "owner-assisted-step", rung: last, ladder, ...(judgment ? { judgmentChecked: true } : { judgmentMissing: "근거 판단 기록 없음: node scripts/harness/policy.mjs judgment template 로 작성·검사 뒤 --judgment <파일>을 붙인다" }), evidence: earlier.map((r) => ({ rung: r, result: String(attempts[r]).trim() })), ownerOption: "모든 허용 경로의 시도 근거를 붙여 막힌 한 단계만 다른 요청과 묶어 요청한다(본인 인증·필수 보안 승인·비용·계약·개인정보 처리 변경이 아니면 요청하지 않고 건너뛴 사실을 기록한다)", continueWith };
    }
    return { action: "use-alternative", rung, ladder, ...(notes[rung] ? { how: notes[rung] } : {}), environment: chooseEnvironment(`${source} ${reason} ${rung === "local-device-tool" ? "로컬 파일 업로드" : ""}`, policy).primary, continueWith };
  }
  // The block came from a platform permission prompt or an access wall: only tools that need no approval prompt qualify.
  const next = a.toolLadder.find((tool) => !triedAll.has(tool) && !a.needsApprovalPrompt.includes(tool));
  if (next) return { action: "use-alternative", tool: next, continueWith };
  return { action: "skip-source", record: `${source || "출처"}: 건너뜀(승인 없는 대체 경로 모두 시도됨: ${[...triedAll].join(", ") || "없음"})`, continueWith };
}

/**
 * Task records that wait on the OWNER (wait.kind "user_action"). Pure.
 * flags: unneeded-approval (the asked action is not an OWNER judgement), no-continuation (no next_steps lined up), stale.
 */
export function auditWaits(records, { now = Date.now(), policy = loadPolicy() } = {}) {
  const out = [];
  for (const r of records) {
    const w = r.wait;
    if (!w || w.kind !== "user_action") continue;
    const c = classifyRequest(`${w.action ?? ""} ${w.detail ?? ""}`, policy);
    const flags = [];
    if (c.decision === "no-approval" || c.decision === "delegated") flags.push("unneeded-approval");
    if (!Array.isArray(r.next_steps) || r.next_steps.length === 0) flags.push("no-continuation");
    const since = w.since ? Date.parse(w.since) : NaN;
    if (Number.isFinite(since) && now - since > policy.access.staleWaitMinutes * 60_000) flags.push("stale");
    if (flags.length) out.push({ id: r.id, flags, decision: c.decision, alternatives: c.alternatives, action: w.action ?? null, since: w.since ?? null });
  }
  return out;
}

/**
 * Threads that look stuck. Input: the `sessions` array of the project's thread list ({state, last_activity_at, thread_id, title, resolved?}).
 * `idle-working`: the thread says it is working but has shown no activity for `idleWorkingMinutes` (a waiting prompt, a usage limit that did not
 * auto-continue, a lost session: from outside they look the same, and each needs a nudge or a scheduled wake, not more waiting).
 * `blocked`: waiting on a person; the lead must check it really needs one (classifyRequest) and that other work continues. Pure.
 */
export function auditThreads(sessions, { now = Date.now(), policy = loadPolicy() } = {}) {
  const limit = policy.access.idleWorkingMinutes * 60_000;
  const out = [];
  for (const t of Array.isArray(sessions) ? sessions : []) {
    if (t.resolved) continue;
    const last = Date.parse(t.last_activity_at ?? "");
    const idleMs = Number.isFinite(last) ? now - last : NaN;
    if (t.state === "working" && Number.isFinite(idleMs) && idleMs > limit) out.push({ thread_id: t.thread_id, title: t.title ?? "", flag: "idle-working", idle_minutes: Math.round(idleMs / 60_000), next: "깨우기(send_later 예약 또는 스레드에 이어가기 메시지); 다음 점검 전에 활동이 없으면 원인을 사건으로 기록" });
    else if (t.state === "blocked") out.push({ thread_id: t.thread_id, title: t.title ?? "", flag: "blocked", idle_minutes: Number.isFinite(idleMs) ? Math.round(idleMs / 60_000) : null, next: "OWNER 판단 몫인지 `access classify`로 확인하고, 아니면 승인 없는 경로로 이어가게 하며, 독립 작업이 계속되는지 본다" });
  }
  return out;
}

/** One-line summary for the start briefing and the metrics. */
export function summarizeAudit(findings) {
  const count = (f) => findings.filter((x) => x.flags.includes(f)).length;
  return { flagged: findings.length, unneeded_approval: count("unneeded-approval"), no_continuation: count("no-continuation"), stale: count("stale") };
}

export function cli(argv, policy = loadPolicy(), readRecords = () => []) {
  const [cmd, ...rest] = argv;
  if (cmd === "classify") {
    const v = classifyRequest(rest.join(" "), policy);
    console.log(`${v.decision}${v.categories.length ? ` [${v.categories.join(",")}]` : ""} — ${v.reason}${v.alternatives.length ? `\n  승인 없는 도구: ${v.alternatives.join(" → ")}` : ""}${v.route ? `\n  경로: ${v.route}` : ""}${v.note ? `\n  참고: ${v.note}` : ""}`);
    return v.decision === "ask-owner" ? 3 : v.decision === "refuse" ? 4 : 0;
  }
  if (cmd === "env") {
    const v = chooseEnvironment(rest.join(" "), policy);
    console.log(`${v.primary.env} — ${v.primary.tools.join(", ") || "도구 없음"}${v.primary.note ? `\n  ${v.primary.note}` : ""}${v.split ? `\n  나눠서 진행: ${v.steps.map((x) => `${x.id}(${x.env})`).join(" → ")}` : ""}${v.matched ? "" : "\n  (유형을 알아보지 못해 기본값)"}`);
    return 0;
  }
  if (cmd === "after-block") {
    const opt = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : ""; };
    const list = (n) => opt(n).split(",").map((x) => x.trim()).filter(Boolean);
    const attempts = Object.fromEntries(opt("attempts").split(";").map((x) => x.split("=")).filter((x) => x[0].trim() && x[1]).map(([k, ...v]) => [k.trim(), v.join("=").trim()]));
    const v = planAfterBlock({ source: opt("source"), blockedTool: opt("tool"), reason: opt("reason"), tried: list("tried"), attempts, remainingSources: list("sources"), independentWork: list("work"), judgment: opt("judgment") ? JSON.parse(readFileSync(opt("judgment"), "utf8")) : null }, policy);
    console.log(JSON.stringify(v, null, 2));
    return v.action === "refuse" ? 4 : 0;
  }
  if (cmd === "audit") {
    const f = auditWaits(readRecords(), { policy });
    console.log(f.length ? f.map((x) => `${x.id}: ${x.flags.join(", ")}${x.flags.includes("unneeded-approval") ? ` → ${x.alternatives.join(" → ") || "직접 결정"}` : ""}`).join("\n") : "OWNER 대기 점검: 이상 없음");
    return f.length ? 1 : 0;
  }
  if (cmd === "threads") {
    // policy.mjs access threads <list-threads.json>  (the JSON returned by the project's thread list, `sessions` array or the array itself)
    let raw;
    try { raw = JSON.parse(readFileSync(rest[0], "utf8")); } catch { console.error("thread list JSON 파일을 읽을 수 없다"); return 2; }
    const f = auditThreads(Array.isArray(raw) ? raw : raw.sessions, { policy });
    console.log(f.length ? f.map((x) => `${x.thread_id} [${x.flag}] ${x.title} (${x.idle_minutes ?? "?"}분) → ${x.next}`).join("\n") : "스레드 점검: 멈춘 스레드 없음");
    return f.length ? 1 : 0;
  }
  console.error("usage: policy.mjs access classify '<요청 문장>' | env '<작업>' | after-block --source S --tool T --reason R [--tried a,b] [--attempts 'rung=근거;rung=근거'] [--sources x,y] [--work a,b] [--judgment <판단.json>] | audit | threads <list.json>");
  return 2;
}
