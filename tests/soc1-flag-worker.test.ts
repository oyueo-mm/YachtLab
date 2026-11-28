import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { Client, closeAllClients } from "./helpers/online-client";

/**
 * INT-1 SOCIAL_V2 kill switch in the real Workers runtime (wrangler dev --local, FAKE loopback sign-in, never
 * production). worker/wrangler.toml ships SOCIAL_V2="off": /api/features reports socialV2:false, the SOC-1 v2
 * routes answer like unknown routes on production main, the inbox heartbeat keeps the main-era reply and writes
 * nothing to the central presence, public profiles carry no pins, and block checks still apply (D-142).
 */
const ORIGIN = "http://127.0.0.1:5173";
const VARS = { ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on" };
let worker: LocalWorker;
let idp: FakeIdp;
beforeAll(async () => {
  idp = await startFakeIdp();
  worker = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer, SOCIAL_V2: "off" }); // the kill-switch state (wrangler.toml ships "on" since D-206)
}, 120_000);
afterAll(async () => {
  closeAllClients();
  await worker?.stop();
  idp?.close();
});
const call = async (w: LocalWorker, session: string | null, path: string, body?: unknown, method?: string) => {
  const r = await fetch(w.url + path, { method: method ?? (body === undefined ? "GET" : "POST"), headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
function queue(w: LocalWorker, session: string, name: string, n: number) {
  return new Promise<Record<string, any>>((resolve, reject) => {
    const ws = new WebSocket(w.url.replace("http", "ws") + "/ws/match", { origin: ORIGIN });
    const timer = setTimeout(() => (ws.terminate(), reject(new Error("no match"))), 15_000);
    ws.on("open", () => ws.send(JSON.stringify({ t: "queue", name, ticket: ("ticket" + n + Date.now()).padEnd(30, "t"), device: ("device" + n + Math.random()).padEnd(30, "d"), session })));
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.t === "matched" || m.t === "error") (clearTimeout(timer), ws.close(), resolve(m));
    });
  });
}

describe("INT-1 SOCIAL_V2 꺼짐 (wrangler.toml 기본값)", () => {
  it("features false, v2 경로 404, 받은함 하트비트는 main 필드, 중앙 접속 상태 쓰기 없음, 프로필에 대표 업적 없음, 차단은 그대로", async () => {
    const features = (await call(worker, null, "/api/features")).body;
    expect(features).toMatchObject({ social: true, socialV2: false });

    const a = await fakeLogin(worker.url, idp, "flag-a", ORIGIN);
    const b = await fakeLogin(worker.url, idp, "flag-b", ORIGIN);
    await call(worker, a, "/api/me/nickname", { nickname: "플래그에이" });
    await call(worker, b, "/api/me/nickname", { nickname: "플래그비" });
    const aCode = (await call(worker, a, "/api/me/friends")).body.me.code as string;
    const bCode = (await call(worker, b, "/api/me/friends")).body.me.code as string;
    expect((await call(worker, a, "/api/me/friends/request", { code: bCode })).body).toEqual({ status: "sent" });
    expect((await call(worker, b, "/api/me/friends/accept", { code: aCode })).body).toEqual({ status: "friends" });

    // the heartbeat still works and answers exactly what production main answers
    const box = await call(worker, b, "/api/me/inbox?device=tab-one-aaaa");
    expect(box).toEqual({ status: 200, body: { requests: 0, invites: [] } });
    const list = (await call(worker, a, "/api/me/friends")).body;
    expect(list.friends[0].status).toBe("online"); // per-account mark, as on main
    expect(list.presence).toBeUndefined();
    expect(list.me.settings).toBeUndefined();

    // the v2 routes are absent
    const notFound = { status: 404, body: { error: { code: "NOT_FOUND", message: "없는 주소입니다." } } };
    expect(await call(worker, b, "/api/me/presence", { device: "tab-one-aaaa", state: "offline" })).toEqual(notFound);
    expect(await call(worker, a, "/api/me/friends/settings")).toEqual(notFound);
    expect(await call(worker, a, "/api/me/friends/settings", { presence: "hidden" })).toEqual(notFound);
    expect(await call(worker, a, "/api/me/profile/pins")).toEqual(notFound);
    expect(await call(worker, a, "/api/me/profile/pins", { ids: [] }, "PUT")).toEqual(notFound);
    expect(await call(worker, a, "/api/me/invites/cancel", { id: "00000000-0000-4000-8000-000000000000" })).toEqual(notFound);
    expect(await call(worker, a, "/api/me/friends/challenge", { code: bCode })).toEqual(notFound);
    expect((await call(worker, a, "/api/me/inbox")).body.sent).toBeUndefined();
    // the goodbye that went nowhere left b online
    expect((await call(worker, a, "/api/me/friends")).body.friends[0].status).toBe("online");

    // a room invite still works as on main, without a sent-invite record
    const room = await call(worker, a, "/api/rooms", { name: "x", maxPlayers: 2 });
    expect((await call(worker, a, `/api/rooms/${room.body.code}/invite`, { friends: [bCode] })).body.results).toEqual({ [bCode]: "sent" });
    expect((await call(worker, b, "/api/me/inbox")).body.invites).toHaveLength(1);
    expect((await call(worker, a, "/api/me/inbox")).body).toEqual({ requests: 0, invites: [] });

    // public profile: no pins key; the D-142 block check stays on
    const bUser = (await call(worker, b, "/api/me")).body.profile.userId as string;
    expect(bUser).toMatch(/^u_/);
    const prof = await call(worker, a, `/api/profiles/${bUser}`);
    expect(prof.status).toBe(200);
    expect("pins" in prof.body).toBe(false);
    expect("pins" in (await call(worker, null, `/api/profiles/${bUser}`)).body).toBe(false);
    const c = await fakeLogin(worker.url, idp, "flag-c", ORIGIN);
    const cCode = (await call(worker, c, "/api/me/friends")).body.me.code as string;
    expect((await call(worker, b, "/api/me/friends/block", { code: cCode })).body).toEqual({ ok: true });
    expect((await call(worker, c, `/api/profiles/${bUser}`)).status).toBe(404);
    expect((await call(worker, c, "/api/me/friends/request", { code: bCode })).body).toEqual({ status: "sent" }); // stored nowhere
    expect((await call(worker, b, "/api/me/friends")).body.incoming).toEqual([]);
  }, 90_000);

  it("경기 시작은 중앙 접속 상태에 쓰지 않는다: 꺼진 채 시작한 경기는 같은 저장소로 켜서 띄운 Worker의 중앙 상태에 없다", async () => {
    const a = await fakeLogin(worker.url, idp, "flag-p1", ORIGIN);
    const b = await fakeLogin(worker.url, idp, "flag-p2", ORIGIN);
    const aCode = (await call(worker, a, "/api/me/friends")).body.me.code as string;
    const bCode = (await call(worker, b, "/api/me/friends")).body.me.code as string;
    await call(worker, a, "/api/me/friends/request", { code: bCode });
    await call(worker, b, "/api/me/friends/accept", { code: aCode });
    const [ma, mb] = await Promise.all([queue(worker, a, "가", 1), queue(worker, b, "나", 2)]);
    expect(ma.t).toBe("matched");
    const ca = new Client(worker.url, ma.code);
    const cb = new Client(worker.url, mb.code);
    await ca.hello(ma.token);
    await cb.hello(mb.token);
    // main behaviour: friends see "경기 중" from the per-account mark
    await expect.poll(async () => (await call(worker, a, "/api/me/friends")).body.friends[0]?.status, { timeout: 5000 }).toBe("playing");
    ca.ws.terminate();
    cb.ws.terminate();
    await worker.stop();
    // same storage, SOCIAL_V2 on: the central presence never got a "playing" row (it would survive the restart)
    const on = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer, SOCIAL_V2: "on" }, { persistDir: worker.persistDir });
    try {
      expect((await call(on, null, "/api/features")).body.socialV2).toBe(true);
      const st = (await call(on, a, "/api/me/friends")).body;
      expect(st.presence).toBe("v2");
      expect(st.friends[0].status).toBe("unknown");
    } finally {
      await on.stop();
      worker = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer }, { persistDir: worker.persistDir });
    }
  }, 120_000);
});
