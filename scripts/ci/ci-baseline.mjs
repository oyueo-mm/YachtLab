#!/usr/bin/env node
/**
 * CI cost baseline from GitHub Actions facts (DEVOPS-7, Phase 1). Read-only, no AI: it reads the runs of deploy.yml in a
 * time window with each run's jobs, and prints the numbers the optimisation is judged by. Anything GitHub does not
 * record is printed as 미측정, never guessed.
 *
 *   node scripts/ci/ci-baseline.mjs [--days 5] [--from ISO] [--to ISO] [--repo owner/name] [--json] [--out file.json]
 *
 * Definitions (minutes):
 *   wall        run start → `ci-result` finished (what a PR waits for)
 *   runner      sum of job durations in the run (what the free-plan concurrency limit is spent on)
 *   queue       longest wait between a job being created and starting (runner shortage)
 *   shard span  first browser shard start → last browser shard end; imbalance = slowest − fastest shard
 *   lane        docs (no build) · full (unit + 6 shards) · short (build + smoke only: main reuse or draft fast lane)
 * Cancelled and failed runs are kept in the totals so waste can be seen; wall is only taken from runs whose
 * `ci-result` ran.
 */
import { ghGet as ghGetOnce, ghGetAsync as ghGetAsyncOnce, mapPool } from "./delivery-api.mjs";

/** Same, without blocking the event loop so several runs load at once. */
async function ghGetAsync(path, opts) {
  for (let attempt = 1; ; attempt += 1) {
    try { return await ghGetAsyncOnce(path, opts); } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

/** GitHub answers 502/503 under load; a read is retried a few times before the whole baseline fails. */
function ghGet(path, opts) {
  for (let attempt = 1; ; attempt += 1) {
    try { return ghGetOnce(path, opts); } catch (error) {
      if (attempt >= 4) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500 * attempt);
    }
  }
}

const min = (a, b) => (Date.parse(b) - Date.parse(a)) / 60000;

export function quantile(values, q) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}
const r1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
export const dist = (values) => ({ n: values.filter(Number.isFinite).length, p50: r1(quantile(values, 0.5)), p90: r1(quantile(values, 0.9)), p95: r1(quantile(values, 0.95)) });

const ran = (j) => j && j.started_at && j.completed_at && j.conclusion && j.conclusion !== "skipped";
const dur = (j) => (ran(j) ? min(j.started_at, j.completed_at) : 0);

/** One run + its jobs → the figures the summary aggregates. */
export function runFacts(run, jobs) {
  const by = (n) => jobs.filter((j) => j.name === n);
  const shards = jobs.filter((j) => /^browser/.test(j.name) && ran(j));
  const unit = by("unit")[0], build = by("build")[0], ci = by("ci-result")[0], scope = by("scope")[0];
  const lane = !ran(build) ? "docs" : ran(unit) && shards.length >= 6 ? "full" : "short";
  const sd = shards.map(dur);
  const created = jobs.filter((j) => j.created_at && j.started_at && j.conclusion !== "skipped").map((j) => min(j.created_at, j.started_at));
  return {
    id: run.id, event: run.event, branch: run.head_branch, sha: run.head_sha, conclusion: run.conclusion,
    attempt: run.run_attempt ?? 1, createdAt: run.created_at, lane,
    wall: ran(ci) ? min(run.run_started_at ?? run.created_at, ci.completed_at) : NaN,
    runner: jobs.reduce((s, j) => s + dur(j), 0),
    queue: created.length ? Math.max(0, ...created) : NaN,
    shardSpan: shards.length ? (Math.max(...shards.map((j) => Date.parse(j.completed_at))) - Math.min(...shards.map((j) => Date.parse(j.started_at)))) / 60000 : NaN,
    shards: shards.length,
    shardMax: sd.length ? Math.max(...sd) : NaN, shardMin: sd.length ? Math.min(...sd) : NaN,
    unit: ran(unit) ? dur(unit) : NaN, build: ran(build) ? dur(build) : NaN,
    scope: ran(scope) ? dur(scope) : NaN,
  };
}

export function summarize(facts) {
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const out = { runs: facts.length, byEvent: {}, lanes: {}, waste: {}, perBranch: {}, perDay: {} };
  const pr = facts.filter((f) => f.event === "pull_request" && f.branch !== "automation/context-sync");
  for (const ev of ["pull_request", "push", "schedule", "workflow_dispatch"]) {
    const g = facts.filter((f) => f.event === ev);
    out.byEvent[ev] = { runs: g.length, cancelled: g.filter((f) => f.conclusion === "cancelled").length, failed: g.filter((f) => f.conclusion === "failure").length, runnerMin: r1(sum(g.map((f) => f.runner))) };
  }
  for (const lane of ["docs", "full", "short"]) {
    const ok = facts.filter((f) => f.lane === lane && f.conclusion === "success");
    if (!ok.length) continue;
    out.lanes[lane] = { n: ok.length, wall: dist(ok.map((f) => f.wall)), runner: dist(ok.map((f) => f.runner)), queue: dist(ok.map((f) => f.queue)),
      shardSpan: dist(ok.map((f) => f.shardSpan)), imbalance: dist(ok.map((f) => f.shardMax - f.shardMin)), unit: dist(ok.map((f) => f.unit)), build: dist(ok.map((f) => f.build)) };
  }
  const total = sum(facts.map((f) => f.runner));
  const prTotal = sum(pr.map((f) => f.runner));
  out.waste = {
    runnerMinTotal: r1(total), prRunnerMin: r1(prTotal),
    cancelledShare: r1((sum(pr.filter((f) => f.conclusion === "cancelled").map((f) => f.runner)) / (prTotal || 1)) * 100),
    failedShare: r1((sum(pr.filter((f) => f.conclusion === "failure").map((f) => f.runner)) / (prTotal || 1)) * 100),
    rerunAttempts: facts.filter((f) => f.attempt > 1).length,
  };
  const branches = {};
  for (const f of pr.filter((f) => f.lane === "full" || f.conclusion === "cancelled")) (branches[f.branch] ??= []).push(f);
  const fullBranches = Object.values(branches).filter((a) => a.some((f) => f.lane === "full"));
  out.perBranch = {
    branches: fullBranches.length,
    runs: dist(fullBranches.map((a) => a.length)),
    fullSuccesses: dist(fullBranches.map((a) => a.filter((f) => f.lane === "full" && f.conclusion === "success").length)),
    cancelled: dist(fullBranches.map((a) => a.filter((f) => f.conclusion === "cancelled").length)),
    runnerMin: dist(fullBranches.map((a) => sum(a.map((f) => f.runner)))),
  };
  const days = {};
  for (const f of pr.filter((f) => f.lane === "full")) (days[f.createdAt.slice(0, 10)] ??= []).push(f);
  out.perDay = Object.fromEntries(Object.entries(days).sort().map(([d, a]) => [d, { runs: a.length, runnerMin: r1(sum(a.map((f) => f.runner))), queueP90: r1(quantile(a.map((f) => f.queue), 0.9)), wallP50: r1(quantile(a.filter((f) => f.conclusion === "success").map((f) => f.wall), 0.5)) }]));
  return out;
}

export function render(s) {
  const d = (x) => (x.n ? `${x.p50} / ${x.p90} / ${x.p95} (n=${x.n})` : "미측정");
  const lines = [`### CI 기준선 (deploy.yml 실행 ${s.runs}건)`, "", "| 경로 | 성공 n | wall 분 p50/p90/p95 | Runner 분 | 최장 샤드 구간 | 샤드 불균형 | 대기열 최대 |", "|---|---|---|---|---|---|---|"];
  for (const [lane, v] of Object.entries(s.lanes)) lines.push(`| ${lane} | ${v.n} | ${d(v.wall)} | ${d(v.runner)} | ${d(v.shardSpan)} | ${d(v.imbalance)} | ${d(v.queue)} |`);
  lines.push("", `- PR Runner 분 ${s.waste.prRunnerMin} 중 취소 ${s.waste.cancelledShare}%, 실패 ${s.waste.failedShare}%. 같은 실행 재시도 ${s.waste.rerunAttempts}건`);
  lines.push(`- 전체 경로를 탄 브랜치 ${s.perBranch.branches}개: 실행 ${d(s.perBranch.runs)}, 성공한 전체 실행 ${d(s.perBranch.fullSuccesses)}, 취소 ${d(s.perBranch.cancelled)}, Runner 분 ${d(s.perBranch.runnerMin)}`);
  lines.push("", "| 날짜 | PR 전체 실행 | Runner 분 | 대기열 p90 | wall p50 |", "|---|---|---|---|---|");
  for (const [day, v] of Object.entries(s.perDay)) lines.push(`| ${day} | ${v.runs} | ${v.runnerMin} | ${v.queueP90} | ${v.wallP50} |`);
  return lines.join("\n");
}

async function load(repo, days) {
  const runs = [];
  for (let d = 0; d < days; d += 1) {
    const from = new Date(Date.now() - (d + 1) * 86400000).toISOString().slice(0, 19) + "Z";
    const to = new Date(Date.now() - d * 86400000).toISOString().slice(0, 19) + "Z";
    for (let page = 1; page <= 10; page += 1) {
      const r = ghGet(`repos/${repo}/actions/workflows/deploy.yml/runs?created=${from}..${to}&per_page=100&page=${page}`).workflow_runs ?? [];
      runs.push(...r);
      if (r.length < 100) break;
    }
  }
  const done = runs.filter((r) => r.conclusion && r.conclusion !== "action_required");
  return mapPool(done, 8, async (run) => runFacts(run, (await ghGetAsync(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100&filter=all`)).jobs ?? []));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
  // DEVOPS-8: --from/--to cut the loaded runs by creation time, so the same tool measures before and after a change
  const [from, to] = [arg("--from", ""), arg("--to", "")];
  const facts = (await load(arg("--repo", "oyueo-mm/YachtLab"), Number(arg("--days", "5")))).filter((f) => (!from || f.createdAt >= from) && (!to || f.createdAt < to));
  const s = summarize(facts);
  const { writeFileSync } = await import("node:fs");
  if (arg("--out")) writeFileSync(arg("--out"), JSON.stringify(s, null, 1));
  console.log(process.argv.includes("--json") ? JSON.stringify(s, null, 1) : render(s));
}
