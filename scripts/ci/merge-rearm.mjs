#!/usr/bin/env node
/**
 * Merge-queue self-schedule with a dead-man backup (HARNESS-ENGINEERING-1 follow-up, D-1348, incident H-013).
 *
 * The merge agent keeps the queue moving by waking itself with `send_later` (D-1347). That wake is bound to ONE chat
 * session: if the session ends, is replaced (AGENT-LIFECYCLE-1) or fails to re-arm, the queue silently stops, and
 * GitHub's own `schedule` cannot be the safety net (measured 12-14: a 2-hour cron ran 1-2 times a day).
 *
 * Protocol (the agent runs it, this file only computes and audits):
 *   - every wake the agent re-arms a PAIR: a primary wake into its own session at T, and a backup scheduled task that
 *     starts a FRESH session at T + lag (default 25 min) with a standalone prompt;
 *   - when the primary wakes and finishes its check it DELETES the backup, then arms the next pair;
 *   - healthy path = the backup never fires and costs nothing; if the primary session is gone the backup fires, checks the
 *     queue, takes the one guarded recovery step, and becomes the next primary;
 *   - never two live primaries and never a primary without a backup: `audit` checks both from `list_triggers` output.
 *
 *   plan  [--now ISO] [--attempt N] [--lag-min N] [--session ID] [--queue-empty]   print the next pair as JSON
 *   audit --triggers FILE [--session ID] [--now ISO]                                exit 1 on a missing/duplicate/overdue timer
 *
 * No secret, no network, no new service: it only reads a JSON file the agent saves from `list_triggers`.
 */
import { readFileSync } from "node:fs";

export const ROLE = { primary: "primary", backup: "backup" };
export const NAME = { primary: "Merge queue check", backup: "Merge queue backup" };
export const INTERVALS = [15, 30, 60, 120]; // minutes; one step longer per wake without a change, capped
export const LAG_MIN = 25;
export const OVERDUE_MIN = 10;

const MARK = /\[merge-rearm role=(primary|backup)(?: chain=([\w-]+))?\]/;
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Minutes until the next primary wake: 15 -> 30 -> 60 -> 120 as `attempt` (wakes without any change) grows. */
export function intervalFor(attempt = 0) {
  return INTERVALS[Math.max(0, Math.min(INTERVALS.length - 1, Math.floor(attempt)))];
}

export function primaryPrompt(chain, attempt) {
  return [
    `[merge-rearm role=primary chain=${chain}]`,
    "Merge queue check (attempt " + attempt + "): `git fetch origin main`, `node scripts/ci/merge-watch.mjs plan`, `node scripts/ci/stall-watch.mjs check`.",
    "If the check prints an 'OWNER 승인 대기' line, that approval is ready: send its link to the coordinator NOW as its own short message saying the OWNER must click (bundle only what is ready at that moment, never hold it for more), and repeat at every check until the line is gone (D-1539).",
    "Merge any ready PR one at a time, update only the head with update-branch, ask the coordinator for OWNER approval only per D-1346, and report blockers to the coordinator.",
    "BEFORE arming the next pair: delete the backup scheduled task of this chain (name 'Merge queue backup', prompt contains chain=" + chain + "), then `node scripts/ci/merge-rearm.mjs plan --attempt <N+1 if nothing changed else 0>` and create the new pair from its output. Stop (arm nothing) only when the queue is empty.",
  ].join("\n");
}

export function backupPrompt(chain, sessionId) {
  return [
    `[merge-rearm role=backup chain=${chain}]`,
    "You are the dead-man backup of the merge queue check (HARNESS-ENGINEERING-2 section 9, D-1348). The primary wake into session " + (sessionId || "<merge session>") + " did not delete this task, so it may be gone.",
    "1. `git fetch origin main`, then `node scripts/ci/merge-watch.mjs plan`. Queue empty -> delete this task and stop.",
    "2. `list_triggers` (this Project). If an ENABLED scheduled task named 'Merge queue check' with a future run_once_at exists, the primary re-armed itself: delete this task and stop.",
    "3. Otherwise run `node scripts/ci/stall-watch.mjs check`; for a recoverable stall take the ONE guarded step `node scripts/ci/stall-watch.mjs recover --apply`. Never approve, skip verification, touch an OWNER approval or resolve conflicts. If it prints an 'OWNER 승인 대기' line, tell the coordinator the link immediately (D-1539).",
    "4. Become the primary: `node scripts/ci/merge-rearm.mjs plan --attempt 0` and create the pair it prints (primary into this session, backup as a fresh session). Tell the coordinator in one line that the previous merge session had stopped and what you did.",
  ].join("\n");
}

/** Pure. The next pair of timers. `queueEmpty` -> nothing to arm. */
export function armPlan({ now = Date.now(), attempt = 0, lagMin = LAG_MIN, sessionId = null, queueEmpty = false, chain = null } = {}) {
  if (queueEmpty) return { stop: true, reason: "queue empty", primary: null, backup: null };
  const id = chain || `c${Math.floor(now / 60000).toString(36)}`;
  const every = intervalFor(attempt);
  const at = now + every * 60000;
  return {
    stop: false,
    chain: id,
    intervalMin: every,
    primary: { name: NAME.primary, at: iso(at), mode: "own-session", prompt: primaryPrompt(id, attempt) },
    backup: { name: NAME.backup, at: iso(at + lagMin * 60000), mode: "create_new_session_on_fire", prompt: backupPrompt(id, sessionId) },
  };
}

const promptOf = (t) => t?.derived_state?.prompt ?? t?.prompt ?? "";
const nextOf = (t) => Date.parse(t?.run_once_at || t?.next_run_at || "");
export function roleOf(t) {
  const m = MARK.exec(promptOf(t));
  if (m) return { role: m[1], chain: m[2] || null };
  if (typeof t?.name === "string" && t.name.startsWith(NAME.primary)) return { role: ROLE.primary, chain: null }; // legacy, before the marker
  if (typeof t?.name === "string" && t.name.startsWith(NAME.backup)) return { role: ROLE.backup, chain: null };
  return null;
}

/**
 * Pure. Checks the one-primary-one-backup invariant from `list_triggers` data. Disabled and already-fired tasks are
 * ignored; a primary bound to another session is ignored when `sessionId` is given.
 * Codes: primary-missing, primary-duplicate, primary-overdue, backup-missing, backup-duplicate, backup-orphan,
 * backup-too-early (a backup that would fire before its primary could have run).
 */
export function auditTriggers(list, { sessionId = null, now = Date.now(), overdueMin = OVERDUE_MIN } = {}) {
  const live = (Array.isArray(list) ? list : list?.data ?? []).filter((t) => t && t.enabled !== false && !t.ended_reason);
  const prim = live.filter((t) => roleOf(t)?.role === ROLE.primary && (!sessionId || !t.persistent_session_id || t.persistent_session_id === sessionId));
  const back = live.filter((t) => roleOf(t)?.role === ROLE.backup);
  const problems = [];
  const add = (code, text, ids = []) => problems.push({ code, text, ids });
  if (!prim.length) add("primary-missing", "병합 점검 예약이 없다(큐가 비어 있지 않다면 정체로 이어짐)");
  if (prim.length > 1) {
    const keep = [...prim].sort((a, b) => nextOf(a) - nextOf(b))[0];
    add("primary-duplicate", `병합 점검 예약이 ${prim.length}개: 가장 이른 것(${keep.id})만 두고 나머지를 삭제`, prim.filter((t) => t !== keep).map((t) => t.id));
  }
  for (const t of prim) {
    const lateMin = Math.round((now - nextOf(t)) / 60000);
    if (Number.isFinite(lateMin) && lateMin > overdueMin) add("primary-overdue", `예약 ${t.id}가 ${lateMin}분 지났는데 아직 켜져 있음(세션이 받지 못했을 수 있음)`, [t.id]);
  }
  if (prim.length && !back.length) add("backup-missing", "백업(새 세션) 예약이 없다: 주 세션이 사라지면 복구되지 않음");
  if (back.length > Math.max(1, prim.length)) add("backup-duplicate", `백업 예약이 ${back.length}개`, back.slice(1).map((t) => t.id));
  if (!prim.length && back.length) add("backup-orphan", "주 예약 없이 백업만 있음: 백업이 주 역할을 넘겨받아야 함", back.map((t) => t.id));
  const p0 = prim.map(nextOf).filter(Number.isFinite).sort((a, b) => a - b)[0];
  for (const t of back) if (Number.isFinite(p0) && nextOf(t) <= p0) add("backup-too-early", `백업 ${t.id}가 주 예약보다 먼저/같이 켜짐`, [t.id]);
  return { ok: problems.length === 0, primaries: prim.length, backups: back.length, problems };
}

export function render(a) {
  if (a.ok) return `병합 예약 점검 정상(주 ${a.primaries}, 백업 ${a.backups}).`;
  return ["병합 예약 점검 이상:", ...a.problems.map((p) => `- ${p.code}: ${p.text}${p.ids.length ? ` [${p.ids.join(", ")}]` : ""}`)].join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const opt = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
  const now = opt("now") ? Date.parse(opt("now")) : Date.now();
  if (args[0] === "plan") {
    console.log(JSON.stringify(armPlan({ now, attempt: Number(opt("attempt", 0)), lagMin: Number(opt("lag-min", LAG_MIN)), sessionId: opt("session"), queueEmpty: args.includes("--queue-empty") }), null, 2));
  } else if (args[0] === "audit") {
    if (!opt("triggers")) { console.error("usage: merge-rearm.mjs audit --triggers FILE [--session ID] [--now ISO]"); process.exit(2); }
    const a = auditTriggers(JSON.parse(readFileSync(opt("triggers"), "utf8")), { sessionId: opt("session"), now });
    console.log(render(a));
    process.exit(a.ok ? 0 : 1);
  } else {
    console.error("usage: merge-rearm.mjs plan|audit"); process.exit(2);
  }
}
