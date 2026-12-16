#!/usr/bin/env node
// 첫 번들 크기 측정·예산 검사 (Issue #715 ③). 빌드(dist)를 읽기만 한다.
//   npm run build && node scripts/perf/bundle-size.mjs [--dist dist] [--budget docs/operations/bundle-budget.json] [--json]
// 첫 화면에 정적으로 묶이는 JS(index.html의 진입 스크립트 + 그 정적 import 사슬)만 센다. 동적 import()·지연 화면은 제외.
// 크기는 바이트 수치 그대로(gzip은 node zlib 기본 수준), 네트워크·기기 성능이 아니라 "얼마나 실리는가"의 회귀 지표다.
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 정적 import 대상(상대 경로)만 뽑는다: `from"./x.js"`·`import"./x.js"`. 동적 `import("./x.js")`는 제외. */
export function staticImports(code) {
  const out = new Set();
  // `from "./x.js"` / `import "./x.js"`; a dynamic `import("./x.js")` has a "(" and never matches.
  for (const m of code.matchAll(/(?:\bfrom\s*|(?<![\w$.])import\s*)(["'])(\.{1,2}\/[^"']+?\.js)\1/g)) out.add(m[2]);
  return [...out];
}

/** index.html에서 진입 스크립트(`<script type=module src>`)와 modulepreload 링크를 뽑는다. */
export function htmlEntries(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"[^>]*>/g)) out.push(m[1]);
  for (const m of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+\.js)"[^>]*>/g)) out.push(m[1]);
  return [...new Set(out)];
}

export function measure(distDir, base = "/YachtLab/") {
  const html = readFileSync(join(distDir, "index.html"), "utf8");
  const seen = new Map();
  const visit = (file) => {
    if (seen.has(file) || !existsSync(join(distDir, file))) return;
    const buf = readFileSync(join(distDir, file));
    seen.set(file, { raw: buf.length, gzip: gzipSync(buf).length });
    for (const rel of staticImports(buf.toString("utf8"))) visit(join(dirname(file), rel).replaceAll("\\", "/"));
  };
  for (const src of htmlEntries(html)) visit(src.startsWith(base) ? src.slice(base.length) : src.replace(/^\//, ""));
  const files = Object.fromEntries([...seen].sort((a, b) => b[1].raw - a[1].raw));
  const total = [...seen.values()].reduce((s, f) => ({ raw: s.raw + f.raw, gzip: s.gzip + f.gzip }), { raw: 0, gzip: 0 });
  return { files, total };
}

export function check(result, budget) {
  const problems = [];
  if (result.total.raw > budget.maxRawBytes) problems.push(`첫 번들 JS ${result.total.raw}B > 예산 ${budget.maxRawBytes}B`);
  if (result.total.gzip > budget.maxGzipBytes) problems.push(`첫 번들 JS gzip ${result.total.gzip}B > 예산 ${budget.maxGzipBytes}B`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
  const dist = arg("dist", "dist");
  const budgetPath = arg("budget", "docs/operations/bundle-budget.json");
  const result = measure(dist);
  const budget = existsSync(budgetPath) ? JSON.parse(readFileSync(budgetPath, "utf8")) : null;
  const problems = budget ? check(result, budget) : [];
  if (process.argv.includes("--json")) console.log(JSON.stringify({ ...result, budget, problems }, null, 2));
  else {
    for (const [f, s] of Object.entries(result.files)) console.log(`${String(s.raw).padStart(9)} B  gzip ${String(s.gzip).padStart(8)} B  ${f}`);
    console.log(`합계 raw ${result.total.raw} B · gzip ${result.total.gzip} B${budget ? ` (예산 ${budget.maxRawBytes} / ${budget.maxGzipBytes})` : " (예산 파일 없음)"}`);
    for (const p of problems) console.error("초과: " + p);
  }
  process.exit(problems.length ? 1 : 0);
}
