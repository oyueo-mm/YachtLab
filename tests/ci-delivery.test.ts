import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { classifyRisk, changedLines } from "../scripts/ci/pr-risk.mjs";
// @ts-expect-error plain ESM scripts without types
import { evaluate, parseVerification, findVerification, samePrChange, pickInheritable } from "../scripts/ci/merge-readiness.mjs";
// @ts-expect-error plain ESM scripts without types
import { longWaits, canEnable } from "../scripts/ci/merge-watch.mjs";
// @ts-expect-error plain ESM scripts without types
import { summarize, quantile } from "../scripts/ci/delivery-metrics.mjs";
// @ts-expect-error plain ESM scripts without types
import { validate, resumeChecklist } from "../scripts/context/task-state.mjs";

/** DEVOPS-5 (D-670~D-675): risk class, merge eligibility, long waits, metrics, delivery record. No network. */
const patch = (...lines: string[]) => lines.join("\n");
const SHA = "a".repeat(40);

describe("pr-risk", () => {
  it("docs, styles and tests are low", () => {
    expect(classifyRisk([{ filename: "docs/x.md" }, { filename: "src/play/a.css", patch: "+.a{color:red}" }, { filename: "tests/a.test.ts", patch: "+x" }]).risk).toBe("low");
  });
  it("comment-only code change is low; a behaviour change is medium", () => {
    expect(classifyRisk([{ filename: "src/play/SoloGame.tsx", patch: patch("@@", "+// note", "-  ", "+/* c */") }]).risk).toBe("low");
    expect(classifyRisk([{ filename: "src/play/SoloGame.tsx", patch: patch("@@", "+const a = 1;") }]).risk).toBe("medium");
  });
  it("a missing patch or unknown path is never low", () => {
    expect(classifyRisk([{ filename: "src/play/SoloGame.tsx" }]).risk).not.toBe("low");
    expect(classifyRisk([]).risk).toBe("high");
  });
  it("trust boundary, economy and payout-like server lines are high", () => {
    expect(classifyRisk([{ filename: ".github/workflows/x.yml", patch: "+a" }]).risk).toBe("high");
    expect(classifyRisk([{ filename: "docs/operations/policy-approvals.json", patch: "+a" }]).risk).toBe("high");
    expect(classifyRisk([{ filename: "worker/src/live/rewards.ts", patch: "+a" }]).risk).toBe("high");
    expect(classifyRisk([{ filename: "worker/src/other.ts", patch: "+await grant(user, 5);" }]).risk).toBe("high");
    expect(classifyRisk([{ filename: "package.json", patch: "+a" }]).risk).toBe("high");
  });
  it("changedLines skips file headers", () => {
    expect(changedLines(patch("--- a", "+++ b", "+x", " y", "-z"))).toEqual(["x", "z"]);
  });
});

const pr = (o = {}) => ({ number: 1, state: "open", draft: false, merged: false, mergeable: true, mergeable_state: "clean", head: { sha: SHA }, labels: [], ...o });
const ci = (o = {}) => ({ name: "ci-result", status: "completed", conclusion: "success", started_at: "2026-11-30T10:00:00Z", completed_at: "2026-11-30T10:12:00Z", ...o });
const verify = (o = "") => ({ author_association: "OWNER", created_at: "2026-11-30T10:20:00Z", body: `ok\nYACHTLAB-VERIFY sha=${SHA} risk=medium result=pass blockers=0 scope=ui${o}` });
const feat = [{ filename: "src/play/SoloGame.tsx", patch: "+const a = 1;" }];
const run = (o: Record<string, unknown> = {}) => evaluate({ pr: pr(), files: feat, checkRuns: [ci()], comments: [verify()], readyForReviewAt: null, ...o });

describe("merge-readiness", () => {
  it("parses only well-formed records", () => {
    expect(parseVerification(verify().body)).toMatchObject({ sha: SHA, risk: "medium", blockers: 0 });
    expect(parseVerification("YACHTLAB-VERIFY sha=abc risk=medium result=pass blockers=0")).toBeNull();
    expect(parseVerification("nothing")).toBeNull();
  });
  it("ready when CI is green on the head and a matching record exists", () => {
    const r = run();
    expect(r.state).toBe("ready");
    expect(r.since).toBe("2026-11-30T10:20:00Z");
  });
  it("ignores records from untrusted authors and records for another commit", () => {
    expect(run({ comments: [{ ...verify(), author_association: "NONE" }] }).waiting.map((w: any) => w.code)).toContain("verification-missing");
    const old = { ...verify(), body: verify().body.replace(SHA, "b".repeat(40)) };
    expect(findVerification([old], SHA)).toEqual({ current: null, stale: 1 });
    expect(run({ comments: [old] }).waiting.map((w: any) => w.code)).toContain("verification-stale");
  });
  it("a weaker verification class, failed result or open blockers do not pass", () => {
    const high = [{ filename: "worker/src/live/rewards.ts", patch: "+a" }];
    expect(run({ files: high }).waiting.map((w: any) => w.code)).toContain("verification-weaker");
    expect(run({ comments: [verify().body.includes("x") ? verify() : { ...verify(), body: verify().body.replace("result=pass", "result=fail") }] }).state).toBe("blocked");
    expect(run({ comments: [{ ...verify(), body: verify().body.replace("blockers=0", "blockers=2") }] }).blockers[0].code).toBe("open-blockers");
  });
  it("a file list shorter than the PR's own count is treated as high", () => {
    const r = run({ pr: pr({ changed_files: 450 }), files: [{ filename: "docs/a.md" }], comments: [] });
    expect(r.risk).toBe("high");
    expect(r.waiting.map((w: any) => w.code)).toContain("verification-missing");
  });
  it("inherits a record only when the PR's own change is identical (main merged in)", () => {
    const then = [{ filename: "src/a.ts", status: "modified", patch: "@@ -1,2 +1,3 @@\n x\n+const a = 1;" }];
    const moved = [{ filename: "src/a.ts", status: "modified", patch: "@@ -40,2 +41,3 @@\n x\n+const a = 1;" }];
    const changed = [{ filename: "src/a.ts", status: "modified", patch: "@@ -1,2 +1,3 @@\n x\n+const a = 2;" }];
    expect(samePrChange(then, moved)).toBe(true);
    expect(samePrChange(then, changed)).toBe(false);
    expect(samePrChange(then, [...moved, { filename: "src/b.ts", patch: "+x" }])).toBe(false);
    expect(samePrChange(then, moved, { complete: false })).toBe(false);
    expect(samePrChange([{ filename: "a" }], [{ filename: "a" }])).toBe(false);
    expect(samePrChange([], [])).toBe(false);
    const rec = { sha: "b".repeat(40), risk: "medium", result: "pass", blockers: 0, scope: "ui", at: "2026-11-30T10:20:00Z" };
    expect(run({ comments: [], inherited: rec }).state).toBe("ready");
    expect(run({ comments: [], inherited: null }).waiting.map((w: any) => w.code)).toContain("verification-missing");
  });
  it("a later fail record wins over an older pass when inheriting", () => {
    const at = (t: string, sha: string, result: string, blockers = 0) => ({ author_association: "OWNER", created_at: t, body: `YACHTLAB-VERIFY sha=${sha} risk=medium result=${result} blockers=${blockers}` });
    const A = "b".repeat(40), B = "c".repeat(40);
    expect(pickInheritable([at("2026-11-30T10:00:00Z", A, "pass")], SHA)?.sha).toBe(A);
    expect(pickInheritable([at("2026-11-30T10:00:00Z", A, "pass"), at("2026-11-30T11:00:00Z", A, "fail")], SHA)).toBeNull();
    expect(pickInheritable([at("2026-11-30T10:00:00Z", A, "pass"), at("2026-11-30T11:00:00Z", B, "fail")], SHA)).toBeNull();
    expect(pickInheritable([at("2026-11-30T10:00:00Z", A, "pass", 1)], SHA)).toBeNull();
    expect(pickInheritable([at("2026-11-30T10:00:00Z", SHA, "pass")], SHA)).toBeNull();
  });
  it("placement-only docs may differ in order, blank lines and updated_at; code may not", () => {
    const dec1 = [{ filename: "docs/context/DECISIONS.md", status: "modified", patch: "@@ -1 +1,4 @@\n+## D-1. a\n+\n+**상태: 적용**\n" }];
    const dec2 = [{ filename: "docs/context/DECISIONS.md", status: "modified", patch: "@@ -9 +9,4 @@\n+**상태: 적용**\n+## D-1. a\n+\n+\n" }];
    expect(samePrChange(dec1, dec2)).toBe(true);
    const dec3 = [{ filename: "docs/context/DECISIONS.md", status: "modified", patch: "+## D-1. b\n+**상태: 적용**" }];
    expect(samePrChange(dec1, dec3)).toBe(false);
    const task = (t: string, extra = "") => [{ filename: "docs/context/tasks/X-1.json", status: "modified", patch: `-  "updated_at": "${t}"\n+  "updated_at": "${t}9"\n${extra}` }];
    expect(samePrChange(task("2026-11-30T10:00:00Z"), task("2026-12-01T10:00:00Z"))).toBe(true);
    expect(samePrChange(task("a", '+  "status": "done"'), task("b"))).toBe(false);
    const code1 = [{ filename: "scripts/ci/x.mjs", status: "modified", patch: "+a\n+b" }];
    const code2 = [{ filename: "scripts/ci/x.mjs", status: "modified", patch: "+b\n+a" }];
    expect(samePrChange(code1, code2)).toBe(false); // order matters in code
  });
  it("a rename counts as a change of the PR's own work", () => {
    const a = [{ filename: "src/b.ts", status: "renamed", previous_filename: "src/a.ts", patch: "+x" }];
    const b = [{ filename: "src/b.ts", status: "renamed", previous_filename: "src/c.ts", patch: "+x" }];
    expect(samePrChange(a, a)).toBe(true);
    expect(samePrChange(a, b)).toBe(false);
  });
  it("low risk needs CI only", () => {
    const r = run({ files: [{ filename: "docs/a.md" }], comments: [] });
    expect(r.state).toBe("ready");
  });
  it("draft, hold label, conflict and failed CI block; behind and running CI wait", () => {
    expect(run({ pr: pr({ draft: true }) }).blockers.map((b: any) => b.code)).toContain("draft");
    expect(run({ pr: pr({ labels: [{ name: "hold" }] }) }).blockers.map((b: any) => b.code)).toContain("hold-label");
    expect(run({ pr: pr({ mergeable: false, mergeable_state: "dirty" }) }).blockers.map((b: any) => b.code)).toContain("conflict");
    expect(run({ checkRuns: [ci({ conclusion: "failure" })] }).state).toBe("blocked");
    const waiting = run({ pr: pr({ mergeable_state: "behind" }), checkRuns: [ci({ status: "in_progress", conclusion: null })] });
    expect(waiting.state).toBe("waiting");
    expect(canEnable(waiting)).toBe(true);
    expect(canEnable(run({ comments: [] }))).toBe(false);
  });
  it("a green ci-result that started before the last Ready is the stale fast lane", () => {
    const r = run({ readyForReviewAt: "2026-11-30T10:05:00Z" });
    expect(r.waiting.map((w: any) => w.code)).toContain("ci-stale-quick");
  });
  it("flags guarded worker files for a manual release", () => {
    const r = run({ files: [{ filename: "worker/src/economy.ts", patch: "+a" }], comments: [{ ...verify(), body: verify().body.replace("risk=medium", "risk=high") }] });
    expect(r.manualWorkerRelease).toBe(true);
    expect(run().manualWorkerRelease).toBe(false);
  });
  it("flags manual Worker release inputs without blocking the merge", () => {
    const r = run({ files: [{ filename: "docs/operations/policy-approvals.json", patch: "+a" }], comments: [{ ...verify(), body: verify().body.replace("risk=medium", "risk=high") }] });
    expect(r.manualWorkerRelease).toBe(true);
    expect(r.state).toBe("ready");
  });
});

describe("long waits, metrics, delivery record", () => {
  it("reports PRs mergeable longer than the threshold with their codes", () => {
    const now = Date.parse("2026-11-30T11:00:00Z");
    const waiting = { ...run({ pr: pr({ mergeable_state: "behind" }) }), autoMerge: false };
    expect(longWaits([waiting], now, 30)).toEqual([{ number: 1, minutes: 40, state: "waiting", reasons: ["behind"], autoMerge: false }]);
    expect(longWaits([waiting], now, 60)).toEqual([]);
  });
  it("quantile and summarize leave unmeasured values null", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([], 0.5)).toBeNull();
    const s = summarize({
      prs: [{ number: 1, title: "t", created_at: "2026-11-30T10:00:00Z", merged_at: "2026-11-30T11:00:00Z", merge_commit_sha: "m", head_sha: SHA, checkRuns: [{ name: "scope", started_at: "2026-11-30T10:00:00Z" }, ci({ completed_at: "2026-11-30T10:10:00Z" })], comments: [verify()] }],
      mainRuns: [{ head_sha: "m", conclusion: "success", updated_at: "2026-11-30T11:03:00Z", created_at: "2026-11-30T11:00:00Z" }],
      workerRuns: [],
    });
    expect(s.open_to_merge_min.p50).toBe(60);
    expect(s.verify_to_merge_min.p50).toBe(40);
    expect(s.merge_to_pages_min.p50).toBe(3);
    expect(s.merge_to_worker_run_min.n).toBe(0);
  });
  const rec = (delivery: unknown) => ({ schema: "yachtlab-task-v1", id: "X-1", goal: "g", cycle: "c", track: "t", status: "in_progress", thread: "th", branch: null, prs: [], head: null, last_success_step: "s", tests: [], depends_on: [], remaining: ["r"], decisions: [], approvals: [], next_steps: ["n"], metrics: { owner_questions: 0, manual_interventions: 0 }, updated_at: "2026-11-30T10:00:00Z", delivery });
  const ok = () => ({ priority: "P1", risk: "medium", verification: { scope: "s", status: "pending" }, merge: { state: "waiting", blocked_by: "verification-missing" }, deploy: { path: "pages", state: "pending", live_check: "not_run" } });
  it("validates the optional delivery record", () => {
    expect(validate(rec(ok()), "X-1.json")).toEqual([]);
    expect(validate(rec(undefined), "X-1.json")).toEqual([]);
    const bad = (mut: (d: any) => void) => { const d = ok(); mut(d); return validate(rec(d), "X-1.json").join("\n"); };
    expect(bad((d) => { d.merge.blocked_by = ""; })).toMatch(/blocked_by/);
    expect(bad((d) => { d.verification = { scope: "s", status: "passed" }; })).toMatch(/sha/);
    expect(bad((d) => { d.verification = { scope: "s", status: "not_needed" }; })).toMatch(/not_needed/);
    expect(bad((d) => { d.deploy.live_check = "pass"; })).toMatch(/before the deploy/);
    expect(bad((d) => { d.integration = { bundled: true }; })).toMatch(/reason/);
    expect(bad((d) => { d.deploy = { path: "pages", state: "blocked" }; })).toMatch(/blocked_by/);
  });
  it("resume lists what is missing", () => {
    expect(resumeChecklist(rec(ok()) as never).missing).toEqual(["모델·Effort(DEVOPS-4)"]);
    expect(resumeChecklist(rec(undefined) as never).missing).toContain("병합 조건·상태");
  });
});
