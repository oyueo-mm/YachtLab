import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { classifyRisk, changedLines } from "../scripts/ci/pr-risk.mjs";
// @ts-expect-error plain ESM scripts without types
import { evaluate, parseVerification, findVerification, samePrChange, pickInheritable } from "../scripts/ci/merge-readiness.mjs";
// @ts-expect-error plain ESM scripts without types
import { longWaits, canEnable } from "../scripts/ci/merge-watch.mjs";
// @ts-expect-error plain ESM scripts without types
import { planQueue, primaryCause, fileOverlap, isLight, estimateDrainMinutes } from "../scripts/ci/merge-queue.mjs";
// @ts-expect-error plain ESM scripts without types
import { mapPool } from "../scripts/ci/delivery-api.mjs";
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
const feat = [{ filename: "src/replay.ts", patch: "+const a = 1;" }]; // not screen-only (DEVOPS-10): the normal path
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

/** DEVOPS-6 (D-830~D-833): wait causes, one-current-PR merge queue, file overlap, parallel loader, new metrics. No network. */
const R = (number: number, o: Record<string, any> = {}) => ({
  number, title: `pr${number}`, risk: "medium", state: "waiting", blockers: [], waiting: [{ code: "behind" }], manualWorkerRelease: false, since: `2026-12-01T10:0${number % 10}:00Z`, ...o,
});
const w = (...codes: string[]) => codes.map((code) => ({ code }));

describe("merge queue plan", () => {
  it("names who must act: author, verifier, hold, or nobody", () => {
    expect(primaryCause(R(1, { blockers: w("conflict"), waiting: w("verification-stale") })).cause).toBe("fix");
    expect(primaryCause(R(1, { waiting: w("behind", "verification-missing") })).cause).toBe("verify");
    expect(primaryCause(R(1, { blockers: w("draft") })).cause).toBe("hold");
    expect(primaryCause(R(1, { waiting: w("behind") })).cause).toBe("update");
    expect(primaryCause(R(1, { waiting: w("ci-running") })).cause).toBe("ci");
    expect(primaryCause(R(1, { waiting: [], state: "ready" })).cause).toBe("ready");
    expect(primaryCause(R(1, { automation: true })).cause).toBe("hold");
  });
  it("keeps exactly one PR current and does not displace one whose CI is already running", () => {
    const plan = planQueue([R(1), R(2, { waiting: w("ci-running") }), R(3)], { 1: ["src/a.ts"], 2: ["src/b.ts"], 3: ["src/c.ts"] });
    expect(plan.head).toBe(2);
    expect(plan.mode).toBe("heavy-in-flight");
    expect(plan.queue.map((q: any) => [q.number, q.action])).toEqual([[2, "wait-ci"], [1, "hold"], [3, "hold"]]);
  });
  it("sends docs and task records through together before the next code PR, oldest first", () => {
    const docs = { risk: "low" };
    const plan = planQueue([R(5), R(6, docs), R(4, { ...docs, since: "2026-12-01T09:00:00Z" })], { 4: ["docs/a.md"], 5: ["src/a.ts"], 6: ["docs/context/tasks/X.json"] });
    expect(plan.mode).toBe("light-slot");
    expect(plan.queue.map((q: any) => q.number)).toEqual([4, 6, 5]);
    expect(plan.queue[0].action).toBe("update-branch");
  });
  it("updates only the head; the rest are held so a merge does not waste their CI", () => {
    const plan = planQueue([R(1), R(2)], { 1: ["a"], 2: ["b"] });
    expect(plan.queue.filter((q: any) => q.action === "update-branch")).toHaveLength(1);
  });
  it("puts manual Worker release PRs last and never automates them", () => {
    const plan = planQueue([R(1, { manualWorkerRelease: true, since: "2026-12-01T08:00:00Z" }), R(2)], { 1: ["worker/src/economy.ts"], 2: ["src/a.ts"] });
    expect(plan.queue.map((q: any) => q.number)).toEqual([2, 1]);
    const only = planQueue([R(1, { manualWorkerRelease: true })], { 1: ["worker/src/economy.ts"] });
    expect(only.queue[0].action).toBe("manual-worker-gate");
  });
  it("leaves PRs that need a verifier, an author, a person or a generator out of the queue", () => {
    const plan = planQueue(
      [R(1, { waiting: w("behind", "verification-missing") }), R(2, { blockers: w("conflict"), waiting: [] }), R(3, { blockers: w("draft"), waiting: [] }), R(4, { automation: true }), R(5)],
      {},
    );
    expect(plan.queue.map((q: any) => q.number)).toEqual([5]);
    expect(plan.attention.map((a: any) => [a.number, a.cause])).toEqual([[2, "fix"], [3, "hold"], [4, "hold"], [1, "verify"]]);
  });
  it("an up-to-date ready PR gets auto-merge, and an empty queue has no head", () => {
    expect(planQueue([R(1, { state: "ready", waiting: [] })], {}).queue[0].action).toBe("enable-auto-merge");
    expect(planQueue([R(1, { state: "ready", waiting: [], autoMerge: true })], {}).queue[0].action).toBe("wait-auto-merge");
    expect(planQueue([], {}).head).toBeNull();
  });
  it("finds files several PRs change and flags a clash with the current PR", () => {
    const o = fileOverlap({ 1: ["a", "x"], 2: ["a", "y"], 3: ["a", "x"] });
    expect(o.hot).toEqual([{ file: "a", prs: [1, 2, 3] }]);
    expect(o.pairs[0]).toEqual({ a: 1, b: 3, files: ["a", "x"] });
    const plan = planQueue([R(1, { waiting: w("ci-running") }), R(2)], { 1: ["a"], 2: ["a", "b"] });
    expect(plan.queue[1].clashWithHead).toEqual(["a"]);
  });
  it("light means low risk and documentation only", () => {
    expect(isLight({ risk: "low" }, ["docs/a.md", "README.md"])).toBe(true);
    expect(isLight({ risk: "low" }, ["src/a.css"])).toBe(false);
    expect(isLight({ risk: "medium" }, ["docs/a.md"])).toBe(false);
    expect(isLight({ risk: "low" }, [])).toBe(false);
    expect(estimateDrainMinutes([{ light: true }, { light: false }])).toBe(15);
  });
});

describe("parallel loader", () => {
  it("runs at most `limit` at once and keeps the input order", async () => {
    let live = 0, peak = 0;
    const out = await mapPool([1, 2, 3, 4, 5, 6, 7], 3, async (n: number) => {
      live += 1; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 5));
      live -= 1;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(peak).toBe(3);
  });
});

describe("DEVOPS-6 metrics", () => {
  const base = { number: 1, title: "docs: x", created_at: "2026-12-01T10:00:00Z", merged_at: "2026-12-01T11:00:00Z", merge_commit_sha: "m", head_sha: SHA };
  it("measures verification wait, mechanical wait, update rounds, rework and CI waste; unknowns stay null", () => {
    const s = summarize({
      prs: [{
        ...base,
        checkRuns: [ci({ completed_at: "2026-12-01T10:40:00Z" })],
        comments: [{ ...verify(), created_at: "2026-12-01T10:20:00Z" }],
        commits: [{ message: "feat", date: "2026-12-01T10:05:00Z" }, { message: "Merge branch 'main' into x", date: "2026-12-01T10:30:00Z" }, { message: "Merge branch 'main' into x", date: "2026-12-01T10:50:00Z" }, { message: "fix more", date: "2026-12-01T10:55:00Z" }],
      }],
      mainRuns: [], workerRuns: [],
      prRuns: [
        { head_sha: "a", status: "completed", conclusion: "cancelled", run_started_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:05:00Z" },
        { head_sha: "a", status: "completed", conclusion: "success", run_started_at: "2026-12-01T10:05:00Z", updated_at: "2026-12-01T10:17:00Z" },
      ],
    });
    expect(s.created_to_verify_min.p50).toBe(20);
    expect(s.ci_green_to_merge_min.p50).toBe(20);
    expect(s.update_rounds).toMatchObject({ p50: 2, two_or_more: 1 });
    expect(s.rework).toEqual({ prs_with_commits_after_verify: 1, of: 1, estimate: true });
    expect(s.light_share).toBe(1);
    expect(s.ci_waste).toMatchObject({ runs: 2, cancelled_share: 0.5, cancelled_wall_min: 5, reruns_same_head: 1 });
  });
  it("older callers without commits or runs still work", () => {
    const s = summarize({ prs: [{ ...base, checkRuns: [], comments: [] }], mainRuns: [], workerRuns: [] });
    expect(s.update_rounds.n).toBe(0);
    expect(s.ci_waste).toBeNull();
    expect(s.created_to_verify_min.n).toBe(0);
  });
});
