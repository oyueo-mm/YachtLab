import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { checkCommits, currentIdentity, emailAllowed, listCommits, loadPolicy } from "../scripts/ci/check-commit-authors.mjs";

const policy = loadPolicy();
const c = (sha: string, email: string, committerEmail = email) => ({ sha, authorName: "n", authorEmail: email, committerName: "n", committerEmail });

describe("D-228 commit author allow list", () => {
  it("accepts the identities this repository uses", () => {
    for (const e of ["noreply@anthropic.com", "NoReply@Anthropic.com", "noreply@github.com", "41898282+github-actions[bot]@users.noreply.github.com", "217389123+oyueo-mm@users.noreply.github.com"]) {
      expect(emailAllowed(e, policy), e).toBe(true);
    }
  });

  it("rejects placeholders and unknown addresses", () => {
    for (const e of ["x@x", "", "t@t", "int@localhost", "root@container", "someone@example.com", "1+other@users.noreply.github.com", "1+oyueo-mm@users.noreply.github.com"]) {
      expect(emailAllowed(e, policy), e).toBe(false);
    }
  });

  it("allows retired identities only in a full-history audit", () => {
    expect(emailAllowed("codex@openai.com", policy)).toBe(false);
    expect(emailAllowed("codex@openai.com", policy, { historical: true })).toBe(true);
    expect(emailAllowed("$comment", policy, { historical: true })).toBe(false);
  });

  it("flags a bad committer even when the author is fine", () => {
    const r = checkCommits([c("a".repeat(40), "noreply@anthropic.com", "x@x")], policy);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0].bad[0]).toMatch(/^committer/);
  });

  it("checks Co-authored-by trailer emails (GitHub credits them too)", () => {
    const ok = { ...c("c".repeat(40), "noreply@anthropic.com"), coAuthors: ["Claude Opus 5.5 <noreply@anthropic.com>"] };
    const bad = { ...c("d".repeat(40), "noreply@anthropic.com"), coAuthors: ["int <x@x>"] };
    const r = checkCommits([ok, bad], policy);
    expect(r.problems.map((p: { sha: string }) => p.sha)).toEqual(["d".repeat(40)]);
    expect(r.problems[0].bad[0]).toMatch(/^co-author/);
  });

  it("reports the two known historical commits without failing", () => {
    const r = checkCommits([c("91e424c887e75bad968ad87d7e250e1953b42e7e", "x@x"), c("828c3a4e26b02c967e45e7b300537086384efd5a", "x@x"), c("b".repeat(40), "x@x")], policy);
    expect(r.known.map((k: { sha: string }) => k.sha.slice(0, 8))).toEqual(["91e424c8", "828c3a4e"]);
    expect(r.problems.map((p: { sha: string }) => p.sha)).toEqual(["b".repeat(40)]);
  });
});

describe("shared worktree config (the D-228 cause)", () => {
  let root: string;
  beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), "d228-")); });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" };
  const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

  it("`git config user.email` inside a linked worktree changes the main checkout's identity", () => {
    const main = path.join(root, "main");
    git(root, "init", "-q", "-b", "main", main);
    git(main, "config", "user.email", "noreply@anthropic.com");
    git(main, "config", "user.name", "Claude");
    writeFileSync(path.join(main, "a.txt"), "1\n");
    git(main, "add", "a.txt");
    git(main, "commit", "-qm", "one");
    git(main, "worktree", "add", "-q", "-b", "scratch", path.join(root, "wt"));
    git(path.join(root, "wt"), "config", "user.email", "x@x"); // what the C3 session did
    writeFileSync(path.join(main, "a.txt"), "2\n");
    git(main, "commit", "-qam", "two\n\nCo-authored-by: A <noreply@anthropic.com>\nCo-authored-by: B <b@b>");
    const commits = listCommits(["main"], main);
    expect(commits[0].authorEmail).toBe("x@x");
    expect(commits[0].coAuthors).toEqual(["A <noreply@anthropic.com>", "B <b@b>"]);
    expect(commits[1].coAuthors).toEqual([]);
    expect(checkCommits(commits, policy).problems).toHaveLength(1);
    expect(currentIdentity(main).localEmail).toBe("x@x");
  });
});
