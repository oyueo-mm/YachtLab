/**
 * Small GitHub REST reader for the delivery scripts (DEVOPS-5). Uses the `gh` CLI, which carries the right
 * credentials and proxy settings in Actions and in the agent environments. REST only (GraphQL is refused in agent
 * environments), and explicit `page=N` paging (`--paginate` can stop silently after the first page).
 * Read-only except `ghWrite`, which the callers use for the few documented writes (update-branch, auto-merge).
 */
import { needsSource, pathAllowed, screenOnly } from "./screen-lane.mjs";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { pickInheritable, samePrChange } from "./verification.mjs";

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

const execFileAsync = promisify(execFile);

/** Same as ghGet but does not block the event loop, so callers can read several PRs at once (DEVOPS-6, D-831). */
export async function ghGetAsync(path, { maxPages = 1 } = {}) {
  const out = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const sep = path.includes("?") ? "&" : "?";
    const url = maxPages > 1 ? `${path}${sep}per_page=100&page=${page}` : path;
    const { stdout } = await execFileAsync("gh", ["api", "-X", "GET", url], { encoding: "utf8", maxBuffer: 64 << 20 });
    const data = JSON.parse(stdout);
    const rows = Array.isArray(data) ? data : data && typeof data === "object" ? (Object.values(data).find(Array.isArray) ?? [data]) : [];
    if (maxPages === 1) return data;
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

/** Run `fn` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function ghWrite(method, path, fields = {}) {
  const args = ["api", "-X", method, path];
  for (const [k, v] of Object.entries(fields)) args.push("-f", `${k}=${v}`);
  return execFileSync("gh", args, { encoding: "utf8" });
}

/**
 * D-1343: the approval workflow runs that the head's `harness-owner-approval:` check runs point to (external_id
 * `harness-approval:<run id>`), read back from Actions. A run that cannot be read is left out, so the check run does
 * not count (fail closed).
 */
export async function approvalRunsFor(repo, checkRuns) {
  const ids = [...new Set((checkRuns ?? []).filter((c) => String(c.name ?? "").startsWith("harness-owner-approval: ")).map((c) => /^harness-approval:(\d+)$/.exec(String(c.external_id ?? ""))?.[1]).filter(Boolean))].slice(0, 10);
  const runs = {};
  await Promise.all(ids.map(async (id) => {
    try { runs[id] = await ghGetAsync(`repos/${repo}/actions/runs/${id}`, { maxPages: 1 }); } catch { /* unreadable: not accepted */ }
  }));
  return runs;
}

/** Everything merge-readiness.evaluate needs for one PR. The independent reads run together (DEVOPS-6, D-831). */
export async function loadPr(repo, n) {
  let pr = await ghGetAsync(`repos/${repo}/pulls/${n}`);
  // GitHub computes mergeability lazily: the first read of a fresh PR can say null.
  for (let i = 0; i < 2 && pr.mergeable === null && pr.state === "open"; i += 1) {
    await new Promise((r) => setTimeout(r, 2500));
    pr = await ghGetAsync(`repos/${repo}/pulls/${n}`);
  }
  const [files, checkRunsPage, comments, events] = await Promise.all([
    ghGetAsync(`repos/${repo}/pulls/${n}/files`, { maxPages: 30 }),
    ghGetAsync(`repos/${repo}/commits/${pr.head.sha}/check-runs?filter=latest`, { maxPages: 1 }),
    ghGetAsync(`repos/${repo}/issues/${n}/comments`, { maxPages: 3 }),
    ghGetAsync(`repos/${repo}/issues/${n}/events`, { maxPages: 2 }),
  ]);
  const checkRuns = checkRunsPage.check_runs ?? [];
  const ready = events.filter((e) => e.event === "ready_for_review").map((e) => e.created_at).sort().pop() ?? null;
  return { pr, files: await withSources(repo, pr.head.sha, files), checkRuns, comments, readyForReviewAt: ready, inherited: await inheritedRecord(repo, pr, comments), approvalRuns: await approvalRunsFor(repo, checkRuns), missing: await missingFromHead(repo, pr) };
}

/**
 * DEVOPS-10: add the text at `ref` to the files the screen rule has to read. Skipped (so "not screen-only") when any path is
 * already outside the rule, the list is long or a read fails.
 */
export async function withSources(repo, ref, files, get = ghGetAsync) {
  const want = (files ?? []).filter(needsSource);
  if (want.length > 60 || !files.every((f) => pathAllowed(f.filename))) return files;
  const text = new Map(await mapPool(want, 6, async (f) => {
    try {
      const r = await get(`repos/${repo}/contents/${f.filename.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`);
      return [f.filename, r.encoding === "base64" ? Buffer.from(r.content, "base64").toString("utf8") : undefined];
    } catch { return [f.filename, undefined]; }
  }));
  return files.map((f) => (typeof text.get(f.filename) === "string" ? { ...f, source: text.get(f.filename) } : f));
}

/**
 * DEVOPS-10: what the base branch has that this head lacks, and whether it matters. It does not when all of it is screen-only
 * (scripts/ci/screen-lane.mjs). Any error or a list too long to judge matters.
 */
export async function missingFromHead(repo, pr, get = ghGetAsync) {
  if (pr.state !== "open") return { matters: false };
  try {
    const c = await get(`repos/${repo}/compare/${pr.head.sha}...${pr.base?.ref ?? "main"}`);
    if (c.ahead_by === 0) return { matters: false };
    const files = c.files ?? [];
    if (!files.length || files.length >= 300) return { matters: true };
    return { matters: !screenOnly(await withSources(repo, pr.base?.ref ?? "main", files, get)).screen };
  } catch {
    return { matters: true };
  }
}

/**
 * D-677: the newest trusted record for an earlier head of this PR, when the later head only merged main in.
 * Requires: the current head is ahead of the recorded one (a descendant), and the PR's own diff against main
 * (three-dot compare, hunk headers ignored) is identical at both heads, with fully readable patches. Any error,
 * truncation or difference returns null (no inheritance).
 */
export async function inheritedRecord(repo, pr, comments) {
  const head = pr.head.sha;
  const older = pickInheritable(comments, head);
  if (!older) return null;
  try {
    const between = await ghGetAsync(`repos/${repo}/compare/${older.sha}...${head}`);
    if (between.status !== "ahead") return null;
    const base = pr.base.ref;
    const [then, now] = await Promise.all([ghGetAsync(`repos/${repo}/compare/${base}...${older.sha}`), ghGetAsync(`repos/${repo}/compare/${base}...${head}`)]);
    const complete = (c) => Array.isArray(c.files) && c.files.length < 300; // the compare API truncates large diffs
    if (!samePrChange(then.files, now.files, { complete: complete(then) && complete(now) })) return null;
    return { ...older };
  } catch {
    return null;
  }
}
