/**
 * DOMAIN-2 (D-694): end-to-end encryption of the data a browser hands to a new origin.
 *
 * The page makes a random 256-bit key, compresses and encrypts the JSON with AES-GCM and sends only the ciphertext
 * to the server. The key travels in the URL fragment of the redirect (`#move=<id>.<key>`), which browsers never send
 * to any server. So the server, its logs and anything between can store and replay the ciphertext but cannot read it.
 */
const AAD = new TextEncoder().encode("yachtlab-move-v1");
const MAX_PLAIN = 8 * 1024 * 1024;

export const b64u = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (text: string): Uint8Array => {
  const s = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(data: Uint8Array, transform: GenericTransformStream, limit: number): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  void writer.write(data as BufferSource).then(() => writer.close()).catch(() => undefined);
  const reader = transform.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      throw new Error("too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

const hasStreams = () => typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

export type Sealed = { blob: string; key: string };

/**
 * Encrypt a JSON value. `blob` goes to the server, `key` stays in the redirect fragment. A move that needs several
 * blobs (saved replays) seals them all under one key (`keyText`), each with its own random nonce.
 */
export async function sealJson(value: unknown, keyText?: string): Promise<Sealed> {
  const raw = new TextEncoder().encode(JSON.stringify(value));
  const packed = hasStreams() ? await pipe(raw, new CompressionStream("gzip"), MAX_PLAIN) : null;
  const body = new Uint8Array(1 + (packed ?? raw).length);
  body[0] = packed ? 1 : 0;
  body.set(packed ?? raw, 1);
  const rawKey = keyText ? unb64u(keyText) : crypto.getRandomValues(new Uint8Array(32));
  if (rawKey.length !== 32) throw new Error("bad key");
  const key = await crypto.subtle.importKey("raw", rawKey as BufferSource, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: AAD as BufferSource }, key, body as BufferSource));
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv);
  out.set(cipher, iv.length);
  return { blob: b64u(out), key: b64u(rawKey) };
}

/** Decrypt and parse. Throws on a wrong key, a damaged blob or an oversized result. */
export async function openJson(blob: string, keyText: string): Promise<unknown> {
  const all = unb64u(blob);
  const rawKey = unb64u(keyText);
  if (all.length < 12 + 17 || rawKey.length !== 32) throw new Error("bad blob");
  const key = await crypto.subtle.importKey("raw", rawKey as BufferSource, "AES-GCM", false, ["decrypt"]);
  const body = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) as BufferSource, additionalData: AAD as BufferSource }, key, all.subarray(12) as BufferSource));
  let raw: Uint8Array = body.subarray(1);
  if (body[0] === 1) {
    if (!hasStreams()) throw new Error("no decompression");
    raw = await pipe(raw, new DecompressionStream("gzip"), MAX_PLAIN);
  } else if (body[0] !== 0) throw new Error("bad format");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
}
