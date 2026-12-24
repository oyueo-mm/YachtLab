#!/usr/bin/env node
/**
 * Merge eligibility for one PR (DEVOPS-5, D-671~D-673). Decides "may this PR merge now, without waiting for anything
 * else?" from facts GitHub reports; it never merges and never relaxes branch protection or the required `ci-result`.
 *
 * A PR is READY when all hold, and WAITING/BLOCKED with a concrete code otherwise (the code is what gets recorded):
 *   - open, not a draft, no hold label
 *   - mergeable (no conflict); a branch that is only behind main is WAITING (`behind`), fixed by update-branch + CI
 *   - the required `ci-result` is green ON THE CURRENT HEAD and ran after the PR was last marked ready (a green
 *     draft fast-lane result does not count; LESSONS L-15, PR #269 verification L-1)
 *   - risk class from pr-risk.mjs: low needs CI only; medium and high need an independent verification record for
 *     THIS head commit whose class is at least the PR's class
 *
 * Verification record = one PR comment by the repository owner/collaborator, one line:
 *   YACHTLAB-VERIFY sha=<40-hex head> risk=<low|medium|high> result=pass blockers=0 [scope=<no spaces>]
 * `risk` is the class the verifier checked against, `blockers` the open Critical/High/release-blocking findings.
 * A new commit changes the head, so the record goes stale by itself. Only comments whose author_association is
 * OWNER, MEMBER or COLLABORATOR count; anything else is ignored.
 *
 * Usage: node scripts/ci/merge-readiness.mjs <pr number> [--repo owner/name] [--json]
 */
import { classifyRisk, RISKS } from "./pr-risk.mjs";
import { classifyPr, missingOwnerApprovals, loadPolicy } from "../harness/engine.mjs";
import { TRUSTED, parseVerification, findVerification, samePrChange, changeFingerprint, VERIFY_LINE, pickInheritable } from "./verification.mjs";
export { TRUSTED, parseVerification, findVerification, samePrChange, changeFingerprint, VERIFY_LINE, pickInheritable };
import { GUARDED, RELEASE_CONTROLS, LEDGER_PATH, WRANGLER } from "./worker-release-plan.mjs";
import { checkReleaseOrder } from "./release-order.mjs";
import { screenOnly } from "./screen-lane.mjs";

/** Merge commits only: main reuse (D-583) reads the merge commit's PR parents, so squash/rebase would defeat it. */
export const MERGE_METHOD = "merge";
/** Waiting codes that auto-merge itself resolves (CI, branch update): the PR may be queued for auto-merge before they clear. */
/** Waiting code for a missing OWNER approval (HARNESS-ENGINEERING-1). Not self-resolving: only a person clears it. */
export const OWNER_WAIT = "owner-approval-missing";
export const SELF_RESOLVING = new Set(["ci-missing", "ci-running", "ci-stale-quick", "behind", "mergeable-unknown"]);

export const HOLD_LABELS = new Set(["do-not-merge", "hold", "blocked", "needs-owner", "wip"]);
const rank = (r) => RISKS.indexOf(r);

/**
 * @param {object} i
 * @param {object} i.pr            GitHub PR object (REST)
 * @param {object[]} i.files       PR files with patches
 * @param {object[]} i.checkRuns   check runs for the head SHA
 * @param {object[]} i.comments    issue comments
 * @param {string|null} i.readyForReviewAt  time of the latest ready_for_review event (null = never a draft)
 * @param {{ci?: boolean}} [i.options]
 */
export function evaluate({ pr, files, checkRuns, comments, readyForReviewAt = null, inherited = null, approvalRuns = {}, missing = null }) {
  const blockers = [];
  const waiting = [];
  const add = (list, code, text) => list.push({ code, text });
  const head = pr.head?.sha;
  const risk = classifyRisk(files);
  // GitHub lists at most 3000 files (and the loader reads a bounded number of pages): a file list shorter than the
  // PR's own count means part of the change was never classified, so it can never count as a low or medium PR.
  if (Number.isInteger(pr.changed_files) && pr.changed_files > (files?.length ?? 0)) {
    risk.risk = "high";
    risk.reasons.push(`변경 파일 ${pr.changed_files}개 중 ${files?.length ?? 0}개만 읽음: 분류하지 못한 부분이 있어 높음으로 처리`);
  }
  // DEVOPS-10: screen-only PRs merge on the short check (the full suite runs after the merge): no verification record and no
  // "behind main" wait. A list that is not complete can never qualify.
  const complete = !Number.isInteger(pr.changed_files) || pr.changed_files <= (files?.length ?? 0);
  const screen = complete && (pr.base?.ref ?? "main") === "main" && screenOnly(files).screen;
  const labels = new Set((pr.labels ?? []).map((l) => (typeof l === "string" ? l : l.name)));

  if (pr.state !== "open" || pr.merged) add(blockers, "closed", "PR이 열려 있지 않음");
  if (pr.draft) add(blockers, "draft", "Draft 상태(빠른 경로 결과는 병합 근거가 아님)");
  for (const l of labels) if (HOLD_LABELS.has(l)) add(blockers, "hold-label", `보류 라벨: ${l}`);
  if (pr.mergeable_state === "dirty" || pr.mergeable === false) add(blockers, "conflict", "main과 충돌");
  else if (pr.mergeable_state === "behind") add(waiting, "behind", "main보다 뒤처짐: 브랜치 갱신 뒤 CI 재실행 필요(strict 검사)");
  else if (pr.mergeable === null || pr.mergeable_state === "unknown") add(waiting, "mergeable-unknown", "GitHub가 병합 가능 여부를 계산 중");
  // With the ruleset's strict check off, GitHub no longer says "behind", so it is judged here (`missing` = what main has and
  // this head lacks): a normal PR must be updated when main gained anything that is not screen-only.
  else if (!screen && missing?.matters) add(waiting, "behind", "화면 전용이 아닌 변경이 main에 먼저 들어감: 브랜치 갱신 뒤 CI 재실행 필요");

  // Required check on the current head, started after the PR was last marked ready.
  const ci = (checkRuns ?? []).filter((c) => c.name === "ci-result").sort((a, b) => String(b.started_at ?? "").localeCompare(String(a.started_at ?? "")))[0];
  if (!ci) add(waiting, "ci-missing", "현재 HEAD에 ci-result 없음");
  else if (ci.status !== "completed") add(waiting, "ci-running", "ci-result 실행 중");
  else if (ci.conclusion !== "success") add(blockers, "ci-failed", `ci-result ${ci.conclusion}`);
  else if (readyForReviewAt && Date.parse(ci.started_at ?? 0) < Date.parse(readyForReviewAt) - 5000) add(waiting, "ci-stale-quick", "ci-result가 Ready 전 빠른 경로 결과: 전체 경로 결과를 기다림");

  const v = findVerification(comments, head);
  // A record for an earlier head carries over only when the caller proved the PR's own change is unchanged (see
  // samePrChange / delivery-api.inheritedRecord): the later commits only merged main in.
  if (!v.current && inherited) { v.current = { ...inherited, inheritedFrom: inherited.sha }; v.stale = Math.max(0, v.stale - 1); }
  const needsRecord = !screen && risk.risk !== "low";
  let verification = { required: needsRecord, record: v.current, staleRecords: v.stale };
  // a record that says "fail" still stops a screen-only PR
  if (screen && v.current && (v.current.result !== "pass" || v.current.blockers > 0)) add(blockers, "verification-failed", `독립 검증 결과: ${v.current.result}, blockers ${v.current.blockers}`);
  if (needsRecord) {
    if (!v.current) add(waiting, v.stale ? "verification-stale" : "verification-missing", v.stale ? "독립 검증 기록이 이전 커밋 기준(새 커밋 뒤 재검증 필요)" : `독립 검증 기록 없음(위험도 ${risk.risk})`);
    else if (v.current.result !== "pass") add(blockers, "verification-failed", `독립 검증 결과: ${v.current.result}`);
    else if (v.current.blockers > 0) add(blockers, "open-blockers", `미해결 Critical·High·출시 차단 ${v.current.blockers}건`);
    else if (rank(v.current.risk) < rank(risk.risk)) add(waiting, "verification-weaker", `검증 기록의 위험도(${v.current.risk})가 PR 위험도(${risk.risk})보다 낮음`);
  }

  // HARNESS-ENGINEERING-1 (D-1340): permission expansion, rule weakening and new-cost changes need an OWNER approval
  // marker for THIS head (an AI verifier cannot grant it). Same trust rule as YACHTLAB-VERIFY: owner/member/collaborator comments.
  const harness = classifyPr(files);
  const missingGates = missingOwnerApprovals(harness.ownerGates, comments, head, { checkRuns, runs: approvalRuns, pr: pr.number });
  const checkOnly = loadPolicy().ownerApproval?.mode === "check-only";
  for (const gate of missingGates) {
    const first = harness.ownerGates.find((g) => g.gate === gate);
    add(waiting, OWNER_WAIT, `OWNER 승인 필요(${gate}): ${first?.text ?? ""}. 승인: Actions의 'Harness owner approval' 실행(pr=${pr.number} sha=${head} gate=${gate})을 Environment에서 승인${checkOnly ? "" : `하거나, 표식 YACHTLAB-OWNER-APPROVAL sha=<head> gate=${gate} ref=<OWNER 메시지 id>(rollout 동안만)`}`);
  }
  // D-1349 (incident H-015): a manual Worker release plus a client change needs a declared release order, or the Pages
  // deploy can put a client on users that only works against the not-yet-released Worker.
  const touched = (files ?? []).map((f) => f.filename);
  // Conservative path-level superset of what worker-release-plan.mjs guards (it decides for real after the merge).
  const manualWorkerRelease = touched.some((f) => GUARDED.some((re) => re.test(f)) || RELEASE_CONTROLS.includes(f) || f === LEDGER_PATH || f === WRANGLER);
  const releaseOrder = checkReleaseOrder({ files, body: pr.body, manualWorkerRelease });
  for (const p of releaseOrder.problems) add(waiting, p.code, p.text);

  // D-1346: an OWNER approval is bound to this exact head, so it may be requested only when nothing else can still
  // change the head: no blocker, no CI/behind/verification wait. Until then the request text says "not yet".
  const otherWaits = waiting.filter((w) => w.code !== OWNER_WAIT);
  const ownerRequestReady = missingGates.length > 0 && blockers.length === 0 && otherWaits.length === 0;
  if (missingGates.length && !ownerRequestReady) for (const w of waiting) if (w.code === OWNER_WAIT) w.text = `[아직 OWNER에게 요청하지 말 것: 최종 커밋·CI·검증이 확정되기 전] ${w.text}`;

  const state = blockers.length ? "blocked" : waiting.length ? "waiting" : "ready";
  // When the PR became mergeable on its own merits: the later of the verification record and the green ci-result.
  const marks = [verification.record?.at, ci?.status === "completed" && ci.conclusion === "success" ? ci.completed_at : null].filter(Boolean);
  const since = !needsRecord ? (marks[1] ?? null) : marks.length === 2 ? marks.sort().pop() : null;
  return { number: pr.number, head, since, state, eligible: state === "ready", screen, risk: risk.risk, ownerGates: harness.ownerGates, ownerRequestReady, updatedAt: pr.updated_at ?? null, riskReasons: risk.reasons, blockers, waiting, verification, workerInput: risk.workerInput, manualWorkerRelease };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadPr } = await import("./delivery-api.mjs");
  const args = process.argv.slice(2);
  const n = Number(args.find((a) => /^\d+$/.test(a)));
  const repo = args.includes("--repo") ? args[args.indexOf("--repo") + 1] : process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab";
  if (!n) { console.error("usage: merge-readiness.mjs <pr number> [--repo owner/name] [--json]"); process.exit(2); }
  const r = evaluate(await loadPr(repo, n));
  if (args.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`#${r.number} ${r.state} risk=${r.risk} screen=${r.screen} head=${r.head?.slice(0, 7)} manual_worker_release=${r.manualWorkerRelease}`);
    for (const b of r.blockers) console.log(`  blocked  ${b.code}: ${b.text}`);
    for (const w of r.waiting) console.log(`  waiting  ${w.code}: ${w.text}`);
  }
  process.exit(r.eligible ? 0 : 1);
}
