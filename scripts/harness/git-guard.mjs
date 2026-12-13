#!/usr/bin/env node
/**
 * Git-level guard (HARNESS-ENGINEERING-1 follow-up, D-1344). Claude Code Hooks do not run in Project cloud threads, but
 * git hooks run wherever git runs, so the harness's most important blocks are repeated here:
 *   pre-commit  staged files: blocked paths (.env, keys) and secret-looking values
 *   pre-push    never main, never a deletion, never a non-fast-forward (force) update, no secret in the pushed range
 * Install: `node scripts/harness/git-guard.mjs install` (sets core.hooksPath=.githooks; start.mjs does it). It never
 * touches user.name/user.email. `git commit --no-verify` skips local hooks, so CI repeats the secret scan
 * (tests/harness-secret-scan.test.ts) and the author check; this is a seatbelt against mistakes, not a security boundary.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { classifyEdit, loadPolicy, scanSecrets } from "./engine.mjs";

const git = (args, opts = {}) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
const ZERO = /^0+$/;

/** Pure: problems for staged files [{path, content}]. */
export function checkStaged(files, policy = loadPolicy()) {
  const problems = [];
  for (const f of files) {
    const d = classifyEdit(f.path, "", policy);
    if (d.decision === "block") problems.push(`${f.path}: ${d.reasons[0] ?? d.rule}`);
  }
  for (const h of scanSecrets(files, policy)) problems.push(`${h.path}:${h.line}: 비밀 값으로 보이는 내용(${h.rule})`);
  return problems;
}

/** Pure: problems for one pre-push ref update. `isAncestor(a, b)` answers `git merge-base --is-ancestor a b`. */
export function checkPushRef({ localRef, localSha, remoteRef, remoteSha }, isAncestor, env = process.env) {
  const problems = [];
  if (/^refs\/heads\/(main|master)$/.test(remoteRef)) problems.push(`${remoteRef}에는 push하지 않는다(PR로 병합)`);
  if (ZERO.test(localSha)) problems.push(`${remoteRef} 삭제 push는 막는다(OWNER 승인 대상)`);
  else if (!ZERO.test(remoteSha) && !isAncestor(remoteSha, localSha) && env.HARNESS_ALLOW_NON_FF !== remoteRef) problems.push(`${remoteRef}: fast-forward가 아닌 갱신(force push)은 막는다. 원격을 병합하고 다시 push한다(PR이 이미 병합된 브랜치를 다시 시작할 때만 HARNESS_ALLOW_NON_FF=${remoteRef} 로 해제)`);
  return problems;
}

function stagedFiles() {
  const names = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]).split("\0").filter(Boolean);
  const out = [];
  for (const path of names) {
    try { out.push({ path, content: git(["show", `:${path}`]) }); } catch { /* binary or unreadable */ }
  }
  return out.filter((f) => !f.content.includes("\0"));
}

function pushedAdditions(localSha, remoteSha) {
  const range = ZERO.test(remoteSha) ? `origin/main..${localSha}` : `${remoteSha}..${localSha}`;
  let diff = "";
  try { diff = git(["diff", "--unified=0", "--no-color", range]); } catch { return []; }
  const files = [];
  let cur = null;
  for (const line of diff.split("\n")) {
    const m = /^\+\+\+ b\/(.+)$/.exec(line);
    if (m) { cur = { path: m[1], content: "" }; files.push(cur); } else if (cur && /^\+(?!\+\+)/.test(line)) cur.content += `${line.slice(1)}\n`;
  }
  return files;
}

function main(argv) {
  const [cmd] = argv;
  if (cmd === "install") {
    git(["config", "core.hooksPath", ".githooks"]);
    console.log("core.hooksPath=.githooks");
    return 0;
  }
  if (cmd === "pre-commit") {
    const problems = checkStaged(stagedFiles());
    for (const p of problems) console.error(`[하네스 pre-commit] ${p}`);
    return problems.length ? 1 : 0;
  }
  if (cmd === "pre-push") {
    const input = process.env.HARNESS_PUSH_REFS ?? readStdin();
    const isAncestor = (a, b) => { try { git(["merge-base", "--is-ancestor", a, b], { stdio: "ignore" }); return true; } catch { return false; } };
    let bad = 0;
    for (const line of input.split("\n").filter(Boolean)) {
      const [localRef, localSha, remoteRef, remoteSha] = line.split(/\s+/);
      const problems = checkPushRef({ localRef, localSha, remoteRef, remoteSha }, isAncestor);
      if (!problems.length && !ZERO.test(localSha)) {
        for (const h of scanSecrets(pushedAdditions(localSha, remoteSha))) problems.push(`${h.path}:${h.line}: 비밀 값으로 보이는 내용(${h.rule})`);
      }
      for (const p of problems) console.error(`[하네스 pre-push] ${p}`);
      if (problems.length) bad += 1;
    }
    return bad ? 1 : 0;
  }
  console.error("usage: git-guard.mjs install|pre-commit|pre-push");
  return 2;
}

function readStdin() { try { return readFileSync(0, "utf8"); } catch { return ""; } }

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
