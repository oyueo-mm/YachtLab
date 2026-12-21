#!/usr/bin/env node
/**
 * Structured task-state records (NEXT-1 4-G, D-147).
 *
 * One JSON file per task: docs/context/tasks/<ID>.json. Each thread owns only its own file, so parallel
 * threads never edit the same record. The record travels with the task's branch; main holds the state of
 * merged work. This script validates records and builds a cross-branch view so a new session can resume.
 *
 *   node scripts/context/task-state.mjs check [dir]          validate every record (CI, no network)
 *   node scripts/context/task-state.mjs list [dir]           table of records on the current checkout
 *   node scripts/context/task-state.mjs models [dir]         model/effort assignment counts (DEVOPS-4, estimate)
 *   node scripts/context/task-state.mjs remote [--json]      records on every origin branch (needs `git fetch`)
 *   node scripts/context/task-state.mjs resume <ID> [--json] start/resume checklist for one task (DEVOPS-4 model + DEVOPS-5 delivery)
 *   node scripts/context/task-state.mjs waiting [--json]     what each active task waits for, by kind; user_action items are the only ones the lead reports to the OWNER (DEVOPS-5 상태 동기화)
 *   node scripts/context/task-state.mjs reconcile [--json]   active records whose PRs are all merged (needs `gh`); the record is stale until updated
 *
 * The remote view reports, per task: the newest record across branches, whether the recorded HEAD is still
 * on the branch, how many commits landed after the record was written, and duplicate active claims.
 * Records are public (the repository is public): never put private reports, secrets or personal data in them.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

export const TASK_DIR = "docs/context/tasks";
export const SCHEMA = "yachtlab-task-v1";
export const STATUSES = ["planned", "in_progress", "blocked", "review", "done", "abandoned"];
export const ACTIVE = new Set(["planned", "in_progress", "blocked", "review"]);
export const APPROVAL_STATES = ["not_needed", "pending", "approved", "rejected"];
export const TEST_RESULTS = ["pass", "fail", "skipped", "not_run"];
// Legacy names stay valid for old records; new records use the model-independent classes of harness/policy.json `models` (D-1610).
export const MODEL_TIERS = ["opus-high", "opus-xhigh", "opus-medium", "sonnet-medium", "sonnet-low", "haiku-low", "deep", "standard", "efficient", "light"];
export const MODEL_VERIFIED = ["confirmed", "unverifiable", "mismatch"];
export const USAGE_STATES = ["ok", "warning", "limit", "unknown"];
export const RISK_LEVELS = ["low", "medium", "high"];
// DEVOPS-5 (optional, compatible with v1): delivery record. See docs/operations/DEVELOPMENT-DELIVERY-POLICY.md.
export const PRIORITIES = ["P0", "P1", "P2", "P3"];
export const VERIFY_STATES = ["not_needed", "pending", "passed", "failed"];
export const MERGE_STATES = ["not_applicable", "waiting", "ready", "auto_merge", "merged"];
export const DEPLOY_PATHS = ["none", "pages", "worker-auto", "worker-manual"];
export const DEPLOY_STATES = ["not_applicable", "pending", "blocked", "deployed"];
export const LIVE_CHECKS = ["not_applicable", "not_run", "pass", "fail"];
// DEVOPS-5 상태 동기화: what an active task is waiting for. Only user_action needs the OWNER.
export const WAIT_KINDS = ["external_reply", "ci", "dependency", "user_action"];
const ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/;
const SHA = /^[0-9a-f]{7,40}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/;
// Cheap guard against pasting private material into a public record (D-098). Not a secret scanner.
const PRIVATE = [/\/mnt\/project-files\/private/i, /\bghp_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/, /\bsk-[A-Za-z0-9-]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b[A-Z0-9_]*(?:TOKEN|SECRET|API_KEY|PASSWORD)\s*[=:]\s*['\"]?[A-Za-z0-9_\-.]{12,}/, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/];

const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const strList = (v) => Array.isArray(v) && v.every(isStr);

/** Returns a list of problems (empty = valid). `file` is used for the id/filename check. */
export const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

export function validate(record, file = null, now = Date.now()) {
  const p = [];
  if (!record || typeof record !== "object" || Array.isArray(record)) return ["record is not an object"];
  const r = record;
  if (r.schema !== SCHEMA) p.push(`schema must be "${SCHEMA}"`);
  if (!isStr(r.id) || !ID.test(r.id)) p.push("id must look like NEXT1-CONTEXT (capitals, digits, dashes)");
  else if (file && path.basename(file, ".json") !== r.id) p.push(`file name must be ${r.id}.json`);
  for (const k of ["goal", "cycle", "track", "thread", "last_success_step"]) if (!isStr(r[k])) p.push(`${k} is required`);
  if (!STATUSES.includes(r.status)) p.push(`status must be one of ${STATUSES.join(", ")}`);
  if (!isStr(r.updated_at) || !ISO.test(r.updated_at)) p.push("updated_at must be an ISO UTC time like 2026-11-28T21:00:00Z");
  else if (Date.parse(r.updated_at) > now + MAX_CLOCK_SKEW_MS) p.push("updated_at is in the future (more than 10 minutes ahead): use the real time");
  if (r.branch !== null && !isStr(r.branch)) p.push("branch must be a branch name or null");
  if (!Array.isArray(r.prs) || !r.prs.every((n) => Number.isInteger(n) && n > 0)) p.push("prs must be a list of PR numbers");
  if (r.head !== null && !(isStr(r.head) && SHA.test(r.head))) p.push("head must be a commit SHA (7-40 hex) or null");
  for (const k of ["depends_on", "remaining", "next_steps"]) if (!strList(r[k])) p.push(`${k} must be a list of strings`);
  if (Array.isArray(r.depends_on) && r.depends_on.some((d) => !ID.test(d))) p.push("depends_on entries must be task ids");
  if (!Array.isArray(r.tests)) p.push("tests must be a list");
  else r.tests.forEach((t, i) => {
    if (!t || !isStr(t.name) || !TEST_RESULTS.includes(t.result)) p.push(`tests[${i}] needs name and result (${TEST_RESULTS.join("|")})`);
    if (t && t.sha != null && !SHA.test(t.sha)) p.push(`tests[${i}].sha must be a commit SHA`);
  });
  if (!Array.isArray(r.decisions)) p.push("decisions must be a list");
  else r.decisions.forEach((d, i) => { if (!d || !isStr(d.what) || !isStr(d.why)) p.push(`decisions[${i}] needs what and why`); });
  if (!Array.isArray(r.approvals)) p.push("approvals must be a list");
  else r.approvals.forEach((a, i) => { if (!a || !isStr(a.item) || !APPROVAL_STATES.includes(a.state)) p.push(`approvals[${i}] needs item and state (${APPROVAL_STATES.join("|")})`); });
  const m = r.metrics;
  if (!m || !Number.isInteger(m.owner_questions) || !Number.isInteger(m.manual_interventions) || m.owner_questions < 0 || m.manual_interventions < 0)
    p.push("metrics needs owner_questions and manual_interventions (whole numbers ≥ 0)");
  if (r.status === "done" && Array.isArray(r.remaining) && r.remaining.length) p.push('status "done" but remaining is not empty');
  if (r.status === "blocked" && !(Array.isArray(r.approvals) && r.approvals.some((a) => a?.state === "pending")) && !isStr(r.blocked_by))
    p.push('status "blocked" needs blocked_by or a pending approval');
  // DEVOPS-4 (optional, compatible with v1): model assignment record. See docs/operations/AI-RESOURCE-POLICY.md.
  if (r.model_assignment !== undefined) {
    const a = r.model_assignment;
    if (!a || typeof a !== "object" || Array.isArray(a)) p.push("model_assignment must be an object");
    else {
      if (!MODEL_TIERS.includes(a.tier)) p.push(`model_assignment.tier must be one of ${MODEL_TIERS.join(", ")}`);
      if (!isStr(a.model)) p.push("model_assignment.model is required (e.g. claude-sonnet-5-5)");
      if (!isStr(a.effort)) p.push("model_assignment.effort is required");
      if (!isStr(a.rationale)) p.push("model_assignment.rationale is required");
      if (!MODEL_VERIFIED.includes(a.verified)) p.push(`model_assignment.verified must be one of ${MODEL_VERIFIED.join(", ")}`);
      if (a.risk !== undefined && !RISK_LEVELS.includes(a.risk)) p.push(`model_assignment.risk must be one of ${RISK_LEVELS.join(", ")}`);
      if (a.usage_state !== undefined && !USAGE_STATES.includes(a.usage_state)) p.push(`model_assignment.usage_state must be one of ${USAGE_STATES.join(", ")}`);
      if (a.outcome !== undefined && (!a.outcome || typeof a.outcome !== "object" || Array.isArray(a.outcome) || Object.entries(a.outcome).some(([k, v]) => !["verify_failures", "rework_rounds", "minutes", "tokens", "critical_incidents"].includes(k) || !Number.isFinite(v) || v < 0))) p.push("model_assignment.outcome allows only non-negative numbers: verify_failures, rework_rounds, minutes, tokens, critical_incidents");
      if (a.escalations !== undefined && (!Array.isArray(a.escalations) || !a.escalations.every((e) => e && isStr(e.from) && isStr(e.to) && isStr(e.why)))) p.push("model_assignment.escalations needs {from, to, why}");
    }
  }
  // DEV-DASHBOARD-1 (optional): target date and milestone shown on the admin roadmap. Never inferred, only what a record states.
  if (r.target_date !== undefined && !(isStr(r.target_date) && /^\d{4}-\d{2}-\d{2}$/.test(r.target_date) && Number.isFinite(Date.parse(r.target_date + "T00:00:00Z")))) p.push("target_date must be YYYY-MM-DD");
  if (r.milestone !== undefined && !isStr(r.milestone)) p.push("milestone must be a non-empty string");
  if (r.delivery !== undefined) validateDelivery(r.delivery, p);
  if (r.wait !== undefined && r.wait !== null) validateWait(r, p);
  const text = JSON.stringify(r);
  for (const re of PRIVATE) if (re.test(text)) { p.push(`looks like private material (${re.source.slice(0, 24)}…): records are public`); break; }
  return p;
}

/** DEVOPS-5 wait record: why an active task is not moving. `done`/`abandoned` tasks have no wait. */
function validateWait(r, p) {
  const w = r.wait;
  if (!w || typeof w !== "object" || Array.isArray(w)) return void p.push("wait must be an object or null");
  if (!WAIT_KINDS.includes(w.kind)) p.push(`wait.kind must be one of ${WAIT_KINDS.join(", ")}`);
  if (!isStr(w.detail)) p.push("wait.detail is required (the concrete thing waited for)");
  if (w.since != null && !(isStr(w.since) && ISO.test(w.since))) p.push("wait.since must be an ISO UTC time");
  if (w.kind === "user_action" && !isStr(w.action)) p.push("wait.action is required for user_action (the minimal operation the OWNER performs)");
  if (w.kind === "dependency" && !strList(w.on ?? null)) p.push("wait.on must list the task ids or PRs waited on");
  if (r.status === "done" || r.status === "abandoned") p.push(`status "${r.status}" cannot carry a wait (finished work waits for nothing; track the open follow-up as its own task)`);
}

/** DEVOPS-5 delivery record: priority, risk, verification, merge, deploy, integration reason, checkpoint. */
function validateDelivery(d, p) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return void p.push("delivery must be an object");
  if (!PRIORITIES.includes(d.priority)) p.push(`delivery.priority must be one of ${PRIORITIES.join(", ")}`);
  if (!RISK_LEVELS.includes(d.risk)) p.push(`delivery.risk must be one of ${RISK_LEVELS.join(", ")}`);
  const v = d.verification;
  if (!v || !VERIFY_STATES.includes(v.status) || !isStr(v.scope)) p.push(`delivery.verification needs scope and status (${VERIFY_STATES.join("|")})`);
  else {
    if (v.sha != null && !SHA.test(v.sha)) p.push("delivery.verification.sha must be a commit SHA");
    if (v.status === "passed" && !v.sha) p.push("delivery.verification.sha is required when status is passed (a result counts for one commit only)");
    if (d.risk && d.risk !== "low" && v.status === "not_needed") p.push("delivery.verification cannot be not_needed for medium/high risk");
  }
  const m = d.merge;
  if (!m || !MERGE_STATES.includes(m.state)) p.push(`delivery.merge.state must be one of ${MERGE_STATES.join(", ")}`);
  else {
    if (m.state === "waiting" && !isStr(m.blocked_by)) p.push("delivery.merge.blocked_by is required while merge is waiting (record the concrete blocker)");
    if (m.since != null && !ISO.test(m.since)) p.push("delivery.merge.since must be an ISO UTC time");
  }
  const dp = d.deploy;
  if (!dp || !DEPLOY_PATHS.includes(dp.path) || !DEPLOY_STATES.includes(dp.state)) p.push("delivery.deploy needs path and state");
  else {
    if (dp.state === "blocked" && !isStr(dp.blocked_by)) p.push("delivery.deploy.blocked_by is required while deploy is blocked");
    if (dp.live_check !== undefined && !LIVE_CHECKS.includes(dp.live_check)) p.push(`delivery.deploy.live_check must be one of ${LIVE_CHECKS.join(", ")}`);
    if (dp.live_check === "pass" && dp.state !== "deployed") p.push("delivery.deploy.live_check cannot pass before the deploy succeeded (deploy and live check are recorded separately)");
  }
  const i = d.integration;
  if (i !== undefined && (!i || typeof i.bundled !== "boolean" || (i.bundled && !isStr(i.reason)))) p.push("delivery.integration needs bundled and, when bundled, the reason (D-672)");
  if (d.checkpoint !== undefined && !isStr(d.checkpoint)) p.push("delivery.checkpoint must be a non-empty string");
}

/**
 * Start/resume checklist for one task (DEVOPS-4 model restore + DEVOPS-5 delivery restore in one step).
 * Pure: returns { items: [{key, value, missing}], missing: [...] }.
 */
export function resumeChecklist(record, all = []) {
  const r = record, a = r.model_assignment, d = r.delivery;
  const dep = (r.depends_on ?? []).map((id) => `${id}:${all.find((x) => x.id === id)?.status ?? "unknown"}`);
  const items = [
    ["작업 ID·우선순위", `${r.id} ${d?.priority ?? ""}`.trim(), !d?.priority],
    ["선행 작업", dep.join(", ") || "없음", false],
    ["실제 변경 위험도", d?.risk ?? a?.risk ?? "", !(d?.risk ?? a?.risk)],
    ["모델·Effort(DEVOPS-4)", a ? `${a.model} ${a.effort} (${a.tier}, ${a.verified})` : "", !a],
    ["검증 범위", d?.verification ? `${d.verification.scope} → ${d.verification.status}${d.verification.sha ? ` @${d.verification.sha.slice(0, 7)}` : ""}` : "", !d?.verification],
    ["병합 조건·상태", d?.merge ? `${d.merge.state}${d.merge.blocked_by ? ` — ${d.merge.blocked_by}` : ""}` : "", !d?.merge],
    ["자동·수동 배포", d?.deploy ? `${d.deploy.path} ${d.deploy.state}${d.deploy.blocked_by ? ` — ${d.deploy.blocked_by}` : ""} / 실서비스 검사 ${d.deploy.live_check ?? "미기록"}` : "", !d?.deploy],
    ["대기 사유(wait)", r.wait ? `${r.wait.kind} — ${r.wait.detail}${r.wait.action ? ` (OWNER: ${r.wait.action})` : ""}` : "없음", false],
    ["현재 차단 요소", r.blocked_by ?? d?.merge?.blocked_by ?? d?.deploy?.blocked_by ?? "없음", false],
    ["마지막 체크포인트", d?.checkpoint ?? r.last_success_step ?? "", !(d?.checkpoint ?? r.last_success_step)],
    ["다음 단계", r.next_steps?.[0] ?? "", !r.next_steps?.length],
  ].map(([key, value, missing]) => ({ key, value, missing }));
  return { id: r.id, status: r.status, items, missing: items.filter((i) => i.missing).map((i) => i.key) };
}

/** Active records grouped by what they wait for. Pure. Approvals still `pending` on finished work are reported as stale. */
export function waitingView(records) {
  const groups = Object.fromEntries(WAIT_KINDS.map((k) => [k, []]));
  const noReason = [], stalePending = [];
  for (const r of records) {
    if (!r) continue;
    if (ACTIVE.has(r.status)) {
      if (r.wait) groups[r.wait.kind]?.push({ id: r.id, thread: r.thread, detail: r.wait.detail, action: r.wait.action ?? null, since: r.wait.since ?? null });
      else if (r.status === "blocked") noReason.push(r.id);
    } else if (Array.isArray(r.approvals)) {
      const pend = r.approvals.filter((a) => a?.state === "pending").map((a) => a.item);
      if (pend.length) stalePending.push({ id: r.id, items: pend });
    }
  }
  return { groups, blocked_without_wait: noReason, finished_with_pending_approval: stalePending };
}

/**
 * Active records whose PRs are all merged. `prState(n)` returns "merged" | "open" | "closed" | "unknown".
 * Merged PRs alone do not prove the work is finished (real-device checks, OWNER steps), so this only lists candidates:
 * the owner updates the record to done, or records what is still open as `wait`/`remaining`.
 */
export function staleCandidates(records, prState) {
  const out = [];
  for (const r of records) {
    if (!r || !ACTIVE.has(r.status) || !Array.isArray(r.prs) || !r.prs.length) continue;
    const states = r.prs.map((n) => prState(n));
    if (states.every((s) => s === "merged")) out.push({ id: r.id, status: r.status, prs: r.prs, has_wait: Boolean(r.wait), remaining: r.remaining?.length ?? 0 });
  }
  return out;
}

export function readDir(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const file = path.join(dir, f);
    try { return { file, record: JSON.parse(readFileSync(file, "utf8")) }; }
    catch (e) { return { file, record: null, parseError: String(e.message ?? e) }; }
  });
}

/** Validates a set of records together: per-record problems plus duplicate ids and duplicate active branch claims. */
export function checkAll(entries) {
  const problems = [];
  const ids = new Map(), branches = new Map();
  for (const { file, record, parseError } of entries) {
    if (parseError) { problems.push(`${file}: invalid JSON (${parseError})`); continue; }
    for (const q of validate(record, file)) problems.push(`${file}: ${q}`);
    if (record?.id) { if (ids.has(record.id)) problems.push(`${file}: duplicate id ${record.id} (also ${ids.get(record.id)})`); ids.set(record.id, file); }
    if (record?.branch && ACTIVE.has(record.status)) {
      if (branches.has(record.branch)) problems.push(`${file}: branch ${record.branch} is already claimed by active task ${branches.get(record.branch)}`);
      branches.set(record.branch, record.id);
    }
  }
  return problems;
}

/**
 * Cross-branch view. `sources` = [{ ref, record, recordCommit, commitsAfter, headOnBranch }].
 * Picks the newest record per id (updated_at, then ref name) and reports conflicts that need a human/lead look.
 */
export function mergeView(sources) {
  const byId = new Map();
  for (const s of sources) {
    if (!s.record?.id) continue;
    (byId.get(s.record.id) ?? byId.set(s.record.id, []).get(s.record.id)).push(s);
  }
  const tasks = [], warnings = [];
  for (const [id, list] of [...byId].sort(([a], [b]) => a.localeCompare(b))) {
    list.sort((a, b) => (b.record.updated_at ?? "").localeCompare(a.record.updated_at ?? "") || a.ref.localeCompare(b.ref));
    const top = list[0];
    const activeRefs = [...new Set(list.filter((s) => ACTIVE.has(s.record.status) && s.ref !== "main" && s.ref !== "origin/main").map((s) => s.ref))];
    if (activeRefs.length > 1) warnings.push(`${id}: active on several branches (${activeRefs.join(", ")}) — possible duplicate run`);
    if (top.headOnBranch === false) warnings.push(`${id}: recorded head ${top.record.head} is not on ${top.ref} (rewritten or wrong SHA)`);
    if (top.commitsAfter > 0 && ACTIVE.has(top.record.status)) warnings.push(`${id}: ${top.commitsAfter} commit(s) on ${top.ref} after the record was written — record may be stale`);
    tasks.push({ id, ref: top.ref, status: top.record.status, thread: top.record.thread, branch: top.record.branch, prs: top.record.prs, head: top.record.head, updated_at: top.record.updated_at, next: top.record.next_steps?.[0] ?? "", commitsAfter: top.commitsAfter ?? 0, copies: list.length });
  }
  return { tasks, warnings };
}

const git = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }).trim();
const tryGit = (args, cwd) => { try { return git(args, cwd); } catch { return null; } };

/** Reads task records from every remote-tracking branch (plus origin/main) without checking anything out. */
export function collectRemote(cwd = process.cwd(), remote = "origin") {
  const refs = (tryGit(["for-each-ref", "--format=%(refname:short)", `refs/remotes/${remote}`], cwd) ?? "").split("\n").filter((r) => r && !r.endsWith("/HEAD") && r !== remote);
  const sources = [];
  for (const ref of refs) {
    const files = (tryGit(["ls-tree", "--name-only", `${ref}:${TASK_DIR}`], cwd) ?? "").split("\n").filter((f) => f.endsWith(".json"));
    for (const f of files) {
      const file = `${TASK_DIR}/${f}`;
      const raw = tryGit(["show", `${ref}:${file}`], cwd);
      let record = null;
      try { record = JSON.parse(raw); } catch { continue; }
      const recordCommit = tryGit(["log", "-1", "--format=%H", ref, "--", file], cwd);
      const commitsAfter = recordCommit ? Number(tryGit(["rev-list", "--count", `${recordCommit}..${ref}`], cwd) ?? 0) : 0;
      let headOnBranch = null;
      if (record?.head && SHA.test(record.head)) headOnBranch = tryGit(["merge-base", "--is-ancestor", record.head, ref], cwd) !== null;
      sources.push({ ref: ref.replace(`${remote}/`, ""), record, recordCommit, commitsAfter, headOnBranch });
    }
  }
  return sources;
}

/** Counts model assignments over records (estimate from records, not measured usage). */
export function modelStats(records) {
  const withA = records.filter((r) => r?.model_assignment);
  const by = (k) => withA.reduce((m, r) => ((m[r.model_assignment[k]] = (m[r.model_assignment[k]] ?? 0) + 1), m), {});
  const escalated = withA.filter((r) => r.model_assignment.escalations?.length).length;
  return { tasks: records.length, with_assignment: withA.length, by_tier: by("tier"), by_effort: by("effort"), by_verified: by("verified"), escalated, escalation_rate: withA.length ? +(escalated / withA.length).toFixed(3) : null };
}

function table(rows) {
  const head = "| 작업 | 상태 | 브랜치 | PR | HEAD | 갱신 | 다음 단계 |\n|---|---|---|---|---|---|---|";
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  return [head, ...rows.map((t) => `| ${esc(t.id)} | ${esc(t.status)} | ${esc(t.branch ?? "—")} | ${(t.prs ?? []).map((n) => "#" + n).join(" ") || "—"} | ${esc((t.head ?? "—").slice(0, 7))} | ${esc(t.updated_at)} | ${esc(t.next)} |`)].join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd = "check", ...rest] = process.argv.slice(2);
  const dir = rest.find((a) => !a.startsWith("--")) ?? TASK_DIR;
  if (cmd === "check") {
    const entries = readDir(dir);
    const problems = checkAll(entries);
    if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
    console.log(`TASK_STATE_OK ${entries.length} record(s) in ${dir}`);
  } else if (cmd === "list") {
    const rows = readDir(dir).filter((e) => e.record).map(({ record: r }) => ({ ...r, next: r.next_steps?.[0] ?? "" }));
    console.log(table(rows));
  } else if (cmd === "models") {
    console.log(JSON.stringify(modelStats(readDir(dir).filter((e) => e.record).map((e) => e.record)), null, 2));
  } else if (cmd === "resume") {
    const id = rest.find((a) => !a.startsWith("--"));
    const all = readDir(TASK_DIR).filter((e) => e.record).map((e) => e.record);
    const rec = all.find((x) => x.id === id);
    if (!rec) { console.error(`no record ${id} in ${TASK_DIR} (checked out branch). Use \`remote\` to find it on another branch.`); process.exit(1); }
    const out = resumeChecklist(rec, all);
    if (rest.includes("--json")) console.log(JSON.stringify(out, null, 2));
    else {
      console.log(`# ${out.id} (${out.status}) — 시작·재개 확인 (AGENTS.md §7·§8)`);
      for (const i of out.items) console.log(`${i.missing ? "✗" : "✓"} ${i.key}: ${i.value || "미기록"}`);
      console.log(out.missing.length ? `\n채울 항목: ${out.missing.join(", ")}. 실제 실행 모델은 get_session으로 확인한다.` : "\n모두 기록됨. 실제 실행 모델은 get_session으로 확인한다.");
      console.log("정책: docs/operations/DEVELOPMENT-DELIVERY-POLICY.md · docs/operations/AI-RESOURCE-POLICY.md");
    }
  } else if (cmd === "waiting") {
    const view = waitingView(readDir(dir).filter((e) => e.record).map((e) => e.record));
    if (rest.includes("--json")) console.log(JSON.stringify(view, null, 2));
    else {
      const label = { external_reply: "외부 회신 대기", ci: "CI 대기", dependency: "의존 작업 대기", user_action: "OWNER 조작 대기" };
      for (const k of WAIT_KINDS) {
        console.log(`## ${label[k]} (${view.groups[k].length})`);
        for (const w of view.groups[k]) console.log(`- ${w.id}: ${w.detail}${w.action ? ` → OWNER: ${w.action}` : ""}${w.since ? ` (${w.since})` : ""}`);
      }
      if (view.blocked_without_wait.length) console.log(`\n사유 없는 blocked: ${view.blocked_without_wait.join(", ")}`);
      if (view.finished_with_pending_approval.length) console.log(`\n끝난 작업의 미해소 승인(정리 필요): ${view.finished_with_pending_approval.map((x) => x.id).join(", ")}`);
    }
  } else if (cmd === "reconcile") {
    const repo = process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab";
    const cache = new Map();
    const prState = (n) => {
      if (!cache.has(n)) {
        try {
          const o = JSON.parse(execFileSync("gh", ["api", `repos/${repo}/pulls/${n}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
          cache.set(n, o.merged_at ? "merged" : o.state);
        } catch { cache.set(n, "unknown"); }
      }
      return cache.get(n);
    };
    const list = staleCandidates(readDir(dir).filter((e) => e.record).map((e) => e.record), prState);
    if (rest.includes("--json")) console.log(JSON.stringify(list, null, 2));
    else console.log(list.length ? list.map((c) => `- ${c.id} (${c.status}): PR ${c.prs.map((n) => "#" + n).join(" ")} 모두 병합 — 완료 처리하거나 남은 일을 wait·remaining에 적는다`).join("\n") : "STALE_NONE");
  } else if (cmd === "remote") {
    const view = mergeView(collectRemote());
    if (rest.includes("--json")) console.log(JSON.stringify(view, null, 2));
    else { console.log(table(view.tasks)); if (view.warnings.length) console.log("\n경고:\n- " + view.warnings.join("\n- ")); }
  } else { console.error("usage: task-state.mjs check|list|models|resume <ID>|waiting|reconcile|remote [dir] [--json]"); process.exit(2); }
}
