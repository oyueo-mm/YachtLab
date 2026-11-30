/**
 * Small GitHub REST reader for the delivery scripts (DEVOPS-5). Uses the `gh` CLI, which carries the right
 * credentials and proxy settings in Actions and in the agent environments. REST only (GraphQL is refused in agent
 * environments), and explicit `page=N` paging (`--paginate` can stop silently after the first page).
 * Read-only except `ghWrite`, which the callers use for the few documented writes (update-branch, auto-merge).
 */
import { execFileSync } from "node:child_process";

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
  return { pr, files, checkRuns, comments, readyForReviewAt: ready };
}
