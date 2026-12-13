import { describe, expect, it } from "vitest";
import { handleAdminRoute } from "../worker/src/admin/api";
import { adminSettings } from "../worker/src/admin/roles";
import { RETENTION } from "../worker/src/admin/store";
import { cbor, derToRaw, passkeyConfig, verifyAssertion, verifyRegistration } from "../worker/src/admin/passkey";
import { reply, req, uid, world } from "./helpers/admin-fakes";
import { SoftAuthenticator, cborEncode, rawToDer } from "./helpers/soft-authenticator";

/**
 * ADMIN-2 (D-353/354): Google member sign-in + admin-only passkey. The Worker verifies WebAuthn itself
 * (crypto.subtle); a software authenticator produces real bytes. Existing checks stay: ADMIN_ACCOUNTS,
 * session expiry, the 10-minute window for high-risk actions, single-operator rules, the audit log.
 */
const A = uid("A"), O = uid("O"), V = uid("V"), N = uid("N");
const CODE = "enroll-code-" + "k".repeat(24);
const CFG = passkeyConfig("https://oyueo-mm.github.io/YachtLab/");
type W = ReturnType<typeof world>;
const route = async (w: W, path: string, token: string | null, body?: unknown) => {
  const r = await handleAdminRoute(req(path, token, body), new URL("https://w.example" + path), w.backends(), reply);
  return { status: r.status, body: (await r.json()) as Record<string, any> };
};
const setup = (env: Record<string, string> = {}) => world({ ADMIN_ACCOUNTS: `${A}:owner,${O}:operator,${V}:viewer`, ADMIN_PASSKEY_ENROLL: CODE, ...env });
/** First passkey with the OWNER's code: options → authenticator → enroll. */
const enroll = async (w: W, session: string, key: SoftAuthenticator, code = CODE) => {
  const o = await route(w, "/api/admin/passkey/enroll-options", session, { code });
  if (o.status !== 200) return o;
  return route(w, "/api/admin/passkey/enroll", session, { code, name: "휴대폰", credential: await key.create(o.body.publicKey.challenge) });
};
const login = async (w: W, session: string, key: SoftAuthenticator, over: Parameters<SoftAuthenticator["get"]>[1] = {}) => {
  const o = await route(w, "/api/admin/passkey/login-options", session, {});
  return route(w, "/api/admin/session", session, { passkey: await key.get(o.body.publicKey.challenge, over) });
};
/** Audit rows of exactly this action, oldest first (the log lists newest first and filters by prefix). */
/** A fresh step-up assertion (needed to add or remove a passkey, on top of the 10-minute session). */
const stepup = async (w: W, token: string, key: SoftAuthenticator) => key.get((await route(w, "/api/admin/passkey/stepup-options", token, {})).body.publicKey.challenge);
const actions = (w: W, action: string) => (w.admin.auditLog({ action }).entries as { action: string; result: string; detail: any }[]).filter((e) => e.action === action).reverse();

describe("passkey verifier (unit)", () => {
  it("accepts a real ES256 and RS256 registration and assertion", async () => {
    for (const alg of [-7, -257] as const) {
      const k = new SoftAuthenticator({ alg });
      const ch = "c".repeat(43);
      const reg = await verifyRegistration(await k.create(ch), ch, CFG);
      expect(reg).toMatchObject({ id: k.credentialId, key: { alg } });
      expect(await verifyAssertion(await k.get(ch), ch, reg.key, 0, CFG)).toEqual({ signCount: 0, backedUp: false });
    }
  });
  it("refuses wrong origin, rp id, type, challenge, missing user verification, bad signature, counter regression", async () => {
    const k = new SoftAuthenticator({ counter: 5 });
    const ch = "c".repeat(43);
    const reg = await verifyRegistration(await k.create(ch), ch, CFG);
    const fails = async (p: Promise<unknown>, reason: string) => expect(p).rejects.toMatchObject({ reason });
    await fails(verifyRegistration(await k.create(ch, { origin: "https://evil.example" }), ch, CFG), "origin");
    await fails(verifyRegistration(await k.create(ch, { rpId: "evil.example" }), ch, CFG), "rp-id");
    await fails(verifyRegistration(await k.create(ch, { type: "webauthn.get" }), ch, CFG), "type");
    await fails(verifyRegistration(await k.create(ch), "d".repeat(43), CFG), "challenge");
    await fails(verifyRegistration(await k.create(ch, { flags: 0x41 }), ch, CFG), "user-verification");
    await fails(verifyRegistration({ ...(await k.create(ch)), id: "AAAAAAAAAAAAAAAAAAAAAA" }, ch, CFG), "credential-id");
    const reg2 = await verifyRegistration(await k.create(ch), ch, CFG); // fresh key pair for the assertions below
    await fails(verifyAssertion(await k.get(ch, { tamper: true }), ch, reg2.key, 5, CFG), "signature");
    await fails(verifyAssertion(await k.get(ch, { flags: 0x01 }), ch, reg2.key, 5, CFG), "user-verification");
    await fails(verifyAssertion(await k.get(ch, { origin: "https://oyueo-mm.github.io.evil.example" }), ch, reg2.key, 5, CFG), "origin");
    await fails(verifyAssertion(await k.get(ch, { counterStep: 0 }), ch, reg2.key, 99, CFG), "counter");
    await fails(verifyAssertion(await k.get(ch), ch, reg.key, 0, CFG), "signature"); // another key
  });
  it("synced passkeys: counter 0 every time is accepted, backup state may change, backup eligibility may not", async () => {
    const k = new SoftAuthenticator({ synced: true });
    const ch = "c".repeat(43);
    const reg = await verifyRegistration(await k.create(ch), ch, CFG);
    expect(reg).toMatchObject({ signCount: 0, backupEligible: true, backedUp: true });
    for (let i = 0; i < 3; i++) expect(await verifyAssertion(await k.get(ch), ch, reg.key, 0, CFG, true)).toEqual({ signCount: 0, backedUp: true });
    expect(await verifyAssertion(await k.get(ch, { flags: 0x0d }), ch, reg.key, 0, CFG, true)).toEqual({ signCount: 0, backedUp: false }); // BE=1, BS=0 (not backed up yet)
    await expect(verifyAssertion(await k.get(ch, { flags: 0x05 }), ch, reg.key, 0, CFG, true)).rejects.toMatchObject({ reason: "backup-eligibility" }); // BE flipped
    await expect(verifyAssertion(await k.get(ch, { flags: 0x15 }), ch, reg.key, 0, CFG, true)).rejects.toMatchObject({ reason: "backup-state" }); // BS without BE
    await expect(verifyRegistration(await k.create(ch, { flags: 0x55 }), ch, CFG)).rejects.toMatchObject({ reason: "backup-state" });
  });
  it("CBOR and DER parsing fail closed on malformed input", () => {
    expect(() => cbor(Uint8Array.of(0x5f))).toThrow(); // indefinite length
    expect(() => cbor(Uint8Array.of(0x58, 200, 1))).toThrow(); // truncated
    expect(cbor(cborEncode(new Map<number, number | string>([[1, 2], [-1, "x"]])))[0]).toEqual(new Map<number, number | string>([[1, 2], [-1, "x"]]));
    const raw = crypto.getRandomValues(new Uint8Array(64));
    expect(derToRaw(rawToDer(raw))).toEqual(raw);
    expect(() => derToRaw(Uint8Array.of(0x30, 2, 2, 0))).toThrow();
  });
  it("the relying party is the site (APP_URL), and the enrollment code needs 24+ characters", () => {
    expect(CFG).toEqual({ rpId: "oyueo-mm.github.io", origin: "https://oyueo-mm.github.io" });
    expect(adminSettings({ ADMIN_PASSKEY_ENROLL: "short" }).passkey.enrollCode).toBeNull();
    expect(adminSettings({}).passkey.enrollCode).toBeNull();
    expect(adminSettings({ ADMIN_PASSKEY_ENROLL: CODE }).passkey.enrollCode).toBe(CODE);
  });
});

describe("first enrollment (OWNER's one-time code)", () => {
  it("non-admins get the same 404; enrollment is closed without the code secret", async () => {
    const w = setup();
    const n = w.account(N).session;
    for (const p of ["/api/admin/passkey/login-options", "/api/admin/passkey/enroll-options", "/api/admin/passkey/enroll"]) expect((await route(w, p, n, { code: CODE })).status).toBe(404);
    expect((await route(w, "/api/admin/passkey/enroll-options", null, { code: CODE })).status).toBe(404);
    const closed = world({ ADMIN_ACCOUNTS: `${A}:owner` });
    expect((await route(closed, "/api/admin/passkey/enroll-options", closed.account(A).session, { code: CODE })).body.error.code).toBe("ENROLL_DISABLED");
  });
  it("only an owner with the right code enrolls; the code works once", async () => {
    const w = setup();
    expect((await route(w, "/api/admin/passkey/enroll-options", w.account(O).session, { code: CODE })).body.error.code).toBe("FORBIDDEN");
    const a = w.account(A).session;
    expect((await route(w, "/api/admin/passkey/enroll-options", a, { code: CODE + "x" })).body.error.code).toBe("ENROLL_CODE");
    expect((await enroll(w, a, new SoftAuthenticator())).body).toEqual({ ok: true, revoked: 0 });
    expect((await route(w, "/api/admin/passkey/enroll-options", a, { code: CODE })).body.error.code).toBe("CODE_USED");
    expect(actions(w, "passkey.enroll-denied").map((e) => e.detail.reason).sort()).toEqual(["CODE_USED", "ENROLL_CODE", "FORBIDDEN"]);
    const ok = actions(w, "passkey.enroll")[0];
    expect(ok).toMatchObject({ result: "ok", detail: { via: "enroll-code", alg: "ES256", name: "휴대폰" } });
    expect(JSON.stringify(w.admin.auditLog({}).entries)).not.toContain(CODE); // the code never reaches the log
  });
  it("a registration needs its own one-time challenge (no replay, no other account's, expires in 2 minutes)", async () => {
    const w = setup();
    const a = w.account(A).session;
    const k = new SoftAuthenticator();
    const o = await route(w, "/api/admin/passkey/enroll-options", a, { code: CODE });
    w.advance(2 * 60_000 + 1);
    expect((await route(w, "/api/admin/passkey/enroll", a, { code: CODE, credential: await k.create(o.body.publicKey.challenge) })).body.error.code).toBe("PASSKEY_FAILED");
    expect((await route(w, "/api/admin/passkey/enroll", a, { code: CODE, credential: await k.create("z".repeat(43)) })).body.error.code).toBe("PASSKEY_FAILED");
    expect(actions(w, "passkey.enroll").every((e) => e.result === "denied" && e.detail.reason === "challenge")).toBe(true);
  });
});

describe("sign-in and re-authentication with the passkey", () => {
  it("member session + ADMIN_ACCOUNTS + passkey → admin session; the old Google ticket path still works and still fails closed", async () => {
    const w = setup();
    const a = w.account(A).session;
    const k = new SoftAuthenticator();
    expect((await route(w, "/api/admin/passkey/login-options", a, {})).body).toEqual({ enrolled: false, enrollOpen: true });
    await enroll(w, a, k);
    const s = await login(w, a, k);
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ method: "passkey", reauthAt: w.clock(), role: "owner" });
    expect((await route(w, "/api/admin/session", a, {})).body.error.code).toBe("REAUTH_REQUIRED");
    expect((await w.adminLogin(a)).body.method).toBe("google");
    expect(actions(w, "session.create").map((e) => e.detail.method)).toEqual(["passkey", "google"]);
  });
  it("refuses a replayed challenge, a tampered signature, missing user verification, another account's passkey", async () => {
    const w = setup({ ADMIN_ACCOUNTS: `${A}:owner,${uid("B")}:owner` });
    const a = w.account(A).session, bS = w.account(uid("B")).session;
    const k = new SoftAuthenticator();
    await enroll(w, a, k);
    const o = await route(w, "/api/admin/passkey/login-options", a, {});
    const assertion = await k.get(o.body.publicKey.challenge);
    expect((await route(w, "/api/admin/session", a, { passkey: assertion })).status).toBe(200);
    expect((await route(w, "/api/admin/session", a, { passkey: assertion })).body.error.code).toBe("PASSKEY_FAILED"); // replay
    expect((await login(w, a, k, { tamper: true })).status).toBe(401);
    expect((await login(w, a, k, { flags: 0x01 })).status).toBe(401);
    // B has no passkey: A's authenticator cannot open a session for B
    expect((await route(w, "/api/admin/passkey/login-options", bS, {})).body.enrolled).toBe(false);
    const ob = await route(w, "/api/admin/passkey/login-options", a, {});
    expect((await route(w, "/api/admin/session", bS, { passkey: await k.get(ob.body.publicKey.challenge) })).status).toBe(401);
    expect(actions(w, "passkey.assert").filter((e) => e.result === "denied").map((e) => e.detail.reason)).toEqual(["challenge", "signature", "user-verification", "challenge"]);
  });
  it("a counter that goes back is refused and flagged (cloned authenticator)", async () => {
    const w = setup();
    const a = w.account(A).session;
    const k = new SoftAuthenticator({ counter: 1 });
    await enroll(w, a, k);
    expect((await login(w, a, k)).status).toBe(200);
    k.counter = 0;
    expect((await login(w, a, k)).status).toBe(401);
    expect(actions(w, "passkey.counter-regression")).toHaveLength(1);
  });
  it("removal from ADMIN_ACCOUNTS still revokes: a passkey alone is not admin", async () => {
    const w = setup();
    const a = w.account(A).session;
    const k = new SoftAuthenticator();
    await enroll(w, a, k);
    const s = await login(w, a, k);
    const b = w.backends();
    b.settings = adminSettings({ ADMIN_ACCOUNTS: `${O}:operator`, ADMIN_PASSKEY_ENROLL: CODE });
    const r = await handleAdminRoute(req("/api/admin/me", s.body.token, undefined), new URL("https://w.example/api/admin/me"), b, reply);
    expect(r.status).toBe(404);
    const lo = await handleAdminRoute(req("/api/admin/passkey/login-options", a, {}), new URL("https://w.example/api/admin/passkey/login-options"), b, reply);
    expect(lo.status).toBe(404);
  });
  it("high-risk actions still need a re-authentication within 10 minutes; single-operator approval needs a passkey sign-in after the draft", async () => {
    const w = setup({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_WRITES: "on", ADMIN_APPROVAL: "single-operator", ADMIN_REWARD_POLICY: "c5-test-1" });
    const a = w.account(A).session;
    const U = uid("U");
    w.account(U);
    const k = new SoftAuthenticator();
    await enroll(w, a, k);
    let s = await login(w, a, k);
    w.advance(11 * 60_000);
    const reward = { title: "점검 보상", coins: 10, expiresAt: w.clock() + 86_400_000, target: { type: "users", userIds: [U] } };
    expect((await route(w, "/api/admin/sanctions", s.body.token, { userId: U, kind: "suspend", reason: "재인증 확인용", days: 1 })).body.error.code).toBe("REAUTH_REQUIRED");
    s = await login(w, a, k);
    const d = await route(w, "/api/admin/rewards", s.body.token, reward);
    const id = d.body.actionId;
    expect(id).toBeTruthy();
    // ADMIN-3: no waiting time, but the passkey check must come after the draft
    expect((await route(w, `/api/admin/actions/${id}/approve`, s.body.token, { confirm: id })).body.error.code).toBe("REAUTH_AFTER_DRAFT");
    w.advance(1000);
    s = await login(w, a, k);
    const ok = await route(w, `/api/admin/actions/${id}/approve`, s.body.token, { confirm: id });
    expect(ok.body.ok).toBe(true);
    expect(w.admin.auditLog({ action: "action.execute" }).entries[0].detail).toMatchObject({ approval: "self-approved" });
  });
});

describe("second passkey, revocation and lost-device reset", () => {
  it("adding or removing a passkey needs a fresh session AND a new passkey assertion; the last one cannot be removed", async () => {
    const w = setup();
    const a = w.account(A).session;
    const k1 = new SoftAuthenticator(), k2 = new SoftAuthenticator();
    await enroll(w, a, k1);
    let s = await login(w, a, k1);
    // the fresh session alone is not enough (independent verification 20:03Z)
    expect((await route(w, "/api/admin/passkey/add-options", s.body.token, {})).body.error.code).toBe("STEPUP_REQUIRED");
    expect((await route(w, "/api/admin/passkey/revoke", s.body.token, { id: k1.credentialId })).body.error.code).toBe("STEPUP_REQUIRED");
    // a login challenge cannot stand in for a step-up one, and a step-up assertion works once
    const lo = await route(w, "/api/admin/passkey/login-options", a, {});
    expect((await route(w, "/api/admin/passkey/add-options", s.body.token, { assertion: await k1.get(lo.body.publicKey.challenge) })).body.error.code).toBe("STEPUP_REQUIRED");
    const once = await stepup(w, s.body.token, k1);
    const o = await route(w, "/api/admin/passkey/add-options", s.body.token, { assertion: once });
    expect((await route(w, "/api/admin/passkey/add-options", s.body.token, { assertion: once })).body.error.code).toBe("STEPUP_REQUIRED");
    expect(o.body.publicKey.excludeCredentials).toEqual([{ type: "public-key", id: k1.credentialId }]);
    expect((await route(w, "/api/admin/passkey/add", s.body.token, { name: "PC", credential: await k2.create(o.body.publicKey.challenge) })).body).toEqual({ ok: true });
    const list = await route(w, "/api/admin/passkeys", s.body.token);
    expect(list.body.passkeys.map((p: any) => p.name)).toEqual(["휴대폰", "PC"]);
    expect(JSON.stringify(list.body)).not.toContain("publicKey");
    expect((await route(w, "/api/admin/passkey/revoke", s.body.token, { id: k1.credentialId, assertion: await stepup(w, s.body.token, k2) })).body).toEqual({ ok: true });
    expect((await route(w, "/api/admin/passkey/revoke", s.body.token, { id: k2.credentialId, assertion: await stepup(w, s.body.token, k2) })).body.error.code).toBe("LAST_PASSKEY");
    expect((await login(w, a, k1)).status).toBe(401); // revoked
    s = await login(w, a, k2);
    expect(s.status).toBe(200);
    w.advance(11 * 60_000);
    expect((await route(w, "/api/admin/passkey/add-options", s.body.token, { assertion: await stepup(w, s.body.token, k2) })).body.error.code).toBe("REAUTH_REQUIRED");
    expect(actions(w, "passkey.revoke").map((e) => e.result)).toEqual(["ok", "denied"]);
    expect(actions(w, "passkey.stepup").map((e) => e.result)).toEqual(["denied", "denied", "denied", "ok", "denied", "ok", "ok"]);
  });
  it("works with ADMIN_WRITES off (it is the administrator's own sign-in factor)", async () => {
    const w = setup({ ADMIN_WRITES: "off" });
    const a = w.account(A).session;
    const k = new SoftAuthenticator();
    await enroll(w, a, k);
    const s = await login(w, a, k);
    expect((await route(w, "/api/admin/passkey/add-options", s.body.token, { assertion: await stepup(w, s.body.token, k) })).status).toBe(200);
    expect((await route(w, "/api/admin/notices", s.body.token, { title: "t", body: "b" })).body.error?.code).toBe("WRITES_DISABLED");
  });
  it("all passkeys lost: a NEW code from the OWNER replaces every earlier passkey and ends admin sessions", async () => {
    const w = setup();
    const a = w.account(A).session;
    const lost = new SoftAuthenticator();
    await enroll(w, a, lost);
    const old = await login(w, a, lost);
    const NEW = CODE + "-rotated";
    const w2 = w.backends();
    w2.settings = adminSettings({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_PASSKEY_ENROLL: NEW });
    const call = async (path: string, token: string | null, body?: unknown) => {
      const r = await handleAdminRoute(req(path, token, body), new URL("https://w.example" + path), w2, reply);
      return { status: r.status, body: (await r.json()) as Record<string, any> };
    };
    const fresh = new SoftAuthenticator();
    const o = await call("/api/admin/passkey/enroll-options", a, { code: NEW });
    expect(o.body.resets).toBe(1);
    expect((await call("/api/admin/passkey/enroll", a, { code: NEW, name: "새 휴대폰", credential: await fresh.create(o.body.publicKey.challenge) })).body).toEqual({ ok: true, revoked: 1 });
    expect((await call("/api/admin/me", old.body.token)).status).toBe(404); // the session made with the lost passkey ended
    const lo = await call("/api/admin/passkey/login-options", a, {});
    expect(lo.body.publicKey.allowCredentials).toEqual([{ type: "public-key", id: fresh.credentialId }]);
    expect((await call("/api/admin/session", a, { passkey: await lost.get(lo.body.publicKey.challenge) })).status).toBe(401);
    expect(actions(w, "passkey.reset")).toMatchObject([{ result: "ok", detail: { revoked: 1 } }]);
  });
  it("a reset also voids the account's open challenges and Google re-auth tickets, in the same transaction", async () => {
    const w = setup();
    const a = w.account(A).session;
    const lost = new SoftAuthenticator();
    await enroll(w, a, lost);
    const pending = await route(w, "/api/admin/passkey/login-options", a, {}); // issued before the reset
    const ticket = await w.admin.createReauth(A, "cs-hash", w.clock(), w.clock());
    const NEW = CODE + "-rotated";
    const b = w.backends();
    b.settings = adminSettings({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_PASSKEY_ENROLL: NEW });
    const call = async (path: string, body: unknown) => (await handleAdminRoute(req(path, a, body), new URL("https://w.example" + path), b, reply)).json() as Promise<any>;
    const o = await call("/api/admin/passkey/enroll-options", { code: NEW });
    await call("/api/admin/passkey/enroll", { code: NEW, credential: await new SoftAuthenticator().create(o.publicKey.challenge) });
    expect(await w.admin.pkTakeChallenge(pending.body.publicKey.challenge, A, "login", w.clock())).toBe(false);
    expect(await w.admin.consumeReauth(ticket, A, "x".repeat(24), w.clock())).toBeNull();
    // the previous code stays spent, even if it were put back into the secret
    const back = w.backends();
    back.settings = adminSettings({ ADMIN_ACCOUNTS: `${A}:owner`, ADMIN_PASSKEY_ENROLL: CODE });
    expect((await (await handleAdminRoute(req("/api/admin/passkey/enroll-options", a, { code: CODE }), new URL("https://w.example/api/admin/passkey/enroll-options"), back, reply)).json() as any).error.code).toBe("CODE_USED");
  });
  it("concurrent enrollments with one code: exactly one succeeds (spending the code and storing the key are one step)", async () => {
    const w = setup();
    const a = w.account(A).session;
    const k1 = new SoftAuthenticator(), k2 = new SoftAuthenticator();
    const o1 = await route(w, "/api/admin/passkey/enroll-options", a, { code: CODE });
    const c1 = await k1.create(o1.body.publicKey.challenge);
    const o2 = await route(w, "/api/admin/passkey/enroll-options", a, { code: CODE }); // replaces the first challenge
    const c2 = await k2.create(o2.body.publicKey.challenge);
    const [r1, r2] = await Promise.all([route(w, "/api/admin/passkey/enroll", a, { code: CODE, credential: c1 }), route(w, "/api/admin/passkey/enroll", a, { code: CODE, credential: c2 })]);
    // Exactly one succeeds: the request holding the live challenge. The superseded one is refused, but which check
    // refuses it depends on interleaving: the code gate runs first, so it is 403 CODE_USED when the winner already
    // spent the code, and 400 (challenge superseded) when both passed the gate before either spent it. Never 200.
    expect(r2.status).toBe(200);
    expect([400, 403]).toContain(r1.status);
    expect([r1.status, r2.status].filter((x) => x === 200)).toHaveLength(1);
    // the same credential and code again: refused (challenge gone, code spent)
    const again = await route(w, "/api/admin/passkey/enroll", a, { code: CODE, credential: c2 });
    expect(again.status).toBe(403);
    expect(w.admin.pkList(A)).toHaveLength(1);
    // the store itself refuses a second use of a code hash even with a valid challenge path bypassed
    expect(w.admin.pkAdd(A, { id: "x".repeat(22), name: "n", alg: -7, publicKey: "{}", signCount: 0 }, w.clock(), "h")).toMatchObject({ ok: true });
    expect(w.admin.pkAdd(A, { id: "y".repeat(22), name: "n", alg: -7, publicKey: "{}", signCount: 0 }, w.clock(), "h")).toEqual({ ok: false, code: "CODE_USED" });
  });
  it("expired challenges are purged with the retention sweep", async () => {
    const w = setup();
    const a = w.account(A).session;
    await route(w, "/api/admin/passkey/enroll-options", a, { code: CODE });
    expect(w.admin.purgeRetention(w.clock() + RETENTION.reauthTicketMs + 1)).toMatchObject({ admin_pk_challenges: 1 });
  });
});
