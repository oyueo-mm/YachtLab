import { describe, expect, it } from "vitest";
import { derToRawP256, hmacSha256Hex, verifyEcdsaQuerySignature, verifyHmacWebhook } from "../worker/src/monetization-verify";

const NOW = Date.UTC(2026, 11, 3, 3, 0, 0);
const body = '{"orderId":"o1","amount":1500}';

describe("monetization-verify (vendor-neutral, fail closed)", () => {
  it("accepts a valid HMAC webhook and rejects tampering, stale and future timestamps", async () => {
    const sig = await hmacSha256Hex("s3cret", `${NOW}.${body}`);
    const ok = (o: object) => verifyHmacWebhook({ secret: "s3cret", rawBody: body, timestampMs: NOW, signatureHex: sig, nowMs: NOW, ...o });
    expect(await ok({})).toBe(true);
    expect(await ok({ signatureHex: sig.toUpperCase() })).toBe(true);
    expect(await ok({ rawBody: body.replace("1500", "1") })).toBe(false);
    expect(await ok({ secret: "other" })).toBe(false);
    expect(await ok({ nowMs: NOW + 6 * 60_000 })).toBe(false);
    expect(await ok({ nowMs: NOW - 6 * 60_000 })).toBe(false);
    expect(await ok({ secret: "" })).toBe(false);
    expect(await ok({ signatureHex: 5 })).toBe(false);
    expect(await ok({ timestampMs: "x" })).toBe(false);
  });

  it("verifies an ECDSA P-256 query signature (DER) and rejects tampering or unknown key_id", async () => {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const spki = Buffer.from(await crypto.subtle.exportKey("spki", kp.publicKey)).toString("base64");
    const signed = "ad_network=1&reward_amount=5&user_id=u1&transaction_id=t1&key_id=k1";
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, new TextEncoder().encode(signed)));
    const toDer = (b: Uint8Array) => {
      const trim = (x: Uint8Array) => { let i = 0; while (i < x.length - 1 && x[i] === 0) i++; const y = x.subarray(i); return y[0] & 0x80 ? Uint8Array.from([0, ...y]) : y; };
      const r = trim(b.subarray(0, 32)); const s = trim(b.subarray(32));
      return Uint8Array.from([0x30, 4 + r.length + s.length, 2, r.length, ...r, 2, s.length, ...s]);
    };
    expect(derToRawP256(toDer(raw))).toEqual(raw);
    const sigB64 = Buffer.from(toDer(raw)).toString("base64url");
    const q = `${signed}&signature=${sigB64}`;
    const keys = { k1: spki };
    expect(await verifyEcdsaQuerySignature({ rawQuery: q, publicKeys: keys })).toBe(true);
    expect(await verifyEcdsaQuerySignature({ rawQuery: q.replace("reward_amount=5", "reward_amount=500"), publicKeys: keys })).toBe(false);
    expect(await verifyEcdsaQuerySignature({ rawQuery: q, publicKeys: { other: spki } })).toBe(false);
    expect(await verifyEcdsaQuerySignature({ rawQuery: signed, publicKeys: keys })).toBe(false);
    expect(await verifyEcdsaQuerySignature({ rawQuery: `${signed}&signature=!!`, publicKeys: keys })).toBe(false);
    expect(await verifyEcdsaQuerySignature({ rawQuery: q, publicKeys: { constructor: spki } })).toBe(false);
  });
});
