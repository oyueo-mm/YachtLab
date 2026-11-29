#!/usr/bin/env node
/**
 * D-215 (4-D): the review the owner sees on the manual run's page BEFORE the approval click (verify job summary).
 * An agent can edit the approval ledger or a release gate in a pull request; such a change can only reach production
 * through this approval, and this summary makes sure the approver sees it:
 *   - every change to the approval ledger since the last owner-approved manual release (as a diff),
 *   - every changed release control (RELEASE_CONTROLS), and guarded Worker inputs,
 *   - the policy check of this commit (new, unapproved policy is listed: approving the release approves it),
 *   - the current lock state and the live Pages build against the one entered.
 * Read-only and credential-free (GitHub token with actions:read). It fails (blocking the approval) only when it
 * cannot read what it must show.
 *
 *   node scripts/ci/release-review.mjs <prepared release dir>
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LEDGER, checkPolicy } from "./policy-gate.mjs";
import { APPROVAL_WORKFLOW, ledgerTrust } from "./policy-trust.mjs";
import { RELEASE_CONTROLS, gitConfigReader, planRelease, tomlVars } from "./worker-release-plan.mjs";
import { releaseLock } from "./worker-release-lock.mjs";
import { livePagesBuild, pagesMatches } from "./worker-public-checks.mjs";

const root = process.env.YL_REPO_ROOT ?? process.cwd();
const head = process.env.GITHUB_SHA;
const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30_000, maxBuffer: 16 << 20 });
const fileAt = (sha, path) => {
  const r = git("show", `${sha}:${path}`);
  return r.status === 0 ? r.stdout : null;
};
const out = (lines) => {
  const text = lines.join("\n") + "\n";
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
};
const fence = (text, max = 200) => {
  const lines = text.replace(/`{3,}/g, "'''").split("\n");
  return ["```diff", ...lines.slice(0, max), ...(lines.length > max ? [`… ${lines.length - max} more lines (see the commit range)`] : []), "```"];
};

async function github(path) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);
  return response.json();
}

try {
  if (!/^[0-9a-f]{40}$/.test(head ?? "")) throw new Error("GITHUB_SHA is required.");
  const manifest = JSON.parse(readFileSync(join(process.argv[2] ?? "", "release.json"), "utf8"));
  const lock = await releaseLock(github, Number(process.env.GITHUB_RUN_ID));
  const base = lock.manual?.head_sha;
  const hasBase = /^[0-9a-f]{40}$/.test(base ?? "") && git("cat-file", "-e", `${base}^{commit}`).status === 0;
  const lines = ["### What this approval covers (D-215, D-219)", ""];
  lines.push(hasBase
    ? `Compared with the last owner-approved manual release: run ${lock.manual.id}, commit \`${base}\`.`
    : "**No earlier owner-approved manual release was found:** everything below is shown in full.");
  lines.push("");

  // policy
  const ledgerText = fileAt(head, LEDGER);
  let ledger = null;
  try { ledger = JSON.parse(ledgerText ?? "null"); } catch { /* reported by checkPolicy */ }
  const vars = tomlVars(fileAt(head, "worker/wrangler.toml"));
  let manualLedger = null;
  try { manualLedger = hasBase ? JSON.parse(fileAt(base, LEDGER) ?? "null") : null; } catch { /* none */ }
  const APPROVAL_FILE = `.github/workflows/${APPROVAL_WORKFLOW}`;
  const approvedWorkflow = hasBase ? fileAt(base, APPROVAL_FILE) : null;
  const sameWorkflow = (sha) => approvedWorkflow !== null && fileAt(sha, APPROVAL_FILE) === approvedWorkflow;
  const trust = await ledgerTrust(ledger, manualLedger, github, sameWorkflow);
  const policy = vars ? checkPolicy(manifest.policy, vars, ledger, trust.trusted) : { ok: false, problems: ["worker/wrangler.toml could not be read strictly"], approved: [] };
  lines.push(policy.ok
    ? `- Policy check: **every live economy/reward policy and switch has owner approval evidence** (${policy.approved.join(", ")}).`
    : `- Policy check: **without owner approval evidence — approving this release approves it and puts it live:** ${policy.problems.join("; ")}`);
  for (const e of trust.evidence) lines.push(`- Owner approval evidence: ${e}`);
  // PR #171 verification L-3: say separately which ledger entries THIS approval makes owner-approved
  const pending = [];
  for (const [kind, key] of [["group", "groups"], ["var", "vars"]]) {
    for (const [name, list] of Object.entries(ledger?.[key] ?? {})) {
      for (const e of Array.isArray(list) ? list : []) {
        if (!trust.trusted(kind, name, e)) pending.push(`${kind === "group" ? `${name} ${String(e?.fingerprint ?? "").slice(0, 12)}` : `${name}=${JSON.stringify(e?.value)}`} (${e?.status ?? "no status"}, by ${e?.by ?? "?"}: ${String(e?.ref ?? "").slice(0, 160)})`);
      }
    }
  }
  if (pending.length) {
    lines.push(`- **Approving this release also approves these ledger entries** (no owner approval evidence yet; afterwards they count as approved for automatic releases):`);
    for (const p of pending) lines.push(`  - ${p}`);
  }

  // ledger diff
  const ledgerChanged = !hasBase || fileAt(base, LEDGER) !== ledgerText;
  if (!ledgerChanged) lines.push(`- Approval ledger \`${LEDGER}\`: unchanged.`);
  else {
    lines.push(`- **Approval ledger \`${LEDGER}\` changed.** Approving this release accepts these entries as the owner's approval. Check each \`ref\`:`, "");
    lines.push(...fence(hasBase ? git("diff", "--no-color", base, head, "--", LEDGER).stdout : (ledgerText ?? "(missing)")), "");
  }

  // release controls
  const controls = RELEASE_CONTROLS.filter((f) => f !== LEDGER && (!hasBase || fileAt(base, f) !== fileAt(head, f)));
  lines.push(controls.length
    ? `- **Release controls changed** (gates, release scripts, deploy workflows): ${controls.map((f) => `\`${f}\``).join(", ")}${hasBase ? ` — \`git diff ${base.slice(0, 12)} ${head.slice(0, 12)} -- <file>\`` : ""}`
    : "- Release controls: unchanged.");

  // guarded inputs
  if (hasBase && git("merge-base", "--is-ancestor", base, head).status === 0) {
    const changed = git("diff", "--no-renames", "--name-only", base, head).stdout.split("\n").filter(Boolean);
    const plan = planRelease(changed, manifest.inputs, gitConfigReader(git, base, head));
    lines.push(plan.guarded.length ? `- Guarded Worker inputs changed: ${plan.guarded.map((f) => `\`${f}\``).join(", ")}` : "- Guarded Worker inputs: none changed.");
    if (plan.vars.length) lines.push(`- Runtime variables changed: ${plan.vars.map((v) => `\`${v}\``).join(", ")}`);
    if (plan.migrations.length) lines.push(`- Durable Object migrations: ${plan.migrations.map((m) => `\`${m}\``).join(", ")} (rollback floor)`);
  } else if (hasBase) {
    lines.push("- **The last manual release commit is not an ancestor of this commit:** review the full history.");
  }

  // lock and Pages
  lines.push(lock.locked
    ? `- Automatic releases are currently stopped: ${lock.evidence.map((e) => e.reason).join("; ")}. A successful release here clears that.`
    : "- Automatic releases are currently open.");
  const pages = await livePagesBuild();
  const entered = process.env.PAGES_BUILD ?? "";
  if (entered) {
    lines.push(pages === entered ? `- Live Pages build: \`${pages}\` (matches the entered value).` : `- **Live Pages build is \`${pages || "unreadable"}\`, not the entered \`${entered}\`:** the release will stop before writing.`);
  } else {
    // DEVOPS-2: no value entered — the release applies the same rule as deploy-online-worker.mjs pagesCompatible():
    // this commit, an earlier main commit with only docs since, or a later main commit.
    const prefix = pages.split("-")[0] ?? "";
    const resolved = /^[0-9a-f]{7,40}$/.test(prefix) ? git("rev-parse", "--verify", "--quiet", `${prefix}^{commit}`) : { status: 1, stdout: "" };
    const pagesCommit = resolved.status === 0 ? resolved.stdout.trim() : "";
    const later = /^[0-9a-f]{40}$/.test(pagesCommit) && git("merge-base", "--is-ancestor", head, pagesCommit).status === 0;
    const compatible = !!pages && (head.startsWith(prefix) || pagesMatches(git, pages, head) || later);
    lines.push(compatible
      ? `- Live Pages build: \`${pages}\` (collected; compatible: ${head.startsWith(prefix) ? "this commit" : later ? "a later main commit" : "an earlier main commit with only docs since"}).`
      : `- **Live Pages build is \`${pages || "unreadable"}\`:** not this commit, a docs-only earlier commit or a later main commit. The release will stop before writing unless Pages catches up.`);
  }
  if (pages && !head.startsWith(pages.split("-")[0])) lines.push(`- Note: the live Pages build is not this commit \`${head.slice(0, 12)}\`. Check Worker/Pages compatibility.`);
  out(lines);
} catch (error) {
  out(["### What this approval covers (D-215, D-219)", "", `- **Could not prepare the review** (${error.message}). Do not approve; dispatch again later.`]);
  process.exitCode = 1;
}
