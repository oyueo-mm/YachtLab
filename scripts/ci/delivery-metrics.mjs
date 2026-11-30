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
 *   merge→worker run    merge commit → "Deploy YachtLab Online Worker (automatic)" run finished (a manual-approval stop
 *                       is shown as its own conclusion and counts as waiting for the owner, not as a failure)
 */
import { ghGet } from "./delivery-api.mjs";
import { findVerification } from "./merge-readiness.mjs";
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

/** @param {{prs: object[], mainRuns: object[], workerRuns: object[]}} d */
export function summarize({ prs, mainRuns, workerRuns }) {
  const bySha = (runs) => new Map(runs.map((r) => [r.head_sha, r]));
  const pages = bySha(mainRuns), worker = bySha(workerRuns);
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
      merge_to_pages_min: pr && pr.conclusion === "success" ? min(p.merged_at, pr.updated_at) : null,
      merge_to_worker_run_min: wr ? min(p.merged_at, wr.updated_at) : null,
      worker_conclusion: wr?.conclusion ?? null,
    };
  });
  const days = new Map();
  for (const r of mainRuns) if (r.conclusion === "success") days.set(r.created_at.slice(0, 10), (days.get(r.created_at.slice(0, 10)) ?? 0) + 1);
  const finished = mainRuns.filter((r) => r.conclusion && r.conclusion !== "cancelled" && r.conclusion !== "skipped");
  const failed = finished.filter((r) => r.conclusion === "failure").length;
  const top = (k) => rows.filter((r) => typeof r[k] === "number").sort((a, b) => b[k] - a[k]).slice(0, 3).map((r) => `#${r.number} ${r[k]}분`);
  return {
    merged_prs: rows.length,
    open_to_merge_min: stat(rows.map((r) => r.open_to_merge_min)),
    ci_min: stat(rows.map((r) => r.ci_min)),
    verify_to_merge_min: stat(rows.map((r) => r.verify_to_merge_min)),
    merge_to_pages_min: stat(rows.map((r) => r.merge_to_pages_min)),
    merge_to_worker_run_min: stat(rows.map((r) => r.merge_to_worker_run_min)),
    main_deploys_per_day: Object.fromEntries([...days].sort()),
    main_run_failure_rate: finished.length ? Math.round((failed / finished.length) * 1000) / 1000 : null,
    worker_conclusions: workerRuns.reduce((m, r) => ((m[r.conclusion ?? "running"] = (m[r.conclusion ?? "running"] ?? 0) + 1), m), {}),
    slowest: { verify_to_merge: top("verify_to_merge_min"), open_to_merge: top("open_to_merge_min"), merge_to_pages: top("merge_to_pages_min") },
    unmeasured: ["요구사항 전달→작업 시작", "작업 시작→PR 생성(스레드 시작 시각은 GitHub에 없음)", "버그 발견→운영 수정", "Claude 사용량 대비 성과", "재작업률", "운영 회귀 버그 발생률", "독립 검증 소요(검증 시작 시각 미기록)"],
    rows,
  };
}

export function toMarkdown(s, generatedAt) {
  const f = (x) => (x.n ? `${x.p50}분 / ${x.p90}분 (n=${x.n})` : "미측정");
  return [
    `### 개발 생산성 지표 (${generatedAt.slice(0, 10)}, 최근 병합 ${s.merged_prs}건)`, "",
    "| 구간 | 중앙값 / 90% | ", "|---|---|",
    `| PR 생성→병합 | ${f(s.open_to_merge_min)} |`, `| CI 첫 작업 시작→ci-result 완료 | ${f(s.ci_min)} |`,
    `| 독립 검증 기록→병합 | ${f(s.verify_to_merge_min)} |`, `| 병합→Pages 배포 | ${f(s.merge_to_pages_min)} |`, `| 병합→Worker 자동 실행 종료 | ${f(s.merge_to_worker_run_min)} |`, "",
    `- main 실행 실패율(취소·건너뜀 제외): ${s.main_run_failure_rate ?? "미측정"}`,
    `- Worker 자동 실행 결과(failure에는 수동 승인 대기로 멈춘 실행이 섞임): ${Object.entries(s.worker_conclusions).map(([k, v]) => `${k} ${v}`).join(", ") || "없음"}`,
    `- 하루 main 배포 성공 횟수: ${Object.entries(s.main_deploys_per_day).map(([d, n]) => `${d.slice(5)} ${n}`).join(", ") || "없음"}`,
    `- 가장 느린 구간: 검증→병합 ${s.slowest.verify_to_merge.join(", ") || "미측정"} · 생성→병합 ${s.slowest.open_to_merge.join(", ") || "미측정"} · 병합→Pages ${s.slowest.merge_to_pages.join(", ") || "미측정"}`,
    `- 미측정: ${s.unmeasured.join(" · ")}`, "",
    "PR·커밋 수 자체는 생산성 지표로 쓰지 않는다(D-675).",
  ].join("\n");
}

async function collect(repo, limit) {
  const closed = ghGet(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc`, { maxPages: 2 }).filter((p) => p.merged_at).slice(0, limit);
  const prs = closed.map((p) => ({
    number: p.number, title: p.title, created_at: p.created_at, merged_at: p.merged_at, merge_commit_sha: p.merge_commit_sha, head_sha: p.head.sha,
    checkRuns: ghGet(`repos/${repo}/commits/${p.head.sha}/check-runs?filter=all`).check_runs ?? [],
    comments: ghGet(`repos/${repo}/issues/${p.number}/comments`),
  }));
  const runs = (file) => ghGet(`repos/${repo}/actions/workflows/${file}/runs?branch=main&event=push`, { maxPages: 2 });
  const mainRuns = runs("deploy.yml").filter((r) => r.status === "completed");
  const workerRuns = ghGet(`repos/${repo}/actions/workflows/deploy-online-worker-auto.yml/runs`, { maxPages: 2 }).filter((r) => r.status === "completed");
  return { prs, mainRuns, workerRuns };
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
