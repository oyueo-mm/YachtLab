#!/usr/bin/env node
/**
 * Automation metrics (HARNESS-ENGINEERING-1, D-1340, task §9). Facts only: every number comes from a record, a GitHub
 * response or a script run; anything the platform does not record is listed under `unmeasured` instead of guessed.
 * Proxies are labelled `proxy` (what they stand for is written next to them).
 *
 *   node scripts/harness/metrics.mjs [--prs 40] [--no-github] [--md] [--out docs/harness/metrics/<date>.json]
 *
 * Sources: task records (docs/context/tasks), incident log (docs/harness/incidents.jsonl), delivery-metrics.mjs
 * (merged PRs, CI wall time, deploy outcomes), GitHub workflow runs, the harness engine applied to merged PRs.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readTasks, readIncidents } from "./start.mjs";
import { summarize } from "./incident.mjs";
import { classifyPr, loadPolicy } from "./engine.mjs";
import { auditWaits, summarizeAudit } from "./access.mjs";
import { summarizeJudgments } from "./judgment.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const REPO = process.env.GITHUB_REPOSITORY || "oyueo-mm/YachtLab";
const sh = (cmd, args, timeout = 120000) => { try { return execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout, maxBuffer: 64 << 20 }); } catch { return null; } };
const gh = (p) => { const t = sh("gh", ["api", p]); try { return t ? JSON.parse(t) : null; } catch { return null; } };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

export function taskMetrics(tasks, { reconcile = true } = {}) {
  const status = {}; let oq = 0, mi = 0, withRisk = 0;
  const waits = { external_reply: 0, ci: 0, dependency: 0, user_action: 0 };
  for (const t of tasks) {
    status[t.status] = (status[t.status] ?? 0) + 1;
    oq += t.metrics?.owner_questions ?? 0; mi += t.metrics?.manual_interventions ?? 0;
    if (t.delivery?.risk) withRisk++;
    if (t.wait?.kind && t.status !== "done" && t.status !== "abandoned") waits[t.wait.kind] = (waits[t.wait.kind] ?? 0) + 1;
  }
  const rec = reconcile ? sh("node", ["scripts/context/task-state.mjs", "reconcile"]) : null;
  const stale = rec ? rec.split("\n").filter((l) => /모두 병합/.test(l)).length : null;
  return {
    records: tasks.length, status, owner_questions_recorded: oq, manual_interventions_recorded: mi,
    waiting_by_kind: waits, stale_records_all_prs_merged: stale,
    // D-1532 (H-018): of the records that wait on the OWNER, how many were not needed / left nothing else lined up / are stale (proxy: text rules, not a count of platform prompts)
    owner_waits_audit: summarizeAudit(auditWaits(tasks)),
    note: "owner_questions·manual_interventions는 스레드의 자기 보고 값(과소 기록 가능). stale은 PR이 모두 병합됐는데 done이 아닌 기록(main 체크아웃 기준).",
  };
}

/**
 * Problem-solving quality (D-1538, OWNER 12-17 11:24Z). Everything is derived from records: incidents (wrong stops, stale evidence,
 * unneeded OWNER interventions), task outcomes and the `judgments` arrays on task records. These are proxies for "did the agent solve the
 * task without a wrong stop or an unneeded OWNER step"; the platform does not record prompts, per-thread success or OWNER wait time.
 */
export function problemSolvingMetrics(tasks, incidents, { policy = loadPolicy() } = {}) {
  const count = (cats) => incidents.filter((i) => cats.includes(i.category)).length;
  const done = tasks.filter((t) => t.status === "done").length, abandoned = tasks.filter((t) => t.status === "abandoned").length;
  const j = summarizeJudgments(tasks, { policy });
  return {
    kind: "proxy",
    wrong_stops_recorded: count(["wrong_stop"]),
    stale_evidence_recorded: count(["stale_evidence"]),
    unneeded_owner_interventions_recorded: count(["unnecessary_approval", "unnecessary_manual_task"]),
    task_outcomes: { done, abandoned, blocked: tasks.filter((t) => t.status === "blocked").length, of: tasks.length },
    judgments: j,
    note: "사건·작업 기록에 남은 것만 센다(과소 기록 가능). 개선 효과는 같은 도구로 기간 전후를 비교한다. judgments는 불가능 판단 기록을 검사한 결과(sound·needs_review·unreliable·may_stop).",
  };
}

export function githubMetrics(prCount) {
  const out = { available: false };
  const dm = sh("node", ["scripts/ci/delivery-metrics.mjs", "--limit", "30", "--json"], 180000);
  if (!dm) return out;
  let d; try { d = JSON.parse(dm); } catch { return out; }
  out.available = true;
  out.delivery = { merged_prs_sampled: d.merged_prs, open_to_merge_min: d.open_to_merge_min, ci_min: d.ci_min, merge_to_pages_min: d.merge_to_pages_min, merge_to_worker_run_min: d.merge_to_worker_run_min, update_rounds: d.update_rounds, merge_stalls: d.merge_stalls, ci_green_to_merge_min: d.ci_green_to_merge_min, merge_gap_min: d.merge_gap_min, rework: d.rework, ci_waste: d.ci_waste, main_run_failure_rate: d.main_run_failure_rate, worker_conclusions: d.worker_conclusions };
  const tally = (wf, extra = "") => { const r = gh(`repos/${REPO}/actions/workflows/${wf}/runs?per_page=100${extra}`); if (!r) return null; const c = {}; for (const x of r.workflow_runs) c[x.conclusion ?? "none"] = (c[x.conclusion ?? "none"] ?? 0) + 1; return { total_count: r.total_count, sampled: r.workflow_runs.length, conclusions: c }; };
  const manual = tally("deploy-online-worker.yml"), auto = tally("deploy-online-worker-auto.yml"), main = tally("deploy.yml", "&branch=main"), prCi = tally("deploy.yml", "&event=pull_request");
  out.workflows = { worker_manual: manual, worker_auto: auto, ci_main: main, ci_pull_request: prCi };
  if (manual && auto) {
    const ms = manual.conclusions.success ?? 0, as = auto.conclusions.success ?? 0;
    out.proxies = {
      worker_deploy_auto_share_pct: { value: pct(as, as + ms), unit: "%", kind: "proxy", means: "성공한 Worker 배포 중 OWNER 승인 없이 자동으로 나간 비율(최근 100회 표본)" },
      manual_worker_runs_sampled: { value: manual.sampled, unit: "회", kind: "proxy", means: "수동 승인이 필요했던 Worker 배포 실행 수(승인 클릭 수의 상한 추정)" },
      ci_main_success_pct: { value: pct(main?.conclusions.success ?? 0, main?.sampled ?? 0), unit: "%", kind: "measured", means: "main CI 성공률(최근 100회)" },
      ci_pr_success_pct: { value: pct(prCi?.conclusions.success ?? 0, prCi?.sampled ?? 0), unit: "%", kind: "measured", means: `PR 실행 최근 100회 중 success 비율. 나머지: ${JSON.stringify(prCi?.conclusions ?? {})} (cancelled는 새 푸시로 대체된 실행, action_required는 승인 대기라 실패율이 아님)` },
    };
  }
  // D-1347: each failed "Delivery report" run is one detected stall (its stall job fails only on a stall or a bad deploy).
  const dr = tally("delivery-report.yml");
  if (dr) out.proxies = { ...out.proxies, stall_watch_failed_runs: { value: dr.conclusions.failure ?? 0, unit: "회", kind: "proxy", means: `정체·배포 이상 감지로 실패한 Delivery report 실행(최근 ${dr.sampled}회 표본, 같은 정체가 30분마다 다시 잡히면 중복 집계됨)` } };
  const closed = gh(`repos/${REPO}/pulls?state=closed&per_page=100`);
  if (closed) { const merged = closed.filter((p) => p.merged_at); out.proxies = { ...out.proxies, auto_merge_flag_share_pct: { value: pct(merged.filter((p) => p.auto_merge).length, merged.length), unit: "%", kind: "proxy", means: `최근 병합 PR ${merged.length}건 중 GitHub 자동 병합이 켜졌던 비율(병합 전담 스레드의 수동 병합은 제외됨)` } }; }
  // What the engine says about recent merged PRs: how many were protected-path / gated changes.
  const policy = loadPolicy();
  const mergedList = (closed ?? []).filter((p) => p.merged_at).slice(0, prCount);
  let high = 0, medium = 0, low = 0, gated = 0, protectedPrs = 0, readFail = 0;
  for (const p of mergedList) {
    const files = gh(`repos/${REPO}/pulls/${p.number}/files?per_page=100`);
    if (!files) { readFail++; continue; }
    const r = classifyPr(files, policy);
    if (r.risk === "high") high++; else if (r.risk === "medium") medium++; else low++;
    if (r.ownerGates.length) gated++;
    if (r.protectedTouched.length) protectedPrs++;
  }
  // DEVOPS-7 follow-up (D-1207): shard table health from the last full-lane runs (imbalance p50 vs the 3 min rule)
  const shj = sh("node", ["scripts/ci/shard-health.mjs", "check", "--json", "--runs", "20"], 180000);
  if (shj) { try { const j = JSON.parse(shj.replace(/^::warning.*$/gm, "")); out.ci_shards = { status: j.health.status, runs: j.health.n, imbalance_p50_min: j.health.imbalance.p50, shard_span_p50_min: j.health.shardSpan.p50, table_coverage_pct: j.coverage.share, table_age_days: j.coverage.ageDays, reasons: j.health.reasons }; } catch { /* unmeasured */ } }
  out.engine_on_merged_prs = { sampled: mergedList.length - readFail, read_failed: readFail, low, medium, high, with_owner_gates: gated, touching_protected_paths: protectedPrs, note: "새 정책을 과거 병합 PR에 적용한 가정 분류(당시에는 존재하지 않던 규칙)." };
  return out;
}

export function collect({ github = true, prs = 40 } = {}) {
  const tasks = readTasks();
  const incidents = readIncidents();
  const audit = (() => { const f = `${ROOT}.claude/harness-audit.jsonl`; if (!existsSync(f)) return null; const rows = readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); const c = {}; for (const r of rows) c[r.decision] = (c[r.decision] ?? 0) + 1; return { events: rows.length, by_decision: c, scope: "이 컨테이너의 이번 세션만(휴지성 파일, 저장소에 없음)" }; })();
  return {
    schema: "yachtlab-harness-metrics-v1",
    at: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    tasks: taskMetrics(tasks),
    incidents: summarize(incidents),
    problem_solving: problemSolvingMetrics(tasks, incidents),
    hook_audit: audit,
    github: github ? githubMetrics(prs) : { available: false, skipped: true },
    unmeasured: [
      "OWNER 개입 시간(분): 플랫폼이 기록하지 않음. 사건 기록의 owner_minutes는 알 때만 적는다",
      "스레드별 작업 성공률·잘못된 중단 실제 횟수: 사건·판단 기록에 남은 것만 측정(problem_solving). 기록하지 않은 중단은 센 수 없다",
      "플랫폼 권한 확인 프롬프트 횟수: 세션 밖에서 읽을 수 없음(사건 H-002·H-003처럼 발생 시 기록)",
      "불필요했던 승인 횟수: 사건 기록 category=unnecessary_approval 집계 + 작업 기록의 OWNER 대기 점검(owner_waits_audit, 문구 규칙 기반 proxy). 플랫폼 프롬프트 자체의 횟수는 세션 밖에서 읽을 수 없어 미측정",
      "정체 감지→복구 소요 시간: 감시 도구는 감지만 기록(Actions 실행 이력). 복구 시점은 병합 시각(delivery-metrics)으로만 추정",
      "자동 복구 성공률·작업당 재시도 횟수: 스레드 내부 재시도는 GitHub·저장소에 남지 않음(작업 기록에 retries 필드 없음)",
      "반복 오류 발생률: 사건 로그가 쌓인 뒤 계산 가능(현재 표본 3건)",
      "보안 정책 위반 차단 횟수: Hook은 Project 스레드에서 돌지 않으므로 완전한 값 없음. CI 계층은 engine_on_merged_prs·병합 대기 코드로 대체 측정",
    ],
  };
}

export function toMarkdown(m) {
  const L = [`# 하네스 지표 (${m.at})`, "", "## 작업 기록", `- 기록 ${m.tasks.records}건 · 상태 ${JSON.stringify(m.tasks.status)}`, `- 기록된 OWNER 질문 ${m.tasks.owner_questions_recorded} · 수동 개입 ${m.tasks.manual_interventions_recorded}(자기 보고)`, `- 대기 종류 ${JSON.stringify(m.tasks.waiting_by_kind)} · 오래된 기록(PR 모두 병합, 미완료 상태) ${m.tasks.stale_records_all_prs_merged ?? "미측정"}건`, "", "## 사건", `- ${JSON.stringify(m.incidents)}`];
  const ps = m.problem_solving; if (ps) L.splice(L.indexOf("## 사건"), 0, "## 문제 해결 품질(proxy)", `- 잘못된 중단 ${ps.wrong_stops_recorded}건 · 낡은 근거 ${ps.stale_evidence_recorded}건 · 불필요한 OWNER 개입 ${ps.unneeded_owner_interventions_recorded}건(사건 기록 기준) · 작업 결과 완료 ${ps.task_outcomes.done}/중단 ${ps.task_outcomes.abandoned}/막힘 ${ps.task_outcomes.blocked}(기록 ${ps.task_outcomes.of}건, 성공률 아님)`, `- 판단 기록 ${ps.judgments.judgments}건: 건전 ${ps.judgments.sound} · 재검토 필요 ${ps.judgments.needs_review} · 신뢰 불가 ${ps.judgments.unreliable} · 불가능 선언 허용 ${ps.judgments.may_stop}`, "");
  if (m.github.available) {
    const g = m.github; L.push("", "## GitHub", `- 병합 PR 표본 ${g.delivery.merged_prs_sampled}건: 열림→병합 p50 ${g.delivery.open_to_merge_min.p50}분 · CI p50 ${g.delivery.ci_min.p50}분 p90 ${g.delivery.ci_min.p90}분 · 병합→Pages p50 ${g.delivery.merge_to_pages_min.p50}분`, `- CI 낭비: 취소 ${Math.round(g.delivery.ci_waste.cancelled_share * 1000) / 10}% · 실패 ${Math.round(g.delivery.ci_waste.failed_share * 1000) / 10}%(PR 실행 ${g.delivery.ci_waste.runs}회)`);
    if (g.delivery.merge_stalls) L.push(`- 병합 정체 대리 지표(proxy, 정당한 대기 포함): CI 통과→병합 ${g.delivery.merge_stalls.threshold_min}분 초과 ${g.delivery.merge_stalls.green_to_merge_over}/${g.delivery.merge_stalls.of}건 · 병합 간격 60분 초과 ${g.delivery.merge_stalls.merge_gaps_over_60min}회 · CI 통과→병합 p50 ${g.delivery.ci_green_to_merge_min?.p50 ?? "미측정"}분 p90 ${g.delivery.ci_green_to_merge_min?.p90 ?? "미측정"}분 · 최악 ${(g.delivery.merge_stalls.worst_green_to_merge ?? []).join(", ") || "없음"}`);
    for (const [k, v] of Object.entries(g.proxies ?? {})) L.push(`- ${k}: ${v.value}${v.unit} [${v.kind}] ${v.means}`);
    if (g.ci_shards) L.push(`- CI 샤드 시간표(shard-health): ${g.ci_shards.status} · 전체 실행 ${g.ci_shards.runs}건 불균형 p50 ${g.ci_shards.imbalance_p50_min ?? "미측정"}분(기준 3분) · 샤드 구간 p50 ${g.ci_shards.shard_span_p50_min ?? "미측정"}분 · 등록 ${g.ci_shards.table_coverage_pct}%${g.ci_shards.reasons.length ? ` · ${g.ci_shards.reasons.join("; ")}` : ""}`);
    L.push(`- 새 정책을 과거 병합 PR에 적용(가정): ${JSON.stringify(g.engine_on_merged_prs)}`);
  } else L.push("", "## GitHub", "- 조회하지 않음 또는 실패");
  L.push("", "## 미측정", ...m.unmeasured.map((x) => `- ${x}`));
  return L.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2);
  const i = a.indexOf("--prs");
  const m = collect({ github: !a.includes("--no-github"), prs: i >= 0 ? Number(a[i + 1]) : 40 });
  const o = a.indexOf("--out");
  if (o >= 0) writeFileSync(a[o + 1], JSON.stringify(m, null, 2) + "\n");
  console.log(a.includes("--md") ? toMarkdown(m) : JSON.stringify(m, null, 2));
}
