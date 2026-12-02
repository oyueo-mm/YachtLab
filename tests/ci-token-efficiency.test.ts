import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { snapshot, diffSnapshots } from "../scripts/ci/pr-events.mjs";
// @ts-expect-error plain ESM scripts without types
import { extractFailures, summarizeChecks } from "../scripts/ci/ci-digest.mjs";
// @ts-expect-error plain ESM scripts without types
import { summarizeTranscript, mergeSummaries } from "../scripts/context/token-usage.mjs";

/** TOKEN-EFFICIENCY-1 (D-920~D-922): event-only watcher, failure-only CI digest, transcript token report. No network. */
const pr = (n: number, o: Record<string, unknown> = {}) => ({ number: n, head: "abcdef1234", title: `PR ${n}`, blockers: [], waiting: [], autoMerge: false, ...o });

describe("pr-events", () => {
  it("first pass has no events; an unchanged pass has none", () => {
    const a = snapshot([pr(1, { waiting: [{ code: "ci-running" }] })]);
    expect(diffSnapshots(null, a)).toEqual([]);
    expect(diffSnapshots(a, snapshot([pr(1, { waiting: [{ code: "ci-running" }] })]))).toEqual([]);
  });
  it("CI turning red is ACT, CI starting is INFO, a merged PR is INFO", () => {
    const a = snapshot([pr(1, { waiting: [{ code: "ci-running" }] }), pr(2)]);
    const b = snapshot([pr(1, { blockers: [{ code: "ci-failed" }] })]);
    const ev = diffSnapshots(a, b);
    expect(ev.find((e: { pr: string }) => e.pr === "1")).toMatchObject({ level: "ACT" });
    expect(ev.find((e: { pr: string }) => e.pr === "2")).toMatchObject({ level: "INFO" });
  });
  it("a new head with a missing verification record asks for ACT", () => {
    const a = snapshot([pr(3)]);
    const b = snapshot([pr(3, { head: "fffffff999", blockers: [{ code: "verification-missing" }] })]);
    expect(diffSnapshots(a, b)[0].level).toBe("ACT");
  });
});

describe("ci-digest", () => {
  it("keeps only failure lines, strips timestamps and duplicates, caps the count", () => {
    const log = ["2026-12-02T05:00:00.1Z ok  1 passed", "2026-12-02T05:00:01.1Z  ✘ [chromium] a.spec.ts:10 › x", "2026-12-02T05:00:02.1Z  ✘ [chromium] a.spec.ts:10 › x", "    at node_modules/foo.js:1", "Error: expect(received).toBe(expected)"].join("\n");
    const out = extractFailures(log, 5);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe("✘ [chromium] a.spec.ts:10 › x");
  });
  it("one line when green, failing names only when red", () => {
    expect(summarizeChecks([{ id: 1, name: "a", status: "completed", conclusion: "success" }])).toBe("checks 1: ok 1, failed 0, running 0");
    const s = summarizeChecks([{ id: 2, name: "shard-3", status: "completed", conclusion: "failure" }], { 2: ["✘ t"] });
    expect(s).toContain("shard-3 (failure)");
    expect(s).toContain("✘ t");
  });
});

describe("token-usage", () => {
  const line = (req: string, cr: number, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ type: "assistant", requestId: req, sessionId: "s1", timestamp: "2026-12-02T05:00:00Z", message: { id: req, model: "m", usage: { input_tokens: 2, cache_creation_input_tokens: 10, cache_read_input_tokens: cr, output_tokens: 5 }, content: [{ type: "tool_use", id: req + "t", name: "Bash", input: { command: "gh pr list" } }] }, ...extra });
  it("counts each request once even when written per content block", () => {
    const s = summarizeTranscript([line("r1", 100), line("r1", 100), line("r2", 200), "not json"].join("\n"));
    expect(s.calls).toBe(2);
    expect(s.cacheRead).toBe(300);
    expect(s.tools.Bash).toBe(2);
    expect(mergeSummaries([s]).cacheReadShare).toBeGreaterThan(0.9);
  });
  it("flags identical tool calls repeated three or more times (heuristic)", () => {
    const s = summarizeTranscript(["r1", "r2", "r3"].map((r) => line(r, 1)).join("\n"));
    expect(s.repeatedCalls).toBe(3);
  });
});
