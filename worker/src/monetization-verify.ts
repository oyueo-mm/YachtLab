/**
 * MONETIZATION-1 vendor-neutral verification primitives (D-1050). NOT wired into `index.ts`; nothing here
 * calls the network or reads a secret. A real integration passes the provider's key material in at call time.
 *
 * - `verifyHmacWebhook`: PG-style webhook signed with HMAC-SHA256 over `<timestamp>.<rawBody>`, with a
 *   replay window. The exact header names and signing string differ per provider; the adapter maps them.
 * - `verifyEcdsaQuerySignature`: ad-network SSV callback signed with ECDSA P-256/SHA-256 over the raw query
 *   string before `&signature=`, key chosen by `key_id`. Shape follows Google's published SSV pattern; the web
 *   Ad Manager parameter list is NOT confirmed (docs/monetization/ADS-PAYMENT-VENDORS.md §6), so verify
 *   against the provider's spec before use.
 * Both fail closed: any malformed input returns `false`.
 */

const enc = new TextEncoder();

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Constant-time string compare (length leak only). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

export const WEBHOOK_TOLERANCE_MS = 5 * 60_000;

/** `timestampMs` is the provider-sent signing time; rejects stale or future-dated (> tolerance) requests. */
export async function verifyHmacWebhook(opts: { secret: string; rawBody: string; timestampMs: unknown; signatureHex: unknown; nowMs: number; toleranceMs?: number }): Promise<boolean> {
  const { secret, rawBody, timestampMs, signatureHex, nowMs } = opts;
  if (!secret || typeof rawBody !== "string" || typeof signatureHex !== "string") return false;
  if (typeof timestampMs !== "number" || !Number.isFinite(timestampMs)) return false;
  if (Math.abs(nowMs - timestampMs) > (opts.toleranceMs ?? WEBHOOK_TOLERANCE_MS)) return false;
  const expected = await hmacSha256Hex(secret, `${timestampMs}.${rawBody}`);
  return safeEqual(expected, signatureHex.toLowerCase());
}

const b64uToBytes = (s: string): Uint8Array | null => {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};

/** DER ECDSA signature → raw r||s (64 bytes) as WebCrypto expects. Returns null if not well-formed. */
export function derToRawP256(der: Uint8Array): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let i = 2;
  if (der[1] & 0x80) {
    if (der[1] !== 0x81) return null;
    i = 3;
  }
  const out = new Uint8Array(64);
  for (let part = 0; part < 2; part++) {
    if (der[i] !== 0x02) return null;
    let len = der[i + 1];
    let start = i + 2;
    if (start + len > der.length) return null;
    while (len > 32 && der[start] === 0) {
      start++;
      len--;
    }
    if (len > 32) return null;
    out.set(der.subarray(start, start + len), part * 32 + (32 - len));
    i = start + len;
  }
  return out;
}

/** `publicKeys` maps key_id → SPKI base64 (provider-published). The signed text is the query before `&signature=`. */
export async function verifyEcdsaQuerySignature(opts: { rawQuery: string; publicKeys: Readonly<Record<string, string>> }): Promise<boolean> {
  const q = opts.rawQuery.replace(/^\?/, "");
  const at = q.lastIndexOf("&signature=");
  if (at < 0) return false;
  const signed = q.slice(0, at);
  const rest = q.slice(at + "&signature=".length);
  const [sigB64, ...tail] = rest.split("&");
  const params = new URLSearchParams([signed, ...tail].join("&"));
  const keyId = params.get("key_id") ?? new URLSearchParams(tail.join("&")).get("key_id");
  if (!keyId || !Object.prototype.hasOwnProperty.call(opts.publicKeys, keyId)) return false;
  const sig = b64uToBytes(sigB64);
  const raw = sig && derToRawP256(sig);
  const spki = b64uToBytes(opts.publicKeys[keyId].replace(/\+/g, "-").replace(/\//g, "_"));
  if (!raw || !spki) return false;
  try {
    const key = await crypto.subtle.importKey("spki", spki as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, raw as BufferSource, enc.encode(signed));
  } catch {
    return false;
  }
}
