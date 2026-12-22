#!/usr/bin/env node
/**
 * Harness policy CLI (HARNESS-ENGINEERING-1, D-1340). The same engine the hooks and the merge checks use, callable from
 * any thread (cloud Project threads run no hooks, so this is how they ask "is this allowed?" before acting).
 *
 *   node scripts/harness/policy.mjs command '<shell command>'     exit 0 allow/verify · 3 ask_owner · 4 block
 *   node scripts/harness/policy.mjs edit <path> [--content-file f] exit 0 allow/verify · 4 block
 *   node scripts/harness/policy.mjs pr <number> [--json]          PR risk + OWNER gates + missing OWNER approvals (needs gh)
 *   node scripts/harness/policy.mjs principles [--check|--write]  keep the AGENTS.md §16 principle block in sync
 *   node scripts/harness/policy.mjs rules                         list rules
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { classifyCommand, classifyEdit, classifyPr, loadPolicy, missingOwnerApprovals } from "./engine.mjs";
import { principlesMarkdown } from "./start.mjs";
import { cli as accessCli } from "./access.mjs";
import { cli as judgmentCli } from "./judgment.mjs";
import { cli as modelsCli } from "./models.mjs";
import { readTasks } from "./start.mjs";

export const AGENTS_FILE = fileURLToPath(new URL("../../AGENTS.md", import.meta.url));
export const BEGIN = "<!-- harness:principles:begin (생성: node scripts/harness/policy.mjs principles --write, 원본 harness/policy.json) -->";
export const END = "<!-- harness:principles:end -->";

export function renderBlock(policy = loadPolicy()) {
  return `${BEGIN}\n${principlesMarkdown(policy)}\n${END}`;
}

/** Returns the AGENTS.md text with the principle block replaced (or null when the markers are missing). */
export function syncAgents(text, policy = loadPolicy()) {
  const a = text.indexOf("<!-- harness:principles:begin");
  const b = text.indexOf(END);
  if (a < 0 || b < a) return null;
  return text.slice(0, a) + renderBlock(policy) + text.slice(b + END.length);
}

const verdictLine = (v) => `${v.decision} tier=${v.tier}${v.rule ? ` rule=${v.rule}` : ""}${v.reasons.length ? `\n  - ${v.reasons.join("\n  - ")}` : ""}`;
const EXIT = { allow: 0, verify: 0, ask_owner: 3, block: 4 };

async function main(argv) {
  const [cmd, ...rest] = argv;
  const policy = loadPolicy();
  if (cmd === "command") { const v = classifyCommand(rest.join(" "), policy); console.log(verdictLine(v)); return EXIT[v.decision]; }
  if (cmd === "edit") {
    const i = rest.indexOf("--content-file");
    const content = i >= 0 ? readFileSync(rest[i + 1], "utf8") : "";
    const v = classifyEdit(rest[0], content, policy); console.log(verdictLine(v)); return EXIT[v.decision];
  }
  if (cmd === "pr") {
    const n = Number(rest.find((x) => /^\d+$/.test(x)));
    if (!n) { console.error("usage: policy.mjs pr <number> [--json]"); return 2; }
    const { loadPr } = await import("../ci/delivery-api.mjs");
    const repo = process.env.GITHUB_REPOSITORY || "oyueo-mm/YachtLab";
    const l = await loadPr(repo, n);
    const r = classifyPr(l.files, policy);
    const missing = missingOwnerApprovals(r.ownerGates, l.comments, l.pr.head?.sha);
    if (rest.includes("--json")) console.log(JSON.stringify({ number: n, ...r, missingOwnerApprovals: missing }, null, 2));
    else {
      console.log(`#${n} risk=${r.risk} (pr-risk ${r.base}) protected=${r.protectedTouched.length} ownerGates=${r.ownerGates.length} missingApprovals=${missing.join(",") || "-"}`);
      for (const x of r.reasons) console.log(`  - ${x}`);
      for (const g of r.ownerGates) console.log(`  OWNER 게이트 ${g.gate}: ${g.text}`);
    }
    return missing.length ? 1 : 0;
  }
  if (cmd === "principles") {
    const text = readFileSync(AGENTS_FILE, "utf8");
    const next = syncAgents(text, policy);
    if (next === null) { console.error("AGENTS.md에 harness:principles 표식이 없습니다."); return 1; }
    if (rest.includes("--write")) { if (next !== text) writeFileSync(AGENTS_FILE, next); console.log(next === text ? "AGENTS.md 원칙 블록 최신" : "AGENTS.md 원칙 블록 갱신"); return 0; }
    if (rest.includes("--check")) { if (next !== text) { console.error("AGENTS.md 원칙 블록이 harness/policy.json과 다릅니다: policy.mjs principles --write"); return 1; } console.log("AGENTS.md 원칙 블록 일치"); return 0; }
    console.log(principlesMarkdown(policy)); return 0;
  }
  if (cmd === "rules") {
    for (const r of policy.commandRules) console.log(`${r.decision.padEnd(9)} ${r.id.padEnd(28)} ${r.why}`);
    return 0;
  }
  if (cmd === "access") return accessCli(rest, policy, () => readTasks());
  if (cmd === "judgment") return judgmentCli(rest, policy);
  if (cmd === "models") return modelsCli(rest, policy, () => readTasks());
  console.error("usage: policy.mjs command|edit|pr|principles|rules|access|judgment|models …");
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(await main(process.argv.slice(2)));
