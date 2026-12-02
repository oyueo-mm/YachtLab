#!/usr/bin/env node
/**
 * VISUAL-QA-1: turns Playwright's JSON report of the matrix run into a Markdown summary (GitHub step summary / PR comment text).
 *
 *   node scripts/visual-qa/report.mjs test-results/visual-qa-report.json [more.json …] > summary.md
 *
 * Sections: result counts, failures (new violations / stale known-issue entries), known defects still open (by rule and owner),
 * layout warnings (e.g. tap targets under 44 px), and screenshot differences against the baseline (informational).
 */
import { readFileSync } from "node:fs";

/** Every test of a Playwright JSON report, flattened: { title, status, annotations, error }. */
export function collect(report) {
  const out = [];
  const walk = (suite, path) => {
    const here = suite.title && !/\.spec\.ts$/.test(suite.title) ? [...path, suite.title] : path;
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const last = (t.results ?? []).at(-1);
        out.push({
          title: [...here, spec.title].join(" › "),
          status: t.status ?? last?.status ?? "unknown",
          annotations: [...(t.annotations ?? []), ...(last?.annotations ?? [])],
          error: (last?.error?.message ?? last?.errors?.[0]?.message ?? "").replace(/\u001b\[[0-9;]*m/g, ""),
        });
      }
    }
    for (const s of suite.suites ?? []) walk(s, here);
  };
  for (const s of report.suites ?? []) walk(s, []);
  return out;
}

export function summarize(tests) {
  const by = (type) => tests.flatMap((t) => t.annotations.filter((a) => a.type === type).map((a) => ({ test: t.title, text: a.description ?? "" })));
  const failed = tests.filter((t) => t.status === "unexpected" || t.status === "failed" || t.status === "timedOut");
  const known = by("known-layout-issue");
  const warns = by("layout-warning");
  const diffs = by("visual-diff");
  const lines = [];
  lines.push("## Visual QA matrix");
  lines.push("");
  lines.push(`- Scenarios: **${tests.length}** · failed: **${failed.length}** · passed: ${tests.filter((t) => t.status === "expected").length} · skipped: ${tests.filter((t) => t.status === "skipped").length}`);
  lines.push(`- Known defects still open: **${known.length}** (in ${new Set(known.map((k) => k.test)).size} scenarios) · layout warnings: ${warns.length} · screenshot differences: ${diffs.length}`);
  lines.push("");
  if (failed.length) {
    lines.push("### Failed (new violation or a known-issue entry that no longer fires)", "");
    for (const t of failed) lines.push(`- **${t.title}**`, "  ```", ...t.error.split("\n").slice(0, 14).map((l) => "  " + l), "  ```");
    lines.push("");
  }
  if (known.length) {
    const groups = new Map();
    for (const k of known) groups.set(k.text, (groups.get(k.text) ?? 0) + 1);
    lines.push("### Known defects (tests/ui/layout/known-issues.json — may only shrink)", "", "| rule (owner) | scenarios |", "|---|---|");
    for (const [text, n] of [...groups].sort()) lines.push(`| ${text} | ${n} |`);
    lines.push("");
  }
  if (warns.length) {
    const groups = new Map();
    for (const w of warns) { const key = w.text.replace(/^\[\w+\]\s*/, "").replace(/"[^"]*"/, '"…"').replace(/\d+×\d+ px/, "N×N px"); groups.set(key, (groups.get(key) ?? 0) + 1); }
    lines.push("<details><summary>Layout warnings (reported, never failing)</summary>", "", ...[...groups].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `- ${n}× ${k}`), "", "</details>", "");
  }
  if (diffs.length) lines.push("<details><summary>Screenshot differences (informational; metrics decide pass/fail)</summary>", "", ...diffs.slice(0, 40).map((d) => `- ${d.text}`), "", "</details>", "");
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2).filter((f) => !f.startsWith("--"));
  const tests = files.flatMap((f) => { try { return collect(JSON.parse(readFileSync(f, "utf8"))); } catch { return []; } });
  console.log(summarize(tests));
}
