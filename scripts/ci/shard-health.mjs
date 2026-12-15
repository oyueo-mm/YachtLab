#!/usr/bin/env node
/**
 * Browser-shard health: keeps the shard time table from going stale again (DEVOPS-7 follow-up, D-1207, OWNER 12-15).
 *
 * `playwright-timings.json` only balances the shards, so a stale table never fails a test; it just makes the slowest
 * shard slow (13.9 vs 9.6 min on 12-12..15, a +2.3 min wall cost nobody noticed for a week). This closes the loop with
 * facts only (GitHub Actions + the repository), no AI, no secret, no paid runner, no new workflow permission:
 *
 *   coverage [--json]   offline. Which spec files have no timing, how old the table is, whether the spec count grew.
 *                       Also printed by `node scripts/harness/start.mjs`, so every new or resumed thread sees it.
 *   check [--json] [--runs 30] [--repo o/n] [--strict]
 *                       reads the last successful full-lane runs of deploy.yml and judges the table: imbalance p50 above
 *                       the 3 min rule (AGENTS §14), coverage, spec growth, table age. Exit 0 unless --strict and a
 *                       refresh is due. The weekly `Delivery report` job runs it and writes the job summary.
 *   compare [--runs 60] [--repo o/n]
 *                       before/after of the last table refresh: runs created after the table reached main (same shard count)
 *                       against the `measured.before` snapshot the refresh recorded, plus predicted vs observed.
 *   refresh [--apply]   the guarded refresh (refresh-timings.mjs): refuses on too few runs, low coverage, an implausible
 *                       total, a plan that does not partition, or a predicted slowest shard that is not better.
 *
 * A refresh is a data PR, and strict `main` makes every PR a queue slot, so it is not scheduled: an agent (or the
 * DEVOPS-7 thread) folds it into the next product PR when `check` says refresh. Nothing here changes what runs.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dist, runFacts } from "./ci-baseline.mjs";
import { readTimings, specFiles } from "./shard-plan.mjs";
import { workflowShards } from "./refresh-timings.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TIMINGS = join(root, "scripts/ci/playwright-timings.json");

export const HEALTH = {
  imbalanceMin: 3,     // AGENTS §14: refresh when the shard imbalance goes above 3 minutes
  minCoverage: 0.9,    // share of spec files with a timing
  specGrowth: 0.1,     // spec files added since the table was measured (share)
  maxAgeDays: 21,      // a table older than this is flagged as a notice, never as the only reason to refresh
  fullShardMin: 5,     // the `inputs`/smoke lanes also run the shard jobs, but for ~1 min: not a full-suite run
  minRuns: 8,          // fewer comparable runs than this: "insufficient data", no verdict
};

const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);

export function readMeasured(path = TIMINGS) {
  try { return JSON.parse(readFileSync(path, "utf8")).measured ?? null; } catch { return null; }
}

/** Offline: table vs the spec files in the checkout. Pure given its inputs. */
export function coverage(files, timings, measured, now = Date.now()) {
  const missing = files.filter((f) => !Number.isFinite(timings[f]));
  const share = files.length ? (files.length - missing.length) / files.length : 1;
  const ageDays = measured?.at ? Math.round(((now - Date.parse(measured.at)) / 86400e3) * 10) / 10 : null;
  const grown = measured?.specFiles ? (files.length - measured.specFiles) / measured.specFiles : null;
  const reasons = [];
  if (share < HEALTH.minCoverage) reasons.push(`coverage ${Math.round(share * 100)}% < ${HEALTH.minCoverage * 100}% (${missing.length} spec files without a timing)`);
  if (grown !== null && grown > HEALTH.specGrowth) reasons.push(`spec files grew ${Math.round(grown * 100)}% since the table was measured (${measured.specFiles} → ${files.length})`);
  const notices = [];
  if (ageDays !== null && ageDays > HEALTH.maxAgeDays) notices.push(`table is ${ageDays} days old`);
  if (!measured) notices.push("no `measured` record (refresh once with refresh-timings.mjs --apply to start the before/after record)");
  return { files: files.length, covered: files.length - missing.length, share: r1(share * 100), missing, ageDays, specGrowthPct: grown === null ? null : r1(grown * 100), refresh: reasons.length > 0, reasons, notices };
}

/** Facts of full-lane successful runs on the current shard count only (runs on another count are not comparable). */
export function comparable(facts, shards) {
  return facts.filter((f) => f.lane === "full" && f.conclusion === "success" && f.shards === shards && f.shardMax >= HEALTH.fullShardMin);
}

/** Pure. Judge the table from run facts: refresh is due when coverage/growth says so or the imbalance p50 is over the rule. */
export function assessHealth({ facts, shards, cov, th = {} }) {
  const t = { ...HEALTH, ...th };
  const full = comparable(facts, shards);
  const imb = dist(full.map((f) => f.shardMax - f.shardMin));
  const span = dist(full.map((f) => f.shardSpan));
  const wall = dist(full.map((f) => f.wall));
  const reasons = [...cov.reasons];
  const enough = full.length >= t.minRuns;
  if (enough && imb.p50 > t.imbalanceMin) reasons.push(`shard imbalance p50 ${imb.p50} min > ${t.imbalanceMin} min (p90 ${imb.p90}, n=${full.length})`);
  return { status: reasons.length ? "refresh" : enough ? "ok" : "insufficient-data", n: full.length, shards, imbalance: imb, shardSpan: span, wall, reasons, notices: cov.notices };
}

/** Pure. After-vs-before for the last refresh. Runs older than the refresh, or on another shard count, do not count. */
export function compareAfter({ facts, measured, since, th = {} }) {
  const t = { ...HEALTH, ...th };
  if (!measured?.before) return { status: "no-record", note: "the table has no `measured.before` snapshot" };
  const after = comparable(facts, measured.shards).filter((f) => f.createdAt > (since && since > measured.at ? since : measured.at));
  if (after.length < t.minRuns) return { status: "insufficient-data", n: after.length, need: t.minRuns };
  const a = { imbalanceP50: dist(after.map((f) => f.shardMax - f.shardMin)).p50, shardMaxP50: dist(after.map((f) => f.shardMax)).p50, shardSpanP50: dist(after.map((f) => f.shardSpan)).p50, wallP50: dist(after.map((f) => f.wall)).p50 };
  const b = measured.before;
  const delta = Object.fromEntries(Object.keys(a).map((k) => [k, r1(a[k] - b[k])]));
  const predictedMaxMin = measured.predictedMaxSec != null ? r1(measured.predictedMaxSec / 60) : null;
  // the prediction is pure test time; setup (checkout, npm ci, browser install) is about 1-2 min on top, so it is a floor
  const verdict = a.imbalanceP50 < b.imbalanceP50 && a.shardMaxP50 <= b.shardMaxP50 ? "improved" : a.shardMaxP50 > b.shardMaxP50 + 0.5 ? "worse" : "unchanged";
  return { status: verdict, since: since && since > measured.at ? since : measured.at, n: after.length, before: b, after: a, delta, predictedMaxMin, note: "before = the runs the refresh was measured from (old table); after = runs created after the refresh on the same shard count" };
}

export function render(h, c, cmp) {
  const L = ["### 브라우저 샤드 시간표 상태", ""];
  L.push(`- 시간표: spec ${c.files}개 중 ${c.covered}개 등록(${c.share}%)${c.ageDays !== null ? `, 측정 ${c.ageDays}일 전` : ""}${c.specGrowthPct !== null ? `, 측정 뒤 spec 수 ${c.specGrowthPct >= 0 ? "+" : ""}${c.specGrowthPct}%` : ""}`);
  if (c.missing.length) L.push(`- 미등록: ${c.missing.slice(0, 8).join(", ")}${c.missing.length > 8 ? ` 외 ${c.missing.length - 8}개` : ""}`);
  if (h) {
    L.push(`- 샤드 ${h.shards}개 전체 실행 ${h.n}건: 불균형 p50 ${h.imbalance.p50 ?? "미측정"} / p90 ${h.imbalance.p90 ?? "미측정"}분, 샤드 구간 p50 ${h.shardSpan.p50 ?? "미측정"}분, wall p50 ${h.wall.p50 ?? "미측정"}분`);
    L.push(`- 판정: **${h.status === "refresh" ? "갱신 필요" : h.status === "ok" ? "정상" : "표본 부족(판정 보류)"}**`);
    for (const r of h.reasons) L.push(`  - ${r}`);
    for (const n of h.notices) L.push(`  - (참고) ${n}`);
    if (h.status === "refresh") L.push("", "조치: `node scripts/ci/shard-health.mjs refresh --apply`(보호 장치 통과 시에만 씀)를 다음 제품 PR에 묶는다. 데이터 전용 PR은 병합 큐를 막으므로 건건이 만들지 않는다(AGENTS §14).");
  } else for (const r of c.reasons) L.push(`  - ${r}`);
  if (cmp) {
    L.push("", "### 마지막 갱신 전후");
    if (cmp.before && cmp.after) {
      L.push("| 지표(p50, 분) | 전 | 후 | 변화 |", "|---|---|---|---|");
      for (const [k, name] of [["imbalanceP50", "샤드 불균형"], ["shardMaxP50", "가장 느린 샤드"], ["shardSpanP50", "샤드 구간"], ["wallP50", "wall"]]) L.push(`| ${name} | ${cmp.before[k]} | ${cmp.after[k]} | ${cmp.delta[k] > 0 ? "+" : ""}${cmp.delta[k]} |`);
      L.push("", `후 = 갱신 뒤 전체 실행 ${cmp.n}건. 판정 ${cmp.status}${cmp.predictedMaxMin != null ? `, 예측 최장 샤드 시험 시간 ${cmp.predictedMaxMin}분(준비 시간 제외)` : ""}. ${cmp.note}`);
    } else L.push(`- ${cmp.status}${cmp.n !== undefined ? ` (갱신 뒤 전체 실행 ${cmp.n}건, 판정에 ${cmp.need}건 필요)` : ""}${cmp.note ? `: ${cmp.note}` : ""}`);
  }
  return L.join("\n");
}

/** When the table reached main: the last commit that touched it (runs before that still used the old table). Falls back to `measured.at`. */
async function tableEffectiveAt(repo, measured) {
  try {
    const { ghGetAsync } = await import("./delivery-api.mjs");
    const c = await ghGetAsync(`repos/${repo}/commits?path=scripts/ci/playwright-timings.json&sha=main&per_page=1`);
    const at = c?.[0]?.commit?.committer?.date;
    if (at) return at.replace(/\.\d+Z$/, "Z");
  } catch { /* fall through */ }
  return measured?.at;
}

/** Last `want` full-lane successful runs of deploy.yml (newest first), with facts. Few API calls: runs are filtered before their jobs are read. */
async function loadFacts(repo, want) {
  const { ghGetAsync, mapPool } = await import("./delivery-api.mjs");
  const picked = [];
  for (let page = 1; page <= 8 && picked.length < want * 2; page += 1) {
    const runs = (await ghGetAsync(`repos/${repo}/actions/workflows/deploy.yml/runs?status=success&per_page=50&page=${page}`)).workflow_runs ?? [];
    if (!runs.length) break;
    picked.push(...runs.filter((r) => ["pull_request", "push", "schedule"].includes(r.event) && r.head_branch !== "automation/context-sync"));
  }
  const facts = await mapPool(picked.slice(0, want * 2), 6, async (run) => runFacts(run, (await ghGetAsync(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100&filter=all`)).jobs ?? []));
  return facts.filter((f) => f.lane === "full").slice(0, want);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd = "check", ...rest] = process.argv.slice(2);
  const arg = (n, d) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : d; };
  const json = rest.includes("--json");
  const repo = arg("--repo", process.env.GITHUB_REPOSITORY || "oyueo-mm/YachtLab");
  const files = specFiles(), measured = readMeasured(), cov = coverage(files, readTimings(), measured);
  if (cmd === "coverage") {
    console.log(json ? JSON.stringify(cov, null, 1) : render(null, cov));
  } else if (cmd === "check") {
    const facts = await loadFacts(repo, Number(arg("--runs", "30")));
    const h = assessHealth({ facts, shards: workflowShards(), cov });
    console.log(json ? JSON.stringify({ health: h, coverage: cov }, null, 1) : render(h, cov));
    if (h.status === "refresh") console.log(`::warning title=CI shard time table::${h.reasons.join("; ")}`);
    if (rest.includes("--strict") && h.status === "refresh") process.exit(1);
  } else if (cmd === "compare") {
    const facts = await loadFacts(repo, Number(arg("--runs", "60")));
    const cmp = compareAfter({ facts, measured, since: await tableEffectiveAt(repo, measured) });
    console.log(json ? JSON.stringify(cmp, null, 1) : render(null, cov, cmp));
  } else if (cmd === "refresh") {
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync("node", [join(root, "scripts/ci/refresh-timings.mjs"), ...rest], { stdio: "inherit" });
    process.exit(r.status ?? 1);
  } else {
    console.error("usage: shard-health.mjs coverage|check|compare|refresh [options]");
    process.exit(2);
  }
}
