import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { gitFiles, screenOnly } from "../scripts/ci/screen-lane.mjs";
// @ts-expect-error plain ESM script without types
import { evaluate } from "../scripts/ci/merge-readiness.mjs";
// @ts-expect-error plain ESM script without types
import { mergeStep } from "../scripts/ci/merge-watch.mjs";
// @ts-expect-error plain ESM script without types
import { missingFromHead } from "../scripts/ci/delivery-api.mjs";
// @ts-expect-error plain ESM script without types
import { afterMergeRed } from "../scripts/ci/stall-watch.mjs";
// @ts-expect-error plain ESM script without types
import { workerInputs } from "../scripts/ci/worker-release-plan.mjs";

const f = (filename: string, patch = "+const a = 1;", status = "modified", source = "") => ({ filename, patch, status, source });
const screen = (...files: object[]) => screenOnly(files).screen;

describe("screen-only lane (DEVOPS-10)", () => {
  it("screens, graphics, wording and their art sources qualify", () => {
    expect(screen(f("src/play/SoloGame.tsx"), f("src/play/nextgfx/scenes/a.ts"), f("src/design/notices.css", "+.a{}"), f("tests/ui/solo.spec.ts"), f("docs/context/tasks/X.json", "+{}"), f("scripts/art3d/a.py"), f("docs/context/POLICIES.md", "+| | | D-1 | X |"), f("src/i18n/collection7-ko.ts", '+  "board.x": ["구름", "빛"],'))).toBe(true);
  });
  it("money, login, admin, personal data, online play, server, build and rule files never qualify, even beside a screen change", () => {
    for (const p of ["src/admin/screens/A.tsx", "src/identity/a.ts", "src/economy/live/catalog.ts", "src/online/room.ts", "src/play/OnlineGame.tsx", "src/shell/shop/A.tsx", "src/shell/SettingsDialog.tsx", "src/legal/content/privacy.md", "src/engine.ts", "src/App.tsx", "src/replay.ts", "worker/src/a.ts", ".github/workflows/deploy.yml", "scripts/ci/screen-lane.mjs", "harness/policy.json", "AGENTS.md", "package.json", "public/client-contract.json", "index.html"])
      expect(screen(f("src/play/SoloGame.tsx"), f(p)), p).toBe(false);
  });
  it("a screen file that touches storage, network or coins, an unreadable diff or a removed test is not screen-only", () => {
    expect(screen(f("src/play/SoloGame.tsx", "+localStorage.setItem('a', 'b')"))).toBe(false);
    expect(screen(f("src/play/SoloGame.tsx", "-await fetch(url)"))).toBe(false);
    expect(screen(f("src/play/SoloGame.tsx", "+const coins = 3;"))).toBe(false);
    expect(screen(f("src/play/SoloGame.tsx", "+// coins fall like petals"))).toBe(true);
    expect(screen(f("src/play/a.css", '+a{background:url("https://x.test/p.png")}'))).toBe(false);
    expect(screen({ filename: "src/play/SoloGame.tsx" })).toBe(false);
    expect(screen(f("src/play/SoloGame.tsx"), f("tests/ui/solo.spec.ts", "-x", "removed"))).toBe(false);
    expect(screen()).toBe(false);
    expect(screen(f("docs/a.md"))).toBe(false); // nothing a user sees: its own cheap lane
  });
  it("the ways the first version let sensitive changes through (independent verification of #886)", () => {
    const bad = [
      f("src/i18n/ads.ts"), f("src/i18n/draw.ts"), f("src/i18n/login.ts"), f("src/lab/lab-gate.ts"),
      f("src/i18n/collection7-ko.ts", '+  "x": "확률이 두 배예요",'), f("src/i18n/collection7-ko.ts", "+export const a = run();"),
      f("src/play/a.tsx", "+  void claimReward(id);"), f("src/play/a.tsx", "+  setCoins(9); saveToken(t);"), f("src/play/a.tsx", "+  void submitOfflineGame(s, h);"),
      f("src/play/a.tsx", '+/* */ fetch("https://x.test");'), f("src/play/a.tsx", "+  * fetch(u)"), f("src/play/a.tsx", '+  window["fe"+"tch"](u);'),
      f("src/play/a.tsx", "+const a = 1;", "modified", 'import { claim } from "../economy/live/client";'),
      f("public/icons/a.svg", "+<svg/>", "modified", "<svg><script>1</script></svg>"),
      { ...f("src/play/ledger.ts"), previous_filename: "src/economy/live/ledger.ts" },
      { ...f("src/lab/x.ts"), previous_filename: "worker/src/economy.ts" },
      f("tests/economy-ledger.test.ts"), f("tests/ui/shop.spec.ts"), f("tests/ui/solo.spec.ts", "-  expect(a).toBe(1);"),
      f("docs/legal/privacy.md"), f("docs/context/POLICIES.md", "+| 정책 |"),
    ];
    for (const b of bad) expect(screen(f("src/play/SoloGame.tsx"), b), `${b.filename} ${b.patch}`).toBe(false);
    expect(screen({ filename: "src/play/a.tsx", patch: "+1", status: "modified" })).toBe(false); // text not read
    expect(evaluate({ pr: { ...pr, base: { ref: "dev" } }, files: [f("src/play/a.tsx")], checkRuns: green, comments: [] }).screen).toBe(false);
  });
  it("reservation rows qualify; dropping a row, switching a screen test off or changing a unit test does not", () => {
    const s = f("src/play/SoloGame.tsx");
    const row = (a: string) => f("docs/context/POLICIES.md", a);
    expect(screen(s, row("-| | | D-1 | X |\n+| | | D-1 | X, Y |"), f("tests/ui/solo.spec.ts", "-expect(a).toBe(1);\n+expect(a).toBe(2);"))).toBe(true);
    for (const b of [
      row("-| | | D-1 | X |"),
      f("tests/ui/solo.spec.ts", '+test.skip("x", () => {});'), f("tests/ui/solo.spec.ts", "+test.fixme();"), f("tests/ui/solo.spec.ts", '+test.only("x", f);'),
      f("tests/ui/solo.spec.ts", '+test["skip"]("x", f);'), f("tests/ui/solo.spec.ts", "+  return;"),
      f("tests/ui/solo.spec.ts", "-  expect(a).toBe(1);\n+  // expect(a).toBe(1);"),
      f("tests/ui/solo.spec.ts", "+1", "modified", 'import { x } from "../../src/economy/live/catalog";'),
      f("tests/ui/solo.spec.ts", "+1", "modified", 'import { w } from "../helpers/wrangler";'),
      f("tests/board-stills.test.ts"), f("tests/lab-gate-client.test.ts"), f("tests/engine.test.ts"), f("tests/helpers/wrangler.ts"),
    ]) expect(screen(s, b), `${b.filename} ${b.patch} ${b.source}`).toBe(false);
  });
  it("no file bundled into the Worker takes the screen path with a code change", async () => {
    const bundled: string[] = await workerInputs();
    expect(bundled.filter((p) => screen(f(p)))).toEqual([]);
  });
  it("a skipped after-merge run does not hide an earlier failure", () => {
    const r = (head_sha: string, conclusion: string, created_at: string, ran_tests = false) => ({ status: "completed", conclusion, head_sha, created_at, ran_tests });
    expect(afterMergeRed([r("bad", "failure", "1"), r("normal", "success", "2")])?.sha).toBe("bad");
    expect(afterMergeRed([r("bad", "failure", "1"), r("fix", "success", "2", true)])).toBeNull();
  });
  it("reads the change from git the same way", () => {
    const dir = mkdtempSync(join(tmpdir(), "screen-"));
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", ...a], { cwd: dir, encoding: "utf8" }).trim();
    git("init", "-q");
    mkdirSync(join(dir, "src/play"), { recursive: true });
    writeFileSync(join(dir, "src/play/a.tsx"), "export const a = 1;\n");
    git("add", "-A"); git("commit", "-qm", "a");
    const base = git("rev-parse", "HEAD");
    writeFileSync(join(dir, "src/play/a.tsx"), "export const a = 2;\n");
    git("add", "-A"); git("commit", "-qm", "b");
    expect(screenOnly(gitFiles(base, git("rev-parse", "HEAD"), dir)).screen).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });

  const pr = { number: 1, state: "open", head: { sha: "a".repeat(40) }, mergeable: true, mergeable_state: "clean", labels: [] };
  const green = [{ name: "ci-result", status: "completed", conclusion: "success", started_at: "2026-12-24T00:00:00Z" }];
  const run = (files: object[], extra: object = {}) => evaluate({ pr, files, checkRuns: green, comments: [], missing: { matters: true }, ...extra });
  it("merge readiness: a screen PR needs no record and no update; a normal PR needs both", () => {
    const s = run([f("src/play/SoloGame.tsx")]);
    expect([s.state, s.screen]).toEqual(["ready", true]);
    const n = run([f("src/replay.ts")]);
    expect(n.waiting.map((w: { code: string }) => w.code).sort()).toEqual(["behind", "verification-missing"]);
    expect(run([f("src/play/SoloGame.tsx")], { pr: { ...pr, changed_files: 2 } }).screen).toBe(false);
    expect(run([f("src/play/SoloGame.tsx")], { pr: { ...pr, mergeable_state: "behind" } }).waiting[0].code).toBe("behind"); // GitHub still enforces it
  });
  it("what main gained matters unless all of it is screen-only", async () => {
    const get = (files: object[], ahead = 1) => async (path: string) => (path.includes("/contents/") ? { encoding: "base64", content: "" } : { ahead_by: ahead, files });
    const p = { state: "open", head: { sha: "x" }, base: { ref: "main" } };
    expect((await missingFromHead("o/r", p, get([], 0))).matters).toBe(false);
    expect((await missingFromHead("o/r", p, get([f("src/play/a.tsx")]))).matters).toBe(false);
    expect((await missingFromHead("o/r", p, get([f("worker/src/a.ts")]))).matters).toBe(true);
    expect((await missingFromHead("o/r", p, get([]))).matters).toBe(true);
    expect((await missingFromHead("o/r", p, async () => { throw new Error("x"); })).matters).toBe(true);
  });
  it("auto-merge is armed for screen PRs only; a normal PR is merged once ready", () => {
    expect(mergeStep({ screen: true, state: "waiting", blockers: [], waiting: [{}] })).toBe("arm");
    expect(mergeStep({ screen: true, state: "ready", blockers: [], waiting: [] })).toBe("merge");
    expect(mergeStep({ screen: false, state: "waiting", blockers: [], waiting: [{}] })).toBe("wait");
    expect(mergeStep({ screen: false, state: "ready", blockers: [], waiting: [] })).toBe("merge");
  });
  it("the workflows: the rule is the base commit's copy, and the full suite runs after a screen merge", () => {
    const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
    expect(yml).toContain('git show "$BASE:scripts/ci/screen-lane.mjs"');
    const after = readFileSync(".github/workflows/after-merge.yml", "utf8");
    expect(after).not.toMatch(/: write\b/);
    expect(after).toContain("npm test");
    expect(after).toContain("shard: [1, 2, 3, 4, 5, 6, 7, 8]");
    const checks = (y: string) => y.slice(y.indexOf("          npm run preview"), y.indexOf('            exit "$rc"'));
    expect(checks(after)).toBe(checks(yml)); // the same browser phases as the required suite
  });
});
