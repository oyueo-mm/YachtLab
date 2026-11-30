/**
 * Small GitHub REST reader for the delivery scripts (DEVOPS-5). Uses the `gh` CLI, which carries the right
 * credentials and proxy settings in Actions and in the agent environments. REST only (GraphQL is refused in agent
 * environments), and explicit `page=N` paging (`--paginate` can stop silently after the first page).
 * Read-only except `ghWrite`, which the callers use for the few documented writes (update-branch, auto-merge).
 */
import { execFileSync } from "node:child_process";
import { TRUSTED, parseVerification, findVerification, samePrChange } from "./merge-readiness.mjs";

export function ghGet(path, { maxPages = 1 } = {}) {
  const out = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const sep = path.includes("?") ? "&" : "?";
    const url = maxPages > 1 ? `${path}${sep}per_page=100&page=${page}` : path;
    const raw = execFileSync("gh", ["api", "-X", "GET", url], { encoding: "utf8", maxBuffer: 64 << 20 });
    const data = JSON.parse(raw);
    const rows = Array.isArray(data) ? data : data && typeof data === "object" ? (Object.values(data).find(Array.isArray) ?? [data]) : [];
    if (maxPages === 1) return data;
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

export function ghWrite(method, path, fields = {}) {
  const args = ["api", "-X", method, path];
  for (const [k, v] of Object.entries(fields)) args.push("-f", `${k}=${v}`);
  return execFileSync("gh", args, { encoding: "utf8" });
}

/** Everything merge-readiness.evaluate needs for one PR. */
export async function loadPr(repo, n) {
  let pr = ghGet(`repos/${repo}/pulls/${n}`);
  // GitHub computes mergeability lazily: the first read of a fresh PR can say null.
  for (let i = 0; i < 2 && pr.mergeable === null && pr.state === "open"; i += 1) {
    await new Promise((r) => setTimeout(r, 2500));
    pr = ghGet(`repos/${repo}/pulls/${n}`);
  }
  const files = ghGet(`repos/${repo}/pulls/${n}/files`, { maxPages: 30 });
  const checkRuns = ghGet(`repos/${repo}/commits/${pr.head.sha}/check-runs?filter=latest`, { maxPages: 1 }).check_runs ?? [];
  const comments = ghGet(`repos/${repo}/issues/${n}/comments`, { maxPages: 3 });
  const events = ghGet(`repos/${repo}/issues/${n}/events`, { maxPages: 2 });
  const ready = events.filter((e) => e.event === "ready_for_review").map((e) => e.created_at).sort().pop() ?? null;
  return { pr, files, checkRuns, comments, readyForReviewAt: ready, inherited: inheritedRecord(repo, pr, comments) };
}

/**
 * D-677: the newest trusted record for an earlier head of this PR, when the later head only merged main in.
 * Requires: the current head is ahead of the recorded one (a descendant), and the PR's own diff against main
 * (three-dot compare, hunk headers ignored) is identical at both heads, with fully readable patches. Any error,
 * truncation or difference returns null (no inheritance).
 */
export function inheritedRecord(repo, pr, comments) {
  const head = pr.head.sha;
  const older = (comments ?? [])
    .filter((c) => TRUSTED.has(c.author_association))
    .map((c) => ({ v: parseVerification(c.body), at: c.created_at }))
    .filter((x) => x.v && x.v.sha !== head && x.v.result === "pass")
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  if (!older || findVerification(comments, head).current) return null;
  try {
    const between = ghGet(`repos/${repo}/compare/${older.v.sha}...${head}`);
    if (between.status !== "ahead") return null;
    const base = pr.base.ref;
    const then = ghGet(`repos/${repo}/compare/${base}...${older.v.sha}`);
    const now = ghGet(`repos/${repo}/compare/${base}...${head}`);
    const complete = (c) => Array.isArray(c.files) && c.files.length < 300; // the compare API truncates large diffs
    if (!samePrChange(then.files, now.files, { complete: complete(then) && complete(now) })) return null;
    return { ...older.v, at: older.at };
  } catch {
    return null;
  }
}
