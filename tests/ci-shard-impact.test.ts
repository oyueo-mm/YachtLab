import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain ESM script without types
import { assertPartition, GFX_SPECS, parseListLog, PERF_SPECS, plan, readTimings, selected, specFiles } from "../scripts/ci/shard-plan.mjs";
// @ts-expect-error plain ESM script without types
import { impact, SMOKE } from "../scripts/ci/impact.mjs";
// @ts-expect-error plain ESM script without types
import { findReuse } from "../scripts/ci/reuse-check.mjs";

describe("duration-balanced shards (D-580)", () => {
  it("assigns every spec file exactly once for 1..10 shards, with or without timings", () => {
    const files = specFiles();
    expect(files.length).toBeGreaterThan(50);
    for (const timings of [readTimings(), {}]) {
      for (let n = 1; n <= 10; n++) {
        const bins = plan(files, timings, n);
        expect(bins).toHaveLength(n);
        expect(() => assertPartition(files, bins)).not.toThrow();
        expect(bins.flatMap((b: { files: string[] }) => b.files).sort()).toEqual([...files].sort());
      }
    }
  });
  it("runs a new spec without a timing (median cost) instead of dropping it", () => {
    const files = ["a.spec.ts", "b.spec.ts", "new.spec.ts"];
    const bins = plan(files, { "a.spec.ts": 100, "b.spec.ts": 10 }, 2);
    expect(bins.flatMap((b: { files: string[] }) => b.files)).toContain("new.spec.ts");
  });
  it("rejects a plan that drops, duplicates or invents a file", () => {
    const files = ["a.spec.ts", "b.spec.ts"];
    expect(() => assertPartition(files, [{ files: ["a.spec.ts"] }, { files: [] }])).toThrow(/missing=b/);
    expect(() => assertPartition(files, [{ files: ["a.spec.ts", "b.spec.ts"] }, { files: ["b.spec.ts"] }])).toThrow(/duplicated=b/);
    expect(() => assertPartition(files, [{ files: ["a.spec.ts", "b.spec.ts", "c.spec.ts"] }])).toThrow(/unknown=c/);
    expect(() => plan(files, {}, 0)).toThrow();
  });
  it("balances the measured suite: the heaviest 4-shard bin is within 5% of the lightest", () => {
    const bins = plan(specFiles(), readTimings(), 4);
    const totals = bins.map((b: { total: number }) => b.total);
    expect(Math.max(...totals) / Math.min(...totals)).toBeLessThan(1.05);
  });
  it("restricts to an ONLY list and refuses a path that is not a spec file", () => {
    const all = ["a.spec.ts", "b.spec.ts"];
    expect(selected(all, "")).toEqual(all);
    expect(selected(all, undefined)).toEqual(all);
    expect(selected(all, " tests/ui/b.spec.ts  b.spec.ts ")).toEqual(["b.spec.ts"]);
    expect(() => selected(all, "tests/ui/c.spec.ts")).toThrow(/not spec files: c.spec.ts/);
  });
  it("reads per-file seconds from list-reporter logs", () => {
    const log = [
      "2026-11-30T04:00:00Z   ✓   1 [desktop] › tests/ui/app.spec.ts:10:1 › 이름 (1.5s)",
      "2026-11-30T04:00:00Z   ✓   2 [mobile] › tests/ui/app.spec.ts:20:1 › 다른 이름 (500ms)",
      "2026-11-30T04:00:00Z   ✘   3 [mobile] › tests/ui/b.spec.ts:20:1 › 실패 (1.2m)",
    ].join("\n");
    expect(parseListLog(log)).toEqual({ "app.spec.ts": 2, "b.spec.ts": 72 });
  });
});

describe("draft fast-lane impact (D-581·D-582)", () => {
  const all = (paths: string[]) => impact(paths).all;
  it("falls back to the whole browser suite for unknown, shared, empty or level-4 changes", () => {
    expect(impact([]).all).toBe(true);
    expect(all(["src/App.tsx"])).toBe(true);
    expect(all(["src/main.tsx"])).toBe(true);
    expect(all(["src/some-new-module.ts"])).toBe(true);
    expect(all(["src/mobile-play.css"])).toBe(true);
    expect(all(["src/engine.ts"])).toBe(true);
    expect(all(["package-lock.json"])).toBe(true);
    expect(all([".github/workflows/deploy.yml"])).toBe(true);
    expect(all(["scripts/ci/shard-plan.mjs"])).toBe(true);
    expect(all(["worker/src/oidc.ts"])).toBe(true);
    expect(all(["worker/src/admin/api.ts"])).toBe(true);
    expect(all(["worker/src/economy.ts"])).toBe(true);
    expect(all(["src/economy/catalog.ts"])).toBe(true);
    expect(all(["src/admin/AdminApp.tsx"])).toBe(true);
    expect(all(["docs/operations/policy-approvals.json"])).toBe(true);
    expect(all(["src/review/ReviewPage.tsx", "src/App.tsx"])).toBe(true);
  });
  it("assigns the highest level of any changed path", () => {
    expect(impact(["docs/a.md"]).level).toBe(0);
    expect(impact(["src/review/quality.ts"]).level).toBe(2);
    expect(impact(["src/dice3d/stage.ts"]).level).toBe(3);
    expect(impact(["worker/src/hub.ts", "src/review/quality.ts"]).level).toBe(3);
    expect(impact(["worker/src/grants.ts", "docs/a.md"]).level).toBe(4);
  });
  it("selects the domain's specs plus the smoke set for a mapped change", () => {
    const r = impact(["src/review/quality.ts"]);
    expect(r.all).toBe(false);
    expect([...r.quick]).toEqual(expect.arrayContaining(["review.spec.ts", "review-bug2.spec.ts", "replay.spec.ts", ...SMOKE]));
    expect(r.quick.has("daily.spec.ts")).toBe(false);
    const d = impact(["src/daily/share.ts"]);
    expect(d.quick.has("daily.spec.ts")).toBe(true);
  });
  it("runs a changed spec and every spec that imports a changed helper", () => {
    expect(impact(["tests/ui/daily.spec.ts"]).quick.has("daily.spec.ts")).toBe(true);
    const h = impact(["tests/ui/helpers.ts"]);
    expect(h.all).toBe(false);
    expect(h.quick.size).toBeGreaterThan(10);
  });
  it("needs no browser run for documentation only", () => {
    const r = impact(["docs/context/STATUS.md", "README.md"]);
    expect(r.level).toBe(0);
    expect(r.all).toBe(false);
    expect(r.quick.size).toBe(0);
  });
});

describe("deploy.yml fast-lane steps (the real step text, executed)", () => {
  const text = readFileSync(join(process.cwd(), ".github/workflows/deploy.yml"), "utf8");
  const stepScript = (marker: string) => {
    const after = text.slice(text.indexOf(marker));
    const start = after.indexOf("run: |\n") + 8;
    const end = [after.indexOf("\n      - ", start), after.indexOf("\n\n  ", start)].filter((i) => i > 0);
    return after.slice(start, end.length ? Math.min(...end) : undefined).split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
  };
  const dir = mkdtempSync(join(tmpdir(), "yl-lane-"));
  const run = (script: string, env: Record<string, string>) => {
    const out = join(dir, "out");
    writeFileSync(out, "");
    const r = spawnSync("bash", ["-e", "-c", script], { cwd: process.cwd(), env: { ...process.env, GITHUB_OUTPUT: out, ...env }, encoding: "utf8" });
    return { status: r.status, out: readFileSync(out, "utf8") };
  };
  const lane = (draft: string, mode: string, changed: string[], reuse = "") => {
    writeFileSync("/tmp/changed-paths", changed.join("\0"));
    return run(stepScript("- id: lane"), { DRAFT: draft, MODE: mode, REUSE: reuse }).out.replace(/^tree=[0-9a-f]{40}\n/, "");
  };
  it("only a draft PR with a mapped change gets the quick lane", () => {
    expect(lane("true", "full", ["src/daily/share.ts"])).toMatch(/^lane=quick\nspecs=.*tests\/ui\/daily\.spec\.ts/);
    expect(lane("false", "full", ["src/daily/share.ts"])).toBe("lane=full\nspecs=\n");
    expect(lane("", "full", ["src/daily/share.ts"])).toBe("lane=full\nspecs=\n");
    expect(lane("true", "full", ["src/App.tsx"])).toBe("lane=full\nspecs=\n");
    expect(lane("true", "full", ["worker/src/grants.ts"])).toBe("lane=full\nspecs=\n");
    expect(lane("true", "seo", ["public/faq/index.html"])).toBe("lane=full\nspecs=\n");
  });
  it("main reuse lane only when the reuse check said true for a full-mode run", () => {
    expect(lane("", "full", ["src/App.tsx"], "true")).toBe(`lane=reuse\nspecs=${SMOKE.map((f: string) => `tests/ui/${f}`).join(" ")}\n`);
    expect(lane("", "full", ["src/App.tsx"], "false")).toBe("lane=full\nspecs=\n");
    expect(lane("", "docs", ["docs/a.md"], "true")).toBe("lane=full\nspecs=\n");
  });
  const ciResult = (env: Record<string, string>, draft?: boolean) => {
    const pr = join(dir, "pr.json");
    writeFileSync(pr, draft === undefined ? "not json" : JSON.stringify({ draft }));
    return run(stepScript("  ci-result:"), { SCOPE: "success", UNIT: "success", BUILD: "success", BROWSER: "success", MODE: "full", LANE: "full", PR_URL: `file://${pr}`, GH_TOKEN: "x", ...env }).status;
  };
  it("ci-result: full lane needs build and browser; a quick result counts only while the PR is still a draft", () => {
    expect(ciResult({})).toBe(0);
    expect(ciResult({ BROWSER: "skipped" })).toBe(1);
    expect(ciResult({ BUILD: "failure" })).toBe(1);
    expect(ciResult({ SCOPE: "failure" })).toBe(1);
    expect(ciResult({ MODE: "docs", BUILD: "skipped", BROWSER: "skipped" })).toBe(0);
    expect(ciResult({ LANE: "quick" }, true)).toBe(0);
    expect(ciResult({ LANE: "quick" }, false)).toBe(1);
    expect(ciResult({ LANE: "quick" })).toBe(1);
    expect(ciResult({ LANE: "" }, true)).toBe(1);
    expect(ciResult({ LANE: "quick", BROWSER: "failure" }, true)).toBe(1);
    expect(ciResult({ LANE: "reuse" })).toBe(0);
    expect(ciResult({ LANE: "reuse", UNIT: "skipped" })).toBe(0);
    expect(ciResult({ UNIT: "skipped" })).toBe(1);
    expect(ciResult({ UNIT: "failure" })).toBe(1);
    expect(ciResult({ LANE: "reuse", UNIT: "failure" })).toBe(1);
    expect(ciResult({ LANE: "quick", UNIT: "skipped" }, true)).toBe(1);
    expect(ciResult({ MODE: "seo", UNIT: "skipped" })).toBe(0);
    expect(ciResult({ LANE: "reuse", BROWSER: "failure" })).toBe(1);
    expect(ciResult({ LANE: "reuse", BUILD: "skipped" })).toBe(1);
  });
  it("frame-time specs run last and alone in their shard, and every spec still runs exactly once", () => {
    const all = specFiles();
    const perfNames = new Set(PERF_SPECS);
    expect(PERF_SPECS.every((f: string) => all.includes(f))).toBe(true);
    const seen: string[] = [];
    for (let i = 1; i <= 8; i++) {
      const bins = plan(all, readTimings(), 8)[i - 1].files as string[];
      seen.push(...bins);
      expect(bins.filter((f) => perfNames.has(f)).length).toBeLessThanOrEqual(PERF_SPECS.length);
    }
    expect(seen.sort()).toEqual([...all].sort());
  });
  it("WebGL2 specs are real spec files and cost double in the plan (they run alone)", () => {
    const all = specFiles();
    const t = { "a.spec.ts": 100, "next-board-prod.spec.ts": 100 };
    const bins = plan(["a.spec.ts", "next-board-prod.spec.ts"], t, 2);
    expect(bins.map((b: { total: number }) => b.total).sort((x: number, y: number) => x - y)).toEqual([100, 200]);
  });
  it("browser shard step: runs exactly its planned files, fails closed when the planner fails", () => {
    const bin = mkdtempSync(join(tmpdir(), "yl-bin-"));
    const calls = join(bin, "calls");
    for (const tool of ["npm", "npx", "curl"]) {
      writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> ${calls}\n`, { mode: 0o755 });
    }
    const shard = (env: Record<string, string>) => {
      writeFileSync(calls, "");
      const r = run(stepScript("- name: Browser checks"), { PATH: `${bin}:${process.env.PATH}`, MODE: "full", SHARDS: "8", ONLY: "", LANE: "full", ...env });
      return { status: r.status, pw: readFileSync(calls, "utf8").split("\n").filter((l) => l.startsWith("npx playwright")) };
    };
    const seen: string[] = [];
    for (let i = 1; i <= 8; i++) {
      const r = shard({ SHARD: String(i) });
      expect(r.status).toBe(0);
      expect(r.pw.length).toBeGreaterThanOrEqual(1);
      expect(r.pw.length).toBeLessThanOrEqual(3);
      // WebGL2 specs (DEVOPS-8) and frame-time specs run after the parallel phase, alone, each into its own output directory
      for (const line of r.pw.filter((l) => /--workers=1/.test(l))) expect(line).toMatch(/--workers=1 --output=test-results-(gfx|perf)$/);
      for (const line of r.pw.filter((l) => /--output=test-results-perf/.test(l))) expect(line).toMatch(/--project=desktop/);
      for (const line of r.pw.filter((l) => /--workers=2/.test(l))) for (const f of [...GFX_SPECS, ...PERF_SPECS]) expect(line).not.toContain(f);
      for (const line of r.pw) seen.push(...line.split(" ").filter((a) => a.startsWith("tests/ui/")));
    }
    expect(seen.sort()).toEqual(specFiles().map((f: string) => `tests/ui/${f}`).sort());
    expect(shard({ SHARD: "9" }).status).not.toBe(0); // planner error ⇒ step fails, never "nothing to run"
    expect(shard({ SHARD: "1", ONLY: "tests/ui/nope.spec.ts", LANE: "quick" }).status).not.toBe(0);
    const quick = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => shard({ SHARD: String(i), ONLY: "tests/ui/daily.spec.ts", LANE: "quick" }));
    expect(quick.every((r) => r.status === 0)).toBe(true);
    expect(quick.flatMap((r) => r.pw)).toEqual([expect.stringContaining("tests/ui/daily.spec.ts --workers=2")]);
  });
});

describe("main result reuse check (D-583)", () => {
  const repo = "o/r";
  const head = "a".repeat(40), base = "b".repeat(40), pr = "c".repeat(40), tree = "d".repeat(40);
  const goodRun = { id: 7, head_sha: pr, event: "pull_request", conclusion: "success", path: ".github/workflows/deploy.yml", head_repository: { full_name: repo }, repository: { full_name: repo } };
  const art = (over = {}) => ({ name: `ci-full-tree-${tree}`, expired: false, workflow_run: { id: 7 }, ...over });
  const api = (runs: unknown[], arts: unknown[]) => async (path: string) => (path.includes("/artifacts") ? { artifacts: arts } : { workflow_runs: runs });
  const check = (runs: unknown[], arts: unknown[], parents = [base, pr]) => findReuse({ head, tree, parents, repo, get: api(runs, arts) });
  it("reuses only a successful same-repo full-lane PR run of deploy.yml that recorded exactly this tree", async () => {
    expect((await check([goodRun], [art()])).reuse).toBe(true);
    expect((await check([goodRun], [])).reuse).toBe(false);
    expect((await check([goodRun], [art({ name: `ci-full-tree-${"e".repeat(40)}` })])).reuse).toBe(false);
    expect((await check([goodRun], [art({ expired: true })])).reuse).toBe(false);
    expect((await check([goodRun], [art({ workflow_run: { id: 8 } })])).reuse).toBe(false);
    expect((await check([{ ...goodRun, conclusion: "failure" }], [art()])).reuse).toBe(false);
    expect((await check([{ ...goodRun, event: "push" }], [art()])).reuse).toBe(false);
    expect((await check([{ ...goodRun, head_repository: { full_name: "fork/r" } }], [art()])).reuse).toBe(false);
    expect((await check([{ ...goodRun, path: ".github/workflows/other.yml" }], [art()])).reuse).toBe(false);
    expect((await check([{ ...goodRun, head_sha: base }], [art()])).reuse).toBe(false);
  });
  it("never reuses for a non-merge commit or bad input, and API errors propagate to the caller (which prints false)", async () => {
    expect((await check([goodRun], [art()], [base])).reuse).toBe(false);
    expect((await findReuse({ head: "x", tree, parents: [base, pr], repo, get: api([goodRun], [art()]) })).reuse).toBe(false);
    await expect(findReuse({ head, tree, parents: [base, pr], repo, get: async () => { throw new Error("503"); } })).rejects.toThrow();
  });
});
