import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { assessRefresh, balance, mergeRuns, parseRunLogs, workflowShards } from "../scripts/ci/refresh-timings.mjs";
// @ts-expect-error plain ESM script without types
import { shardWall, GFX_SPECS } from "../scripts/ci/shard-plan.mjs";
// @ts-expect-error plain ESM script without types
import { dist, quantile, runFacts, summarize } from "../scripts/ci/ci-baseline.mjs";

const line = (mark: string, file: string, ms: number) => `2026-12-07T10:00:00.0000000Z   ${mark}  1 [desktop] › tests/ui/${file}:1:1 › title (${ms}ms)`;

describe("shard time table refresh (DEVOPS-7)", () => {
  it("sums a file's tests per run and ignores a run in which one of its tests failed", () => {
    const a = parseRunLogs([[line("✓", "a.spec.ts", 2000), line("✓", "a.spec.ts", 3000), line("✓", "b.spec.ts", 1000)].join("\n")]);
    const b = parseRunLogs([[line("✓", "a.spec.ts", 4000), line("✘", "b.spec.ts", 45000)].join("\n")]);
    const c = parseRunLogs([[line("✓", "a.spec.ts", 6000), line("✓", "b.spec.ts", 3000)].join("\n")]);
    expect(a.seconds).toEqual({ "a.spec.ts": 5, "b.spec.ts": 1 });
    expect([...b.failed]).toEqual(["b.spec.ts"]);
    const merged = mergeRuns([a, b, c], ["a.spec.ts", "b.spec.ts", "never.spec.ts"]);
    expect(merged["a.spec.ts"]).toBe(5); // median of 5, 4, 6
    expect(merged["b.spec.ts"]).toBe(3); // run b's 45 s timeout is dropped: median of 1, 3 → 3 (upper median)
    expect(merged["never.spec.ts"]).toBeUndefined();
  });
  it("scores a plan made with an old table against what the files really cost", () => {
    const files = ["big.spec.ts", "s1.spec.ts", "s2.spec.ts", "s3.spec.ts"];
    const real = { "big.spec.ts": 100, "s1.spec.ts": 30, "s2.spec.ts": 30, "s3.spec.ts": 30 };
    const stale = { "big.spec.ts": 1, "s1.spec.ts": 30, "s2.spec.ts": 30, "s3.spec.ts": 30 };
    const good = balance(files, real, real, 2);
    const bad = balance(files, stale, real, 2);
    expect(good.spread).toBeLessThan(bad.spread + 1);
    expect(good.totals.reduce((s: number, x: number) => s + x, 0)).toBe(190);
    expect(bad.totals.reduce((s: number, x: number) => s + x, 0)).toBe(190);
  });
  it("estimates a shard's wall time as parallel/2 plus the specs that run alone, with the workflow's real shard count", () => {
    const gfx = GFX_SPECS[0] as string;
    const files = [gfx, "a.spec.ts", "b.spec.ts"];
    const real = { [gfx]: 60, "a.spec.ts": 40, "b.spec.ts": 40 };
    const wall = shardWall(files, real, real, 2);
    // gfx counts double in the plan, so it gets a shard to itself: 60 alone; a+b share the other: (40+40)/2
    expect([...wall].sort((x: number, y: number) => x - y)).toEqual([40, 60]);
    expect(workflowShards("env:\n  SHARDS: 8\n")).toBe(8);
    expect(workflowShards()).toBeGreaterThanOrEqual(6);
  });
});

// @ts-expect-error plain ESM script without types
import { assessHealth, compareAfter, coverage } from "../scripts/ci/shard-health.mjs";

describe("shard time table safety and health (DEVOPS-7 follow-up, D-1207)", () => {
  const files = Array.from({ length: 10 }, (_, i) => `f${i}.spec.ts`);
  const t = (n: number) => Object.fromEntries(files.slice(0, n).map((f, i) => [f, 100 + i * 10]));
  it("refuses a refresh on too few runs, low coverage or an implausible total, and accepts a good one", () => {
    const old = t(10);
    const good = Object.fromEntries(files.map((f, i) => [f, i === 0 ? 400 : 100 + i * 10]));
    expect(assessRefresh({ files, old, merged: good, shards: 3, runs: 5 }).ok).toBe(true);
    expect(assessRefresh({ files, old, merged: good, shards: 3, runs: 2 }).reasons.join()).toContain("runs");
    expect(assessRefresh({ files, old: {}, merged: t(5), shards: 3, runs: 5 }).reasons.join()).toContain("coverage");
    const huge = Object.fromEntries(files.map((f) => [f, 1000]));
    expect(assessRefresh({ files, old, merged: huge, shards: 3, runs: 5 }).reasons.join()).toContain("outside");
  });
  it("calls a refresh that changes nothing a noop instead of a data PR", () => {
    const old = t(10);
    const r = assessRefresh({ files, old, merged: old, shards: 3, runs: 5 });
    expect(r.ok).toBe(true);
    expect(r.noop).toBe(true);
  });
  it("flags a table that misses spec files, grew stale or whose shards are unbalanced", () => {
    const c = coverage(files, t(5), { at: "2026-11-01T00:00:00Z", specFiles: 8 }, Date.parse("2026-12-15T00:00:00Z"));
    expect(c.refresh).toBe(true);
    expect(c.missing).toHaveLength(5);
    expect(c.notices.join()).toContain("days old");
    const ok = coverage(files, t(10), { at: "2026-12-14T00:00:00Z", specFiles: 10 }, Date.parse("2026-12-15T00:00:00Z"));
    expect(ok.refresh).toBe(false);
    const fact = (imb: number, o = {}) => ({ lane: "full", conclusion: "success", shards: 8, shardMax: 10 + imb, shardMin: 10, shardSpan: 11, wall: 15, createdAt: "2026-12-16T00:00:00Z", ...o });
    const run = (imb: number, n: number) => Array.from({ length: n }, () => fact(imb));
    expect(assessHealth({ facts: run(5, 10), shards: 8, cov: ok }).status).toBe("refresh");
    expect(assessHealth({ facts: run(1, 10), shards: 8, cov: ok }).status).toBe("ok");
    expect(assessHealth({ facts: run(5, 3), shards: 8, cov: ok }).status).toBe("insufficient-data");
    expect(assessHealth({ facts: [...run(5, 10)].map((f) => ({ ...f, shards: 6 })), shards: 8, cov: ok }).n).toBe(0);
    // an inputs/smoke-lane run (shards of about a minute) is not a full-suite run and must not dilute the numbers
    expect(assessHealth({ facts: [...run(5, 10), ...Array.from({ length: 10 }, () => fact(0.2, { shardMax: 1.2 }))], shards: 8, cov: ok }).imbalance.p50).toBe(5);
  });
  it("compares only runs after the refresh on the same shard count against the recorded before-snapshot", () => {
    const measured = { at: "2026-12-15T12:00:00Z", shards: 8, predictedMaxSec: 669, before: { imbalanceP50: 4.8, shardMaxP50: 14.7, shardSpanP50: 16.9, wallP50: 16.3 } };
    const fact = (at: string, imb: number, max: number) => ({ lane: "full", conclusion: "success", shards: 8, shardMax: max, shardMin: max - imb, shardSpan: max + 0.2, wall: max + 2, createdAt: at });
    const after = Array.from({ length: 9 }, () => fact("2026-12-16T00:00:00Z", 1.5, 12.5));
    const old = Array.from({ length: 9 }, () => fact("2026-12-14T00:00:00Z", 5, 15));
    const r = compareAfter({ facts: [...after, ...old], measured });
    expect(r.n).toBe(9);
    expect(r.status).toBe("improved");
    expect(r.delta.imbalanceP50).toBeCloseTo(-3.3, 1);
    expect(compareAfter({ facts: old, measured }).status).toBe("insufficient-data");
    expect(compareAfter({ facts: after, measured: { ...measured, before: undefined } }).status).toBe("no-record");
    expect(compareAfter({ facts: after, measured, since: "2026-12-16T12:00:00Z" }).status).toBe("insufficient-data");
  });
  it("the browser matrix lists exactly shards 1..SHARDS, so no shard (and none of its spec files) is silently left out", async () => {
    const { readFileSync } = await import("node:fs");
    const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
    const n = workflowShards(yml);
    const m = /shard:\s*\[([^\]]+)\]/.exec(yml);
    expect(m).not.toBeNull();
    expect((m as RegExpExecArray)[1].split(",").map((x) => Number(x.trim()))).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  });
  it("is wired: the weekly report runs shard-health and the start brief prints the table state", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(".github/workflows/delivery-report.yml", "utf8")).toContain("scripts/ci/shard-health.mjs check");
    expect(readFileSync("scripts/harness/start.mjs", "utf8")).toContain("shard-health");
    expect(readFileSync("scripts/harness/metrics.mjs", "utf8")).toContain("shard-health.mjs");
  });
});

const T = (m: number) => new Date(Date.UTC(2026, 11, 7, 10, m, 0)).toISOString();
const job = (name: string, start: number, end: number, conclusion = "success") => ({ name, conclusion, created_at: T(start), started_at: T(start), completed_at: T(end) });

describe("CI baseline (DEVOPS-7)", () => {
  it("classifies lanes and measures wall, runner minutes and shard imbalance", () => {
    const shards = [1, 2, 3, 4, 5, 6].map((i) => job(`browser (${i})`, 2, 10 + i));
    const full = runFacts({ id: 1, event: "pull_request", head_branch: "b", conclusion: "success", run_started_at: T(0), created_at: T(0) },
      [job("scope", 0, 1), job("unit", 1, 4), job("build", 1, 2), ...shards, job("ci-result", 17, 18), job("deploy", 18, 18, "skipped")]);
    expect(full.lane).toBe("full");
    expect(full.wall).toBe(18);
    expect(full.shardMax - full.shardMin).toBe(5);
    expect(full.runner).toBe(1 + 3 + 1 + (11 + 12 + 13 + 14 + 15 + 16 - 12) + 1);
    const docs = runFacts({ id: 2, event: "push", head_branch: "main", conclusion: "success", run_started_at: T(0), created_at: T(0) }, [job("scope", 0, 1), job("ci-result", 1, 2)]);
    expect(docs.lane).toBe("docs");
    const s = summarize([full, docs, { ...full, id: 3, conclusion: "cancelled", wall: NaN }]);
    expect(s.lanes.full.wall.p50).toBe(18);
    expect(s.waste.cancelledShare).toBeGreaterThan(0);
    expect(dist([])).toEqual({ n: 0, p50: null, p90: null, p95: null });
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
  });
});

// @ts-expect-error plain ESM script without types
import { browserIndependent, findInputsPass, inputsHash, MAX_AGE_HOURS } from "../scripts/ci/inputs-reuse.mjs";

describe("browser-inputs reuse (DEVOPS-7, D-1200)", () => {
  const tree = (extra: string[] = []) => ["100644 blob aaa\tsrc/App.tsx", "100644 blob bbb\tpackage-lock.json", "100644 blob ccc\t.github/workflows/deploy.yml", ...extra].join("\n");
  it("treats only docs, root markdown and top-level Vitest files as browser independent", () => {
    for (const p of ["docs/context/STATUS.md", "docs/context/tasks/X.json", "README.md", "CONTEXT.md", "tests/ci-delivery.test.ts"]) expect(browserIndependent(p), p).toBe(true);
    for (const p of ["src/legal/content/privacy.md", "public/robots.txt", "worker/README.md", "training/results/v7/confirm/REPORT.md", "benchmarks/v04/REPORT.md", "training/dp/NOTES.md", "tests/ui/solo.spec.ts", "tests/ui/helpers.ts", "tests/helpers/x.ts", "scripts/ci/impact.mjs", ".github/workflows/deploy.yml",
      "package-lock.json", "training/research-archive/x.json", "docs/operations/policy-approvals.json", "site/site.config.json"]) expect(browserIndependent(p), p).toBe(false);
  });
  it("keeps the hash when only independent files change and changes it for anything else", () => {
    const base = inputsHash(tree());
    expect(inputsHash(tree(["100644 blob ddd\tdocs/context/tasks/X.json", "100644 blob eee\ttests/foo.test.ts"]))).toBe(base);
    expect(inputsHash(tree().replace("aaa", "zzz"))).not.toBe(base);
    expect(inputsHash(tree().replace("ccc", "zzz"))).not.toBe(base); // the workflow itself
    expect(inputsHash(tree(["100644 blob ddd\ttests/ui/new.spec.ts"]))).not.toBe(base);
    expect(inputsHash([...tree().split("\n")].reverse().join("\n"))).toBe(base); // order does not matter
  });
  const hash = "a".repeat(64);
  const art = (over = {}) => ({ name: `ci-browser-pass-${hash}`, expired: false, created_at: new Date().toISOString(), workflow_run: { id: 7 }, ...over });
  const run = (over = {}) => ({ id: 7, status: "completed", conclusion: "success", path: ".github/workflows/deploy.yml", event: "pull_request", head_repository: { full_name: "o/r" }, repository: { full_name: "o/r" }, ...over });
  const finder = (artifacts: unknown[], r: unknown) => findInputsPass({ hash, repo: "o/r", get: async (path: string) => (path.includes("/artifacts") ? { artifacts } : r) });
  it("accepts a fresh pass from a successful deploy.yml run of this repository", async () => {
    expect((await finder([art()], run())).inputs).toBe(true);
  });
  it("rejects expired, stale, foreign, failed or differently-triggered passes and malformed input", async () => {
    expect((await finder([art({ expired: true })], run())).inputs).toBe(false);
    expect((await finder([art({ created_at: new Date(Date.now() - (MAX_AGE_HOURS + 1) * 3600_000).toISOString() })], run())).inputs).toBe(false);
    expect((await finder([art({ name: "ci-browser-pass-other" })], run())).inputs).toBe(false);
    expect((await finder([art()], run({ conclusion: "failure" }))).inputs).toBe(false);
    expect((await finder([art()], run({ path: ".github/workflows/other.yml" }))).inputs).toBe(false);
    expect((await finder([art()], run({ event: "workflow_dispatch" }))).inputs).toBe(false);
    expect((await finder([art()], run({ head_repository: { full_name: "fork/r" } }))).inputs).toBe(false);
    expect((await finder([], run())).inputs).toBe(false);
    expect((await findInputsPass({ hash: "short", repo: "o/r", get: async () => ({}) })).inputs).toBe(false);
  });
});

import { readFileSync } from "node:fs";
describe("deploy.yml wiring of the inputs lane (D-1200)", () => {
  const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
  it("looks the pass up only on PR and main runs, never on nightly or manual runs", () => {
    expect(yml).toMatch(/LOOKUP: \$\{\{ github\.event_name == 'pull_request' \|\| github\.event_name == 'push' \}\}/);
    expect(yml).toMatch(/--hash-only/);
  });
  it("keeps Vitest on in the inputs lane (only the main-reuse lane skips it)", () => {
    expect(yml).toMatch(/unit:\n    needs: scope\n    if: needs\.scope\.outputs\.mode == 'full' && needs\.scope\.outputs\.lane != 'reuse'/);
  });
  it("records browser-pass evidence only from the full lane, so reuse never extends itself", () => {
    expect(yml).toMatch(/name: Record the passed browser inputs\n        if: success\(\) && needs\.scope\.outputs\.lane == 'full' && needs\.scope\.outputs\.mode == 'full'/);
  });
  it("prefers main-tree reuse, then inputs reuse, then the draft fast lane", () => {
    const i = (re: RegExp) => yml.search(re);
    expect(i(/lane=reuse; specs=/)).toBeGreaterThan(0);
    expect(i(/lane=reuse; specs=/)).toBeLessThan(i(/lane=inputs; specs=/));
    expect(i(/lane=inputs; specs=/)).toBeLessThan(i(/lane=quick; specs="\$q"/));
  });
  it("accepts the inputs lane in ci-result without the draft-state check", () => {
    expect(yml).toMatch(/\[ "\$LANE" = "inputs" \] && exit 0/);
  });
});
