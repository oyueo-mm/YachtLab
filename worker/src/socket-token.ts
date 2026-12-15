/**
 * COMMERCIALIZATION-1 C (D-1482): a short-lived matchmaking token for the quick-match WebSocket.
 *
 * With a cookie session the page cannot read the session secret, but the quick-match socket names the account inside its
 * messages. The page asks `POST /api/me/socket-token` (a normal, cookie-authenticated request) and gets a token that is
 * valid for ten minutes, names one account and is good for nothing but queueing: it is not a session, cannot call any API
 * route and cannot be exchanged for one. `w1.<userId>.<expiry seconds>.<HMAC>`; the key is derived from AUTH_SECRET.
 */
const enc = new TextEncoder();
export const SOCKET_TOKEN = /^w1\.(u_[A-Za-z0-9_-]{22})\.(\d{10})\.([A-Za-z0-9_-]{43})$/;
export const SOCKET_TOKEN_TTL_S = 600;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function key(secret: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey("raw", enc.encode("yachtlab:socket-token:" + secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

export async function issueSocketToken(secret: string, userId: string, nowMs: number): Promise<{ token: string; expiresAt: number }> {
  const exp = Math.floor(nowMs / 1000) + SOCKET_TOKEN_TTL_S;
  const body = `${userId}.${exp}`;
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret, "sign"), enc.encode(body)));
  return { token: `w1.${body}.${b64url(sig)}`, expiresAt: exp * 1000 };
}

/** The account a valid, unexpired token names, or null. */
export async function verifySocketToken(secret: string, token: string, nowMs: number): Promise<string | null> {
  const m = SOCKET_TOKEN.exec(token);
  if (!m || !secret || secret.length < 32) return null;
  if (Number(m[2]) * 1000 <= nowMs) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(secret, "verify"), fromB64url(m[3]), enc.encode(`${m[1]}.${m[2]}`));
    return ok ? m[1] : null;
  } catch {
    return null;
  }
}
