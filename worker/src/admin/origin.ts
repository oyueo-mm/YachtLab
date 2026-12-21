/**
 * D-451 (NEXT-2 ADMIN-2): the admin console lives on this Worker's OWN origin (`https://<worker>/admin/`),
 * not on the shared `oyueo-mm.github.io` origin that 26 GitHub Pages sites use. A script running on any of
 * those sites (XSS, a compromised dependency) is same-origin with the game but NOT with the admin console:
 *  - /api/admin/* answers only same-origin browser requests (or non-browser calls without Origin), never with
 *    CORS headers, so the shared site can neither send a preflighted admin call nor read an answer;
 *  - the admin member session and admin session live in this origin's sessionStorage only;
 *  - passkeys are bound to this origin's host name (RP ID), so the shared site cannot ask for an assertion.
 */
export function isAdminSurface(path: string) {
  return path === "/admin" || path.startsWith("/admin/") || path === "/api/admin" || path.startsWith("/api/admin/");
}
/** Outside /api/admin, the admin page (same origin) calls only the sign-in endpoints. */
export const ADMIN_SELF_PATHS: ReadonlySet<string> = new Set(["/api/auth/config", "/api/auth/exchange"]);

/**
 * A browser request from another origin or site (Origin / Sec-Fetch-Site) never reaches an admin route.
 * The one exception is a top-level navigation to the page itself (a link from the game site): it loads the
 * page in its own origin, which then talks only to itself.
 */
export function sameOriginRequest(request: Request, url: URL): boolean {
  const navigation = (url.pathname === "/admin" || url.pathname === "/admin/") && request.method === "GET" && request.headers.get("sec-fetch-mode") === "navigate" && request.headers.get("sec-fetch-dest") === "document";
  if (navigation) return true;
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== url.origin) return false;
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin" || site === "none";
}

/**
 * LAB-INTEGRATED-1 (OWNER 12-22 §10): the one page the console may show in a frame is the game site, for the research labs
 * (src/admin/screens/Labs.tsx). The frame is another origin, so it reads nothing of this page (session, passkeys, DOM) and this
 * page reads nothing of it; the console itself is still never framed (frame-ancestors 'none').
 */
export const ADMIN_LAB_FRAME_ORIGIN = "https://yachtdicelab.app";
/** Response headers of the admin page and its files: nothing but this origin (plus the lab frame), never framed, never cached as HTML. */
export const ADMIN_PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  `frame-src ${ADMIN_LAB_FRAME_ORIGIN}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");
export const ADMIN_PAGE_HEADERS: Record<string, string> = {
  "content-security-policy": ADMIN_PAGE_CSP,
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)",
};

export type AdminUiBundle = { html: string; files: Record<string, { type: string; body: string }> };
/** GET /admin/ (the page) and /admin/assets/* (its hashed files) from the bundle compiled into the Worker. */
export function serveAdminUi(request: Request, url: URL, ui: AdminUiBundle): Response | null {
  if (!url.pathname.startsWith("/admin")) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: ADMIN_PAGE_HEADERS });
  if (url.pathname === "/admin") return new Response(null, { status: 308, headers: { ...ADMIN_PAGE_HEADERS, location: "/admin/" } });
  if (url.pathname === "/admin/") return new Response(ui.html, { status: 200, headers: { ...ADMIN_PAGE_HEADERS, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  const file = ui.files[url.pathname.slice("/admin/".length)];
  if (!file) return new Response("not found", { status: 404, headers: ADMIN_PAGE_HEADERS });
  return new Response(file.body, { status: 200, headers: { ...ADMIN_PAGE_HEADERS, "content-type": file.type, "cache-control": "public, max-age=31536000, immutable" } });
}
