import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { pagesServe, waitForPages } from "../scripts/ci/wait-pages.mjs";

// D-461: the approval gate waits until Pages serves the reviewed commit.
const HEAD = "a".repeat(40), LATER = "b".repeat(40), OLDER = "c".repeat(40), OTHER = "d".repeat(40);
// a tiny fake git: OLDER → HEAD (docs-only) → LATER on main; OTHER is not related
const git = (...args: string[]) => {
  const [cmd, a, b, c] = args;
  if (cmd === "rev-parse") {
    const prefix = c ?? b ?? a;
    const sha = [HEAD, LATER, OLDER, OTHER].find((s) => String(prefix).startsWith(s.slice(0, 7)));
    return sha ? { status: 0, stdout: sha + "\n" } : { status: 1, stdout: "" };
  }
  if (cmd === "merge-base") {
    const [x, y] = [b, c];
    const order = [OLDER, HEAD, LATER];
    if (y === "refs/remotes/origin/main") return { status: order.includes(x) ? 0 : 1, stdout: "" };
    return { status: order.includes(x) && order.includes(y) && order.indexOf(x) <= order.indexOf(y) ? 0 : 1, stdout: "" };
  }
  if (cmd === "diff") return { status: 0, stdout: "docs/context/STATUS.md\n" };
  return { status: 1, stdout: "" };
};
const build = (sha: string) => `${sha.slice(0, 7)}-x1`;

describe("D-461 wait-pages", () => {
  it("accepts this commit, an earlier docs-only main commit and a later main commit; nothing else", () => {
    expect(pagesServe(git, build(HEAD), HEAD)).toBe(true);
    expect(pagesServe(git, build(OLDER), HEAD)).toBe(true);
    expect(pagesServe(git, build(LATER), HEAD)).toBe(true);
    expect(pagesServe(git, build(OTHER), HEAD)).toBe(false);
    expect(pagesServe(git, "", HEAD)).toBe(false);
    expect(pagesServe(git, "not a build", HEAD)).toBe(false);
    // an entered build must match exactly
    expect(pagesServe(git, build(LATER), HEAD, build(HEAD))).toBe(false);
    expect(pagesServe(git, build(HEAD), HEAD, build(HEAD))).toBe(true);
  });
  const run = (builds: string[], states: string[] = [], timeoutMs = 1000) => {
    let t = 0, i = 0, j = 0;
    return waitForPages({
      read: async () => builds[Math.min(i++, builds.length - 1)],
      git, fetchMain: () => undefined, commit: HEAD, timeoutMs, intervalMs: 100,
      pipeline: async () => states[Math.min(j++, Math.max(states.length - 1, 0))] ?? "unknown",
      sleep: async (ms: number) => { t += ms; }, now: () => t,
    });
  };
  it("waits while Pages still serves an unrelated build, then opens", async () => {
    const out = await run([build(OTHER), build(OTHER), build(HEAD)], ["running"]);
    expect(out).toMatchObject({ ok: true, build: build(HEAD), polls: 3 });
  });
  it("stops early when the main pipeline failed", async () => {
    const out = await run([build(OTHER)], ["running", "failed"]);
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("without deploying Pages");
    expect(out.polls).toBe(2);
  });
  it("#242 M-1: a main run cancelled by a newer merge keeps the wait going, and the later build opens it", async () => {
    const out = await run([build(OTHER), build(OTHER), build(LATER)], ["running", "superseded"]);
    expect(out).toMatchObject({ ok: true, build: build(LATER) });
  });
  it("gives up at the deadline without opening the approval", async () => {
    const out = await run([build(OTHER)], ["running"], 350);
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("in time");
  });
});
