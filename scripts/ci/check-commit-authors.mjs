#!/usr/bin/env node
// D-228: every new commit's author and committer email must be one this repository expects.
// GitHub credits a commit to whatever account owns its email, so a placeholder such as `x@x` can put an
// unrelated account in Contributors. Checking happens on PRs (before the commit can reach main).
//
//   node scripts/ci/check-commit-authors.mjs <base>..<head>   # a PR range (CI) or origin/main..HEAD (before push)
//   node scripts/ci/check-commit-authors.mjs --all [refs|--all] # whole-history audit (historical identities only reported)
//   node scripts/ci/check-commit-authors.mjs --config         # current git identity in this checkout
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const loadPolicy = (file = path.join(here, "commit-authors.json")) => JSON.parse(readFileSync(file, "utf8"));

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

export function emailAllowed(email, policy, { historical = false } = {}) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return false;
  if (policy.emails.map((x) => x.toLowerCase()).includes(e)) return true;
  if ((policy.emailSha256 || []).includes(sha256(e))) return true;
  if ((policy.emailPatterns || []).some((p) => new RegExp(p, "i").test(e))) return true;
  if (historical && Object.prototype.hasOwnProperty.call(policy.historicalEmails || {}, e) && e !== "$comment") return true;
  return false;
}

/** commits: [{ sha, authorName, authorEmail, committerName, committerEmail, coAuthors?: string[] }] */
export function checkCommits(commits, policy, { historical = false } = {}) {
  const problems = [];
  const known = [];
  for (const c of commits) {
    const bad = [];
    if (!emailAllowed(c.authorEmail, policy, { historical })) bad.push(`author ${c.authorName} <${c.authorEmail}>`);
    if (!emailAllowed(c.committerEmail, policy, { historical })) bad.push(`committer ${c.committerName} <${c.committerEmail}>`);
    // GitHub also credits `Co-authored-by:` trailer emails in Contributors.
    for (const co of c.coAuthors || []) {
      const email = (/<([^>]*)>/.exec(co) || [, ""])[1];
      if (!emailAllowed(email, policy, { historical })) bad.push(`co-author ${co}`);
    }
    if (!bad.length) continue;
    const exception = (policy.historical || {})[c.sha];
    // A listed commit is already on main: re-listing it in a range (an old branch merged again) adds no new credit.
    if (exception && c.sha !== "$comment") known.push({ sha: c.sha, bad, note: exception });
    else problems.push({ sha: c.sha, bad });
  }
  return { problems, known };
}

const SEP = "\x1f";
export function listCommits(args, cwd = process.cwd()) {
  const RS = "\x1e";
  const fmt = `%H${SEP}%an${SEP}%ae${SEP}%cn${SEP}%ce${SEP}%(trailers:key=Co-authored-by,valueonly,separator=%x1d)${RS}`;
  const out = execFileSync("git", ["log", `--format=${fmt}`, ...args], { cwd, encoding: "utf8", maxBuffer: 64 << 20 });
  return out.split(RS).map((r) => r.replace(/^\n+/, "")).filter(Boolean).map((line) => {
    const [sha, authorName, authorEmail, committerName, committerEmail, trailers = ""] = line.split(SEP);
    const coAuthors = trailers.split("\x1d").map((t) => t.trim()).filter(Boolean);
    return { sha, authorName, authorEmail, committerName, committerEmail, coAuthors };
  });
}

export function currentIdentity(cwd = process.cwd()) {
  const get = (...a) => { try { return execFileSync("git", ["config", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
  return {
    name: get("user.name"),
    email: get("user.email"),
    // Values set in the repository's shared config override ~/.gitconfig for every worktree of this clone.
    localEmail: get("--local", "user.email"),
    localName: get("--local", "user.name"),
  };
}

function main(argv) {
  const policy = loadPolicy();
  if (argv[0] === "--config") {
    const id = currentIdentity();
    const ok = emailAllowed(id.email, policy);
    console.log(`${ok ? "ok" : "NOT ALLOWED"}: git identity ${id.name} <${id.email}>${id.localEmail ? " (set in this repository's shared .git/config)" : ""}`);
    if (!ok) console.log("Fix: git config --local --unset user.email; git config --local --unset user.name (scratch repos: use `git -c user.email=... commit` or GIT_AUTHOR_* env instead).");
    return ok ? 0 : 1;
  }
  const historical = argv[0] === "--all";
  const range = historical ? (argv.length > 1 ? argv.slice(1) : ["HEAD"]) : argv;
  if (!range.length) { console.error("usage: check-commit-authors.mjs <base>..<head> | --all [ref] | --config"); return 2; }
  const commits = listCommits(range);
  const { problems, known } = checkCommits(commits, policy, { historical });
  for (const k of known) console.log(`known (kept, D-228): ${k.sha.slice(0, 10)} ${k.bad.join("; ")}`);
  for (const p of problems) console.log(`::error title=Commit author not allowed (D-228)::${p.sha.slice(0, 10)} ${p.bad.join("; ")}`);
  console.log(`${commits.length} commit(s) checked, ${problems.length} not allowed, ${known.length} known historical.`);
  if (problems.length) {
    console.log("GitHub credits a commit to the account that owns its email. Before merge, either recreate these commits with the");
    console.log("normal identity (Claude <noreply@anthropic.com>) on a new branch/PR, or squash-merge so GitHub writes a new commit.");
    console.log("Never set user.* in a shared .git/config: worktrees share it (LESSONS L-10).");
  }
  return problems.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
