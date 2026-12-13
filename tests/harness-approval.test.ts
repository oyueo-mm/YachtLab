import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain ESM scripts without types
import { approvalRunTitle, classifyPr, loadPolicy, missingOwnerApprovals, ownerCheckApprovals } from "../scripts/harness/engine.mjs";
// @ts-expect-error plain ESM scripts without types
import { checkApproval } from "../scripts/harness/approval-check.mjs";
// @ts-expect-error plain ESM scripts without types
import { checkPushRef, checkStaged } from "../scripts/harness/git-guard.mjs";
// @ts-expect-error plain ESM scripts without types
import { evaluate } from "../scripts/ci/merge-readiness.mjs";

/** HARNESS-ENGINEERING-1 follow-up (D-1343, D-1344): protected-channel OWNER approval and git-level guard. No network. */
const policy = loadPolicy();
const SHA = "a".repeat(40);
const PR = 41;
const GATE = "permission-expansion";
const title = approvalRunTitle(policy, PR, SHA, GATE);
const goodRun = { path: policy.ownerApproval.workflow, head_branch: "main", event: "workflow_dispatch", run_attempt: 1, status: "completed", conclusion: "success", display_title: title };
const goodCheck = { name: `${policy.ownerApproval.checkNamePrefix}${GATE}`, app: { id: policy.ownerApproval.appId }, status: "completed", conclusion: "success", head_sha: SHA, external_id: "harness-approval:777" };
const ev = (checkRuns: object[], runs: object = { 777: goodRun }) => ownerCheckApprovals(checkRuns, SHA, { runs, pr: PR, policy }).map((a: { gate: string }) => a.gate);
const gates = [{ gate: GATE }];
const withMode = (mode: string) => ({ ...policy, ownerApproval: { ...policy.ownerApproval, mode } });

describe("OWNER approval through the protected channel (D-1343)", () => {
  it("accepts a check run that the approval workflow made, read back from its run", () => {
    expect(ev([goodCheck])).toEqual([GATE]);
  });

  it.each([
    ["created by another app (a user, a bot or a PR workflow's own app)", { ...goodCheck, app: { id: 1 } }],
    ["not completed", { ...goodCheck, status: "in_progress" }],
    ["not successful", { ...goodCheck, conclusion: "failure" }],
    ["for another head commit", { ...goodCheck, head_sha: "b".repeat(40) }],
    ["named like another gate prefix", { ...goodCheck, name: `harness-owner-approval ${GATE}` }],
    ["without the run reference", { ...goodCheck, external_id: "" }],
    ["pointing at a run that is not loaded", { ...goodCheck, external_id: "harness-approval:999" }],
  ])("rejects a check run %s", (_why, check) => {
    expect(ev([check])).toEqual([]);
  });

  it.each([
    ["another workflow file", { path: ".github/workflows/policy-approval.yml" }],
    ["a branch that is not main", { head_branch: "claude/x" }],
    ["a push or pull_request event", { event: "pull_request" }],
    ["a re-run attempt", { run_attempt: 2 }],
    ["an unfinished run", { status: "in_progress", conclusion: null }],
    ["a failed run (the OWNER refused or the check job failed)", { conclusion: "failure" }],
    ["a run for another PR", { display_title: approvalRunTitle(policy, 42, SHA, GATE) }],
    ["a run for another head", { display_title: approvalRunTitle(policy, PR, "b".repeat(40), GATE) }],
    ["a run for another gate", { display_title: approvalRunTitle(policy, PR, SHA, "new-cost") }],
  ])("rejects a check run whose run is %s", (_why, patch) => {
    expect(ev([goodCheck], { 777: { ...goodRun, ...patch } })).toEqual([]);
  });

  it("needs the PR number, so a run cannot be reused for another PR", () => {
    expect(ownerCheckApprovals([goodCheck], SHA, { runs: { 777: goodRun }, pr: null, policy })).toEqual([]);
  });

  it("modes: marker ignores the channel, check-only ignores markers, marker-or-check takes either", () => {
    const marker = { author_association: "OWNER", created_at: "2026-12-13T00:00:00Z", body: `YACHTLAB-OWNER-APPROVAL sha=${SHA} gate=${GATE} ref=cmsg_x` };
    const opts = (mode: string, extra = {}) => ({ policy: withMode(mode), checkRuns: [goodCheck], runs: { 777: goodRun }, pr: PR, ...extra });
    expect(missingOwnerApprovals(gates, [], SHA, opts("marker"))).toEqual([GATE]);
    expect(missingOwnerApprovals(gates, [marker], SHA, opts("marker"))).toEqual([]);
    expect(missingOwnerApprovals(gates, [marker], SHA, opts("check-only", { checkRuns: [] }))).toEqual([GATE]);
    expect(missingOwnerApprovals(gates, [], SHA, opts("check-only"))).toEqual([]);
    expect(missingOwnerApprovals(gates, [marker], SHA, opts("marker-or-check", { checkRuns: [] }))).toEqual([]);
    expect(missingOwnerApprovals(gates, [], SHA, opts("marker-or-check"))).toEqual([]);
  });

  it("merge-readiness releases a gated PR on the check run and tells the OWNER which run to approve otherwise", () => {
    const pr = { number: PR, state: "open", draft: false, merged: false, mergeable: true, mergeable_state: "clean", head: { sha: SHA }, labels: [] };
    const ci = { name: "ci-result", status: "completed", conclusion: "success", started_at: "2026-12-13T00:00:00Z", completed_at: "2026-12-13T00:10:00Z" };
    const verify = { author_association: "OWNER", created_at: "2026-12-13T00:20:00Z", body: `YACHTLAB-VERIFY sha=${SHA} risk=high result=pass blockers=0` };
    const files = [{ filename: ".github/workflows/x.yml", status: "modified", patch: "@@\n+  contents: write" }];
    const waiting = evaluate({ pr, files, checkRuns: [ci], comments: [verify] });
    expect(waiting.waiting.map((w: { code: string }) => w.code)).toContain("owner-approval-missing");
    expect(waiting.waiting.find((w: { code: string }) => w.code === "owner-approval-missing").text).toContain(`pr=${PR}`);
    const ready = evaluate({ pr, files, checkRuns: [ci, goodCheck], comments: [verify], approvalRuns: { 777: goodRun } });
    expect(ready.state).toBe("ready");
    // a forged check run without a readable run does not release the PR
    expect(evaluate({ pr, files, checkRuns: [ci, goodCheck], comments: [verify], approvalRuns: {} }).state).toBe("waiting");
  });
});

describe("approval pre-flight (approval-check)", () => {
  const files = [{ filename: ".github/workflows/x.yml", status: "modified", patch: "@@\n+  contents: write" }];
  const prData = { state: "open", merged: false, head: { sha: SHA }, changed_files: 1 };
  it("passes only for an open PR at that head that really needs the gate", () => {
    expect(checkApproval({ pr: "41", sha: SHA, gate: GATE, prData, files, policy })).toEqual([]);
    expect(checkApproval({ pr: "41", sha: SHA, gate: "new-cost", prData, files, policy }).join()).toContain("does not need");
    expect(checkApproval({ pr: "41", sha: "b".repeat(40), gate: GATE, prData, files, policy }).join()).toContain("head");
    expect(checkApproval({ pr: "41", sha: SHA, gate: GATE, prData: { ...prData, state: "closed" }, files, policy }).join()).toContain("not open");
    expect(checkApproval({ pr: "41", sha: SHA, gate: GATE, prData: { ...prData, changed_files: 5 }, files, policy }).join()).toContain("incomplete");
    expect(checkApproval({ pr: "x", sha: "short", gate: "nope", prData, files, policy }).length).toBeGreaterThan(1);
  });
});

describe("the approval channel cannot be weakened quietly", () => {
  const gateOf = (filename: string, patch: string) => classifyPr([{ filename, status: "modified", patch }], policy).ownerGates.map((g: { gate: string }) => g.gate);
  it("flags a revert to marker-only, a changed app id or Environment, and any edit of the workflow", () => {
    expect(gateOf("harness/policy.json", '@@\n-    "mode": "marker-or-check",\n+    "mode": "marker",')).toContain("policy-weakening");
    expect(gateOf("harness/policy.json", '@@\n-    "appId": 15368,\n+    "appId": 1,')).toContain("policy-weakening");
    expect(gateOf("harness/policy.json", '@@\n-    "environment": "policy-approval",\n+    "environment": "dev",')).toContain("policy-weakening");
    expect(gateOf("harness/policy.json", '@@\n-    "mode": "marker-or-check",\n+    "mode": "check-only",')).toEqual([]);
    expect(gateOf(".github/workflows/harness-approval.yml", "@@\n-    environment: policy-approval\n+    environment: x")).toContain("policy-weakening");
    expect(gateOf(".github/workflows/harness-approval.yml", "@@\n+      continue-on-error: true")).toContain("policy-weakening");
    expect(gateOf(".github/workflows/harness-approval.yml", "@@\n+  pull_request:")).toContain("policy-weakening");
  });

  const wf = readFileSync(".github/workflows/harness-approval.yml", "utf8");
  it("the workflow is manual, runs from main, waits in the approval Environment, and only the approve job can write", () => {
    expect(wf).toMatch(/^on:\n {2}workflow_dispatch:/m);
    expect(wf).not.toMatch(/^\s*(pull_request|pull_request_target|push|schedule|workflow_run)\s*:/m);
    const [head, approve] = wf.split(/^ {2}approve:/m);
    expect(approve).toMatch(/environment: policy-approval/);
    expect(approve).toMatch(/checks: write/);
    expect(head).not.toMatch(/:\s*write\b/);
    expect(wf.match(/checks: write/g)).toHaveLength(1);
    expect(wf).toContain("github.ref == 'refs/heads/main'");
  });
  it("its run-name renders the exact title that merge-readiness expects", () => {
    const runName = /^run-name: "(.*)"$/m.exec(wf)![1];
    const rendered = runName.replace("${{ inputs.pr }}", String(PR)).replace("${{ inputs.sha }}", SHA).replace("${{ inputs.gate }}", GATE);
    expect(rendered).toBe(title);
  });
  it("its check run name and external id match what the engine reads", () => {
    expect(wf).toContain(`harness-owner-approval: $GATE`);
    expect(wf).toContain("harness-approval:$RUN_ID");
    expect(policy.ownerApproval.workflow).toBe(".github/workflows/harness-approval.yml");
  });
});

describe("git-level guard (D-1344)", () => {
  it("blocks secrets and blocked paths in staged files", () => {
    const secret = `const t = "github_pat_${"A1b2C3d4E5".repeat(4)}";`;
    expect(checkStaged([{ path: "src/a.ts", content: "const a = 1;" }], policy)).toEqual([]);
    expect(checkStaged([{ path: "src/a.ts", content: secret }], policy)).toHaveLength(1);
    expect(checkStaged([{ path: ".env", content: "A=1" }], policy)).toHaveLength(1);
  });
  it("blocks main, deletions and force updates, and explains the narrow override", () => {
    const anc = (yes: boolean) => () => yes;
    const ref = (o: object) => ({ localRef: "refs/heads/x", localSha: "1".repeat(40), remoteRef: "refs/heads/claude/x", remoteSha: "2".repeat(40), ...o });
    expect(checkPushRef(ref({}), anc(true), {})).toEqual([]);
    expect(checkPushRef(ref({ remoteRef: "refs/heads/main" }), anc(true), {})).toHaveLength(1);
    expect(checkPushRef(ref({ localSha: "0".repeat(40) }), anc(true), {})).toHaveLength(1);
    expect(checkPushRef(ref({}), anc(false), {})).toHaveLength(1);
    expect(checkPushRef(ref({}), anc(false), { HARNESS_ALLOW_NON_FF: "refs/heads/claude/x" })).toEqual([]);
    expect(checkPushRef(ref({ remoteSha: "0".repeat(40) }), anc(false), {})).toEqual([]);
  });
  it("a real commit with a secret is refused by the pre-commit hook, a clean one passes", () => {
    const dir = mkdtempSync(join(tmpdir(), "guard-"));
    try {
      const run = (args: string[], env = {}) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: dir, encoding: "utf8", stdio: "pipe", env: { ...process.env, HARNESS_ROOT: process.cwd(), ...env } });
      run(["init", "-q"]);
      run(["config", "core.hooksPath", join(process.cwd(), ".githooks")]);
      writeFileSync(join(dir, "ok.txt"), "hello\n");
      run(["add", "."]);
      run(["commit", "-qm", "ok"]);
      writeFileSync(join(dir, "bad.ts"), `const t = "github_pat_${"A1b2C3d4E5".repeat(4)}";\n`);
      run(["add", "."]);
      let failed = false;
      try { run(["commit", "-qm", "bad"]); } catch (e) { failed = true; expect(String((e as { stderr?: string }).stderr)).toContain("[하네스 pre-commit]"); }
      expect(failed).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
