import type { Puzzle } from "./types";

/**
 * Sealed daily puzzles (PUZZLE-SEAL-1). The bank file in the repository holds one ciphertext per date; only the Worker,
 * which derives the private key from its own secret, can open a date. The generator needs nothing but the PUBLIC key
 * (GET /api/daily/puzzle-key), so no secret leaves the server and none has to be issued.
 *
 *   private key  = HKDF-SHA256(Worker secret, salt SEAL_SCHEME, info "x25519")   (X25519)
 *   date key     = HKDF-SHA256(X25519(ephemeral, server), salt epk ‖ server public key, info SEAL_SCHEME/<date>)   (AES-256-GCM)
 *   plaintext    = gzip(JSON Puzzle[])   in display order (intro, normal, normal, advanced)
 *
 * Imported by the Worker, the generator and tests only — never by the web bundle (tests/daily-sealed.test.ts).
 * WebCrypto only, so the same code runs in Node and in workerd.
 */
export const SEAL_SCHEME = "yachtlab/puzzle-seal@1";
export type SealedDay = { iv: string; ct: string };
/** One run of the generator. */
export type SealedBatch = {
  /** Fingerprint of the server public key the days are sealed to. */
  kid: string;
  /** Ephemeral public key (base64). */
  epk: string;
  days: Record<string, SealedDay>;
};
/** An extension adds a batch and keeps the earlier ones, so days already played stay readable. A date is in one batch only. */
export type SealedBank = { format: 2; scheme: typeof SEAL_SCHEME; rules: string; batches: SealedBatch[] };
export const batchOf = (bank: SealedBank, date: string): SealedBatch | undefined => bank.batches.find((b) => Object.hasOwn(b.days, date));
export const sealedDatesOf = (bank: SealedBank) => bank.batches.flatMap((b) => Object.keys(b.days)).sort();

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;
export const toB64 = (b: Uint8Array) => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};
export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Bytes;
const X25519 = { name: "X25519" };

async function hkdf(ikm: Bytes, salt: Bytes, info: string): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: utf8(info) }, key, 256));
}
async function pipe(data: Bytes, through: CompressionStream | DecompressionStream): Promise<Bytes> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(through)).arrayBuffer());
}
const kidOf = async (pub: Bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", pub))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
const PKCS8_X25519 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];

export type SealKeys = { privateKey: CryptoKey; publicKey: Bytes; kid: string };
/** The server's key pair, derived from the Worker secret (nothing is stored). */
export async function sealKeys(secret: string): Promise<SealKeys> {
  if (secret.length < 32) throw Error("seal secret too short");
  const raw = await hkdf(utf8(secret), utf8(SEAL_SCHEME), "x25519");
  const privateKey = (await crypto.subtle.importKey("pkcs8", new Uint8Array([...PKCS8_X25519, ...raw]), X25519, true, ["deriveBits"])) as CryptoKey;
  const jwk = (await crypto.subtle.exportKey("jwk", privateKey)) as JsonWebKey;
  const publicKey = fromB64(jwk.x!.replace(/-/g, "+").replace(/_/g, "/").padEnd(44, "="));
  return { privateKey, publicKey, kid: await kidOf(publicKey) };
}

async function dateKey(privateKey: CryptoKey, peer: Bytes, epk: Bytes, server: Bytes, date: string, use: "encrypt" | "decrypt") {
  const pub = await crypto.subtle.importKey("raw", peer, X25519, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: pub } as never, privateKey, 256));
  const key = await hkdf(shared, new Uint8Array([...epk, ...server]), `${SEAL_SCHEME}/${date}`);
  return crypto.subtle.importKey("raw", key, "AES-GCM", false, [use]);
}
const aad = (rules: string, kid: string, date: string) => utf8([SEAL_SCHEME, rules, kid, date].join("|"));

/** Seals every date to the server's public key (32 bytes). */
export async function sealBatch(rules: string, days: Record<string, Puzzle[]>, serverPublicKey: Bytes): Promise<SealedBatch> {
  if (serverPublicKey.length !== 32) throw Error("X25519 public key must be 32 bytes");
  const eph = (await crypto.subtle.generateKey(X25519, true, ["deriveBits"])) as CryptoKeyPair;
  const epk = new Uint8Array((await crypto.subtle.exportKey("raw", eph.publicKey)) as ArrayBuffer);
  const kid = await kidOf(serverPublicKey);
  const out: Record<string, SealedDay> = {};
  for (const date of Object.keys(days).sort()) {
    const key = await dateKey(eph.privateKey, serverPublicKey, epk, serverPublicKey, date, "encrypt");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = await pipe(utf8(JSON.stringify(days[date])), new CompressionStream("gzip"));
    out[date] = { iv: toB64(iv), ct: toB64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(rules, kid, date) }, key, plain))) };
  }
  return { kid, epk: toB64(epk), days: out };
}
/** `bank` plus one batch. Refuses a date that is already sealed: replacing one would lose or swap a day someone may have played. */
export function addBatch(bank: SealedBank, batch: SealedBatch): SealedBank {
  const clash = Object.keys(batch.days).find((d) => batchOf(bank, d));
  if (clash) throw Error(`${clash} is already sealed`);
  return { ...bank, batches: [...bank.batches, batch] };
}

/** One date's puzzles, or null when the bank has no such date. Throws on a wrong key or a changed file. */
export async function openSealedDay(bank: SealedBank, date: string, keys: SealKeys): Promise<Puzzle[] | null> {
  const batch = batchOf(bank, date);
  if (!batch) return null;
  const day = batch.days[date];
  if (bank.scheme !== SEAL_SCHEME || batch.kid !== keys.kid) throw Error("sealed for another key");
  const epk = fromB64(batch.epk);
  const key = await dateKey(keys.privateKey, epk, epk, keys.publicKey, date, "decrypt");
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(day.iv), additionalData: aad(bank.rules, batch.kid, date) }, key, fromB64(day.ct)));
  return JSON.parse(new TextDecoder().decode(await pipe(plain, new DecompressionStream("gzip")))) as Puzzle[];
}
