import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";

/**
 * RA-SO-3 in the real Workers runtime (wrangler dev --local, FAKE loopback sign-in, never production): a member
 * who chose "hidden" while SOCIAL_V2 was on must not become visible to friends when SOCIAL_V2 is turned off
 * (the friend list then uses the per-account presence of production main).
 */
const ORIGIN = "http://127.0.0.1:5173";
const VARS = { ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on" };
let worker: LocalWorker;
let idp: FakeIdp;
beforeAll(async () => {
  idp = await startFakeIdp();
  worker = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer, SOCIAL_V2: "on" });
}, 120_000);
afterAll(async () => {
  await worker?.stop();
  idp?.close();
});
const call = async (w: LocalWorker, session: string | null, path: string, body?: unknown) => {
  const r = await fetch(w.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};

describe("RA-SO-3 · SOCIAL_V2 on → off keeps a hidden member hidden", () => {
  it("a friend sees the hidden member as offline after the flag is turned off; a visible member stays online", async () => {
    const a = await fakeLogin(worker.url, idp, "so3-a", ORIGIN);
    const b = await fakeLogin(worker.url, idp, "so3-b", ORIGIN);
    const c = await fakeLogin(worker.url, idp, "so3-c", ORIGIN);
    const code = async (s: string) => (await call(worker, s, "/api/me/friends")).body.me.code as string;
    const [aCode, bCode, cCode] = [await code(a), await code(b), await code(c)];
    for (const [s, peer] of [[b, bCode], [c, cCode]] as const) {
      await call(worker, a, "/api/me/friends/request", { code: peer });
      expect((await call(worker, s, "/api/me/friends/accept", { code: aCode })).body).toEqual({ status: "friends" });
    }
    expect((await call(worker, b, "/api/me/friends/settings", { presence: "hidden" })).body.settings.presence).toBe("hidden");
    await worker.stop();

    worker = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer, SOCIAL_V2: "off" }, { persistDir: worker.persistDir });
    expect((await call(worker, null, "/api/features")).body.socialV2).toBe(false);
    for (const s of [b, c]) expect((await call(worker, s, "/api/me/inbox?device=tab-one-aaaa")).status).toBe(200); // per-account mark
    const list = (await call(worker, a, "/api/me/friends")).body;
    const status = (peer: string) => list.friends.find((f: { code: string }) => f.code === peer)?.status;
    expect(status(cCode)).toBe("online");
    expect(status(bCode)).toBe("offline");
  }, 120_000);
});
