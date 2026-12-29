#!/usr/bin/env node
/**
 * GitHub Actions minutes by workflow (CI-BUDGET-1, D-1920). Read-only.
 *
 * GitHub rounds every job up to a whole minute, so ten 5-second jobs cost ten minutes. This counts jobs that way: all runs of the
 * window are listed, the jobs of a sample per workflow and event are read, and the sample mean is multiplied by the run count.
 * It is an estimate (a private repository's runners also have 2 cores instead of 4, so the same job takes longer there); the
 * account's own number is on GitHub's billing page. Free GitHub Pages and Dependabot minutes are not told apart.
 *
 * Usage: node scripts/ci/actions-minutes.mjs [--days 7] [--sample 12] [--repo owner/name]
 */
import { ghGetAsync, mapPool } from "./delivery-api.mjs";

export const FREE_MINUTES = 2000;

/** Billed minutes of one run: every job that ran, rounded up. */
export function billed(jobs) {
  return (jobs ?? []).filter((j) => j.conclusion !== "skipped" && j.started_at && j.completed_at)
    .reduce((sum, j) => sum + Math.max(1, Math.ceil((Date.parse(j.completed_at) - Date.parse(j.started_at)) / 60_000)), 0);
}

/** rows: {key, runs, sampled: number[]} → minutes for the window and per 30 days. */
export function estimate(rows, days) {
  const list = rows.map((r) => {
    const mean = r.sampled.length ? r.sampled.reduce((a, b) => a + b, 0) / r.sampled.length : null;
    return { key: r.key, runs: r.runs, sampled: r.sampled.length, mean, minutes: mean === null ? null : mean * r.runs };
  }).sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
  const total = list.reduce((s, r) => s + (r.minutes ?? 0), 0);
  return { list, total, month: (total / days) * 30 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
  const days = Number(opt("days", "7")), sample = Number(opt("sample", "12"));
  const repo = opt("repo", process.env.GITHUB_REPOSITORY ?? "oyueo-mm/YachtLab");
  const groups = new Map();
  const now = Date.now();
  // one query per day: GitHub returns at most 1,000 runs for a filtered list
  const windows = Array.from({ length: days }, (_, i) => [now - (i + 1) * 86400_000, now - i * 86400_000].map((t) => new Date(t).toISOString().slice(0, 19) + "Z"));
  const perDay = await mapPool(windows, 4, async ([from, to]) => {
    const out = [];
    for (let page = 1; page <= 10; page++) {
      const runs = (await ghGetAsync(`repos/${repo}/actions/runs?created=${from}..${to}&per_page=100&page=${page}`)).workflow_runs ?? [];
      out.push(...runs);
      if (runs.length < 100) break;
      if (page === 10) console.error(`${from}: more than 1,000 runs, the rest is not counted`);
    }
    return out;
  });
  for (const run of perDay.flat()) {
    const key = `${run.path.replace(".github/workflows/", "")} ${run.event}`;
    if (!groups.has(key)) groups.set(key, new Map());
    groups.get(key).set(run.id, run);
  }
  const rows = [];
  for (const [key, runs] of groups) {
    const all = [...runs.values()].filter((r) => r.status === "completed");
    const step = Math.max(1, all.length / sample); // evenly spread over the window
    const picked = Array.from({ length: Math.min(sample, all.length) }, (_, i) => all[Math.floor(i * step)]);
    const sampled = await mapPool(picked, 8, async (r) => billed((await ghGetAsync(`repos/${repo}/actions/runs/${r.id}/jobs?per_page=100`)).jobs));
    rows.push({ key, runs: runs.size, sampled });
  }
  const e = estimate(rows, days);
  for (const r of e.list) console.log(`${r.minutes === null ? "    미측정" : String(Math.round(r.minutes)).padStart(8)}  ${String(r.runs).padStart(4)}회  평균 ${r.mean === null ? "-" : r.mean.toFixed(1)}분 (표본 ${r.sampled})  ${r.key}`);
  console.log(`합계 ${Math.round(e.total)}분 / ${days}일, 30일 환산 ${Math.round(e.month)}분 (GitHub Free 비공개 한도 ${FREE_MINUTES}분). 표본 추정이며 청구 화면 값이 아님.`);
}
