#!/usr/bin/env node
/**
 * GROWTH-EXECUTION-1: weekly search-performance comparison from ONE collected Search Console snapshot
 * (schema yachtlab-search-console-v1, `performance.daily` has 28 daily rows). Compares the latest 7 data days
 * with the 7 days before, and lists the 28-day top queries/pages as they are. Pure function, no network, no secrets.
 *
 *   node scripts/seo/weekly-report.mjs <search-console.json>   # prints Markdown to stdout
 *
 * The output contains search-query text, so keep it in the private data repository or a local file. Never print it
 * to a public Actions log. Missing data is written as "미측정", never as zero.
 */
import { readFileSync } from "node:fs";

const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
const pct = (a, b) => (b > 0 ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 1000) / 10}%` : a > 0 ? "신규" : "-");

/** Split sorted daily rows into the latest 7 and the 7 before them. */
export function splitWeeks(daily) {
  const rows = [...(daily ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const cur = rows.slice(-7);
  const prev = rows.slice(-14, -7);
  return { cur, prev };
}

export function weeklyReport(snapshot) {
  const p = snapshot?.performance;
  if (!p) return "# 주간 검색 실적\n\n미측정: 스냅샷에 performance 구간이 없다.\n";
  const { cur, prev } = splitWeeks(p.daily);
  const out = [`# 주간 검색 실적 (${snapshot.site}, 수집 ${snapshot.generatedAt?.slice(0, 10)})`, ""];
  const range = (r) => (r.length ? `${r[0].date}~${r[r.length - 1].date}` : "미측정");
  out.push(`| 구간 | 기간 | 클릭 | 노출 | CTR |`, `|---|---|---|---|---|`);
  for (const [name, r] of [["최근 7일", cur], ["직전 7일", prev]]) {
    const c = sum(r, "clicks"), i = sum(r, "impressions");
    out.push(`| ${name} | ${range(r)} | ${r.length ? c : "미측정"} | ${r.length ? i : "미측정"} | ${i > 0 ? `${Math.round((c / i) * 1000) / 10}%` : "-"} |`);
  }
  if (cur.length && prev.length === 7) {
    out.push("", `증감: 클릭 ${pct(sum(cur, "clicks"), sum(prev, "clicks"))}, 노출 ${pct(sum(cur, "impressions"), sum(prev, "impressions"))}`);
  } else {
    out.push("", "증감: 미측정(직전 7일 데이터가 7일 미만)");
  }
  const t = p.totals;
  out.push("", `28일 합계: 클릭 ${t.clicks}, 노출 ${t.impressions}, 평균 순위 ${t.position ?? "미측정"}`);
  const list = (title, rows, key) => {
    out.push("", `## ${title} (28일 상위)`);
    if (!rows?.length) return out.push("미측정");
    out.push(`| ${key} | 클릭 | 노출 | 순위 |`, "|---|---|---|---|");
    for (const r of rows.slice(0, 10)) out.push(`| ${r[key]} | ${r.clicks} | ${r.impressions} | ${r.position ?? "-"} |`);
  };
  list("검색어", p.queries, "query");
  list("페이지", p.pages, "page");
  list("기기", p.devices, "device");
  const s = snapshot.index?.summary;
  out.push("", "## 색인", s ? `검사 ${s.inspected}건 중 색인 ${s.indexed}, 미색인 ${s.notIndexed}, 검사 실패 ${s.failed}, 대표 URL 불일치 ${s.canonicalMismatch}` : "미측정");
  if (snapshot.errors?.length) out.push("", `수집 오류 구간: ${snapshot.errors.join("; ")}`);
  out.push("", "한계: 질의·페이지 표는 28일 합계라 주 단위로 쪼개지 않는다. 표본이 작아 순위·CTR 해석에 쓰지 않는다.");
  return out.join("\n") + "\n";
}

if (process.argv[1]?.endsWith("weekly-report.mjs") && process.argv[2]) {
  process.stdout.write(weeklyReport(JSON.parse(readFileSync(process.argv[2], "utf8"))));
}
