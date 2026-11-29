import { b64u, unb64u } from "../../worker/src/admin/passkey";

/**
 * ADMIN-2 (D-353): a software WebAuthn authenticator for tests — builds the exact bytes a browser and a
 * platform authenticator send (attestation "none", COSE keys, DER ECDSA signatures), so the Worker's
 * verifier is exercised end to end without a browser.
 */
type Val = number | string | Uint8Array | Map<Val, Val> | Val[];
export function cborEncode(v: Val): Uint8Array {
  const out: number[] = [];
  const head = (major: number, n: number) => {
    if (n < 24) out.push((major << 5) | n);
    else if (n < 256) out.push((major << 5) | 24, n);
    else if (n < 65536) out.push((major << 5) | 25, n >> 8, n & 255);
    else out.push((major << 5) | 26, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255);
  };
  const enc = (x: Val) => {
    if (typeof x === "number") x >= 0 ? head(0, x) : head(1, -1 - x);
    else if (typeof x === "string") { const b = new TextEncoder().encode(x); head(3, b.length); out.push(...b); }
    else if (x instanceof Uint8Array) { head(2, x.length); out.push(...x); }
    else if (Array.isArray(x)) { head(4, x.length); x.forEach(enc); }
    else { head(5, x.size); for (const [k, val] of x) { enc(k); enc(val); } }
  };
  enc(v);
  return Uint8Array.from(out);
}
const sha = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));
const concat = (...parts: Uint8Array[]) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
/** raw r‖s → ASN.1 DER (what authenticators send). */
export function rawToDer(raw: Uint8Array) {
  const int = (b: Uint8Array) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; let v = b.slice(i); if (v[0] & 0x80) v = concat(Uint8Array.of(0), v); return concat(Uint8Array.of(0x02, v.length), v); };
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return concat(Uint8Array.of(0x30, body.length), body);
}

/** `synced`: a passkey that a password manager / platform syncs (BE=1, BS=1, counter stays 0). */
export type SoftOpts = { rpId?: string; origin?: string; alg?: -7 | -257; uv?: boolean; counter?: number; synced?: boolean };
export class SoftAuthenticator {
  id = crypto.getRandomValues(new Uint8Array(32));
  counter: number;
  private keys!: CryptoKeyPair;
  constructor(readonly opts: SoftOpts = {}) {
    this.counter = opts.counter ?? 0;
  }
  get credentialId() { return b64u(this.id); }
  private get rpId() { return this.opts.rpId ?? "oyueo-mm.github.io"; }
  private get origin() { return this.opts.origin ?? "https://oyueo-mm.github.io"; }
  private async authData(attested: Uint8Array | null, over: { flags?: number; rpId?: string } = {}) {
    const flags = over.flags ?? (0x01 | (this.opts.uv === false ? 0 : 0x04) | (this.opts.synced ? 0x18 : 0) | (attested ? 0x40 : 0));
    const c = this.counter;
    return concat(await sha(new TextEncoder().encode(over.rpId ?? this.rpId)), Uint8Array.of(flags, (c >>> 24) & 255, (c >> 16) & 255, (c >> 8) & 255, c & 255), attested ?? new Uint8Array());
  }
  private clientData(type: string, challenge: string, over: { origin?: string; type?: string } = {}) {
    return new TextEncoder().encode(JSON.stringify({ type: over.type ?? type, challenge, origin: over.origin ?? this.origin, crossOrigin: false }));
  }
  /** navigator.credentials.create → the JSON the console posts. */
  async create(challenge: string, over: { origin?: string; rpId?: string; flags?: number; type?: string } = {}) {
    const rsa = this.opts.alg === -257;
    this.keys = (rsa
      ? await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: "SHA-256" }, true, ["sign", "verify"])
      : await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", this.keys.publicKey);
    const cose = rsa
      ? new Map<Val, Val>([[1, 3], [3, -257], [-1, unb64u(jwk.n!)], [-2, unb64u(jwk.e!)]])
      : new Map<Val, Val>([[1, 2], [3, -7], [-1, 1], [-2, unb64u(jwk.x!)], [-3, unb64u(jwk.y!)]]);
    const attested = concat(new Uint8Array(16), Uint8Array.of(this.id.length >> 8, this.id.length & 255), this.id, cborEncode(cose));
    const authData = await this.authData(attested, over);
    const attestationObject = cborEncode(new Map<Val, Val>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
    return { id: this.credentialId, type: "public-key", clientDataJSON: b64u(this.clientData("webauthn.create", challenge, over)), attestationObject: b64u(attestationObject) };
  }
  /** navigator.credentials.get → the JSON the console posts. `counterStep` 0 = a synced passkey. */
  async get(challenge: string, over: { origin?: string; rpId?: string; flags?: number; type?: string; counterStep?: number; tamper?: boolean } = {}) {
    this.counter += over.counterStep ?? (this.opts.counter === undefined ? 0 : 1);
    const authData = await this.authData(null, over);
    const clientData = this.clientData("webauthn.get", challenge, over);
    const signed = concat(authData, await sha(clientData));
    const rsa = this.opts.alg === -257;
    let sig = new Uint8Array(await crypto.subtle.sign(rsa ? { name: "RSASSA-PKCS1-v1_5" } : { name: "ECDSA", hash: "SHA-256" }, this.keys.privateKey, signed));
    if (!rsa) sig = rawToDer(sig);
    if (over.tamper) sig[sig.length - 1] ^= 1;
    return { id: this.credentialId, type: "public-key", clientDataJSON: b64u(clientData), authenticatorData: b64u(authData), signature: b64u(sig) };
  }
}
