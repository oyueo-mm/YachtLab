/**
 * COMMERCIALIZATION-1 C (D-1482): where the login session lives.
 *
 * On the official site (https://yachtdicelab.app, API https://api.yachtdicelab.app: the same SITE) the session is an HttpOnly
 * cookie of the API host, so no script on the page (an ad script, an injected script) can read it. Everywhere else (the old
 * github.io address, local development, tests) it stays a bearer token in localStorage, exactly as before.
 *
 * In cookie mode localStorage keeps only `s1.<userId>.<COOKIE_MARK>`: who is signed in, with no secret in it. The mark has the
 * shape of a token so every place that reads "the signed-in account" from it keeps working; it is never sent as a credential.
 * The rule below must match `cookieSessionAllowed` in worker/src/accounts-api.ts (the server refuses a cookie for any other page).
 */
export const COOKIE_MARK = "COOKIE" + "_".repeat(37);
export const isCookieSession = (session: string | null): boolean => !!session && session.endsWith("." + COOKIE_MARK);

const SHARED_SUFFIXES = new Set(["workers.dev", "github.io", "pages.dev", "vercel.app", "netlify.app"]);
const registrable = (host: string) => host.toLowerCase().split(".").slice(-2).join(".");

/**
 * D-1484/D-1485: the page asks for the cookie session only after the API has shown, by itself, that it answers credentialed
 * requests. A page that sends `credentials: "include"` to an API without `Access-Control-Allow-Credentials` is blocked by the
 * browser's CORS check on EVERY call (the 12-14 outage: the page was deployed before the Worker). So the capability is probed
 * once per load (`probeCookieSupport`: one credentialed GET /healthz), remembered for the next load, and dropped again the
 * first time the probe fails (a rolled-back Worker). Without a positive probe nothing changes: tokens, no credentials.
 */
const CAP_KEY = "yachtlab.cookiecap.v1";
const liveServers = new Set<string>();
let stored: string | null | undefined;
let forced: boolean | null = null;
const norm = (server: string) => server.replace(/\/$/, "");
const readStored = () => {
  if (stored === undefined) {
    try {
      stored = globalThis.localStorage?.getItem(CAP_KEY) ?? null;
    } catch {
      stored = null;
    }
  }
  return stored;
};
const writeStored = (server: string | null) => {
  stored = server;
  try {
    if (server) globalThis.localStorage?.setItem(CAP_KEY, server);
    else globalThis.localStorage?.removeItem(CAP_KEY);
  } catch {
    /* storage unavailable: the capability is simply probed again next load */
  }
};
const isLive = (server: string) => (forced !== null ? forced : liveServers.has(norm(server)) || readStored() === norm(server));
/** Tests (and nothing else) force the capability on or off; `null` returns to the probe. */
export const setCookieSessionsLive = (on: boolean | null) => void (forced = on);

/** Same-site rule only (https, same registrable domain, not a shared host suffix), whatever the server can do. */
export function cookieSessionEligible(server: string | null, pageOrigin: string | null = typeof location !== "undefined" ? location.origin : null): boolean {
  if (!server || !pageOrigin) return false;
  try {
    const api = new URL(server);
    const page = new URL(pageOrigin);
    if (api.protocol !== "https:" || page.protocol !== "https:" || page.port || api.port) return false;
    const suffix = registrable(api.hostname);
    return !SHARED_SUFFIXES.has(suffix) && registrable(page.hostname) === suffix && page.hostname.split(".").length >= 2;
  } catch {
    return false;
  }
}

/** Can a page at `pageOrigin` use the cookie session of the API at `server`? Eligible AND shown to work. */
export const cookieSessionCapable = (server: string | null, pageOrigin?: string | null): boolean =>
  !!server && cookieSessionEligible(server, pageOrigin) && isLive(server);

/**
 * One credentialed GET /healthz. Success = the API answers credentialed cross-origin requests (the new Worker). Failure keeps
 * everything on tokens. The result is remembered so the next load starts in the right mode before the probe returns.
 */
export async function probeCookieSupport(server: string | null, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!server || !cookieSessionEligible(server)) return false;
  const key = norm(server);
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 4000) : null;
  try {
    const res = await fetcher(key + "/healthz", { credentials: "include", cache: "no-store", signal: ctl?.signal });
    if (!res.ok) throw new Error("healthz " + res.status);
    liveServers.add(key);
    if (readStored() !== key) writeStored(key);
    return true;
  } catch {
    liveServers.delete(key);
    // offline looks the same as a refusal: only forget the remembered capability when the browser says it is online
    if (typeof navigator === "undefined" || navigator.onLine !== false) writeStored(null);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Fetch options for a call to the API: the browser sends the session cookie only where the cookie session applies. */
export const credentialsFor = (server: string | null): { credentials?: "include" } => (cookieSessionCapable(server) ? { credentials: "include" } : {});
