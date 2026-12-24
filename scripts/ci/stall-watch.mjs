#!/usr/bin/env node
/**
 * Merge-stall watchdog (HARNESS-ENGINEERING-1 follow-up, D-1347, incident H-012).
 *
 * A merge agent is a chat session: when its turn ends its background loop dies, and strict `main` leaves every verified,
 * green PR waiting for someone to update its branch or turn on auto-merge. Nothing noticed a ~47 minute stall. This tool
 * tells a stalled queue from a working one using GitHub facts only (no AI, no new service, no new secret):
 *
 *   check [--json] [--repo o/n]   read-only. Diagnose the queue and the last merges' deploys; exit 1 when something is
 *                                 STALLED (the scheduled "Delivery report" job runs this, so a stall fails a run and
 *                                 GitHub's own failed-run notification reaches a person).
 *   recover [--apply]             for an agent session with its own credentials: the ONE guarded safe step (same step
 *                                 as `merge-watch.mjs drain`), never more than a cap per hour, never twice at once.
 *
 * HOURLY-LIVE-1 (D-1521): the same tool also watches the read-only `Cloudflare Analytics` collection, because GitHub delays
 * and drops scheduled runs here. `check` reports a collection that has not succeeded for `staleHours` (or keeps failing);
 * `recover --apply` starts ONE manual run of that workflow in `collect` mode (a read-only call to Cloudflare that rewrites
 * the private snapshot), never while a run is in flight, never twice within `dispatchGapHours`, never above a daily cap.
 *
 * It never approves, merges around a gate, skips a verification or touches an OWNER approval: the step it can take is the
 * queue head's `update-branch` or `enable auto-merge`, which merge-readiness already allows. The GitHub Actions token cannot
 * start CI on a branch update (D-671), so the scheduled job only detects; recovery is an agent's job.
 */
import { loadOpen, drainStep } from "./merge-watch.mjs";
import { planQueue, primaryCause, isOwnerGated } from "./merge-queue.mjs";
import { ghGetAsync, ghWrite } from "./delivery-api.mjs";

export const DEFAULTS = {
  idleMin: 15,      // the queue head needs an agent step and nothing happened on the PR for this long
  readyMin: 30,     // verified + green + waiting for a step longer than this counts as a stall (was 30 in delivery-report)
  ciMin: 60,        // a full CI run is ~12-25 min; longer with no result is stuck
  abandonedMin: 4320, // untouched for 3 days: counted, not listed (a cleanup question, not a merge stall)
  slowMin: 90,      // waiting on someone else (verifier, author, OWNER) longer than this is reported, never "fixed"
  noMergeMin: 60,   // queue has a ready head and nothing merged for this long
  deployMin: 30,    // a merge to main without a finished deploy run after this long
  actedMin: 5,      // activity on the PR this recently means somebody is already working on it
  retryCapPerHour: 3,
  approvalMin: 30,  // a workflow run waiting on an OWNER click (Environment approval) this long without the OWNER having the link is a stall (D-1539, H-022)
};

export const COLLECTION = {
  workflow: "cloudflare-analytics.yml",
  staleHours: 12,        // schedule slots are 3 hours apart and GitHub delays them by hours; beyond this a run is overdue
  inFlightHours: 2,      // a queued or running run younger than this counts as on its way
  dispatchGapHours: 3,   // at most one manual run per this window
  dispatchCapPerDay: 6,
};

/**
 * Pure. Is the Cloudflare analytics collection keeping up? `runs` = workflow runs of COLLECTION.workflow (any event).
 * Never recoverable while something is in flight or a manual run was just started; a failing collection is reported, not
 * retried (a retry does not fix a revoked token or an API change).
 */
export function collectionStatus(runs, { now = Date.now(), th = {} } = {}) {
  const t = { ...COLLECTION, ...th };
  const hoursAgo = (iso) => (now - Date.parse(iso)) / 3600e3;
  const sorted = [...(runs ?? [])].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const done = sorted.filter((r) => r.status === "completed");
  const lastSuccess = done.find((r) => r.conclusion === "success");
  const ageHours = lastSuccess ? Math.round(hoursAgo(lastSuccess.updated_at ?? lastSuccess.created_at) * 10) / 10 : null;
  let failedInRow = 0;
  for (const r of done) { if (r.conclusion === "success") break; if (r.conclusion === "failure" || r.conclusion === "timed_out") failedInRow += 1; }
  const inFlight = sorted.some((r) => r.status !== "completed" && hoursAgo(r.created_at) < t.inFlightHours);
  const manual = sorted.filter((r) => r.event === "workflow_dispatch");
  const recentManual = manual.some((r) => hoursAgo(r.created_at) < t.dispatchGapHours);
  const manualToday = manual.filter((r) => hoursAgo(r.created_at) < 24).length;
  const base = { lastSuccessAt: lastSuccess?.updated_at ?? null, ageHours, inFlight, failedInRow };
  if (failedInRow >= 2) return { ...base, state: "failing", recoverable: false, note: `최근 실행 ${failedInRow}회 연속 실패(재실행으로 풀리지 않음, 로그 확인)` };
  if (ageHours !== null && ageHours <= t.staleHours) return { ...base, state: "ok", recoverable: false };
  const state = ageHours === null ? "unknown" : "stale";
  const blocked = inFlight ? "실행이 이미 진행 중" : recentManual ? `최근 ${t.dispatchGapHours}시간 안에 수동 실행함` : manualToday >= t.dispatchCapPerDay ? `하루 수동 실행 상한 ${t.dispatchCapPerDay}회` : null;
  return { ...base, state, recoverable: !blocked, note: ageHours === null ? "성공한 실행 기록 없음" : `마지막 성공이 ${ageHours}시간 전`, ...(blocked ? { blockedBy: blocked } : {}) };
}

export function renderCollection(c) {
  if (c.state === "ok") return `- 웹 통계 수집: 정상(마지막 성공 ${c.ageHours}시간 전${c.inFlight ? ", 실행 중" : ""})`;
  return `- **웹 통계 수집 ${c.state === "failing" ? "실패 반복" : "지연"}** ${c.note}${c.blockedBy ? ` → 대기: ${c.blockedBy}` : c.recoverable ? " (안전한 자동 복구 가능: stall-watch recover --apply)" : " (자동 복구 없음, 담당에게 전달)"}`;
}

const MAIN_MERGE = /^Merge (branch 'main'|remote-tracking branch 'origin\/main')/;
const mins = (now, t) => (t ? Math.round((now - Date.parse(t)) / 60000) : null);

/**
 * Pure. Separates stalls (a step the automation could take is overdue) from waits that belong to someone else and from
 * work that is simply in progress.
 * @param {object[]} results  merge-readiness results (+ title, autoMerge, automation)
 * @param {object} plan       planQueue(results) output
 * @param {{now?:number, lastMergeAt?:string|null, th?:object}} o
 */
export function diagnose(results, plan, { now = Date.now(), lastMergeAt = null, th = {} } = {}) {
  const t = { ...DEFAULTS, ...th };
  const by = new Map(results.map((r) => [r.number, r]));
  const stalled = [], waitingOnOthers = [], progressing = [];
  let abandoned = 0;
  const head = plan.queue.find((q) => q.number === plan.head);
  const hr = head ? by.get(head.number) : null;

  if (head && hr) {
    const idle = mins(now, hr.updatedAt) ?? 0;
    const sinceMin = mins(now, hr.since);
    const step = { "update-branch": "update-branch", "enable-auto-merge": "enable-auto-merge" }[head.action];
    if (step) {
      const overdue = Math.max(idle, 0) >= t.idleMin && (sinceMin ?? 0) >= Math.min(t.idleMin, t.readyMin);
      const entry = { number: head.number, kind: "merge-step-overdue", minutes: sinceMin ?? idle, idleMinutes: idle, next: step, recoverable: true };
      if (overdue) stalled.push(entry); else progressing.push({ ...entry, kind: "merge-step-due" });
    } else if (head.action === "wait-ci") {
      const entry = { number: head.number, kind: "ci-stuck", minutes: idle, next: "wait-ci", recoverable: false };
      if (idle >= t.ciMin) stalled.push(entry); else progressing.push({ ...entry, kind: "ci-running" });
    } else if (head.action === "request-owner-approval") {
      waitingOnOthers.push({ number: head.number, kind: "owner-approval", who: "OWNER", minutes: mins(now, hr.since) });
    } else if (head.action === "wait-auto-merge") {
      const entry = { number: head.number, kind: "auto-merge-not-merging", minutes: mins(now, hr.since), next: "update-branch-or-check-ci", recoverable: false };
      if ((entry.minutes ?? 0) >= t.readyMin) stalled.push(entry); else progressing.push({ ...entry, kind: "auto-merge-pending" });
    } else if (head.action === "manual-worker-gate") {
      waitingOnOthers.push({ number: head.number, kind: "manual-worker-release", who: "병합 스레드 판단", minutes: mins(now, hr.since) });
    }
  }
  if (plan.ownerWindow) { /* head is the owner-gated PR, handled above */ }

  for (const a of plan.attention) {
    const r = by.get(a.number);
    const age = mins(now, r?.updatedAt);
    const who = { fix: "작성 스레드", verify: "독립 검증 스레드", hold: "사람·라벨", owner: "OWNER", github: "GitHub" }[a.cause] ?? a.cause;
    if (a.cause === "hold" && a.codes.includes("automation")) continue;
    if ((age ?? 0) >= t.abandonedMin) { abandoned += 1; continue; }
    if ((age ?? 0) >= t.slowMin) waitingOnOthers.push({ number: a.number, kind: a.cause, who, minutes: age, codes: a.codes });
  }
  for (const q of plan.queue) {
    const r = by.get(q.number);
    if (q.number !== plan.head && q.ownerGated) waitingOnOthers.push({ number: q.number, kind: "owner-gated-queued", who: "순서 대기", minutes: mins(now, r?.since) });
  }

  // Nothing merged for a long time although the head is ready for its next step.
  const sinceMerge = mins(now, lastMergeAt);
  if (head && sinceMerge !== null && sinceMerge >= t.noMergeMin && stalled.some((s) => s.number === head.number) && !stalled.some((s) => s.kind === "no-merge")) {
    stalled.push({ number: head.number, kind: "no-merge", minutes: sinceMerge, next: "recover", recoverable: true });
  }
  return { stalled, waitingOnOthers, progressing, abandoned, head: plan.head, mode: plan.mode, queueLength: plan.queue.length, minutesSinceLastMerge: sinceMerge };
}

/**
 * Pure. Merged PRs whose main push has no finished deploy run: `merged` = [{number, merged_at, merge_commit_sha}],
 * `runs` = workflow runs of "Test and deploy YachtLab" on main. Docs-only pushes still produce this run.
 */
export function deployChain(merged, runs, { now = Date.now(), th = {} } = {}) {
  const t = { ...DEFAULTS, ...th };
  const bySha = new Map(runs.map((r) => [r.head_sha, r]));
  const out = [];
  for (const p of merged) {
    const age = mins(now, p.merged_at);
    const run = bySha.get(p.merge_commit_sha);
    if (!run) { if (age >= t.deployMin) out.push({ number: p.number, kind: "deploy-missing", minutes: age }); continue; }
    if (run.status !== "completed") { if (age >= t.ciMin) out.push({ number: p.number, kind: "deploy-stuck", minutes: age }); continue; }
    if (run.conclusion === "failure" || run.conclusion === "timed_out") out.push({ number: p.number, kind: "deploy-failed", minutes: age, run: run.html_url });
  }
  return out;
}

/**
 * DEVOPS-10: screen-only PRs merge on a short gate and the full suite runs afterwards (after-merge.yml), so a red run there is the
 * signal to revert. A push that needed no run here skips every test job and still concludes "success", so only a run that
 * really ran the browser tests (`ran_tests`) clears an earlier failure. Pure. `runs` = its workflow runs on main.
 */
export function afterMergeRed(runs) {
  const done = [...(runs ?? [])].filter((r) => r.status === "completed" && !["cancelled", "skipped"].includes(r.conclusion)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  for (const r of done) {
    if (r.conclusion !== "success") return { sha: r.head_sha, url: r.html_url ?? null };
    if (r.ran_tests) return null;
  }
  return null;
}

/** Pure: has the retry cap for this PR been reached? `commits` = [{message, date}] of the PR. */
export function retryCapReached(commits, now = Date.now(), th = {}) {
  const t = { ...DEFAULTS, ...th };
  const recent = (commits ?? []).filter((c) => MAIN_MERGE.test(c.message ?? "") && now - Date.parse(c.date) < 3600e3).length;
  return { recent, capped: recent >= t.retryCapPerHour };
}

/**
 * D-1539 (incident H-022, OWNER 12-21): a manual Worker release waited ~2 hours for the OWNER's click while this tool said "정체 없음",
 * because it only looked at PR queue states and main-push deploy runs, and an OWNER wait was never counted as a stall. A workflow run in
 * status "waiting" is by definition a ready approval (every other job has finished). Pure. `runs` = actions runs with status=waiting.
 * Returns [{id, name, minutes, url, late}]: `late` = waiting at least approvalMin, i.e. the link must already be with the OWNER.
 */
export function pendingApprovals(runs, { now = Date.now(), th = {} } = {}) {
  const t = { ...DEFAULTS, ...th };
  return (runs ?? []).filter((r) => r.status === "waiting").map((r) => {
    const minutes = mins(now, r.created_at);
    return { id: r.id, name: r.name ?? r.display_title ?? "workflow", minutes, url: r.html_url ?? null, late: (minutes ?? 0) >= t.approvalMin };
  }).sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
}

export function render(d, chain = [], approvals = []) {
  const L = [`### 병합 정체 점검 (D-1347) — 모드 ${d.mode}${d.head ? `, 현재 #${d.head}` : ""}, 큐 ${d.queueLength}건, 마지막 병합 ${d.minutesSinceLastMerge ?? "미확인"}분 전`];
  if (!d.stalled.length && !chain.length && !approvals.some((a) => a.late)) L.push("정체 없음.");
  for (const s of d.stalled) L.push(`- **정체** #${s.number} ${s.kind} ${s.minutes ?? "?"}분${s.next ? ` → 다음 조치 ${s.next}` : ""}${s.recoverable ? " (안전한 자동 복구 가능: stall-watch recover --apply)" : " (자동 복구 없음, 담당에게 전달)"}`);
  for (const c of chain) L.push(`- **배포** #${c.number} ${c.kind} ${c.minutes}분${c.run ? ` ${c.run}` : ""}`);
  for (const a of approvals) L.push(`- **OWNER 승인 대기** ${a.name} ${a.minutes ?? "?"}분${a.late ? ` — ${DEFAULTS.approvalMin}분 넘음: 승인 링크를 지금 OWNER에게 직접 전달(묶음·부재 규칙으로 보류 금지)` : " (링크 전달 대상)"} ${a.url ?? ""}`.trimEnd());
  if (d.progressing.length) L.push(`- 정상 진행: ${d.progressing.map((p) => `#${p.number} ${p.kind}`).join(", ")}`);
  if (d.waitingOnOthers.length) L.push(`- 다른 담당 대기(정체로 세지 않음): ${d.waitingOnOthers.map((w) => `#${w.number} ${w.kind}(${w.who}, ${w.minutes ?? "?"}분)`).join(", ")}`);
  if (d.abandoned) L.push(`- 3일 넘게 손대지 않은 PR ${d.abandoned}건은 목록에서 제외(정리 대상 여부는 별도 판단)`);
  return L.join("\n");
}

async function lastMerges(repo) {
  const closed = await ghGetAsync(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=20`, { maxPages: 1 });
  return closed.filter((p) => p.merged_at).map((p) => ({ number: p.number, merged_at: p.merged_at, merge_commit_sha: p.merge_commit_sha })).sort((a, b) => b.merged_at.localeCompare(a.merged_at));
}

async function waitingRuns(repo) {
  try {
    const r = await ghGetAsync(`repos/${repo}/actions/runs?status=waiting&per_page=30`, { maxPages: 1 });
    return r.workflow_runs ?? [];
  } catch { return null; } // unreadable: "미측정", never "대기 없음"
}

async function collectionRuns(repo) {
  try {
    const r = await ghGetAsync(`repos/${repo}/actions/workflows/${COLLECTION.workflow}/runs?per_page=30`, { maxPages: 1 });
    return r.workflow_runs ?? [];
  } catch { return null; } // unreadable: "미측정", never "정상"
}

async function afterMergeRuns(repo) {
  try {
    const r = await ghGetAsync(`repos/${repo}/actions/workflows/after-merge.yml/runs?branch=main&per_page=20`, { maxPages: 1 });
    const runs = r.workflow_runs ?? [];
    // only needed to clear a failure: which of the newer successes really ran the tests
    const bad = runs.findIndex((x) => x.status === "completed" && ["failure", "timed_out"].includes(x.conclusion));
    for (const x of runs.slice(0, Math.max(bad, 0))) {
      if (x.conclusion !== "success") continue;
      const jobs = await ghGetAsync(`repos/${repo}/actions/runs/${x.id}/jobs?per_page=30`, { maxPages: 1 });
      x.ran_tests = (jobs.jobs ?? []).some((j) => j.name.startsWith("browser") && j.conclusion === "success");
    }
    return runs;
  } catch { return null; } // unreadable (or not on main yet): "미측정", never "통과"
}

async function mainRuns(repo) {
  try {
    const r = await ghGetAsync(`repos/${repo}/actions/runs?branch=main&event=push&per_page=50`, { maxPages: 1 });
    return (r.workflow_runs ?? []).filter((x) => x.name === "Test and deploy YachtLab");
  } catch { return null; } // Actions API not readable here: the deploy chain is then "미측정", not "ok"
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const repo = args.includes("--repo") ? args[args.indexOf("--repo") + 1] : process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab";
  const num = (flag) => (args.includes(flag) ? Number(args[args.indexOf(flag) + 1]) : undefined);
  const th = Object.fromEntries(Object.entries({ idleMin: num("--idle-min"), readyMin: num("--ready-min"), ciMin: num("--ci-min") }).filter(([, v]) => v));
  const now = Date.now();
  const { results, filesByPr } = await loadOpen(repo);
  const plan = planQueue(results, filesByPr);
  const merges = await lastMerges(repo);
  const d = diagnose(results, plan, { now, lastMergeAt: merges[0]?.merged_at ?? null, th });
  const runs = await mainRuns(repo);
  const recent = merges.filter((m) => now - Date.parse(m.merged_at) < 3 * 3600e3);
  const chain = runs ? deployChain(recent, runs, { now, th }) : [];
  const wRuns = await waitingRuns(repo);
  const approvals = wRuns ? pendingApprovals(wRuns, { now, th }) : [];
  const cRuns = await collectionRuns(repo);
  const coll = cRuns ? collectionStatus(cRuns, { now }) : null;
  const aRuns = await afterMergeRuns(repo);
  const red = aRuns ? afterMergeRed(aRuns) : null;

  if (cmd === "check") {
    const collBad = coll !== null && coll.state !== "ok";
    if (args.includes("--json")) console.log(JSON.stringify({ ...d, deploy: chain, deployChecked: runs !== null, approvals, approvalsChecked: wRuns !== null, collection: coll, afterMergeRed: red, afterMergeChecked: aRuns !== null }, null, 2));
    else { const text = render(d, chain, approvals) + (runs === null ? "\n- 배포 실행 조회 불가: 배포 연결은 미측정" : "") + (wRuns === null ? "\n- 승인 대기 실행 조회 불가: 미측정" : "") + "\n" + (coll ? renderCollection(coll) : "- 웹 통계 수집 실행 조회 불가: 미측정") + (aRuns === null ? "\n- 병합 후 전체 시험 조회 불가: 미측정" : red ? `\n- **병합 후 전체 시험 실패** ${String(red.sha).slice(0, 7)} → 원인 PR 되돌리기(harness/rules/merge-deploy.md §17) ${red.url ?? ""}` : ""); console.log(text); if (process.env.GITHUB_STEP_SUMMARY) (await import("node:fs")).appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n"); }
    for (const s of d.stalled) console.log(`::error::병합 정체 #${s.number} ${s.kind} ${s.minutes ?? "?"}분`);
    for (const c of chain) console.log(`::error::배포 이상 #${c.number} ${c.kind}`);
    const lateApprovals = approvals.filter((a) => a.late);
    for (const a of lateApprovals) console.log(`::error::OWNER 승인 대기 ${a.name} ${a.minutes}분 ${a.url ?? ""}`);
    if (red) console.log(`::error::병합 후 전체 시험 실패 ${String(red.sha).slice(0, 7)} ${red.url ?? ""}`);
    if (collBad) console.log(`::error::웹 통계 수집 ${coll.state} ${coll.note}`);
    process.exit(d.stalled.length || chain.length || collBad || lateApprovals.length || red ? 1 : 0);
  } else if (cmd === "recover") {
    const apply = args.includes("--apply");
    if (coll?.recoverable) {
      if (!apply) console.log(`웹 통계 수집 복구 대기: ${coll.note} → ${COLLECTION.workflow} 수동 실행(collect) 가능(--apply)`);
      else { ghWrite("POST", `repos/${repo}/actions/workflows/${COLLECTION.workflow}/dispatches`, { ref: "main", "inputs[mode]": "collect" }); console.log(`웹 통계 수집 수동 실행을 시작함(${coll.note})`); }
    } else if (coll && coll.state !== "ok") console.log(`웹 통계 수집 ${coll.state}: ${coll.note}${coll.blockedBy ? `(${coll.blockedBy})` : ""} — 자동 복구 없음`);
    const target = d.stalled.find((s) => s.recoverable);
    if (!target) { console.log(`복구할 정체 없음${d.stalled.length ? "(자동 복구가 없는 정체는 담당에게 전달)" : ""}`); process.exit(0); }
    const hr = results.find((r) => r.number === target.number);
    const acted = mins(now, hr?.updatedAt);
    if (acted !== null && acted < DEFAULTS.actedMin) { console.log(`#${target.number} ${acted}분 전에 활동이 있어 다른 작업자가 처리 중으로 보고 건너뜀`); process.exit(0); }
    const commits = await ghGetAsync(`repos/${repo}/pulls/${target.number}/commits`, { maxPages: 2 });
    const cap = retryCapReached(commits.map((c) => ({ message: c.commit?.message ?? "", date: c.commit?.committer?.date ?? c.commit?.author?.date })), now);
    if (cap.capped) { console.log(`#${target.number} 1시간 안에 main 병합 커밋 ${cap.recent}회(상한 ${DEFAULTS.retryCapPerHour}): 반복 갱신을 멈추고 사람에게 알림`); process.exit(1); }
    const step = await drainStep(repo, apply);
    console.log(step.line);
  } else {
    console.error("usage: stall-watch.mjs check [--json] | recover [--apply]  [--repo o/n] [--idle-min N] [--ready-min N] [--ci-min N]");
    process.exit(2);
  }
}
