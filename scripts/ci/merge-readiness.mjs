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
import { GUARDED, RELEASE_CONTROLS, LEDGER_PATH, WRANGLER } from "./worker-release-plan.mjs";

export const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
export const HOLD_LABELS = new Set(["do-not-merge", "hold", "blocked", "needs-owner", "wip"]);
export const VERIFY_LINE = /^YACHTLAB-VERIFY\s+((?:[a-z_]+=\S+\s*)+)$/m;
/** Merge commits only: main reuse (D-583) reads the merge commit's PR parents, so squash/rebase would defeat it. */
export const MERGE_METHOD = "merge";
/** Waiting codes that auto-merge itself resolves (CI, branch update): the PR may be queued for auto-merge before they clear. */
export const SELF_RESOLVING = new Set(["ci-missing", "ci-running", "ci-stale-quick", "behind", "mergeable-unknown"]);

export function parseVerification(body) {
  const m = VERIFY_LINE.exec(String(body ?? ""));
  if (!m) return null;
  const kv = Object.fromEntries(m[1].trim().split(/\s+/).map((p) => p.split(/=(.*)/s).slice(0, 2)));
  if (!/^[0-9a-f]{40}$/.test(kv.sha ?? "") || !RISKS.includes(kv.risk) || !/^\d+$/.test(kv.blockers ?? "")) return null;
  return { sha: kv.sha, risk: kv.risk, result: kv.result, blockers: Number(kv.blockers), scope: kv.scope ?? "" };
}

/** Latest valid record for exactly this head from trusted authors (others and stale heads are reported, not used). */
export function findVerification(comments, headSha) {
  const records = [];
  for (const c of comments ?? []) {
    if (!TRUSTED.has(c.author_association)) continue;
    const v = parseVerification(c.body);
    if (v) records.push({ ...v, at: c.created_at, url: c.html_url ?? null });
  }
  const forHead = records.filter((r) => r.sha === headSha).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { current: forHead[0] ?? null, stale: records.filter((r) => r.sha !== headSha).length };
}

const rank = (r) => RISKS.indexOf(r);

/** Added/removed lines per file with hunk headers dropped (line numbers move when main changes above the PR's hunks). */
export function changeFingerprint(files) {
  const out = new Map();
  for (const f of files ?? []) {
    if (typeof f.patch !== "string") return null; // unreadable diff ⇒ cannot compare
    out.set(f.filename, `${f.status ?? ""}\n${f.patch.split("\n").filter((l) => /^[+-]/.test(l)).join("\n")}`);
  }
  return out;
}

/**
 * True when the PR's own change (its diff against its merge base) is identical at two heads: the later head only
 * brought main in. Anything unreadable, truncated or different is false (do not inherit when unsure).
 */
export function samePrChange(filesThen, filesNow, { complete = true } = {}) {
  if (!complete) return false;
  const a = changeFingerprint(filesThen), b = changeFingerprint(filesNow);
  if (!a || !b || a.size === 0 || a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

/**
 * @param {object} i
 * @param {object} i.pr            GitHub PR object (REST)
 * @param {object[]} i.files       PR files with patches
 * @param {object[]} i.checkRuns   check runs for the head SHA
 * @param {object[]} i.comments    issue comments
 * @param {string|null} i.readyForReviewAt  time of the latest ready_for_review event (null = never a draft)
 * @param {{ci?: boolean}} [i.options]
 */
export function evaluate({ pr, files, checkRuns, comments, readyForReviewAt = null, inherited = null }) {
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
  const labels = new Set((pr.labels ?? []).map((l) => (typeof l === "string" ? l : l.name)));

  if (pr.state !== "open" || pr.merged) add(blockers, "closed", "PR이 열려 있지 않음");
  if (pr.draft) add(blockers, "draft", "Draft 상태(빠른 경로 결과는 병합 근거가 아님)");
  for (const l of labels) if (HOLD_LABELS.has(l)) add(blockers, "hold-label", `보류 라벨: ${l}`);
  if (pr.mergeable_state === "dirty" || pr.mergeable === false) add(blockers, "conflict", "main과 충돌");
  else if (pr.mergeable_state === "behind") add(waiting, "behind", "main보다 뒤처짐: 브랜치 갱신 뒤 CI 재실행 필요(strict 검사)");
  else if (pr.mergeable === null || pr.mergeable_state === "unknown") add(waiting, "mergeable-unknown", "GitHub가 병합 가능 여부를 계산 중");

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
  let verification = { required: risk.risk !== "low", record: v.current, staleRecords: v.stale };
  if (risk.risk !== "low") {
    if (!v.current) add(waiting, v.stale ? "verification-stale" : "verification-missing", v.stale ? "독립 검증 기록이 이전 커밋 기준(새 커밋 뒤 재검증 필요)" : `독립 검증 기록 없음(위험도 ${risk.risk})`);
    else if (v.current.result !== "pass") add(blockers, "verification-failed", `독립 검증 결과: ${v.current.result}`);
    else if (v.current.blockers > 0) add(blockers, "open-blockers", `미해결 Critical·High·출시 차단 ${v.current.blockers}건`);
    else if (rank(v.current.risk) < rank(risk.risk)) add(waiting, "verification-weaker", `검증 기록의 위험도(${v.current.risk})가 PR 위험도(${risk.risk})보다 낮음`);
  }

  const touched = (files ?? []).map((f) => f.filename);
  // Conservative path-level superset of what worker-release-plan.mjs guards (it decides for real after the merge).
  const manualWorkerRelease = touched.some((f) => GUARDED.some((re) => re.test(f)) || RELEASE_CONTROLS.includes(f) || f === LEDGER_PATH || f === WRANGLER);
  const state = blockers.length ? "blocked" : waiting.length ? "waiting" : "ready";
  // When the PR became mergeable on its own merits: the later of the verification record and the green ci-result.
  const marks = [verification.record?.at, ci?.status === "completed" && ci.conclusion === "success" ? ci.completed_at : null].filter(Boolean);
  const since = risk.risk === "low" ? (marks[1] ?? null) : marks.length === 2 ? marks.sort().pop() : null;
  return { number: pr.number, head, since, state, eligible: state === "ready", risk: risk.risk, riskReasons: risk.reasons, blockers, waiting, verification, workerInput: risk.workerInput, manualWorkerRelease };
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
    console.log(`#${r.number} ${r.state} risk=${r.risk} head=${r.head?.slice(0, 7)} manual_worker_release=${r.manualWorkerRelease}`);
    for (const b of r.blockers) console.log(`  blocked  ${b.code}: ${b.text}`);
    for (const w of r.waiting) console.log(`  waiting  ${w.code}: ${w.text}`);
  }
  process.exit(r.eligible ? 0 : 1);
}
