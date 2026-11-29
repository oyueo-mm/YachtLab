import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { categories, createGame, total, type Action, type Game } from "../src/engine";
import { appendFrame, newReplay, type Replay } from "../src/replay";
import { kiboFromReplay } from "../src/records-sync/kibo-client";

/** REC-SYNC in the real Workers runtime (wrangler dev --local, fake sign-in): UserStore.syncDevice, kibo, GuestLink claim rule. */
const ORIGIN = "http://127.0.0.1:5173";
let idp: FakeIdp;
let worker: LocalWorker;
beforeAll(async () => {
  idp = await startFakeIdp();
  worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", GUEST_WALLET: "on" });
}, 120_000);
afterAll(async () => {
  await worker?.stop();
  idp?.close();
});
const call = async (session: string, path: string, body?: unknown) => {
  const r = await fetch(worker.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + session }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
function playAi(seed: number): Replay {
  let state: Game = createGame(seed, true);
  let replay = newReplay(state, [{ type: "human", name: "나" }, { type: "ai", name: "Greedy", algorithm: "Greedy" }], "요트 대국", 2);
  let step = 0;
  while (!state.done) {
    const open = categories.filter((c) => state.cards[state.player][c] === undefined);
    const a: Action = state.rolls === 0 || (state.rolls < 3 && step % 2 === 0) ? { type: "roll" } : { type: "score", category: open[step % open.length] };
    step++;
    replay = appendFrame(replay, a);
    state = replay.finalState;
  }
  return replay;
}
const record = (replay: Replay) => {
  const now = Date.now();
  return { recordId: replay.metadata.id, mode: "ai", rules: "yacht12@1", source: "device", verification: "client-reported", startedAt: now - 60_000, endedAt: now, name: "나", score: total(replay.finalState.cards[0]), card: replay.finalState.cards[0], outcome: "draw", endReason: "completed", opponent: { name: "AI · 보통", kind: "ai", score: total(replay.finalState.cards[1]) }, aiLevel: "보통" };
};

describe("REC-SYNC 통합 (wrangler dev)", () => {
  it("기록+기보 한 요청 저장·조회·멱등, 게스트 기록은 첫 연결 계정만", async () => {
    const a = await fakeLogin(worker.url, idp, "recsync-a", ORIGIN);
    const b = await fakeLogin(worker.url, idp, "recsync-b", ORIGIN);
    const own = playAi(11), g = playAi(12), g2 = playAi(13);
    const guestKey = "R".repeat(43);
    const first = await call(a, "/api/me/sync", { records: [record(own)], guestRecords: [record(g)], guestKey, kibo: [{ recordId: own.metadata.id, kind: "ai", kibo: kiboFromReplay(own) }, { recordId: g.metadata.id, kind: "ai", kibo: kiboFromReplay(g) }] });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ records: { added: 1, skipped: 0 }, guestRecords: { added: 1, skipped: 0 }, guest: "ok", kibo: { stored: [own.metadata.id, g.metadata.id], rejected: [] } });
    const again = await call(a, "/api/me/sync", { records: [record(own)] });
    expect(again.body.records).toEqual({ added: 0, skipped: 1 });
    const list = await call(a, "/api/me/records");
    expect(list.body.records.map((r: { verification: string }) => r.verification)).toEqual(["client-reported", "client-reported"]);
    expect((await call(a, "/api/me/kibo/" + own.metadata.id)).body.kibo).toEqual(kiboFromReplay(own));
    expect((await call(a, "/api/me/local")).body).toEqual({ records: [] });
    // B on the same device: the guest link is A's
    const fromB = await call(b, "/api/me/sync", { guestRecords: [record(g2)], guestKey });
    expect(fromB.body).toMatchObject({ guest: "taken" });
    expect((await call(b, "/api/me/records")).body.records).toEqual([]);
    expect((await call(b, "/api/me/kibo/" + own.metadata.id)).status).toBe(404);
    // A's public profile counts no device record
    const me = await call(a, "/api/me");
    expect((await call(a, "/api/profiles/" + me.body.profile.userId)).body.online.games).toBe(0);
  });
});
