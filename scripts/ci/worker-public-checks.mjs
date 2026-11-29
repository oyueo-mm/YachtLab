/**
 * D-215: the public (credential-free) checks of the live service, shared by the release step, the lock
 * reconciliation and the scheduled status check. Each reads only public endpoints.
 */
import { classify } from "./classify-changes.mjs";

export const WORKER_URL = "https://yachtlab-online.hoho96385210.workers.dev";
export const PAGES_URL = "https://oyueo-mm.github.io/YachtLab/version.json";

/** GET JSON or null (never throws; bodies and errors can carry request details, so nothing else is kept). */
export async function readJson(url, headers = {}) {
  try {
    const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) });
    if (response.ok) return await response.json();
  } catch {
    // ignored on purpose
  }
  return null;
}

/**
 * The checks every release must pass: health, the sign-in and economy flags and Google login configuration.
 * @returns { ok, problems: string[], features } — features is the public /api/features object (or null)
 */
export async function publicChecks(read = readJson) {
  const [health, features, auth] = await Promise.all([
    read(WORKER_URL + "/healthz"),
    read(WORKER_URL + "/api/features"),
    read(WORKER_URL + "/api/auth/config"),
  ]);
  const problems = [];
  if (health?.ok !== true) problems.push("/healthz is not ok");
  if (features?.signIn !== true) problems.push("/api/features does not report signIn");
  if (features?.economy !== true) problems.push("/api/features does not report economy");
  if (auth?.google !== true) problems.push("/api/auth/config does not report Google login");
  return { ok: problems.length === 0, problems, features: features && typeof features === "object" ? features : null };
}

/** The live Pages build (`<commit>-<id>`), or "" when unreadable. */
export async function livePagesBuild(read = readJson) {
  const body = await read(`${PAGES_URL}?t=${Date.now()}`, { "Cache-Control": "no-cache" });
  return typeof body?.build === "string" ? body.build : "";
}

/**
 * D-219: whether the live Pages build serves the site of `head`. It does when it is `head` itself, or an earlier main
 * commit whose diff to `head` is documentation only: a docs-only push skips the Pages deploy (D-061), so waiting for a
 * build of `head` would never end (the #188 stop of run 46248004951). `git` runs git and returns {status, stdout}.
 */
export function pagesMatches(git, build, head) {
  if (typeof build !== "string" || !/^[0-9a-f]{7,40}-[0-9a-z]+$/.test(build)) return false;
  const prefix = build.split("-")[0];
  if (head.startsWith(prefix)) return true;
  const resolved = git("rev-parse", "--verify", "--quiet", `${prefix}^{commit}`);
  const pages = resolved.status === 0 ? resolved.stdout.trim() : "";
  if (!/^[0-9a-f]{40}$/.test(pages) || !pages.startsWith(prefix) || git("merge-base", "--is-ancestor", pages, head).status !== 0) return false;
  const diff = git("diff", "--no-renames", "--name-only", pages, head);
  const files = diff.status === 0 ? diff.stdout.split("\n").filter(Boolean) : [];
  return files.length > 0 && classify(files) === "docs";
}

