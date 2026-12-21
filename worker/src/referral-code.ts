/**
 * REFERRAL-1 invite code: `r1.<inviter user id>.<HMAC>`. Opaque to the page (no nickname, no personal data), verifiable by the
 * Worker without storing anything; the key is derived from AUTH_SECRET with its own domain label. It is NOT a session and
 * names only who invited; every reward rule is still checked on the server at claim and at qualification.
 */
const enc = new TextEncoder();
export const INVITE_CODE = /^r1\.(u_[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/;
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function mac(secret: string, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode("yachtlab:referral:" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(userId))).slice(0, 16));
}
export async function issueInviteCode(secret: string, userId: string): Promise<string> {
  return `r1.${userId}.${await mac(secret, userId)}`;
}
/** The inviter a valid code names, or null. */
export async function verifyInviteCode(secret: string, code: string): Promise<string | null> {
  const m = INVITE_CODE.exec(code);
  if (!m || !secret || secret.length < 32) return null;
  const expected = await mac(secret, m[1]);
  let diff = expected.length ^ m[2].length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (m[2].charCodeAt(i) || 0);
  return diff === 0 ? m[1] : null;
}
