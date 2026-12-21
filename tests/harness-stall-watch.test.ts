import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { diagnose, deployChain, retryCapReached, render, DEFAULTS, collectionStatus, renderCollection, COLLECTION, pendingApprovals } from "../scripts/ci/stall-watch.mjs";
// @ts-expect-error plain ESM scripts without types
import { planQueue } from "../scripts/ci/merge-queue.mjs";

/** HARNESS-ENGINEERING-1 follow-up (D-1347, incident H-012): tell a stalled merge queue from a working one. */
const NOW = Date.parse("2026-12-13T20:00:00Z");
const ago = (m: number) => new Date(NOW - m * 60000).toISOString();
const w = (...codes: string[]) => codes.map((code) => ({ code }));
const R = (number: number, o: Record<string, any> = {}) => ({
  number, title: `pr${number}`, risk: "medium", state: "waiting", blockers: [], waiting: w("behind"), manualWorkerRelease: false,
  since: ago(60), updatedAt: ago(60), ownerRequestReady: false, autoMerge: false, ...o,
});
const diag = (results: any[], extra: Record<string, any> = {}) => diagnose(results, planQueue(results, {}, { now: NOW }), { now: NOW, ...extra });

describe("merge stall detection", () => {
  it("the incident: verified, green, behind main, no activity for an hour → stalled and safely recoverable", () => {
    const d = diag([R(1)], { lastMergeAt: ago(75) });
    expect(d.stalled.map((s: any) => s.kind)).toEqual(expect.arrayContaining(["merge-step-overdue", "no-merge"]));
    expect(d.stalled.find((s: any) => s.kind === "merge-step-overdue")).toMatchObject({ number: 1, next: "update-branch", recoverable: true });
  });
  it("a ready PR without auto-merge that nobody enabled is a stall too", () => {
    const d = diag([R(2, { waiting: [], state: "ready" })]);
    expect(d.stalled[0]).toMatchObject({ number: 2, next: "enable-auto-merge" });
  });
  it("recent activity on the head is normal progress, not a stall", () => {
    const d = diag([R(1, { updatedAt: ago(3), since: ago(10) })]);
    expect(d.stalled).toEqual([]);
    expect(d.progressing[0]).toMatchObject({ number: 1, kind: "merge-step-due" });
  });
  it("CI that is still running is progress until it exceeds the CI budget; then it is stuck but not auto-recoverable", () => {
    const run = (m: number) => diag([R(1, { waiting: w("ci-running"), updatedAt: ago(m) })]);
    expect(run(20).stalled).toEqual([]);
    expect(run(20).progressing[0].kind).toBe("ci-running");
    expect(run(DEFAULTS.ciMin + 5).stalled[0]).toMatchObject({ kind: "ci-stuck", recoverable: false });
  });
  it("waiting on the OWNER, a verifier or the author is reported separately and never counted as a merge stall", () => {
    const owner = R(3, { risk: "high", waiting: w("owner-approval-missing"), ownerRequestReady: true, since: ago(100), updatedAt: ago(100) });
    const verify = R(4, { waiting: w("verification-missing"), updatedAt: ago(200) });
    const fix = R(5, { blockers: w("conflict"), waiting: [], updatedAt: ago(300) });
    const d = diag([owner, verify, fix]);
    expect(d.stalled).toEqual([]);
    expect(d.waitingOnOthers.map((x: any) => [x.number, x.who])).toEqual(expect.arrayContaining([[3, "OWNER"], [4, "독립 검증 스레드"], [5, "작성 스레드"]]));
  });
  it("generated automation PRs are ignored", () => {
    const d = diag([R(6, { automation: true, updatedAt: ago(500) })]);
    expect(d.waitingOnOthers).toEqual([]);
  });
  it("an empty queue is healthy", () => {
    const d = diag([], { lastMergeAt: ago(500) });
    expect(d.stalled).toEqual([]);
    expect(render(d)).toContain("정체 없음");
  });
});

describe("post-merge deploy chain", () => {
  const merged = [{ number: 1, merged_at: ago(50), merge_commit_sha: "a" }, { number: 2, merged_at: ago(40), merge_commit_sha: "b" }, { number: 3, merged_at: ago(10), merge_commit_sha: "c" }, { number: 4, merged_at: ago(90), merge_commit_sha: "d" }];
  const runs = [{ head_sha: "a", status: "completed", conclusion: "success" }, { head_sha: "b", status: "completed", conclusion: "failure", html_url: "u" }, { head_sha: "d", status: "in_progress", conclusion: null }];
  it("flags a failed deploy, a missing run after the grace period and a stuck run; a fresh merge is fine", () => {
    const out = deployChain(merged, runs, { now: NOW });
    expect(out.map((x: any) => `${x.number}:${x.kind}`).sort()).toEqual(["2:deploy-failed", "4:deploy-stuck"]);
    expect(deployChain([{ number: 9, merged_at: ago(45), merge_commit_sha: "z" }], [], { now: NOW })[0].kind).toBe("deploy-missing");
  });
});

describe("retry cap (no endless branch updates)", () => {
  const commit = (m: number) => ({ message: "Merge branch 'main' into x", date: ago(m) });
  it("stops after the hourly cap and ignores old or ordinary commits", () => {
    expect(retryCapReached([commit(5), commit(20)], NOW).capped).toBe(false);
    expect(retryCapReached([commit(5), commit(20), commit(40)], NOW).capped).toBe(true);
    expect(retryCapReached([commit(5), commit(120), commit(200), { message: "fix: x", date: ago(1) }], NOW)).toMatchObject({ recent: 1, capped: false });
  });
});

/** D-1521: the read-only Cloudflare analytics collection is watched too, because GitHub delays and drops scheduled runs. */
describe("web statistics collection watch", () => {
  const run = (hoursAgo: number, o: Record<string, any> = {}) => {
    const t = new Date(NOW - hoursAgo * 3600e3).toISOString();
    return { created_at: t, updated_at: t, status: "completed", conclusion: "success", event: "schedule", ...o };
  };
  const status = (runs: any[]) => collectionStatus(runs, { now: NOW });
  it("a recent success is healthy, an overdue one is stale and may be started by hand", () => {
    expect(status([run(5)])).toMatchObject({ state: "ok", recoverable: false });
    expect(status([run(COLLECTION.staleHours + 1)])).toMatchObject({ state: "stale", recoverable: true, ageHours: 13 });
    expect(status([])).toMatchObject({ state: "unknown", recoverable: true });
  });
  it("never starts a second run while one is on its way or one was just started", () => {
    const stale = run(20);
    expect(status([run(0.5, { status: "in_progress", conclusion: null }), stale])).toMatchObject({ state: "stale", recoverable: false, blockedBy: "실행이 이미 진행 중" });
    expect(status([run(1, { event: "workflow_dispatch", conclusion: "failure" }), stale]).recoverable).toBe(false);
    // a queued run that never started for many hours is not "on its way"
    expect(status([run(9, { status: "queued", conclusion: null }), stale]).recoverable).toBe(true);
  });
  it("caps manual runs per day", () => {
    const manual = [4, 7, 10, 13, 16, 19].map((h) => run(h, { event: "workflow_dispatch", conclusion: "cancelled" }));
    expect(status([...manual, run(30)])).toMatchObject({ state: "stale", recoverable: false });
    expect(status([...manual, run(30)]).blockedBy).toMatch(/상한/);
  });
  it("a collection that keeps failing is reported, not retried", () => {
    const c = status([run(2, { conclusion: "failure" }), run(6, { conclusion: "failure" }), run(30)]);
    expect(c).toMatchObject({ state: "failing", recoverable: false, failedInRow: 2 });
    expect(renderCollection(c)).toContain("실패 반복");
    expect(status([run(2, { conclusion: "failure" }), run(6)])).toMatchObject({ state: "ok" });
  });
  it("renders a healthy and a delayed state in Korean", () => {
    expect(renderCollection(status([run(5)]))).toContain("정상");
    expect(renderCollection(status([run(20)]))).toContain("지연");
  });
});

describe("ready OWNER approvals are never silently left waiting (D-1539, incident H-022)", () => {
  const run = (id: number, createdMin: number, o: Record<string, any> = {}) => ({ id, name: "Deploy YachtLab Online Worker (manual)", status: "waiting", created_at: ago(createdMin), html_url: `https://github.com/o/r/actions/runs/${id}`, ...o });
  it("the incident: a manual Worker release waiting ~2 hours is reported with its link, even though the PR queue looked healthy", () => {
    const d = diag([R(1, { waiting: [], state: "ready", autoMerge: true, updatedAt: ago(2) })]);
    const a = pendingApprovals([run(50818760289, 125)], { now: NOW });
    expect(a).toEqual([expect.objectContaining({ id: 50818760289, minutes: 125, late: true, url: expect.stringContaining("50818760289") })]);
    const text = render(d, [], a);
    expect(text).toContain("OWNER 승인 대기");
    expect(text).toContain("지금 OWNER에게 직접 전달");
    expect(text).not.toContain("정체 없음");
  });
  it("a fresh waiting run is listed as a link to hand over but is not yet late; non-waiting runs are ignored", () => {
    const a = pendingApprovals([run(1, 5), run(2, 125, { status: "in_progress" }), run(3, 200, { status: "completed" })], { now: NOW });
    expect(a).toHaveLength(1);
    expect(a[0].late).toBe(false);
    expect(render(diag([]), [], a)).toContain("링크 전달 대상");
  });
  it("sorted oldest first, and the threshold is the shared approvalMin", () => {
    const a = pendingApprovals([run(1, DEFAULTS.approvalMin - 1), run(2, DEFAULTS.approvalMin)], { now: NOW });
    expect(a.map((x: any) => [x.id, x.late])).toEqual([[2, true], [1, false]]);
  });
});
