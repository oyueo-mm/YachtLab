import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM scripts without types
import { armPlan, auditTriggers, intervalFor, roleOf, render, LAG_MIN } from "../scripts/ci/merge-rearm.mjs";

/** HARNESS-ENGINEERING-1 follow-up (D-1348, incident H-013): merge-queue self-schedule with a dead-man backup. */
const NOW = Date.parse("2026-12-14T13:00:00Z");
const at = (m: number) => new Date(NOW + m * 60000).toISOString();
const SESSION = "session_merge";
const prim = (id: string, m: number, extra: Record<string, any> = {}) => ({ id, name: "Merge queue check", enabled: true, ended_reason: "", persistent_session_id: SESSION, run_once_at: at(m), derived_state: { prompt: `[merge-rearm role=primary chain=c1]\nx` }, ...extra });
const back = (id: string, m: number, extra: Record<string, any> = {}) => ({ id, name: "Merge queue backup", enabled: true, ended_reason: "", run_once_at: at(m), derived_state: { prompt: `[merge-rearm role=backup chain=c1]\nx` }, ...extra });
const codes = (list: any[], o: Record<string, any> = {}) => auditTriggers(list, { sessionId: SESSION, now: NOW, ...o }).problems.map((p: any) => p.code);

describe("merge-queue self-schedule plan", () => {
  it("backs off 15 → 30 → 60 → 120 minutes and stops there", () => {
    expect([0, 1, 2, 3, 9].map(intervalFor)).toEqual([15, 30, 60, 120, 120]);
  });
  it("arms a primary in the own session and a backup in a fresh session after it", () => {
    const p = armPlan({ now: NOW, attempt: 1, sessionId: SESSION });
    expect(p.stop).toBe(false);
    expect(p.primary.at).toBe(at(30).replace(".000Z", "Z"));
    expect(Date.parse(p.backup.at) - Date.parse(p.primary.at)).toBe(LAG_MIN * 60000);
    expect(p.backup.mode).toBe("create_new_session_on_fire");
    expect(p.primary.prompt).toContain(`chain=${p.chain}`);
    expect(p.backup.prompt).toContain(`chain=${p.chain}`);
    expect(roleOf({ derived_state: { prompt: p.backup.prompt } })).toEqual({ role: "backup", chain: p.chain });
  });
  it("tells the primary to delete the backup before arming and the backup never to bypass a gate", () => {
    const p = armPlan({ now: NOW });
    expect(p.primary.prompt).toMatch(/delete the backup/);
    expect(p.backup.prompt).toMatch(/Never approve, skip verification, touch an OWNER approval or resolve conflicts/);
  });
  it("arms nothing when the queue is empty", () => {
    expect(armPlan({ now: NOW, queueEmpty: true })).toMatchObject({ stop: true, primary: null, backup: null });
  });
});

describe("merge-queue schedule audit", () => {
  it("one primary and one later backup is healthy", () => {
    expect(codes([prim("p1", 15), back("b1", 40)])).toEqual([]);
    expect(render(auditTriggers([prim("p1", 15), back("b1", 40)], { sessionId: SESSION, now: NOW }))).toContain("정상");
  });
  it("a missing primary is reported, and a lone backup must take over", () => {
    expect(codes([])).toEqual(["primary-missing"]);
    expect(codes([back("b1", 40)])).toEqual(expect.arrayContaining(["primary-missing", "backup-orphan"]));
  });
  it("a primary without a backup would not survive the session ending", () => {
    expect(codes([prim("p1", 15)])).toEqual(["backup-missing"]);
  });
  it("duplicates: keeps the earliest primary and lists the others for deletion", () => {
    const a = auditTriggers([prim("p1", 30), prim("p2", 15), back("b1", 55)], { sessionId: SESSION, now: NOW });
    const d = a.problems.find((p: any) => p.code === "primary-duplicate");
    expect(d.ids).toEqual(["p1"]);
    expect(codes([prim("p1", 15), back("b1", 40), back("b2", 45)])).toContain("backup-duplicate");
  });
  it("an enabled primary long past its time was not delivered; a small delay is normal", () => {
    expect(codes([prim("p1", -30), back("b1", 5)])).toContain("primary-overdue");
    expect(codes([prim("p1", -5), back("b1", 20)])).toEqual([]);
  });
  it("a backup that would fire before its primary defeats the point", () => {
    expect(codes([prim("p1", 30), back("b1", 20)])).toContain("backup-too-early");
  });
  it("ignores disabled, fired and other sessions' tasks, and accepts the raw list_triggers shape", () => {
    const list = { data: [prim("p1", 15), back("b1", 40), prim("old", -600, { enabled: false }), prim("done", -60, { ended_reason: "run_once_fired" }), prim("other", 20, { persistent_session_id: "session_other" })] };
    expect(auditTriggers(list, { sessionId: SESSION, now: NOW }).ok).toBe(true);
  });
  it("recognises the legacy unmarked name", () => {
    expect(roleOf({ name: "Merge queue check", derived_state: { prompt: "no marker" } })).toEqual({ role: "primary", chain: null });
  });
});
