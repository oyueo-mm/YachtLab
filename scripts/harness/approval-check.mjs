#!/usr/bin/env node
/**
 * Pre-flight for the OWNER approval workflow (D-1343). Runs in the `check` job, before anything waits for the OWNER:
 * it refuses an approval that would be meaningless or wrong, so the OWNER's single click is never spent on a typo.
 *
 *   node scripts/harness/approval-check.mjs <pr> <sha> <gate>
 *
 * Uses main's copy of the engine (the workflow runs from main), never the PR's. Needs GH_TOKEN with pull-requests:read.
 */
import { execFileSync } from "node:child_process";
import { classifyPr, loadPolicy } from "./engine.mjs";

/** Pure: returns a list of problems (empty = the approval may proceed). */
export function checkApproval({ pr, sha, gate, prData, files, policy = loadPolicy() }) {
  const problems = [];
  if (!/^\d+$/.test(String(pr))) problems.push("pr must be a number");
  if (!/^[0-9a-f]{40}$/.test(String(sha))) problems.push("sha must be a full 40-hex commit id");
  if (!Object.hasOwn(policy.ownerGates, gate)) problems.push(`unknown gate: ${gate}`);
  if (problems.length) return problems;
  if (prData.state !== "open" || prData.merged) problems.push("the PR is not open");
  if (prData.head?.sha !== sha) problems.push(`the PR head is ${prData.head?.sha}, not ${sha} (approvals are bound to one commit)`);
  if (!Number.isInteger(prData.changed_files) || prData.changed_files > (files?.length ?? 0)) problems.push("the changed file list is incomplete, so the gates cannot be computed");
  const needed = classifyPr(files ?? [], policy).ownerGates.map((g) => g.gate);
  if (!needed.includes(gate)) problems.push(`this PR does not need the ${gate} gate (needs: ${[...new Set(needed)].join(", ") || "none"})`);
  return problems;
}

function gh(path) {
  const out = execFileSync("gh", ["api", "--paginate", "-H", "Accept: application/vnd.github+json", path], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [pr, sha, gate] = process.argv.slice(2);
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo || !/^\d+$/.test(pr ?? "")) { console.error("usage: approval-check.mjs <pr> <sha> <gate> (GITHUB_REPOSITORY and GH_TOKEN set)"); process.exit(2); }
  const prData = JSON.parse(execFileSync("gh", ["api", `repos/${repo}/pulls/${pr}`], { encoding: "utf8" }));
  const files = [];
  for (let page = 1; page <= 30; page += 1) {
    const part = JSON.parse(gh(`repos/${repo}/pulls/${pr}/files?per_page=100&page=${page}`).replace(/\]\s*\[/g, ","));
    files.push(...part);
    if (part.length < 100) break;
  }
  const problems = checkApproval({ pr, sha, gate, prData, files });
  if (problems.length) { for (const p of problems) console.error(`REFUSED: ${p}`); process.exit(1); }
  console.log(`OK: PR #${pr} at ${sha.slice(0, 7)} needs the ${gate} gate; waiting for the Environment reviewer.`);
}
