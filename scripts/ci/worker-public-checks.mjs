/**
 * D-215: the public (credential-free) checks of the live service, shared by the release step, the lock
 * reconciliation and the scheduled status check. Each reads only public endpoints.
 */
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
