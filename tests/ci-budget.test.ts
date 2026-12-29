import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain ESM script without types
import { changeText, diffOf, judge, judgeMerge, parseTests, pushResult, records } from "../scripts/ci/evidence.mjs";
// @ts-expect-error plain ESM script without types
import { fold, pending, recordLine, STEPS } from "../scripts/ci/local-suite.mjs";
// @ts-expect-error plain ESM script without types
import { billed, estimate } from "../scripts/ci/actions-minutes.mjs";

const sha = (c: string) => c.repeat(40);
const hash = (c: string) => c.repeat(64);
const line = (o: Record<string, string> = {}) => {
  const v = { sha: sha("a"), base: sha("b"), tree: sha("c"), inputs: hash("d"), scope: "full", result: "pass", specs: "189", tests: "10", skipped: "0", retried: "0", ...o };
  return `YACHTLAB-TESTS ${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(" ")}`;
};
const now = Date.parse("2026-12-30T00:00:00Z");
const comment = (body: string, over = {}) => ({ body, author_association: "OWNER", created_at: "2026-12-29T20:00:00Z", ...over });
const list = (...c: object[]) => records(c, now);
const base = { mode: "full", risk: "medium", tree: sha("c"), inputs: hash("d"), containsMain: true, sameChange: () => false };

describe("test records (CI-BUDGET-1)", () => {
  it("reads complete lines from trusted, recent comments only", () => {
    expect(parseTests(`text\n${line()}\nmore`)).toHaveLength(1);
    for (const bad of [line({ tree: "x" }), line({ inputs: "x" }), line({ scope: "partial" }), line({ result: "ok" }), `> ${line()}`]) expect(parseTests(bad), bad).toHaveLength(0);
    expect(list(comment(line()))).toHaveLength(1);
    expect(list(comment(line(), { author_association: "NONE" }))).toHaveLength(0);
    expect(list(comment(line(), { created_at: "2026-12-26T00:00:00Z" }))).toHaveLength(0);
  });
  it("an edit neither renews an old record nor makes a pass, but may report a fail", () => {
    const edited = { updated_at: "2026-12-29T23:00:00Z" };
    expect(list(comment(line(), { ...edited, created_at: "2026-12-26T23:00:00Z" }))).toHaveLength(0);
    expect(list(comment(line(), edited))).toHaveLength(0);
    expect(list(comment(line({ result: "fail" }), edited))).toHaveLength(1);
    expect(list(comment(line(), { updated_at: "2026-12-29T20:00:00Z" }))).toHaveLength(1);
  });
  it("accepts a full pass on exactly these files, whatever the risk", () => {
    for (const risk of ["low", "medium", "high"]) expect(judge({ ...base, risk, records: list(comment(line())) }).ok, risk).toBe(true);
  });
  it("refuses without main, without a record for this tree, and when the newest record is a fail", () => {
    expect(judge({ ...base, containsMain: false, records: list(comment(line())) }).ok).toBe(false);
    expect(judge({ ...base, records: [] }).ok).toBe(false);
    expect(judge({ ...base, records: list(comment(line({ tree: sha("9") }))) }).ok).toBe(false);
    expect(judge({ ...base, records: list(comment(line()), comment(line({ result: "fail" }), { created_at: "2026-12-29T21:00:00Z" })) }).ok).toBe(false);
  });
  it("carries an earlier full pass over a main merge only below high risk and only for the same change", () => {
    const recs = list(comment(line({ tree: sha("9"), inputs: hash("9") })), comment(line({ scope: "smoke" }), { created_at: "2026-12-29T21:00:00Z" }));
    expect(judge({ ...base, records: recs, sameChange: (s: string) => s === sha("a") }).ok).toBe(true);
    expect(judge({ ...base, records: recs, sameChange: () => false }).ok).toBe(false);
    expect(judge({ ...base, risk: "high", records: recs, sameChange: () => true }).ok).toBe(false);
  });
  it("never lets a smoke record alone pass a normal change, but does for a screen-only one", () => {
    const recs = list(comment(line({ scope: "smoke" })));
    expect(judge({ ...base, records: recs }).ok).toBe(false);
    expect(judge({ ...base, screen: true, records: recs }).ok).toBe(true);
  });
  it("accepts documentation without a record", () => expect(judge({ ...base, mode: "docs", records: [] }).ok).toBe(true));
  it("ignores line numbers and blob ids when it compares changes", () => {
    const d = (n: number, l: string) => `diff --git a/x b/x\nindex ${n}..2\n@@ -${n} +1 @@ f\n-old\n+${l}`;
    expect(changeText(d(1, "new"))).toBe(changeText(d(7, "new")));
    expect(changeText(d(1, "new"))).not.toBe(changeText(d(1, "other")));
  });
  it("sees a different binary file as a different change", () => {
    const dir = mkdtempSync(join(tmpdir(), "evidence-"));
    try {
      const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=noreply@anthropic.com", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8" }).trim();
      git("init", "-q");
      const commit = (last: number) => { writeFileSync(join(dir, "a.webp"), Buffer.from([0, 1, 2, 0, last])); git("add", "."); git("commit", "-qm", "x"); return git("rev-parse", "HEAD"); };
      const [from, one, two] = [commit(1), commit(2), commit(3)];
      expect(changeText(diffOf(from, one, dir))).toBe(changeText(diffOf(from, one, dir)));
      expect(changeText(diffOf(from, one, dir))).not.toBe(changeText(diffOf(from, two, dir)));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("main push in budget mode", () => {
  const ok = { name: "ci-result", app: { id: 15368 }, conclusion: "success", started_at: "2" };
  const parents = [sha("1"), sha("2")];
  it("wants the newest real ci-result of the merged head to be green", () => {
    expect(judgeMerge({ parents, checks: [ok], gapFiles: [] }).ok).toBe(true);
    expect(judgeMerge({ parents, checks: [ok, { ...ok, conclusion: "failure", started_at: "3" }], gapFiles: [] }).ok).toBe(false);
    expect(judgeMerge({ parents, checks: [{ ...ok, conclusion: "skipped" }], gapFiles: [] }).ok).toBe(false);
    expect(judgeMerge({ parents, checks: [{ ...ok, app: { id: 1 } }], gapFiles: [] }).ok).toBe(false);
    expect(judgeMerge({ parents: [sha("1")], checks: [ok], gapFiles: [] }).ok).toBe(false);
  });
  it("refuses when the live commit is unknown instead of checking only the last merge", async () => {
    for (const since of ["", "abc1234"]) expect((await pushResult(sha("1"), since)).ok, since).toBe(false);
  });
  it("refuses a head that lacked an earlier code change of main, not one that lacked documentation", () => {
    expect(judgeMerge({ parents, checks: [ok], gapFiles: [{ filename: "docs/a.md" }] }).ok).toBe(true);
    expect(judgeMerge({ parents, checks: [ok], gapFiles: [{ filename: "worker/src/economy.ts", patch: "+x" }] }).ok).toBe(false);
  });
});

describe("local suite report", () => {
  const spec = (status: string) => ({ title: "t", tests: [{ status, projectName: "desktop", results: [{ duration: 5 }] }] });
  const state = (over = {}) => ({ scope: "full", head: sha("a"), base: sha("b"), tree: sha("c"), inputs: hash("d"), specs: ["a.spec.ts", "b.spec.ts"], results: {}, steps: Object.fromEntries(STEPS.map((s: string) => [s, { ok: true, ms: 1 }])), ...over });
  const both = { suites: [{ file: "a.spec.ts", specs: [spec("expected")] }, { file: "b.spec.ts", suites: [{ specs: [spec("skipped"), spec("expected")] }] }] };
  it("gives a record the merge check can read once every file passed", () => {
    const s = fold(state(), ["a.spec.ts", "b.spec.ts"], both);
    expect(pending(s)).toEqual([]);
    expect(parseTests(recordLine(s))[0]).toMatchObject({ tree: sha("c"), scope: "full", result: "pass", retried: 0 });
  });
  it("counts failed, flaky, missing and unloadable files as not passed and shows a second try", () => {
    for (const bad of ["unexpected", "flaky"]) expect(pending(fold(state(), ["a.spec.ts"], { suites: [{ file: "a.spec.ts", specs: [spec(bad)] }] }))).toContain("a.spec.ts");
    expect(pending(fold(state(), ["a.spec.ts"], {}))).toContain("a.spec.ts");
    expect(pending(fold(state(), ["a.spec.ts", "b.spec.ts"], { ...both, errors: [{}] }))).toHaveLength(2);
    const s = fold(fold(state(), ["a.spec.ts", "b.spec.ts"], {}), ["a.spec.ts", "b.spec.ts"], both);
    expect(recordLine(s)).toContain("retried=2");
  });
  it("gives no record for a partial or unfinished run and a fail record for a failed step or file", () => {
    const s = fold(state(), ["a.spec.ts", "b.spec.ts"], both);
    expect(recordLine({ ...s, scope: "partial" })).toBeNull();
    expect(recordLine(state())).toBeNull();
    expect(recordLine({ ...s, steps: { ...s.steps, unit: undefined } })).toBeNull();
    expect(parseTests(recordLine({ ...s, steps: { ...s.steps, unit: { ok: false, ms: 1 } } }))[0]).toMatchObject({ result: "fail" });
    expect(parseTests(recordLine(fold(state(), ["a.spec.ts"], {})))[0]).toMatchObject({ result: "fail" });
  });
});

describe("minutes", () => {
  it("rounds every job up and leaves skipped jobs out", () => {
    const j = (s: number, conclusion = "success") => ({ conclusion, started_at: "2026-12-30T00:00:00Z", completed_at: new Date(now + s * 1000).toISOString() });
    expect(billed([j(5), j(61), j(0), j(600, "skipped")])).toBe(4);
    expect(estimate([{ key: "a", runs: 10, sampled: [2, 4] }], 10)).toMatchObject({ total: 30, month: 90 });
  });
});

describe("workflow wiring of budget mode", () => {
  const read = (f: string) => readFileSync(`.github/workflows/${f}`, "utf8");
  const deploy = read("deploy.yml");
  it("judges a PR head with main's copy of the rule", () => {
    expect(deploy).toContain('git worktree add --quiet --detach "$RUNNER_TEMP/main" origin/main');
    expect(deploy).toContain('node "$RUNNER_TEMP/main/scripts/ci/evidence.mjs" "$GITHUB_SHA"');
    expect(deploy).toContain('node "$RUNNER_TEMP/main/scripts/ci/check-commit-authors.mjs" "origin/main..$GITHUB_SHA"');
  });
  it("gives a job that will be skipped another name, because GitHub counts a skipped required check as passed", () => {
    expect(deploy).toContain("name: ${{ vars.CI_BUDGET == 'on' && github.event_name != 'workflow_dispatch' && !contains(github.event.head_commit.message, '[deploy]') && 'ci-not-started (budget mode)' || 'ci-result' }}");
    expect(deploy).toContain("if: always() && (vars.CI_BUDGET != 'on' || github.event_name == 'workflow_dispatch' || (github.event_name == 'push' && contains(github.event.head_commit.message, '[deploy]')))");
  });
  it("never opens the budget lane while the variable is off", () => {
    expect(deploy).toMatch(/id: budget\n        if: vars\.CI_BUDGET == 'on' && github\.event_name == 'push'/);
    expect(deploy.match(/lane=budget/g)).toHaveLength(1);
  });
  it("a merge that is not marked for deployment cannot cancel a deployment that is running", () => {
    expect(deploy).toMatch(/group: pages-.*vars\.CI_BUDGET == 'on' && github\.event_name == 'push' && !contains\(github\.event\.head_commit\.message, '\[deploy\]'\) && github\.run_id\) \|\| 'ci'/);
  });
  it("every scheduled workflow outside the research archive knows budget mode, so a private repository cannot leak minutes", () => {
    const known = new Set(["seo-search-console.yml"]); // once a day, about 2 minutes: kept
    for (const f of readdirSync(".github/workflows")) if (/^\s+schedule:/m.test(read(f)) && !known.has(f)) expect(read(f), f).toContain("CI_BUDGET");
  });
});
