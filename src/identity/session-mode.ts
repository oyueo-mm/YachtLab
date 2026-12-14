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
 * D-1484 (hotfix): the page asks for the cookie session only while this is true. It stays false until the Worker that
 * understands cookie sessions (D-1482, `Access-Control-Allow-Credentials`) is live: a page that sends `credentials: "include"`
 * to an API that does not answer with that header is blocked by the browser's CORS check for every call. Tests flip it.
 */
let cookieSessionsLive = false;
export const setCookieSessionsLive = (on: boolean) => void (cookieSessionsLive = on);

/** Can a page at `pageOrigin` use the cookie session of the API at `server`? (https, same registrable domain, not a shared host suffix) */
export function cookieSessionCapable(server: string | null, pageOrigin: string | null = typeof location !== "undefined" ? location.origin : null): boolean {
  if (!cookieSessionsLive || !server || !pageOrigin) return false;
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

/** Fetch options for a call to the API: the browser sends the session cookie only where the cookie session applies. */
export const credentialsFor = (server: string | null): { credentials?: "include" } => (cookieSessionCapable(server) ? { credentials: "include" } : {});
