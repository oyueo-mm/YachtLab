import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
// @ts-expect-error plain ESM script without types
import { validate, modelStats, checkAll, mergeView, collectRemote, readDir, waitingView, staleCandidates, resumeChecklist, TASK_DIR } from "../scripts/context/task-state.mjs";

/** NEXT-1 4-G (D-147): structured task-state records. No network. */
const ROOT = resolve(import.meta.dirname, "..");

const base = () => ({
  schema: "yachtlab-task-v1",
  id: "NEXT1-DEMO",
  goal: "demo",
  cycle: "NEXT-1",
  track: "DEMO",
  status: "in_progress",
  thread: "demo thread",
  branch: "claude/demo",
  prs: [12],
  head: "abcdef1",
  last_success_step: "unit tests",
  tests: [{ name: "unit", result: "pass", sha: "abcdef1" }],
  depends_on: [],
  remaining: ["merge"],
  decisions: [{ what: "x", why: "y" }],
  approvals: [{ item: "none", state: "not_needed" }],
  next_steps: ["open PR"],
  metrics: { owner_questions: 0, manual_interventions: 0 },
  updated_at: "2026-11-28T21:00:00Z",
});

describe("task-state records", () => {
  it("accepts a complete record and the committed records", () => {
    expect(validate(base(), "x/NEXT1-DEMO.json")).toEqual([]);
    expect(checkAll(readDir(join(ROOT, TASK_DIR)))).toEqual([]);
  });

  it("rejects missing fields, bad enums, wrong file name and bad SHA", () => {
    const r: Record<string, unknown> = { ...base(), status: "doing", head: "zzz", prs: ["12"] };
    delete r.goal;
    const p = validate(r, "x/OTHER.json").join("\n");
    expect(p).toMatch(/goal is required/);
    expect(p).toMatch(/status must be/);
    expect(p).toMatch(/head must be/);
    expect(p).toMatch(/prs must be/);
    expect(p).toMatch(/file name must be NEXT1-DEMO.json/);
  });

  it("enforces consistency of done / blocked and metrics", () => {
    expect(validate({ ...base(), status: "done" }).join()).toMatch(/remaining is not empty/);
    expect(validate({ ...base(), status: "blocked" }).join()).toMatch(/blocked_by/);
    expect(validate({ ...base(), status: "blocked", approvals: [{ item: "pay", state: "pending" }] })).toEqual([]);
    expect(validate({ ...base(), metrics: { owner_questions: -1, manual_interventions: 0 } }).join()).toMatch(/metrics/);
  });

  it("rejects records stamped in the future", () => {
    const now = Date.parse("2026-11-28T21:00:00Z");
    expect(validate({ ...base(), updated_at: "2026-11-28T21:05:00Z" }, null, now)).toEqual([]);
    expect(validate({ ...base(), updated_at: "2026-11-28T21:30:00Z" }, null, now).join()).toMatch(/in the future/);
  });

  it("validates the optional DEVOPS-4 model_assignment and counts it", () => {
    const a = { tier: "sonnet-medium", model: "claude-sonnet-5-5", effort: "medium", rationale: "general feature", verified: "confirmed", risk: "low", usage_state: "unknown", escalations: [] };
    expect(validate({ ...base(), model_assignment: a })).toEqual([]);
    const p = validate({ ...base(), model_assignment: { ...a, tier: "opus", verified: "yes", rationale: "", escalations: [{ from: "x" }] } }).join("\n");
    expect(p).toMatch(/tier must be/);
    expect(p).toMatch(/verified must be/);
    expect(p).toMatch(/rationale is required/);
    expect(p).toMatch(/escalations needs/);
    const s = modelStats([base(), { ...base(), model_assignment: a }, { ...base(), model_assignment: { ...a, tier: "opus-high", escalations: [{ from: "sonnet-medium", to: "opus-high", why: "x" }] } }]);
    expect(s).toMatchObject({ tasks: 3, with_assignment: 2, escalated: 1, escalation_rate: 0.5, by_tier: { "sonnet-medium": 1, "opus-high": 1 } });
  });

  it("refuses private material in public records", () => {
    expect(validate({ ...base(), remaining: ["set CLOUDFLARE_API_TOKEN=abcdefghijklmnop123"] }).join()).toMatch(/private/);
    expect(validate({ ...base(), remaining: ["see /mnt/project-files/private-sec1/x.md"] }).join()).toMatch(/private/);
    expect(validate({ ...base(), goal: "mail someone@example.com" }).join()).toMatch(/private/);
  });

  it("flags duplicate ids and two active tasks on one branch", () => {
    const a = { file: "a/NEXT1-DEMO.json", record: base() };
    const b = { file: "b/NEXT1-DEMO.json", record: base() };
    const c = { file: "c/NEXT1-OTHER.json", record: { ...base(), id: "NEXT1-OTHER" } };
    const p = checkAll([a, b, c]).join("\n");
    expect(p).toMatch(/duplicate id NEXT1-DEMO/);
    expect(p).toMatch(/already claimed by active task/);
    expect(checkAll([a, { file: "c/NEXT1-OTHER.json", record: { ...base(), id: "NEXT1-OTHER", status: "done", remaining: [] } }])).toEqual([]);
  });

  it("merges branch copies: newest wins, duplicates and stale records warn", () => {
    const old = { ref: "main", record: { ...base(), updated_at: "2026-11-28T20:00:00Z" }, commitsAfter: 0, headOnBranch: true };
    const fresh = { ref: "claude/demo", record: base(), commitsAfter: 3, headOnBranch: true };
    const twin = { ref: "claude/demo-2", record: { ...base(), updated_at: "2026-11-28T19:00:00Z" }, commitsAfter: 0, headOnBranch: false };
    const v = mergeView([old, fresh, twin]);
    expect(v.tasks).toHaveLength(1);
    expect(v.tasks[0].ref).toBe("claude/demo");
    expect(v.tasks[0].copies).toBe(3);
    const w = v.warnings.join("\n");
    expect(w).toMatch(/active on several branches/);
    expect(w).toMatch(/3 commit\(s\) .* after the record/);
  });

  it("reads records from remote-tracking branches without checkout", () => {
    const dir = mkdtempSync(join(tmpdir(), "task-state-"));
    const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
    g("init", "-q", "-b", "main");
    g("config", "user.email", "t@t");
    g("config", "user.name", "t");
    mkdirSync(join(dir, TASK_DIR), { recursive: true });
    writeFileSync(join(dir, TASK_DIR, "NEXT1-DEMO.json"), JSON.stringify({ ...base(), head: null }));
    g("add", ".");
    g("commit", "-qm", "record");
    writeFileSync(join(dir, "code.txt"), "x");
    g("add", ".");
    g("commit", "-qm", "code after record");
    // fake a remote-tracking ref
    g("update-ref", "refs/remotes/origin/claude/demo", "HEAD");
    const sources = collectRemote(dir);
    expect(sources).toHaveLength(1);
    expect(sources[0].ref).toBe("claude/demo");
    expect(sources[0].commitsAfter).toBe(1);
    expect(mergeView(sources).warnings.join()).toMatch(/1 commit\(s\)/);
  });

  it("DEVOPS-5 wait: kinds, required action/on, and no wait on finished work (D-678)", () => {
    const w = (wait: unknown, over: Record<string, unknown> = {}) => validate({ ...base(), ...over, wait });
    expect(w({ kind: "external_reply", detail: "agency reply" })).toEqual([]);
    expect(w({ kind: "user_action", detail: "admin login", action: "run the ledger check once" })).toEqual([]);
    expect(w({ kind: "dependency", detail: "after other task", on: ["LEGAL-1"] })).toEqual([]);
    expect(w(null)).toEqual([]);
    expect(w({ kind: "user_action", detail: "x" }).join()).toMatch(/wait\.action/);
    expect(w({ kind: "dependency", detail: "x" }).join()).toMatch(/wait\.on/);
    expect(w({ kind: "later", detail: "x" }).join()).toMatch(/wait\.kind/);
    expect(w({ kind: "ci" }).join()).toMatch(/wait\.detail/);
    expect(w({ kind: "ci", detail: "run", since: "yesterday" }).join()).toMatch(/wait\.since/);
    expect(w({ kind: "ci", detail: "run" }, { status: "done", remaining: [] }).join()).toMatch(/cannot carry a wait/);
  });

  it("waiting groups active tasks by kind and flags stale pending approvals on finished work", () => {
    const a = { ...base(), id: "A-1", wait: { kind: "user_action", detail: "d", action: "act" } };
    const b = { ...base(), id: "B-1", wait: { kind: "external_reply", detail: "r" } };
    const c = { ...base(), id: "C-1", status: "blocked", blocked_by: "x" };
    const d = { ...base(), id: "D-1", status: "done", remaining: [], approvals: [{ item: "deploy click", state: "pending" }] };
    const v = waitingView([a, b, c, d]);
    expect(v.groups.user_action.map((x: { id: string }) => x.id)).toEqual(["A-1"]);
    expect(v.groups.external_reply.map((x: { id: string }) => x.id)).toEqual(["B-1"]);
    expect(v.blocked_without_wait).toEqual(["C-1"]);
    expect(v.finished_with_pending_approval).toEqual([{ id: "D-1", items: ["deploy click"] }]);
    expect(resumeChecklist(a, [a]).items.find((i: { key: string }) => i.key.startsWith("대기"))?.value).toMatch(/user_action/);
  });

  it("staleCandidates lists active records whose PRs are all merged", () => {
    const state = (n: number) => ({ 1: "merged", 2: "merged", 3: "open" } as Record<number, string>)[n] ?? "unknown";
    const recs = [
      { ...base(), id: "M-1", prs: [1, 2] },
      { ...base(), id: "M-2", prs: [1, 3] },
      { ...base(), id: "M-3", prs: [] },
      { ...base(), id: "M-4", prs: [1], status: "done", remaining: [] },
    ];
    expect(staleCandidates(recs, state).map((x: { id: string }) => x.id)).toEqual(["M-1"]);
  });
});
