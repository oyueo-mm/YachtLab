import { afterAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { Client, closeAllClients } from "./helpers/online-client";
import type { ServerMessage } from "../src/online/wire";

/**
 * INT-1 rollback check of SOCIAL / ROOM state (release plan §5), which tests/rollback-worker.test.ts does not
 * cover. wrangler.toml defaults (SOCIAL_V2 and every new flag off). The integrated Worker writes friends, a
 * block, room invites, a friend room in the lobby with a member who chose to watch (SOC-1 C3.1 `members` /
 * `watch` record fields) and a friend room mid-match with a watching member; then the PREVIOUS Worker
 * (d775ecb) runs on the same persisted storage, then the integrated Worker again (roll forward).
 * Nothing touches a deployed Worker. What the previous Worker does with state it does not know is
 * asserted as observed (fallback / error / lost) and printed as `ROLLBACK-SOCIAL` lines.
 *
 *   git worktree add ../yl-base d775ecb && (cd ../yl-base && npm ci)
 *   YL_ROLLBACK_BASE=../yl-base npx vitest run tests/rollback-social-worker.test.ts
 */
const BASE = process.env.YL_ROLLBACK_BASE;
const ORIGIN = "http://127.0.0.1:5173";
const ADMIN = "t".repeat(40);
const VARS = { ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on", ADMIN_TOKEN: ADMIN };

let idp: FakeIdp | undefined;
let running: LocalWorker | undefined;
afterAll(async () => {
  closeAllClients();
  await running?.stop();
  idp?.close();
});

const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  console.log("ROLLBACK-SOCIAL " + s);
};

describe.skipIf(!BASE)("통합 Worker → 이전 Worker 롤백 → 통합 Worker 재배포 시 친구·차단·초대·방 상태", () => {
  it("대기실 관전 선택 방과 경기 중 방(관전 회원 포함)이 롤백·롤포워드 뒤 어떻게 되는지 기록한다", async () => {
    idp = await startFakeIdp();
    running = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer });
    const persistDir = running.persistDir;
    let ip = 0;
    const login = async (sub: string) => {
      const headers = { "cf-connecting-ip": "10.3.0." + (++ip % 250) };
      idp!.next(sub);
      const cs = "client-state-" + sub.padEnd(30, "x");
      const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cs))).toString("base64url");
      const start = await fetch(running!.url + "/auth/google/start?cs=" + hash, { redirect: "manual", headers });
      const cookie = start.headers.get("set-cookie")!.split(";")[0];
      const auth = await fetch(start.headers.get("location")!, { redirect: "manual" });
      const back = await fetch(auth.headers.get("location")!, { redirect: "manual", headers: { cookie, ...headers } });
      const code = decodeURIComponent(new URL(back.headers.get("location")!).hash.slice("#login=".length));
      const ex = await (await fetch(running!.url + "/api/auth/exchange", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...headers }, body: JSON.stringify({ code, clientState: cs }) })).json();
      return { session: ex.session as string, userId: ex.profile.userId as string };
    };
    const call = async (session: string | null, path: string, body?: unknown) => {
      const r = await fetch(running!.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
    };
    const ledger = async (userId: string) => (await (await fetch(running!.url + "/api/admin/ledger/" + userId, { headers: { authorization: "Bearer " + ADMIN } })).json()) as Record<string, any>;
    const records = async (s: string) => ((await call(s, "/api/me/records")).body.records ?? []).map((r: { recordId: string }) => r.recordId) as string[];
    const friendView = async (s: string) => {
      const f = (await call(s, "/api/me/friends")).body;
      return { friends: f.friends.map((x: { code: string; nickname: string }) => [x.code, x.nickname]), blocked: f.blocked.map((x: { code: string }) => x.code), incoming: f.incoming.length, outgoing: f.outgoing.length };
    };
    /** Open a socket and say hello; returns the client and its first welcome / error. */
    const connect = async (code: string, token: string) => {
      const c = new Client(running!.url, code);
      const first = (await c.hello(token)) as ServerMessage & Record<string, any>;
      return { c, first };
    };
    /** Play turns among `players` (roll once, score the best) until `stop` says so. */
    const play = async (players: Client[], stop: () => boolean) => {
      for (let guard = 0; guard < 400 && !stop(); guard++) {
        await new Promise((r) => setTimeout(r, 25));
        const cur = players.find((c) => c.view?.legal && c.view.status === "playing");
        if (!cur) continue;
        if (cur.view!.turn!.rolls === 0) await cur.cmd({ type: "roll", keep: [] });
        else await cur.cmd({ type: "score", category: [...cur.view!.legal!.scores].sort((x, y) => y.points - x.points)[0].category });
      }
    };
    const scored = (c: Client) => (c.view?.players ?? []).reduce((n, p) => n + Object.values(p.card ?? {}).filter((v) => v !== null && v !== undefined).length, 0);

    /* ======================= integrated Worker: friends, block, invites, two rooms ======================= */
    const a = await login("rs-a"), b = await login("rs-b"), c = await login("rs-c"), d = await login("rs-d"), e = await login("rs-e");
    for (const [u, n] of [[a, "소에이"], [b, "소비"], [c, "소씨"], [d, "소디"], [e, "소이"]] as const) {
      await call(u.session, "/api/me/nickname", { nickname: n });
      await call(u.session, "/api/me/economy");
    }
    const codeOf = async (s: string) => (await call(s, "/api/me/friends")).body.me.code as string;
    const [ca, cb, cc, , ce] = [await codeOf(a.session), await codeOf(b.session), await codeOf(c.session), await codeOf(d.session), await codeOf(e.session)];
    await call(a.session, "/api/me/friends/request", { code: cb });
    expect((await call(b.session, "/api/me/friends/accept", { code: ca })).body).toEqual({ status: "friends" });
    expect((await call(a.session, "/api/me/friends/block", { code: cc })).status).toBe(200);

    // Room L (friend, 5 seats, lobby): A creates, invites B (B accepts the invite), D joins by code.
    const L = await call(a.session, "/api/rooms", { name: "소에이", maxPlayers: 5 });
    expect(L.status).toBe(201);
    expect((await call(a.session, `/api/rooms/${L.body.code}/invite`, { friends: [cb] })).body.results).toEqual({ [cb]: "sent" });
    const invL = (await call(b.session, "/api/me/inbox")).body.invites as { id: string; room: string }[];
    expect(invL.map((i) => i.room)).toEqual([L.body.code]);
    const bL = await call(b.session, "/api/me/invites/accept", { id: invL[0].id });
    expect(bL.status).toBe(201);
    const dL = await call(d.session, `/api/rooms/${L.body.code}/join`, { name: "소디" });
    expect(dL.status).toBe(201);
    // SEC-1 2차 SOC-3: C (blocked by A) cannot join A's room on the integrated Worker.
    const cBlocked = await call(c.session, `/api/rooms/${L.body.code}/join`, { name: "소씨" });
    expect(cBlocked.status).toBe(409);
    expect(cBlocked.body.error.code).toBe("ROOM_UNAVAILABLE");
    {
      const [la, lb, ld] = [await connect(L.body.code, L.body.token), await connect(L.body.code, bL.body.token), await connect(L.body.code, dL.body.token)];
      expect([la.first.t, lb.first.t, ld.first.t]).toEqual(["welcome", "welcome", "welcome"]);
      lb.c.ws.send(JSON.stringify({ t: "intent", value: "watch" }));
      await lb.c.next((m) => m.t === "lobby" && (m as any).lobby.intent?.[bL.body.playerId] === "watch");
      ld.c.ws.send(JSON.stringify({ t: "intent", value: "ready" }));
      const lobby = (await ld.c.next((m) => m.t === "lobby" && (m as any).lobby.intent?.[dL.body.playerId] === "ready")) as any;
      expect(lobby.lobby.watchers).toEqual({ [bL.body.playerId]: "소비" });
      [la, lb, ld].forEach((x) => x.c.ws.close());
    }

    // Room P (friend, 2 seats): A invites B; the invite stays pending for the previous Worker.
    const P = await call(a.session, "/api/rooms", { name: "소에이", maxPlayers: 2 });
    expect((await call(a.session, `/api/rooms/${P.body.code}/invite`, { friends: [cb] })).body.results).toEqual({ [cb]: "sent" });

    // Room M (friend, 3 seats, mid-match): guest G creates, member D joins and plays, member A watches.
    const M = await call(null, "/api/rooms", { name: "게스트", maxPlayers: 3 });
    const dM = await call(d.session, `/api/rooms/${M.body.code}/join`, { name: "소디" });
    const aM = await call(a.session, `/api/rooms/${M.body.code}/join`, { name: "소에이" });
    expect([M.status, dM.status, aM.status]).toEqual([201, 201, 201]);
    let g = await connect(M.body.code, M.body.token), md = await connect(M.body.code, dM.body.token), ma = await connect(M.body.code, aM.body.token);
    ma.c.ws.send(JSON.stringify({ t: "intent", value: "watch" }));
    await ma.c.next((m) => m.t === "lobby" && (m as any).lobby.intent?.[aM.body.playerId] === "watch");
    md.c.ws.send(JSON.stringify({ t: "intent", value: "ready" }));
    await md.c.next((m) => m.t === "lobby" && (m as any).lobby.intent?.[dM.body.playerId] === "ready");
    await expect.poll(async () => (await g.c.cmd({ type: "start" })).ok, { timeout: 5000 }).toBe(true);
    await expect.poll(() => g.c.view?.status).toBe("playing");
    expect(g.c.view!.players.map((p) => p.playerId).sort()).toEqual([M.body.playerId, dM.body.playerId].sort()); // A is not in the roster
    await play([g.c, md.c], () => scored(g.c) >= 3);
    await new Promise((r) => setTimeout(r, 100));
    const turnsBefore = scored(g.c);
    expect(turnsBefore).toBeGreaterThanOrEqual(3);
    expect(ma.c.view?.legal ?? null).toBeNull();
    [g, md, ma].forEach((x) => x.c.ws.close());

    const before = {
      friendsA: await friendView(a.session),
      friendsB: await friendView(b.session),
      friendsC: await friendView(c.session),
      recA: await records(a.session),
      recD: await records(d.session),
      ledgerA: await ledger(a.userId),
      ledgerD: await ledger(d.userId),
      walletD: (await call(d.session, "/api/me/economy")).body.snapshot.wallet,
      inboxB: ((await call(b.session, "/api/me/inbox")).body.invites as { room: string }[]).map((i) => i.room),
    };
    expect(before.friendsA).toMatchObject({ friends: [[cb, "소비"]], blocked: [cc] });
    expect(before.inboxB).toEqual([P.body.code]);
    expect(before.ledgerA.ok && before.ledgerD.ok).toBe(true);
    await running.stop();

    /* ======================= previous Worker (rollback) on the same storage ======================= */
    let cL = { playerId: "", token: "" };
    let eJoinStatus = 0;
    const old = (await import(join(BASE!, "tests/helpers/wrangler.ts"))) as { startLocalWorker: typeof startLocalWorker };
    running = await old.startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer }, { persistDir });

    // friends / blocks / pending invites read the same
    expect(await friendView(a.session)).toEqual(before.friendsA);
    expect(await friendView(b.session)).toEqual(before.friendsB);
    expect(await friendView(c.session)).toEqual(before.friendsC);
    const invOld = (await call(b.session, "/api/me/inbox")).body.invites as { id: string; room: string }[];
    expect(invOld.map((i) => i.room)).toEqual(before.inboxB);
    note(`old: friends/blocked/inbox of A,B,C identical to integrated Worker; pending invite to P readable`);

    // Room L (lobby, with a watch choice) loads and every member reconnects
    const peekL = await call(null, `/api/rooms/${L.body.code}`);
    expect(peekL.status).toBe(200);
    expect(peekL.body).toMatchObject({ status: "lobby", seats: 5, players: ["소에이", "소비", "소디"] });
    {
      const [la, lb, ld] = [await connect(L.body.code, L.body.token), await connect(L.body.code, bL.body.token), await connect(L.body.code, dL.body.token)];
      expect([la.first.t, lb.first.t, ld.first.t]).toEqual(["welcome", "welcome", "welcome"]);
      // The previous Worker does not know `watch`: B is a plain seat that is not ready; no intent / watchers.
      expect(lb.first.lobby.intent).toBeUndefined();
      expect(lb.first.lobby.watchers).toBeUndefined();
      expect(lb.first.lobby.ready).toEqual({ [L.body.playerId]: false, [bL.body.playerId]: false, [dL.body.playerId]: true });
      note(`old: lobby room L loads (GET 200, 3 welcomes); B's "watch" choice is invisible — B shows as a seated player with ready=false (no intent/watchers in lobby)`);
      // The page's intent message is unknown to the previous Worker: an error frame, socket stays open.
      lb.c.ws.send(JSON.stringify({ t: "intent", value: "watch" }));
      const err = (await lb.c.next((m) => m.t === "error")) as any;
      expect(err.code).toBe("INVALID_COMMAND");
      expect(lb.c.closed).toBeNull();
      note(`old: {t:"intent"} → error frame ${err.code} ("${err.message}"), socket stays open`);
      // C, blocked by A, joins A's room on the previous Worker (it has no SOC-3 block check on join).
      const cOld = await call(c.session, `/api/rooms/${L.body.code}/join`, { name: "소씨" });
      note(`old: C (blocked by A) joins A's room L → HTTP ${cOld.status}${cOld.body.error ? " " + cOld.body.error.code : ""}`);
      expect(cOld.status).toBe(201);
      cL = cOld.body as typeof cL;
      // Host start: the watcher counts as a not-ready player (C as well) on the previous Worker.
      await new Promise((r) => setTimeout(r, 50));
      const st = (await la.c.cmd({ type: "start" })) as { ok: boolean; error?: { code: string; message: string } };
      expect(st.ok).toBe(false);
      note(`old: host start in L → ack ok=false ${st.error?.code} ("${st.error?.message}") — the watcher is counted as a seated, not-ready player`);
      expect(st.error?.code).toBe("NOT_READY");
      expect(st.error?.message).toContain("소비");
      [la, lb, ld].forEach((x) => x.c.ws.close());
    }

    // Room M (mid-match, with a watching member)
    const peekM = await call(null, `/api/rooms/${M.body.code}`);
    expect(peekM.status).toBe(200);
    expect(peekM.body).toMatchObject({ status: "playing", players: ["게스트", "소디"] });
    g = await connect(M.body.code, M.body.token);
    md = await connect(M.body.code, dM.body.token);
    expect([g.first.t, md.first.t]).toEqual(["welcome", "welcome"]);
    expect(scored(g.c)).toBe(turnsBefore);
    ma = await connect(M.body.code, aM.body.token);
    const maClose = ma.first.t === "error" ? await ma.c.waitForClose() : null;
    note(`old: watching member A reconnects to mid-match M → first frame ${ma.first.t}${ma.first.code ? " " + ma.first.code : ""}, socket close ${maClose}`);
    expect(ma.first.t).toBe("error");
    expect(ma.first.code).toBe("BAD_TOKEN");
    expect(maClose).toBe(4001);
    await play([g.c, md.c], () => g.c.view?.status === "finished");
    expect(g.c.view?.status).toBe("finished");
    await expect.poll(async () => (await records(d.session)).length, { timeout: 10_000 }).toBe(before.recD.length + 1);
    const recDOld = await records(d.session);
    expect(await records(a.session)).toEqual(before.recA); // the watcher gets no record
    const ledgerDOld = await ledger(d.userId);
    expect(ledgerDOld.ok).toBe(true);
    expect((await ledger(a.userId)).ok).toBe(true);
    const walletDOld = (await call(d.session, "/api/me/economy")).body.snapshot.wallet;
    note(`old: M continues from turn ${turnsBefore} to the end; D record +1 (${recDOld.length}), A (watcher) none; ledger D ok rows ${before.ledgerD.rows}→${ledgerDOld.rows}`);
    [g, md].forEach((x) => x.c.ws.close());

    // The pending invite is accepted on the previous Worker.
    const bP = await call(b.session, "/api/me/invites/accept", { id: invOld[0].id });
    expect(bP.status).toBe(201);
    note(`old: B accepts the pending invite to P → HTTP ${bP.status}`);
    await running.stop();

    /* ======================= integrated Worker again (roll forward) ======================= */
    running = await startLocalWorker({ ...VARS, TEST_OIDC_ISSUER: idp.issuer }, { persistDir });
    expect(await friendView(a.session)).toEqual(before.friendsA);
    expect(await friendView(b.session)).toEqual(before.friendsB);
    expect((await call(b.session, "/api/me/inbox")).body.invites).toEqual([]);
    expect((await call(null, `/api/rooms/${P.body.code}`)).body).toMatchObject({ status: "lobby", players: ["소에이", "소비"] });

    // Room M: finished, records not doubled, the watcher is admitted again as a watcher
    expect((await call(null, `/api/rooms/${M.body.code}`)).body.status).toBe("finished");
    g = await connect(M.body.code, M.body.token);
    ma = await connect(M.body.code, aM.body.token);
    expect(g.first.t).toBe("welcome");
    note(`new again: watcher A reconnects to finished M → ${ma.first.t}${ma.first.role ? " role=" + ma.first.role : ""}${ma.first.t === "error" ? " " + ma.first.code : ""}`);
    expect(ma.first.t).toBe("welcome");
    expect(ma.first.role).toBe("watcher");
    await new Promise((r) => setTimeout(r, 300)); // any outbox retry would run here
    expect(await records(d.session)).toEqual(recDOld);
    expect(await records(a.session)).toEqual(before.recA);
    const ledgerDNew = await ledger(d.userId);
    expect(ledgerDNew.ok).toBe(true);
    expect(ledgerDNew.rows).toBe(ledgerDOld.rows);
    expect((await call(d.session, "/api/me/economy")).body.snapshot.wallet).toEqual(walletDOld);
    expect((await ledger(a.userId)).rows).toBe(before.ledgerA.rows);
    [g, ma].forEach((x) => x.c.ws.close());

    // Room L: the watch choice survived the previous Worker; C (joined there) is seated and not in the stored C3.1 members map
    {
      const [la, lb, ld, lc] = [await connect(L.body.code, L.body.token), await connect(L.body.code, bL.body.token), await connect(L.body.code, dL.body.token), await connect(L.body.code, cL.token)];
      expect([la.first.t, lb.first.t, ld.first.t, lc.first.t]).toEqual(["welcome", "welcome", "welcome", "welcome"]);
      expect(la.first.lobby.intent[bL.body.playerId]).toBe("watch");
      expect(la.first.lobby.watchers).toEqual({ [bL.body.playerId]: "소비" });
      note(`new again: L lobby intent=${JSON.stringify(la.first.lobby.intent)} (B's watch kept; C joined on old Worker)`);
      // Block check (SOC-3) after the rollback: it reads the C3.1 members map, which the previous Worker did
      // not update when C joined. E, blocked by C, tries to join.
      expect((await call(c.session, "/api/me/friends/block", { code: ce })).status).toBe(200);
      const eJoin = await call(e.session, `/api/rooms/${L.body.code}/join`, { name: "소이" });
      note(`new again: E (blocked by C, C seated in L since the rollback) joins L → HTTP ${eJoin.status}${eJoin.body.error ? " " + eJoin.body.error.code : ""}`);
      eJoinStatus = eJoin.status;
      // The room still starts: B watches, A + D + C play (C must be ready).
      lc.c.ws.send(JSON.stringify({ t: "intent", value: "ready" }));
      await lc.c.next((m) => m.t === "lobby" && (m as any).lobby.intent?.[cL.playerId] === "ready");
      let started = (await la.c.cmd({ type: "start" })) as { ok: boolean; error?: { code: string; message: string } };
      if (!started.ok && started.error?.code === "NOT_READY" && eJoin.status === 201) {
        // E took a seat: get E ready too, so the start is about the rollback, not about E
        const le = await connect(L.body.code, (eJoin.body as any).token);
        le.c.ws.send(JSON.stringify({ t: "intent", value: "ready" }));
        await le.c.next((m) => m.t === "lobby" && (m as any).lobby.intent?.[(eJoin.body as any).playerId] === "ready");
        await new Promise((r) => setTimeout(r, 350));
        started = (await la.c.cmd({ type: "start" })) as typeof started;
      }
      note(`new again: host start in L → ok=${started.ok}${started.error ? " " + started.error.code + " " + started.error.message : ""}`);
      expect(started.ok).toBe(true);
      await expect.poll(() => la.c.view?.status).toBe("playing");
      const roster = la.c.view!.players.map((p) => p.playerId);
      expect(roster).not.toContain(bL.body.playerId);
      expect(roster).toContain(cL.playerId);
      await expect.poll(() => lb.c.view?.status).toBe("playing");
      expect(lb.c.view?.legal ?? null).toBeNull();
      note(`new again: L starts; roster=${roster.length} players (B not in it); B gets the playing view as a watcher (no legal moves), socket open=${lb.c.closed === null}`);
      [la, lb, ld, lc].forEach((x) => x.c.ws.close());
    }
    // Control: the same block (C blocks E) IS enforced when C is a C3.1 member (a room C makes on this Worker).
    const Q = await call(c.session, "/api/rooms", { name: "소씨", maxPlayers: 3 });
    const eQ = await call(e.session, `/api/rooms/${Q.body.code}/join`, { name: "소이" });
    note(`new again: control — E joins a room C created on the integrated Worker → HTTP ${eQ.status}${eQ.body.error ? " " + eQ.body.error.code : ""}`);
    expect(eQ.status).toBe(409);
    expect(eQ.body.error.code).toBe("ROOM_UNAVAILABLE");
    console.log("ROLLBACK-SOCIAL SUMMARY\n" + notes.join("\n"));
    // Fixed in INT-1 (room.ts memberMap): a player seated by the previous Worker counts as a member while their
    // seat token is live, so the join block check sees C after roll-forward.
    expect(eJoinStatus).toBe(409);
  }, 300_000);
});
