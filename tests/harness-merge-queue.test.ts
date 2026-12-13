import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { planQueue, primaryCause, isOwnerGated, renderPlan } from "../scripts/ci/merge-queue.mjs";
// @ts-expect-error plain ESM scripts without types
import { evaluate } from "../scripts/ci/merge-readiness.mjs";

/** HARNESS-ENGINEERING-1 follow-up (D-1346): OWNER approvals are bound to one head, so the queue must not invalidate them. */
const OWNER = "owner-approval-missing";
const w = (...codes: string[]) => codes.map((code) => ({ code }));
const R = (number: number, o: Record<string, any> = {}) => ({
  number, title: `pr${number}`, risk: "medium", state: "waiting", blockers: [], waiting: w("behind"), manualWorkerRelease: false,
  since: `2026-12-13T0${number}:00:00Z`, ownerRequestReady: false, ...o,
});
const NOW = Date.parse("2026-12-13T06:30:00Z");
const gated = (n: number, o: Record<string, any> = {}) => R(n, { risk: "high", waiting: w(OWNER), ownerRequestReady: true, since: "2026-12-13T05:00:00Z", ...o });

describe("OWNER-gated PRs in the merge queue", () => {
  it("are not 'author must fix' any more: the cause is the OWNER's approval, listed last", () => {
    expect(primaryCause(gated(1)).cause).toBe("owner");
    expect(primaryCause(R(1, { waiting: w("behind", OWNER) })).cause).toBe("update");
    expect(isOwnerGated(gated(1))).toBe(true);
    expect(isOwnerGated(R(1, { waiting: w(OWNER, "verification-missing") }))).toBe(false);
    expect(isOwnerGated(R(1, { blockers: w("ci-failed"), waiting: w(OWNER) }))).toBe(false);
  });

  it("go after every other PR, even one that is already up to date", () => {
    const plan = planQueue([gated(1), R(2), R(3, { waiting: w("ci-running") })], {}, { now: NOW });
    expect(plan.queue.map((q: any) => q.number).slice(-1)).toEqual([1]);
    expect(plan.head).not.toBe(1);
  });

  it("do not get an approval request while another PR is still ahead (its merge would void the approval)", () => {
    const plan = planQueue([gated(5), R(2, { waiting: w("ci-running") })], {}, { now: NOW });
    expect(plan.ownerWindow).toBeNull();
    expect(plan.head).toBe(2);
    expect(plan.queue.find((q: any) => q.number === 5).action).toBe("hold");
  });

  it("alone in the queue: update first, wait for CI, request the OWNER only on the final head", () => {
    expect(planQueue([R(1, { risk: "high", waiting: w("behind", OWNER) })], {}, { now: NOW }).queue[0].action).toBe("update-branch");
    expect(planQueue([R(1, { risk: "high", waiting: w("ci-running", OWNER) })], {}, { now: NOW }).queue[0].action).toBe("wait-ci");
    const plan = planQueue([gated(1)], {}, { now: NOW });
    expect(plan.mode).toBe("owner-window");
    expect(plan.queue[0].action).toBe("request-owner-approval");
    expect(plan.ownerWindow.number).toBe(1);
  });

  it("while the request is open, PRs that arrive later are held, not updated or merged", () => {
    const plan = planQueue([gated(1), R(6, { waiting: w("ci-running") }), R(7, { waiting: [], state: "ready" })], {}, { now: NOW });
    expect(plan.head).toBe(1);
    expect(plan.queue.filter((q: any) => q.number !== 1).map((q: any) => q.action)).toEqual(["hold-owner-window", "hold-owner-window"]);
    expect(renderPlan(plan)).toContain("OWNER 승인 창 열림");
  });

  it("PRs that were mergeable before the gated one go first, then the window opens", () => {
    const plan = planQueue([gated(5), R(2, { waiting: w("ci-running") })], {}, { now: NOW });
    expect(plan.ownerWindow).toBeNull();
    const after = planQueue([gated(5)], {}, { now: NOW });
    expect(after.ownerWindow.number).toBe(5);
  });

  it("the window is bounded: after windowMin the queue moves on without the OWNER", () => {
    const late = planQueue([gated(1, { since: "2026-12-13T03:00:00Z" }), R(6, { waiting: w("ci-running") })], {}, { now: NOW, windowMin: 120 });
    expect(late.ownerWindow).toBeNull();
    expect(late.head).toBe(6);
  });

  it("a PR with the OWNER approval in place is an ordinary ready PR again", () => {
    const plan = planQueue([R(1, { risk: "high", waiting: [], state: "ready" })], {}, { now: NOW });
    expect(plan.queue[0].action).toBe("enable-auto-merge");
    expect(plan.ownerWindow).toBeNull();
  });
});

describe("OWNER approval is requested only for a final head (merge-readiness)", () => {
  const SHA = "d".repeat(40);
  const pr = { number: 9, state: "open", draft: false, merged: false, mergeable: true, mergeable_state: "clean", head: { sha: SHA }, labels: [] };
  const ci = { name: "ci-result", status: "completed", conclusion: "success", started_at: "2026-12-13T00:00:00Z", completed_at: "2026-12-13T00:10:00Z" };
  const verify = { author_association: "OWNER", created_at: "2026-12-13T00:20:00Z", body: `YACHTLAB-VERIFY sha=${SHA} risk=high result=pass blockers=0` };
  const files = [{ filename: ".github/workflows/x.yml", status: "modified", patch: "@@\n+  contents: write" }];
  it("is ready to request when only the approval is missing", () => {
    const r = evaluate({ pr, files, checkRuns: [ci], comments: [verify] });
    expect(r.ownerRequestReady).toBe(true);
    expect(r.waiting.find((x: any) => x.code === OWNER).text).not.toContain("아직 OWNER에게 요청하지 말 것");
  });
  it.each([
    ["CI not finished", { checkRuns: [{ ...ci, status: "in_progress", conclusion: null }], comments: [verify] }],
    ["no verification", { checkRuns: [ci], comments: [] }],
    ["branch behind main", { checkRuns: [ci], comments: [verify], pr: { ...pr, mergeable_state: "behind" } }],
  ])("is not ready while %s, and says so", (_why, extra) => {
    const r = evaluate({ pr, files, ...extra });
    expect(r.ownerRequestReady).toBe(false);
    expect(r.waiting.find((x: any) => x.code === OWNER).text).toContain("아직 OWNER에게 요청하지 말 것");
  });
});
