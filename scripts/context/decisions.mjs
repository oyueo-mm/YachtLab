#!/usr/bin/env node
/**
 * Decision records (D-679). Parallel PRs used to append to the end of docs/context/DECISIONS.md and collide on every
 * merge. From D-679 on, a new decision is its own file, docs/context/decisions/D-<id>.md, so two PRs never touch the
 * same lines. DECISIONS.md stays as the history up to D-678 (nothing is moved or rewritten).
 *
 *   node scripts/context/decisions.mjs check            ids are unique across both places, file names match headings
 *   node scripts/context/decisions.mjs list [--files]   one line per decision (history + files, or files only)
 *   node scripts/context/decisions.mjs show D-679       the full text of one decision
 *   node scripts/context/decisions.mjs bundle           the files' text in id order (for a generated index or the wiki)
 *
 * File format: the first line is `## D-<id>. <the decision, one paragraph>`, then a blank line and `**상태: …**`.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";

export const HISTORY = "docs/context/DECISIONS.md";
export const DIR = "docs/context/decisions";
const HEADING = /^## (D-[A-Za-z0-9][A-Za-z0-9-]*)\.\s*(.*)$/;
const FILE = /^(D-[A-Za-z0-9][A-Za-z0-9-]*)\.md$/;

/** Decision headings of the history file: [{id, line, title}]. */
export function parseHistory(text) {
  return text.split("\n").map((l, i) => ({ m: HEADING.exec(l), line: i + 1 })).filter((x) => x.m).map((x) => ({ id: x.m[1], line: x.line, title: x.m[2] }));
}

export function readFiles(dir = DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => FILE.test(f)).sort((a, b) => numeric(a) - numeric(b) || a.localeCompare(b)).map((f) => {
    const text = readFileSync(path.join(dir, f), "utf8");
    return { file: path.join(dir, f), name: FILE.exec(f)[1], text, heading: HEADING.exec(text.split("\n")[0] ?? "") };
  });
}
const numeric = (f) => Number(/D-(\d+)/.exec(f)?.[1] ?? Infinity);

/** `D-0700` and `D-700` are the same decision: numeric ids compare without leading zeros. */
export const canonicalId = (id) => id.replace(/^D-0+(?=\d)/, "D-");

/** Problems in the decision files and across history + files (empty = valid). Pure. */
export function checkAll(history, files) {
  const problems = [];
  const seen = new Map();
  for (const h of history) { const k = canonicalId(h.id); if (seen.has(k)) problems.push(`${HISTORY}:${h.line}: ${h.id} appears twice in the history (also line ${seen.get(k)})`); else seen.set(k, h.line); }
  const names = new Set();
  for (const f of files) {
    if (!f.heading) { problems.push(`${f.file}: the first line must be "## ${f.name}. <decision>"`); continue; }
    if (f.heading[1] !== f.name) problems.push(`${f.file}: file name says ${f.name} but the heading says ${f.heading[1]}`);
    if (!f.heading[2].trim()) problems.push(`${f.file}: the decision text is empty`);
    if (!/\*\*상태:/.test(f.text)) problems.push(`${f.file}: add a "**상태: …**" line (applied, planned, withdrawn)`);
    const key = canonicalId(f.name);
    if (names.has(key)) problems.push(`${f.file}: duplicate file for ${f.name} (same number as another file, leading zeros ignored)`);
    names.add(key);
    if (seen.has(key)) problems.push(`${f.file}: ${f.name} is already in ${HISTORY}:${seen.get(key)} (pick the next free number in your track's range, POLICIES §3)`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd = "check", arg] = process.argv.slice(2);
  const history = parseHistory(existsSync(HISTORY) ? readFileSync(HISTORY, "utf8") : "");
  const files = readFiles();
  if (cmd === "check") {
    const problems = checkAll(history, files);
    if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
    console.log(`DECISIONS_OK ${history.length} in history, ${files.length} in ${DIR}`);
  } else if (cmd === "list") {
    const rows = [...(process.argv.includes("--files") ? [] : history.map((h) => `${h.id}\t${h.title.slice(0, 80)}`)), ...files.map((f) => `${f.name}\t${(f.heading?.[2] ?? "").slice(0, 80)}`)];
    console.log(rows.join("\n"));
  } else if (cmd === "show" && arg) {
    const f = files.find((x) => x.name === arg);
    if (f) console.log(f.text);
    else {
      const lines = readFileSync(HISTORY, "utf8").split("\n");
      const at = history.findIndex((h) => h.id === arg);
      if (at < 0) { console.error(`${arg} not found`); process.exit(1); }
      const end = history[at + 1]?.line ?? lines.length + 1;
      console.log(lines.slice(history[at].line - 1, end - 1).join("\n").trimEnd());
    }
  } else if (cmd === "bundle") console.log(files.map((f) => f.text.trimEnd()).join("\n\n"));
  else { console.error("usage: decisions.mjs check|list [--files]|show <D-id>|bundle"); process.exit(2); }
}
