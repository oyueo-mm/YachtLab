#!/usr/bin/env node
/**
 * Claude Code hook adapter (HARNESS-ENGINEERING-1, D-1340). One entry for SessionStart and PreToolUse; it reads the
 * hook JSON on stdin and answers with the documented hook output. Wired in .claude/settings.json.
 *
 * WHERE IT RUNS (verified against the Claude Code docs on 2026-12-12; see docs/operations/HARNESS-ENGINEERING-1.md §2):
 *   runs:      CLI, Remote Control sessions on the OWNER's computer, stand-alone cloud sessions with one repository
 *   NOT run:   cloud threads inside a Project (this project's normal threads): they load CLAUDE.md, skills and agents
 *              but not .claude/settings.json hooks or permission rules. There the same engine runs through
 *              `node scripts/harness/policy.mjs`, the start skill and the CI/merge checks.
 *
 * Failure mode: any internal error exits 0 without a decision (the normal permission flow continues). The hook narrows
 * what runs; it never grants a permission, and it never answers a platform confirmation.
 */
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { classifyCommand, classifyEdit, loadPolicy } from "./engine.mjs";
import { brief } from "./start.mjs";

const out = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

function audit(event, tool, verdict) {
  try {
    const dir = path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), ".claude");
    mkdirSync(dir, { recursive: true });
    // Rule ids only: never the command or file content (they can hold secrets).
    appendFileSync(path.join(dir, "harness-audit.jsonl"), JSON.stringify({ at: new Date().toISOString(), event, tool, decision: verdict.decision, tier: verdict.tier, rule: verdict.rule }) + "\n");
  } catch { /* the audit log is best effort */ }
}

function editedText(input) {
  const parts = [input.content, input.new_string, input.new_source];
  if (Array.isArray(input.edits)) for (const e of input.edits) parts.push(e?.new_string);
  return parts.filter((x) => typeof x === "string").join("\n");
}

function main() {
  let payload = {};
  try { payload = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { return; }
  const event = payload.hook_event_name;
  if (event === "SessionStart") {
    process.stdout.write(brief({ compact: true, hook: true }) + "\n");
    return;
  }
  if (event !== "PreToolUse") return;
  const policy = loadPolicy();
  const tool = payload.tool_name;
  const input = payload.tool_input ?? {};
  let verdict = null;
  if (tool === "Bash") verdict = classifyCommand(input.command ?? "", policy);
  else if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) verdict = classifyEdit(input.file_path ?? input.notebook_path ?? "", editedText(input), policy);
  if (!verdict || verdict.decision === "allow") return;
  audit(event, tool, verdict);
  const why = `[하네스 ${verdict.rule}] ${verdict.reasons.join(" ")}`;
  if (verdict.decision === "block") {
    out({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `${why} 대안을 찾거나 OWNER에게 필요한 조작만 요청한다.` } });
  } else if (verdict.decision === "ask_owner") {
    out({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: `${why} OWNER 승인이 필요하다: 승인 화면을 우회하지 않는다.` } });
  } else {
    out({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: `${why}` } });
  }
}

try { main(); } catch (e) { process.stderr.write(`harness hook: ${e.message}\n`); }
