#!/usr/bin/env node
/**
 * Delivery productivity metrics from GitHub facts only (DEVOPS-5, D-675). No AI, no polling loop: one read of the
 * latest merged PRs and the main workflow runs. Anything GitHub does not record is listed as 미측정 instead of
 * guessed. PR/commit counts are shown for context but are not a productivity score.
 *
 *   node scripts/ci/delivery-metrics.mjs [--limit 40] [--json] [--repo owner/name]
 *
 * Per merged PR (UTC ISO times):
 *   open→merge          PR created → merged
 *   ci                  first ci-result start → last ci-result completion on the head commit
 *   verify→merge        independent-verification record (YACHTLAB-VERIFY, see merge-readiness.mjs) → merged
 *   merge→pages         merge commit → "Test and deploy YachtLab" main run finished
 *   created→verify      PR created → first trusted YACHTLAB-VERIFY record (how long a PR waits for a verifier)
 *   ci green→merge      last green ci-result → merged (the wait that needs no human judgement: queue and strict-main rebases)
 *   update rounds       "Merge branch 'main'" commits inside the PR (each one restarts CI on the strict ruleset)
 *   rework proxy        non-merge commits pushed after the first verification record (ESTIMATE of rework)
 *   merge cadence       gap between consecutive merges, merged PRs per 6 h window, light (docs/task record) share by
 *                       title (ESTIMATE: GitHub's PR list has no file names)
 *   CI waste            cancelled / failed share of pull_request runs of deploy.yml and the summed wall-clock of
 *                       cancelled runs (ESTIMATE of cost: jobs run in parallel, so this is not runner minutes)
 *   merge→worker run    merge commit → "Deploy YachtLab Online Worker (automatic)" run finished (a manual-approval stop
 *                       is shown as its own conclusion and counts as waiting for the owner, not as a failure)
 */
import { ghGet, ghGetAsync, mapPool } from "./delivery-api.mjs";
import { findVerification, TRUSTED, parseVerification } from "./merge-readiness.mjs";
import { writeFileSync } from "node:fs";

const min = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 6000) / 10 : null);
export function quantile(values, q) {
  const v = values.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return Math.round((v[lo] + (v[hi] - v[lo]) * (pos - lo)) * 10) / 10;
}
export const stat = (values) => ({ n: values.filter((x) => typeof x === "number").length, p50: quantile(values, 0.5), p90: quantile(values, 0.9) });

const MAIN_MERGE = /^Merge (branch|remote-tracking branch) '?(origin\/)?main/;
/** Title heuristic for docs and task-record PRs (ESTIMATE; the PR list has no file names). */
export const LIGHT_TITLE = /^(docs|chore\(context\)|research)\b|작업 기록|기록 (갱신|정리)|맥락/i;
const FIX_TITLE = /^(fix|hotfix|revert|bug)\b|^BUG-|긴급|핫픽스/i;

/** @param {{prs: object[], mainRuns: object[], workerRuns: object[], prRuns?: object[]}} d */
/** D-1347: minutes a green, verified PR may wait before it counts toward the stall proxy. */
export const STALL_MIN = 45;

export function summarize({ prs, mainRuns, workerRuns, prRuns = [] }) {
  const bySha = (runs) => new Map(runs.map((r) => [r.head_sha, r]));
  const pages = bySha(mainRuns), worker = bySha(workerRuns);
  const firstVerify = (p) => (p.comments ?? []).filter((c) => TRUSTED.has(c.author_association) && parseVerification(c.body)).map((c) => c.created_at).sort()[0] ?? null;
  const greenAt = (p) => (p.checkRuns ?? []).filter((c) => c.name === "ci-result" && c.conclusion === "success").map((c) => c.completed_at).filter(Boolean).sort().pop() ?? null;
  const rows = prs.map((p) => {
    // Whole pipeline: first job of the head commit's runs → last ci-result completion (ci-result alone is a 10 s job).
    const first = (p.checkRuns ?? []).map((c) => c.started_at).filter(Boolean).sort()[0] ?? null;
    const last = (p.checkRuns ?? []).filter((c) => c.name === "ci-result").map((c) => c.completed_at).filter(Boolean).sort().pop() ?? null;
    const v = findVerification(p.comments, p.head_sha).current;
    const pr = pages.get(p.merge_commit_sha), wr = worker.get(p.merge_commit_sha);
    return {
      number: p.number, title: p.title,
      open_to_merge_min: min(p.created_at, p.merged_at),
      ci_min: min(first, last),
      verify_to_merge_min: v ? min(v.at, p.merged_at) : null,
      created_to_verify_min: firstVerify(p) ? min(p.created_at, firstVerify(p)) : null,
      ci_green_to_merge_min: greenAt(p) ? min(greenAt(p), p.merged_at) : null,
      update_rounds: p.commits ? p.commits.filter((c) => MAIN_MERGE.test(c.message ?? "")).length : null,
      rework_commits: p.commits && firstVerify(p) ? p.commits.filter((c) => (c.date ?? "") > firstVerify(p) && !/^Merge /.test(c.message ?? "")).length : null,
      light: LIGHT_TITLE.test(p.title ?? ""),
      fix_titled: FIX_TITLE.test(p.title ?? ""),
      merge_to_pages_min: pr && pr.conclusion === "success" ? min(p.merged_at, pr.updated_at) : null,
      merge_to_worker_run_min: wr ? min(p.merged_at, wr.updated_at) : null,
      worker_conclusion: wr?.conclusion ?? null,
    };
  });
  const days = new Map();
  for (const r of mainRuns) if (r.conclusion === "success") days.set(r.created_at.slice(0, 10), (days.get(r.created_at.slice(0, 10)) ?? 0) + 1);
  const finished = mainRuns.filter((r) => r.conclusion && r.conclusion !== "cancelled" && r.conclusion !== "skipped");
  const failed = finished.filter((r) => r.conclusion === "failure").length;
  // Throughput: merges per 6 h window from the first to the last merge, and the gap between consecutive merges.
  const mergedAt = prs.map((p) => Date.parse(p.merged_at)).filter(Number.isFinite).sort((a, b) => a - b);
  const gaps = mergedAt.slice(1).map((t, i) => Math.round(((t - mergedAt[i]) / 60000) * 10) / 10);
  const windows = [];
  for (let t = mergedAt[0]; t !== undefined && t <= mergedAt.at(-1); t += 6 * 3600e3) windows.push(mergedAt.filter((x) => x >= t && x < t + 6 * 3600e3).length);
  // Open authoring branches: PRs open at the same time (merged PRs only, so it under-counts the live queue).
  const edges = prs.flatMap((p) => [[Date.parse(p.created_at), 1], [Date.parse(p.merged_at), -1]]).filter((e) => Number.isFinite(e[0])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0, maxOpen = 0;
  for (const [, d] of edges) { open += d; maxOpen = Math.max(maxOpen, open); }
  const done = prRuns.filter((r) => r.status === "completed");
  const wall = (r) => min(r.run_started_at ?? r.created_at, r.updated_at) ?? 0;
  const cancelled = done.filter((r) => r.conclusion === "cancelled");
  const perHead = new Map();
  for (const r of done) perHead.set(r.head_sha, (perHead.get(r.head_sha) ?? 0) + 1);
  const ciWaste = done.length ? {
    runs: done.length,
    cancelled_share: Math.round((cancelled.length / done.length) * 1000) / 1000,
    failed_share: Math.round((done.filter((r) => r.conclusion === "failure").length / done.length) * 1000) / 1000,
    cancelled_wall_min: Math.round(cancelled.reduce((a, r) => a + wall(r), 0)),
    total_wall_min: Math.round(done.reduce((a, r) => a + wall(r), 0)),
    reruns_same_head: [...perHead.values()].filter((n) => n > 1).length,
  } : null;
  const top = (k) => rows.filter((r) => typeof r[k] === "number").sort((a, b) => b[k] - a[k]).slice(0, 3).map((r) => `#${r.number} ${r[k]}분`);
  return {
    merged_prs: rows.length,
    open_to_merge_min: stat(rows.map((r) => r.open_to_merge_min)),
    ci_min: stat(rows.map((r) => r.ci_min)),
    verify_to_merge_min: stat(rows.map((r) => r.verify_to_merge_min)),
    merge_to_pages_min: stat(rows.map((r) => r.merge_to_pages_min)),
    merge_to_worker_run_min: stat(rows.map((r) => r.merge_to_worker_run_min)),
    created_to_verify_min: stat(rows.map((r) => r.created_to_verify_min)),
    ci_green_to_merge_min: stat(rows.map((r) => r.ci_green_to_merge_min)),
    update_rounds: { ...stat(rows.map((r) => r.update_rounds)), two_or_more: rows.filter((r) => (r.update_rounds ?? 0) >= 2).length },
    rework: { prs_with_commits_after_verify: rows.filter((r) => (r.rework_commits ?? 0) > 0).length, of: rows.filter((r) => r.rework_commits !== null).length, estimate: true },
    fix_titled_share: rows.length ? Math.round((rows.filter((r) => r.fix_titled).length / rows.length) * 1000) / 1000 : null,
    light_share: rows.length ? Math.round((rows.filter((r) => r.light).length / rows.length) * 1000) / 1000 : null,
    merge_gap_min: stat(gaps),
    // D-1347: stall proxies. Both include legitimate waits (OWNER approval, a verifier), so they bound stalls from above.
    merge_stalls: {
      threshold_min: STALL_MIN,
      green_to_merge_over: rows.filter((r) => (r.ci_green_to_merge_min ?? 0) > STALL_MIN).length,
      of: rows.filter((r) => typeof r.ci_green_to_merge_min === "number").length,
      merge_gaps_over_60min: gaps.filter((g) => g > 60).length,
      worst_green_to_merge: top("ci_green_to_merge_min"),
      kind: "proxy",
    },
    merges_per_6h: { p50: quantile(windows, 0.5), max: windows.length ? Math.max(...windows) : null, windows: windows.length },
    max_open_merged_prs: maxOpen,
    ci_waste: ciWaste,
    main_deploys_per_day: Object.fromEntries([...days].sort()),
    main_run_failure_rate: finished.length ? Math.round((failed / finished.length) * 1000) / 1000 : null,
    worker_conclusions: workerRuns.reduce((m, r) => ((m[r.conclusion ?? "running"] = (m[r.conclusion ?? "running"] ?? 0) + 1), m), {}),
    slowest: { verify_to_merge: top("verify_to_merge_min"), open_to_merge: top("open_to_merge_min"), merge_to_pages: top("merge_to_pages_min") },
    unmeasured: ["요구사항 전달→작업 시작(스레드 시작 시각은 GitHub에 없음)", "작업 시작→PR 생성(첫 커밋 시각은 PR 생성 전 작업 시간을 포함하지 못함)", "버그 발견→운영 수정", "Claude 사용량 대비 성과", "에이전트별 유휴·대기 사유(스레드 상태는 GitHub 밖; 병합 단계 대기 사유는 merge-watch plan으로 분류)", "독립 검증 소요(검증 시작 시각 미기록)", "운영 회귀율의 정확한 값(수정 제목 비율은 추정)"],
    rows,
  };
}

export function toMarkdown(s, generatedAt) {
  const f = (x) => (x.n ? `${x.p50}분 / ${x.p90}분 (n=${x.n})` : "미측정");
  return [
    `### 개발 생산성 지표 (${generatedAt.slice(0, 10)}, 최근 병합 ${s.merged_prs}건)`, "",
    "| 구간 | 중앙값 / 90% | ", "|---|---|",
    `| PR 생성→병합 | ${f(s.open_to_merge_min)} |`, `| CI 첫 작업 시작→ci-result 완료 | ${f(s.ci_min)} |`,
    `| 독립 검증 기록→병합 | ${f(s.verify_to_merge_min)} |`, `| 병합→Pages 배포 | ${f(s.merge_to_pages_min)} |`, `| 병합→Worker 자동 실행 종료 | ${f(s.merge_to_worker_run_min)} |`,
    `| PR 생성→첫 독립 검증 기록 | ${f(s.created_to_verify_min)} |`, `| 마지막 CI 성공→병합(기계적 대기) | ${f(s.ci_green_to_merge_min)} |`, "",
    `- 병합 간격 ${f(s.merge_gap_min)} · 6시간당 병합 중앙값 ${s.merges_per_6h.p50 ?? "미측정"}, 최대 ${s.merges_per_6h.max ?? "미측정"} · 병합된 PR 기준 동시 열림 최대 ${s.max_open_merged_prs}`,
    `- PR당 main 병합 커밋(갱신 횟수): ${s.update_rounds.n ? `중앙값 ${s.update_rounds.p50}, 2회 이상 ${s.update_rounds.two_or_more}건` : "미측정"}`,
    `- 재작업(추정): 검증 기록 뒤 커밋이 있는 PR ${s.rework.prs_with_commits_after_verify}/${s.rework.of} · 수정 제목 비율(추정) ${s.fix_titled_share ?? "미측정"} · 문서·기록 PR 비율(제목 추정) ${s.light_share ?? "미측정"}`,
    s.ci_waste ? `- PR CI(deploy.yml pull_request ${s.ci_waste.runs}건): 취소 ${s.ci_waste.cancelled_share}, 실패 ${s.ci_waste.failed_share}, 같은 HEAD 재실행 ${s.ci_waste.reruns_same_head}건, 취소 실행 시간 합 ${s.ci_waste.cancelled_wall_min}분(전체 ${s.ci_waste.total_wall_min}분, 추정)` : "- PR CI 실행: 미측정",
    `- main 실행 실패율(취소·건너뜀 제외): ${s.main_run_failure_rate ?? "미측정"}`,
    `- Worker 자동 실행 결과(failure에는 수동 승인 대기로 멈춘 실행이 섞임): ${Object.entries(s.worker_conclusions).map(([k, v]) => `${k} ${v}`).join(", ") || "없음"}`,
    `- 하루 main 배포 성공 횟수: ${Object.entries(s.main_deploys_per_day).map(([d, n]) => `${d.slice(5)} ${n}`).join(", ") || "없음"}`,
    `- 가장 느린 구간: 검증→병합 ${s.slowest.verify_to_merge.join(", ") || "미측정"} · 생성→병합 ${s.slowest.open_to_merge.join(", ") || "미측정"} · 병합→Pages ${s.slowest.merge_to_pages.join(", ") || "미측정"}`,
    `- 미측정: ${s.unmeasured.join(" · ")}`, "",
    "PR·커밋 수 자체는 생산성 지표로 쓰지 않는다(D-675).",
  ].join("\n");
}

async function collect(repo, limit) {
  const list = await ghGetAsync(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc`, { maxPages: 3 });
  const closed = list.filter((p) => p.merged_at).slice(0, limit);
  const prs = await mapPool(closed, 6, async (p) => {
    const [checkRuns, comments, commits] = await Promise.all([
      ghGetAsync(`repos/${repo}/commits/${p.head.sha}/check-runs?filter=all`),
      ghGetAsync(`repos/${repo}/issues/${p.number}/comments`),
      ghGetAsync(`repos/${repo}/pulls/${p.number}/commits`, { maxPages: 2 }),
    ]);
    return {
      number: p.number, title: p.title, created_at: p.created_at, merged_at: p.merged_at, merge_commit_sha: p.merge_commit_sha, head_sha: p.head.sha,
      checkRuns: checkRuns.check_runs ?? [], comments,
      commits: commits.map((c) => ({ message: String(c.commit?.message ?? "").split("\n")[0], date: c.commit?.committer?.date ?? null })),
    };
  });
  const runs = (file, extra = "") => ghGetAsync(`repos/${repo}/actions/workflows/${file}/runs?${extra}`, { maxPages: 2 });
  const [mainAll, workerAll, prRuns] = await Promise.all([runs("deploy.yml", "branch=main&event=push"), runs("deploy-online-worker-auto.yml"), runs("deploy.yml", "event=pull_request")]);
  return { prs, mainRuns: mainAll.filter((r) => r.status === "completed"), workerRuns: workerAll.filter((r) => r.status === "completed"), prRuns };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2);
  const repo = a.includes("--repo") ? a[a.indexOf("--repo") + 1] : process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab";
  const limit = a.includes("--limit") ? Number(a[a.indexOf("--limit") + 1]) : 40;
  const s = summarize(await collect(repo, limit));
  const now = new Date().toISOString();
  if (a.includes("--json")) console.log(JSON.stringify(s, null, 2));
  else console.log(toMarkdown(s, now));
  if (a.includes("--out")) writeFileSync(a[a.indexOf("--out") + 1], JSON.stringify({ generatedAt: now, ...s }, null, 2));
}
