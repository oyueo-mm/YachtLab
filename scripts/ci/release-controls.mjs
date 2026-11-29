#!/usr/bin/env node
/**
 * D-219 (PR #171 verification H-2): the release-control check, run with the code of the LAST OWNER-APPROVED manual
 * release, not with the candidate's. The automatic workflow checks that commit out in a separate worktree and runs
 * this file from there:
 *
 *   node <approved worktree>/scripts/ci/release-controls.mjs <approved sha> <candidate sha>
 *
 * RELEASE_CONTROLS comes from the approved worktree's own worker-release-plan.mjs, so a candidate that shortens the
 * list or weakens a check still differs in a file of the approved list and stops. When nothing differs, every control
 * file of the candidate (including the list itself, the trust and policy checks and the orchestrator) is byte-identical
 * to what the owner approved, so the candidate's own checks that run next are the approved ones.
 * What this cannot cover: the workflow step that calls it (`.github/workflows/deploy-online-worker-auto.yml`) is
 * itself the trust root; deleting the step is caught only by review and the owner's CODEOWNERS/ruleset setting.
 * Exits 1 on any difference or read error (fail closed). Reads git only; no network, no credentials.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { RELEASE_CONTROLS } from "./worker-release-plan.mjs";

const SHA = /^[0-9a-f]{40}$/;

/** Control files that differ between the two commits (a file missing on one side differs). */
export function controlsDrift(git, approved, head, controls = RELEASE_CONTROLS) {
  const at = (sha, path) => {
    const r = git("show", `${sha}:${path}`);
    return r.status === 0 ? r.stdout : null;
  };
  return controls.filter((f) => at(approved, f) === null || at(approved, f) !== at(head, f));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [approved, head] = process.argv.slice(2);
  const git = (...args) => spawnSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const summary = (lines) => {
    const text = ["### Release controls (D-219, checked with the approved release's own code)", "", ...lines, ""].join("\n");
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
  };
  let drift;
  try {
    if (!SHA.test(approved ?? "") || !SHA.test(head ?? "")) throw new Error("usage: release-controls.mjs <approved sha> <candidate sha>");
    for (const sha of [approved, head]) if (git("cat-file", "-e", `${sha}^{commit}`).status !== 0) throw new Error(`commit ${sha} is not available`);
    drift = controlsDrift(git, approved, head);
  } catch (error) {
    summary([`- **Stopped:** the release controls could not be compared (${error.message}). Use the manual workflow.`]);
    process.exit(1);
  }
  if (drift.length) {
    summary([`- **Stopped:** release controls changed since the last owner-approved manual release \`${approved.slice(0, 12)}\`: ${drift.map((f) => `\`${f}\``).join(", ")}. Release with the manual workflow; the owner's approval there covers them.`]);
    process.exit(1);
  }
  summary([`- Unchanged since the last owner-approved manual release \`${approved.slice(0, 12)}\` (${RELEASE_CONTROLS.length} files).`]);
}
