/**
 * LAB-FIX-1: how the isolated lab Worker learns that a request comes from a signed-in administrator, without holding any
 * secret, account store or production binding.
 *
 * The console sends a short `lab-online` token (sealed by the game Worker, worker/src/admin/lab-gate.ts). This module asks the
 * game Worker's public verify route (`POST <LAB_VERIFY_URL>`, Bearer token) whether that token is valid RIGHT NOW (the game Worker
 * re-reads the administrator list on every call). Only a 200 with `ok: true` admits; anything else (refusal, timeout, network
 * error, a malformed answer) denies: fail closed. Answers are cached in this isolate for a few seconds so a socket plus a few
 * requests cost one call; that is also the longest a revoked administrator keeps working.
 */
export const LAB_TOKEN_HEADER = "x-lab-token";
/** A sealed token is `<iv>.<ciphertext>` in base64url; anything else is refused before any call leaves this Worker. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{20,512}$/;
export const VERIFY_CACHE_MS = 30_000;
export const VERIFY_TIMEOUT_MS = 5_000;
const CACHE_MAX = 200;

export type Verdict = "ok" | "denied" | "limited" | "unavailable" | "off";

export type VerifierDeps = {
  /** The game Worker's verify route (https in production; a loopback stub in local tests). Empty = the lab is off. */
  url: string | undefined;
  fetch: typeof fetch;
  now(): number;
  /** True when this client already used its allowance of UNCACHED checks this minute (keeps junk tokens from fanning out to the game Worker). */
  overLimit(): Promise<boolean>;
};

async function digest(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const cache = new Map<string, { ok: boolean; until: number }>();

export function clearVerifyCache() {
  cache.clear();
}

export async function verifyAdminToken(token: string, deps: VerifierDeps): Promise<Verdict> {
  if (!deps.url) return "off";
  if (!TOKEN_SHAPE.test(token)) return "denied";
  const id = await digest(token);
  const now = deps.now();
  const hit = cache.get(id);
  if (hit && hit.until > now) return hit.ok ? "ok" : "denied";
  if (await deps.overLimit()) return "limited";
  let res: Response;
  try {
    res = await deps.fetch(deps.url, { method: "POST", headers: { authorization: "Bearer " + token }, redirect: "manual", signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS) });
  } catch {
    return "unavailable";
  }
  if (res.status === 404 || res.status === 401 || res.status === 403) {
    remember(id, false, now + VERIFY_CACHE_MS);
    return "denied";
  }
  if (res.status !== 200) return "unavailable";
  const body = (await res.json().catch(() => null)) as { ok?: unknown; expiresAt?: unknown } | null;
  if (body?.ok !== true || typeof body.expiresAt !== "number" || body.expiresAt <= now) return "denied";
  remember(id, true, Math.min(body.expiresAt, now + VERIFY_CACHE_MS));
  return "ok";
}

function remember(id: string, ok: boolean, until: number) {
  if (cache.size >= CACHE_MAX) {
    for (const [k, v] of cache) if (v.until <= Date.now()) cache.delete(k);
    if (cache.size >= CACHE_MAX) cache.clear();
  }
  cache.set(id, { ok, until });
}
