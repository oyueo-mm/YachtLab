import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { Client, closeAllClients } from "./helpers/online-client";

/**
 * Friends & invites in the real Workers runtime (wrangler dev --local: UserStore + the new FriendIndex
 * SQLite object, migration v4) with a FAKE local sign-in (loopback only, never in production).
 */
const ORIGIN = "http://127.0.0.1:5173";
let worker: LocalWorker;
let idp: FakeIdp;
beforeAll(async () => {
  idp = await startFakeIdp();
  worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on" });
}, 120_000);
afterAll(async () => {
  closeAllClients();
  await worker?.stop();
  idp?.close();
});
const call = async (session: string | null, path: string, body?: unknown, method?: string) => {
  const r = await fetch(worker.url + path, { method: method ?? (body === undefined ? "GET" : "POST"), headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};

describe("친구·초대 (wrangler dev + 가짜 로컬 로그인)", () => {
  it("코드 요청 → 수락 → 접속 상태 → 친구 방 초대 → 초대 수락으로 회원 좌석 입장 → 경기 중 표시, 게스트는 친구 API 불가", async () => {
    const a = await fakeLogin(worker.url, idp, "fw-a", ORIGIN);
    const b = await fakeLogin(worker.url, idp, "fw-b", ORIGIN);
    await call(a, "/api/me/nickname", { nickname: "에이" });
    await call(b, "/api/me/nickname", { nickname: "비" });
    expect((await call(null, "/api/me/friends")).status).toBe(401);
    // SEC-15: an oversized body (declared length over the limit) is refused
    const big = await fetch(worker.url + "/api/me/friends/search", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + a }, body: JSON.stringify({ query: "x".repeat(5000) }) });
    expect(big.status).toBe(400);
    const bCode = (await call(b, "/api/me/friends")).body.me.code as string;
    expect(bCode).toMatch(/^YL[0-9A-Z]{8}$/);
    // exact nickname search works, partial does not
    expect((await call(a, "/api/me/friends/search", { query: "비" })).body.results).toEqual([{ code: bCode, nickname: "비", relation: "none" }]);
    expect((await call(a, "/api/me/friends/search", { query: "비비" })).body.results).toEqual([]);
    expect((await call(a, "/api/me/friends/request", { code: bCode })).body).toEqual({ status: "sent" });
    const aCode = (await call(a, "/api/me/friends")).body.me.code as string;
    expect((await call(b, "/api/me/inbox")).body.requests).toBe(1);
    expect((await call(b, "/api/me/friends/accept", { code: aCode })).body).toEqual({ status: "friends" });
    const list = await call(a, "/api/me/friends");
    expect(list.body.friends).toMatchObject([{ code: bCode, nickname: "비", status: "online" }]); // B checked the inbox
    expect(JSON.stringify(list.body)).not.toMatch(/u_[A-Za-z0-9_-]{22}/);

    // A opens a 3-seat friend room and invites B
    const room = await fetch(worker.url + "/api/rooms", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + a }, body: JSON.stringify({ name: "x", maxPlayers: 3 }) });
    const seatA = (await room.json()) as { code: string; token: string };
    // B is not in that room: cannot invite from it
    expect((await call(b, `/api/rooms/${seatA.code}/invite`, { friends: [aCode] })).status).toBe(409);
    expect((await call(a, `/api/rooms/${seatA.code}/invite`, { friends: [bCode] })).body.results).toEqual({ [bCode]: "sent" });
    expect((await call(a, `/api/rooms/${seatA.code}/invite`, { friends: [bCode] })).body.results).toEqual({ [bCode]: "recent" });
    const inv = (await call(b, "/api/me/inbox")).body.invites;
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ from: { nickname: "에이", code: aCode }, room: seatA.code });
    const joined = await call(b, "/api/me/invites/accept", { id: inv[0].id });
    expect(joined.status).toBe(201);
    expect(joined.body.code).toBe(seatA.code);
    // B sits in the room with the account nickname; the invite is gone
    expect((await call(null, `/api/rooms/${seatA.code}`)).body.players).toEqual(["에이", "비"]);
    expect((await call(b, "/api/me/invites/accept", { id: inv[0].id })).status).toBe(404);
    // start the match: friends see "경기 중"
    const ca = new Client(worker.url, seatA.code);
    const cb = new Client(worker.url, seatA.code);
    await ca.hello(seatA.token);
    await cb.hello(joined.body.token);
    cb.ws.send(JSON.stringify({ t: "ready", ready: true }));
    await new Promise((r) => setTimeout(r, 300));
    expect((await ca.cmd({ type: "start" })).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    expect((await call(b, "/api/me/friends")).body.friends[0].status).toBe("playing");
    // invites to a started room are refused
    expect((await call(a, `/api/rooms/${seatA.code}/invite`, { friends: [bCode] })).body.error.code).toBe("INVITE_STARTED");
  }, 90_000);

  it("SEC-1 2차 SOC-3: 차단 관계(어느 쪽이든)인 회원은 방 코드로 친구 방에 들어갈 수 없고, 응답은 누가 차단했는지 드러내지 않는다", async () => {
    const host = await fakeLogin(worker.url, idp, "soc3-host", ORIGIN);
    const blockedByHost = await fakeLogin(worker.url, idp, "soc3-x", ORIGIN);
    const blocker = await fakeLogin(worker.url, idp, "soc3-y", ORIGIN);
    const other = await fakeLogin(worker.url, idp, "soc3-z", ORIGIN);
    const xCode = (await call(blockedByHost, "/api/me/friends")).body.me.code as string;
    const hostCode = (await call(host, "/api/me/friends")).body.me.code as string;
    expect((await call(host, "/api/me/friends/block", { code: xCode })).status).toBe(200); // host blocks x
    expect((await call(blocker, "/api/me/friends/block", { code: hostCode })).status).toBe(200); // y blocks host
    const room = await call(host, "/api/rooms", { name: "방장", maxPlayers: 4 });
    expect(room.status).toBe(201);
    const a = await call(blockedByHost, `/api/rooms/${room.body.code}/join`, { name: "엑스" });
    const b = await call(blocker, `/api/rooms/${room.body.code}/join`, { name: "와이" });
    expect([a.status, a.body.error?.code]).toEqual([409, "ROOM_UNAVAILABLE"]);
    expect(b.body).toEqual(a.body); // same answer whichever side blocked
    expect((await call(other, `/api/rooms/${room.body.code}/join`, { name: "제트" })).status).toBe(201);
    // a guest is not an account: blocks cannot apply (documented limitation)
    expect((await call(null, `/api/rooms/${room.body.code}/join`, { name: "손님" })).status).toBe(201);
  }, 60_000);

  it("RA-SO-1: 친구 초대를 수락해 들어가는 경로도 방 안 회원과의 차단(어느 쪽이든)을 확인하고, 응답은 방 코드 입장과 같다", async () => {
    const host = await fakeLogin(worker.url, idp, "raso1-host", ORIGIN);
    const guest = await fakeLogin(worker.url, idp, "raso1-inv", ORIGIN);
    const third = await fakeLogin(worker.url, idp, "raso1-third", ORIGIN);
    const other = await fakeLogin(worker.url, idp, "raso1-other", ORIGIN);
    for (const [s, n] of [[host, "방장"], [guest, "초대"], [third, "셋째"], [other, "다른"]] as const) await call(s, "/api/me/nickname", { nickname: n });
    const codeOf = async (s: string) => (await call(s, "/api/me/friends")).body.me.code as string;
    const [hostCode, guestCode, thirdCode, otherCode] = [await codeOf(host), await codeOf(guest), await codeOf(third), await codeOf(other)];
    for (const [s, peer, back] of [[guest, hostCode, guestCode], [other, hostCode, otherCode]] as const) {
      expect((await call(s, "/api/me/friends/request", { code: peer })).body).toEqual({ status: "sent" });
      expect((await call(host, "/api/me/friends/accept", { code: back })).body).toEqual({ status: "friends" });
    }
    // the invited friend blocks a third member who already sits in the host's room
    expect((await call(guest, "/api/me/friends/block", { code: thirdCode })).status).toBe(200);
    const room = await call(host, "/api/rooms", { name: "방장", maxPlayers: 4 });
    expect((await call(third, `/api/rooms/${room.body.code}/join`, { name: "셋째" })).status).toBe(201);
    expect((await call(host, `/api/rooms/${room.body.code}/invite`, { friends: [guestCode, otherCode] })).body.results).toEqual({ [guestCode]: "sent", [otherCode]: "sent" });
    const inv = (await call(guest, "/api/me/inbox")).body.invites;
    expect(inv).toHaveLength(1);
    const denied = await call(guest, "/api/me/invites/accept", { id: inv[0].id });
    const byCode = await call(guest, `/api/rooms/${room.body.code}/join`, { name: "초대" });
    expect([denied.status, denied.body.error?.code]).toEqual([409, "ROOM_UNAVAILABLE"]);
    expect(denied.body).toEqual(byCode.body); // the same generic answer as the code join (SOC-3)
    expect((await call(null, `/api/rooms/${room.body.code}`)).body.players).toEqual(["방장", "셋째"]);
    // the other direction: the member in the room blocks the invited friend
    const room2 = await call(host, "/api/rooms", { name: "방장", maxPlayers: 4 });
    expect((await call(third, `/api/rooms/${room2.body.code}/join`, { name: "셋째" })).status).toBe(201);
    expect((await call(third, "/api/me/friends/block", { code: otherCode })).status).toBe(200);
    expect((await call(host, `/api/rooms/${room2.body.code}/invite`, { friends: [otherCode] })).body.results).toEqual({ [otherCode]: "sent" });
    const inv2 = (await call(other, "/api/me/inbox")).body.invites;
    expect((await call(other, "/api/me/invites/accept", { id: inv2.at(-1).id })).body).toEqual(denied.body);
    // without a block the invite still seats the friend
    const room3 = await call(host, "/api/rooms", { name: "방장", maxPlayers: 4 });
    expect((await call(host, `/api/rooms/${room3.body.code}/invite`, { friends: [guestCode] })).body.results).toEqual({ [guestCode]: "sent" });
    const inv3 = (await call(guest, "/api/me/inbox")).body.invites;
    const ok = await call(guest, "/api/me/invites/accept", { id: inv3.find((i: { room: string }) => i.room === room3.body.code).id });
    expect(ok.status).toBe(201);
  }, 90_000);
});

