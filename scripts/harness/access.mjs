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
 *       ask-owner         identity, sensitive data, external posting, cost, production change, a real device/account (only the OWNER can)
 *       no-approval       read-only work (and nothing OWNER-only in the same sentence): use the no-approval tools below
 *       decide-yourself   a delegated decision named in `access.delegated` (AGENTS §3)
 *       Anything that matches none of these FAILS CLOSED to ask-owner [unclassified]: only a positive match skips the OWNER.
 *   planAfterBlock(…)      A tool, a site or a permission prompt blocked a read. What now? Never "wait":
 *       use-alternative   the next tool on the ladder that needs no approval prompt
 *       skip-source       no alternative: record the source as skipped and go on
 *       and `continueWith` always names independent work (or says there is none and why).
 *   auditWaits(records)    Task records that wait on the OWNER: flag the ones that were not needed (`unneeded-approval`), that left
 *                          nothing else lined up (`no-continuation`) and that have waited too long (`stale`).
 *
 * Nothing here grants a permission or changes a platform setting; it only stops the harness from asking when no judgement is
 * needed and from stopping when a way around the block (an allowed one) exists.
 */
import { loadPolicy } from "./engine.mjs";

const rx = (src) => new RegExp(src, "i");
const cfg = (policy) => policy.access;

/** Decide whether an approval request needs the OWNER. Pure. */
export function classifyRequest(text, policy = loadPolicy()) {
  const a = cfg(policy);
  const t = String(text ?? "");
  if (rx(a.bypass).test(t)) return { decision: "refuse", categories: [], reason: "플랫폼이 강제하는 권한·승인은 우회하거나 끄지 않는다(원칙 mandatory-approvals, D-1345)", alternatives: [] };
  const categories = Object.entries(a.ownerJudgment).filter(([, src]) => rx(src).test(t)).map(([k]) => k);
  if (categories.length) return { decision: "ask-owner", categories, reason: `OWNER 판단이 필요한 종류: ${categories.join(", ")}`, alternatives: [] };
  if (rx(a.readOnlyIntent).test(t)) return { decision: "no-approval", categories: [], reason: "읽기 전용 작업: 승인 없는 도구로 처리한다", alternatives: a.toolLadder.filter((x) => !a.needsApprovalPrompt.includes(x)) };
  // Delegated decisions (AGENTS §3) are recognised by name; anything else we cannot place FAILS CLOSED to the OWNER (OWNER-judgement
  // patterns are keyword lists and will miss phrasings, so "unknown" must never mean "no approval needed").
  if (a.delegated && rx(a.delegated).test(t)) return { decision: "decide-yourself", categories: [], reason: "위임된 결정(AGENTS §3): 묻지 않고 추천안으로 진행한다", alternatives: [] };
  return { decision: "ask-owner", categories: ["unclassified"], reason: "분류하지 못함: 확실하지 않으면 OWNER 판단으로 본다(fail closed)", alternatives: [] };
}

/**
 * A read was blocked. Choose what to do next without waiting. Pure.
 * { source, blockedTool, reason, tried[], remainingSources[], independentWork[] }
 */
export function planAfterBlock({ source = "", blockedTool = "", reason = "", tried = [], remainingSources = [], independentWork = [] } = {}, policy = loadPolicy()) {
  const a = cfg(policy);
  const triedAll = new Set([...tried, blockedTool].filter(Boolean));
  const request = classifyRequest(`${source} ${reason}`, policy);
  const continueWith = independentWork[0] ? { kind: "other-work", item: independentWork[0] } : remainingSources[0] ? { kind: "next-source", item: remainingSources[0] } : { kind: "none", note: "남은 독립 작업·출처 없음: 지금까지의 결과와 건너뛴 출처를 보고하고 끝낸다" };
  if (request.decision === "refuse") return { action: "refuse", reason: request.reason, continueWith };
  // A login wall or an owner-only kind of access is an identity/sensitive matter: skip the source, bundle the ask for later.
  if (request.categories.some((c) => c === "identity" || c === "sensitive")) {
    return { action: "skip-source", record: `${source || "출처"}: 건너뜀(${request.reason})`, ownerOption: "로그인·민감 접근이 꼭 필요한 출처면 다른 요청과 묶어 한 번에 OWNER에게 요청한다", continueWith };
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
    if (c.decision === "no-approval") flags.push("unneeded-approval");
    if (!Array.isArray(r.next_steps) || r.next_steps.length === 0) flags.push("no-continuation");
    const since = w.since ? Date.parse(w.since) : NaN;
    if (Number.isFinite(since) && now - since > policy.access.staleWaitMinutes * 60_000) flags.push("stale");
    if (flags.length) out.push({ id: r.id, flags, decision: c.decision, alternatives: c.alternatives, action: w.action ?? null, since: w.since ?? null });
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
    console.log(`${v.decision}${v.categories.length ? ` [${v.categories.join(",")}]` : ""} — ${v.reason}${v.alternatives.length ? `\n  승인 없는 도구: ${v.alternatives.join(" → ")}` : ""}`);
    return v.decision === "ask-owner" ? 3 : v.decision === "refuse" ? 4 : 0;
  }
  if (cmd === "after-block") {
    const opt = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : ""; };
    const list = (n) => opt(n).split(",").map((x) => x.trim()).filter(Boolean);
    const v = planAfterBlock({ source: opt("source"), blockedTool: opt("tool"), reason: opt("reason"), tried: list("tried"), remainingSources: list("sources"), independentWork: list("work") }, policy);
    console.log(JSON.stringify(v, null, 2));
    return v.action === "refuse" ? 4 : 0;
  }
  if (cmd === "audit") {
    const f = auditWaits(readRecords(), { policy });
    console.log(f.length ? f.map((x) => `${x.id}: ${x.flags.join(", ")}${x.flags.includes("unneeded-approval") ? ` → ${x.alternatives.join(" → ") || "직접 결정"}` : ""}`).join("\n") : "OWNER 대기 점검: 이상 없음");
    return f.length ? 1 : 0;
  }
  console.error("usage: policy.mjs access classify '<요청 문장>' | after-block --source S --tool T --reason R [--tried a,b] [--sources x,y] [--work a,b] | audit");
  return 2;
}
