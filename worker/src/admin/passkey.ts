/**
 * ADMIN-2 (D-353): admin-only WebAuthn passkeys — the second factor after the Google member sign-in,
 * because Google does not prove a fresh login (no `auth_time`, 2026-11-29 real test). Runtime-free:
 * only `crypto.subtle`, no library. Attestation is not trusted or kept ("none"); the server stores the
 * credential PUBLIC key only. Every check fails closed and answers a short reason code for the audit log.
 *
 * Checked on registration: clientData type/challenge/origin, rpIdHash, UP+UV flags, attested credential
 * data, a supported COSE key (ES256 P-256 or RS256), the credential id the browser reported.
 * Checked on sign-in: the same clientData and authenticator-data checks, the signature over
 * authenticatorData ‖ SHA-256(clientDataJSON) with the stored key, and the signature counter.
 */
export type PasskeyConfig = { rpId: string; origin: string };
export type PasskeyKey = { alg: -7 | -257; jwk: JsonWebKey };
/** `backupEligible` (BE) is fixed for a credential's life; `backedUp` (BS) may change (synced passkeys). */
export type Registered = { id: string; key: PasskeyKey; signCount: number; backupEligible: boolean; backedUp: boolean };
export type Asserted = { signCount: number; backedUp: boolean };
export class PasskeyError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
const no = (reason: string): never => {
  throw new PasskeyError(reason);
};

export const CHALLENGE_MS = 2 * 60_000;
export const MAX_PASSKEYS = 10;
const FLAG_UP = 0x01, FLAG_UV = 0x04, FLAG_BE = 0x08, FLAG_BS = 0x10, FLAG_AT = 0x40;

/* ---------------------------------------------------------------- base64url ---------------------------------------------------------------- */
export function b64u(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64u(s: unknown, max = 4096): Uint8Array {
  if (typeof s !== "string" || !s || s.length > max || !/^[A-Za-z0-9_-]+$/.test(s)) return no("encoding");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/* ------------------------------------------------------------ minimal CBOR (RFC 8949) ------------------------------------------------------------ */
/** Definite-length items only (what authenticators emit); maps become Map. Returns [value, next offset]. */
export function cbor(buf: Uint8Array, pos = 0, depth = 0): [unknown, number] {
  if (depth > 8 || pos >= buf.length) return no("cbor");
  const head = buf[pos++], major = head >> 5, info = head & 31;
  let n: number;
  if (info < 24) n = info;
  else if (info === 24) n = buf[pos++];
  else if (info === 25) { n = (buf[pos] << 8) | buf[pos + 1]; pos += 2; }
  else if (info === 26) { n = ((buf[pos] << 24) >>> 0) + (buf[pos + 1] << 16) + (buf[pos + 2] << 8) + buf[pos + 3]; pos += 4; }
  else return no("cbor");
  if (pos > buf.length) return no("cbor");
  switch (major) {
    case 0: return [n, pos];
    case 1: return [-1 - n, pos];
    case 2: case 3: {
      if (pos + n > buf.length) return no("cbor");
      const bytes = buf.slice(pos, pos + n);
      return [major === 2 ? bytes : new TextDecoder().decode(bytes), pos + n];
    }
    case 4: {
      if (n > 64) return no("cbor");
      const out: unknown[] = [];
      for (let i = 0; i < n; i++) { const [v, p] = cbor(buf, pos, depth + 1); out.push(v); pos = p; }
      return [out, pos];
    }
    case 5: {
      if (n > 64) return no("cbor");
      const out = new Map<unknown, unknown>();
      for (let i = 0; i < n; i++) {
        const [k, p] = cbor(buf, pos, depth + 1);
        const [v, q] = cbor(buf, p, depth + 1);
        out.set(k, v);
        pos = q;
      }
      return [out, pos];
    }
    case 7: if (info === 20) return [false, pos]; if (info === 21) return [true, pos]; if (info === 22) return [null, pos]; return no("cbor");
    default: return no("cbor");
  }
}

/* -------------------------------------------------------------- shared checks -------------------------------------------------------------- */
/** The challenge the browser signed (read first so the caller can consume its one-time record). */
export function clientChallenge(clientDataJSON: unknown): string {
  try {
    const c = JSON.parse(new TextDecoder().decode(unb64u(clientDataJSON, 2048))) as { challenge?: unknown };
    return typeof c.challenge === "string" && /^[A-Za-z0-9_-]{43}$/.test(c.challenge) ? c.challenge : no("challenge");
  } catch (e) {
    return e instanceof PasskeyError ? no(e.reason) : no("client-data");
  }
}
function checkClientData(raw: Uint8Array, type: string, challenge: string, cfg: PasskeyConfig) {
  let c: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try { c = JSON.parse(new TextDecoder().decode(raw)); } catch { return no("client-data"); }
  if (c.type !== type) no("type");
  if (c.challenge !== challenge) no("challenge");
  if (c.origin !== cfg.origin) no("origin");
  if (c.crossOrigin === true) no("cross-origin");
}
type AuthData = { rpIdHash: Uint8Array; flags: number; signCount: number; credId?: Uint8Array; cose?: Map<unknown, unknown> };
function parseAuthData(ad: Uint8Array): AuthData {
  if (ad.length < 37) no("auth-data");
  const flags = ad[32];
  const signCount = ((ad[33] << 24) >>> 0) + (ad[34] << 16) + (ad[35] << 8) + ad[36];
  const out: AuthData = { rpIdHash: ad.slice(0, 32), flags, signCount };
  if (flags & FLAG_AT) {
    if (ad.length < 55) no("auth-data");
    const len = (ad[53] << 8) | ad[54];
    if (len < 16 || len > 1023 || 55 + len > ad.length) no("auth-data");
    out.credId = ad.slice(55, 55 + len);
    const [cose] = cbor(ad, 55 + len);
    if (!(cose instanceof Map)) no("key");
    out.cose = cose as Map<unknown, unknown>;
  }
  return out;
}
async function checkAuthData(a: AuthData, cfg: PasskeyConfig) {
  if (!equal(a.rpIdHash, await sha256(new TextEncoder().encode(cfg.rpId)))) no("rp-id");
  if (!(a.flags & FLAG_UP)) no("user-presence");
  if (!(a.flags & FLAG_UV)) no("user-verification");
  if (a.flags & FLAG_BS && !(a.flags & FLAG_BE)) no("backup-state"); // WebAuthn L3 §6.1: BS=1 requires BE=1
}
async function importKey(key: PasskeyKey): Promise<CryptoKey> {
  try {
    return key.alg === -7
      ? await crypto.subtle.importKey("jwk", key.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"])
      : await crypto.subtle.importKey("jwk", key.jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  } catch {
    return no("key");
  }
}
function coseKey(m: Map<unknown, unknown>): PasskeyKey {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && alg === -7 && m.get(-1) === 1) {
    const x = m.get(-2), y = m.get(-3);
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) no("key");
    return { alg: -7, jwk: { kty: "EC", crv: "P-256", x: b64u(x as Uint8Array), y: b64u(y as Uint8Array) } };
  }
  if (kty === 3 && alg === -257) {
    const n = m.get(-1), e = m.get(-2);
    if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array) || n.length < 256 || n.length > 512 || e.length > 8) no("key");
    return { alg: -257, jwk: { kty: "RSA", n: b64u(n as Uint8Array), e: b64u(e as Uint8Array) } };
  }
  return no("algorithm");
}
/** ASN.1 DER ECDSA signature → the raw r‖s (64 bytes) WebCrypto expects. */
export function derToRaw(der: Uint8Array): Uint8Array {
  if (der.length < 8 || der[0] !== 0x30 || der[1] !== der.length - 2) no("signature");
  const out = new Uint8Array(64);
  let pos = 2;
  for (let i = 0; i < 2; i++) {
    if (der[pos] !== 0x02) no("signature");
    const len = der[pos + 1];
    let int = der.slice(pos + 2, pos + 2 + len);
    if (len < 1 || len > 33 || int.length !== len) no("signature");
    while (int.length > 32 && int[0] === 0) int = int.slice(1);
    if (int.length > 32) no("signature");
    out.set(int, i * 32 + 32 - int.length);
    pos += 2 + len;
  }
  if (pos !== der.length) no("signature");
  return out;
}

/* ---------------------------------------------------------------- ceremonies ---------------------------------------------------------------- */
export type RegistrationInput = { id?: unknown; clientDataJSON?: unknown; attestationObject?: unknown };
export async function verifyRegistration(input: RegistrationInput, challenge: string, cfg: PasskeyConfig): Promise<Registered> {
  checkClientData(unb64u(input.clientDataJSON, 2048), "webauthn.create", challenge, cfg);
  const [att] = cbor(unb64u(input.attestationObject, 8192));
  const authData = att instanceof Map ? att.get("authData") : null;
  if (!(authData instanceof Uint8Array)) return no("attestation");
  const a = parseAuthData(authData);
  await checkAuthData(a, cfg);
  if (!a.credId || !a.cose) return no("credential");
  const id = b64u(a.credId);
  if (input.id !== id) no("credential-id");
  const key = coseKey(a.cose);
  await importKey(key); // a key WebCrypto cannot use is refused now, not at the first sign-in
  return { id, key, signCount: a.signCount, backupEligible: !!(a.flags & FLAG_BE), backedUp: !!(a.flags & FLAG_BS) };
}

export type AssertionInput = { id?: unknown; clientDataJSON?: unknown; authenticatorData?: unknown; signature?: unknown };
/**
 * → the new signature counter and backup state. `storedCount` 0 = the authenticator does not count (synced
 * passkeys report 0 every time — allowed). A counter that does not increase once counting = a cloned key.
 * `backupEligible` is the value recorded at registration: it must never change (WebAuthn L3 §6.1.3).
 */
export async function verifyAssertion(input: AssertionInput, challenge: string, key: PasskeyKey, storedCount: number, cfg: PasskeyConfig, backupEligible = false): Promise<Asserted> {
  const clientData = unb64u(input.clientDataJSON, 2048);
  checkClientData(clientData, "webauthn.get", challenge, cfg);
  const ad = unb64u(input.authenticatorData, 1024);
  const a = parseAuthData(ad);
  await checkAuthData(a, cfg);
  let sig = unb64u(input.signature, 1024);
  if (key.alg === -7) sig = derToRaw(sig);
  const signed = new Uint8Array(ad.length + 32);
  signed.set(ad);
  signed.set(await sha256(clientData), ad.length);
  const algo = key.alg === -7 ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" };
  if (!(await crypto.subtle.verify(algo, await importKey(key), sig as BufferSource, signed as BufferSource))) no("signature");
  if (!!(a.flags & FLAG_BE) !== backupEligible) no("backup-eligibility");
  if ((a.signCount !== 0 || storedCount !== 0) && a.signCount <= storedCount) no("counter");
  return { signCount: a.signCount, backedUp: !!(a.flags & FLAG_BS) };
}

/** The relying party of a deployment: the site origin (APP_URL) and its host name. */
export function passkeyConfig(appUrl: string | undefined): PasskeyConfig {
  try {
    const u = new URL(appUrl ?? "https://oyueo-mm.github.io/YachtLab/");
    return { rpId: u.hostname, origin: u.origin };
  } catch {
    return { rpId: "oyueo-mm.github.io", origin: "https://oyueo-mm.github.io" };
  }
}
/** Constant-time comparison of two equal-length hashes. */
export function sameHash(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
