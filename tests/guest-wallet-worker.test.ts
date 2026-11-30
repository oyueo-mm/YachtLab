import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import WebSocket from "ws";
import { b64url } from "../worker/src/oidc";
import { authConfig } from "../worker/src/accounts-api";
import { Client, closeAllClients } from "./helpers/online-client";
import { ITEMS, priceOf } from "../src/economy/live/catalog";
import { ECONOMY } from "../src/economy/live/config";
import { available, type Action } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";

/**
 * GUEST-I (NEXT-1 Phase 2-C) end to end in the real Workers runtime with GUEST_WALLET="on" (production
 * keeps it off): two guests with device keys play a friend room and a quick match → server-verified
 * results reach their guest wallets → a guest buys an item → sign-in links the wallet once (retry is a
 * no-op, another account is refused, a second guest for the same account is refused without tying it).
 */
const ORIGIN = "http://127.0.0.1:5173";
const ADMIN = "a".repeat(40);
let idp: Server;
let issuer = "";
let worker: LocalWorker;
const codes = new Map<string, { sub: string; nonce: string }>();
let keys: CryptoKeyPair;
let jwk: JsonWebKey;

async function sign(claims: Record<string, unknown>) {
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ alg: "RS256", kid: "k1", typ: "JWT" }) + "." + enc(claims);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(head)));
  return head + "." + b64url(sig);
}

beforeAll(async () => {
  keys = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  jwk = (await crypto.subtle.exportKey("jwk", keys.publicKey)) as JsonWebKey;
  idp = createServer(async (req, res) => {
    if (req.url === "/jwks") return res.end(JSON.stringify({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] }));
    if (req.url === "/token") {
      let body = "";
      for await (const c of req) body += c;
      const code = new URLSearchParams(body).get("code")!;
      const who = codes.get(code)!;
      const now = Math.floor(Date.now() / 1000);
      return res.end(JSON.stringify({ id_token: await sign({ iss: issuer, aud: "test-client", sub: who.sub, iat: now, exp: now + 300, nonce: who.nonce }) }));
    }
    res.statusCode = 404;
    res.end();
  });
  // Port 0: the OS picks a free port atomically (no window where another server can take it).
  await new Promise<void>((resolve) => idp.listen(0, "127.0.0.1", resolve));
  issuer = `http://127.0.0.1:${(idp.address() as { port: number }).port}`;
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN,
    TURN_TIMEOUT_MS: "0",
    CREATE_PER_MINUTE: "500",
    JOIN_PER_MINUTE: "500",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    AUTH_SECRET: "s".repeat(40),
    APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: issuer,
    ECONOMY: "on",
    GUEST_WALLET: "on",
    OFFLINE_REWARDS: "on",
    ADMIN_TOKEN: ADMIN,
  });
}, 120_000);
afterAll(async () => {
  await worker?.stop();
  idp?.close();
});
afterEach(() => closeAllClients());

/** Full sign-in: start → (provider) → callback → one-time code → session. */
async function login(sub: string): Promise<{ session: string; userId: string }> {
  const cs = "client-state-" + sub.padEnd(30, "x");
  const csHash = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cs))));
  const start = await fetch(worker.url + "/auth/google/start?cs=" + csHash, { redirect: "manual" });
  const to = new URL(start.headers.get("location")!);
  const cookie = start.headers.get("set-cookie")!.split(";")[0];
  const code = "code-" + sub + "-" + Math.random().toString(36).slice(2);
  codes.set(code, { sub, nonce: to.searchParams.get("nonce")! });
  const back = await fetch(worker.url + `/auth/google/callback?state=${to.searchParams.get("state")}&code=${code}`, { redirect: "manual", headers: { cookie } });
  const hash = new URL(back.headers.get("location")!).hash;
  expect(hash.startsWith("#login=")).toBe(true);
  const ex = await (await fetch(worker.url + "/api/auth/exchange", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ code: decodeURIComponent(hash.slice(7)), clientState: cs }) })).json();
  return { session: ex.session, userId: ex.profile.userId };
}
const call = async (session: string, path: string, body?: unknown) => {
  // D-451: the admin API answers only its own origin (a server-side caller sends none)
  const origin: Record<string, string> = path.startsWith("/api/admin/") ? {} : { origin: ORIGIN };
  const r = await fetch(worker.url + path, { method: body === undefined ? "GET" : "POST", headers: { ...origin, "content-type": "application/json", authorization: "Bearer " + session }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
function queue(session: string | null, name: string, n: number, guestKey?: string) {
  return new Promise<Record<string, any>>((resolve, reject) => {
    const ws = new WebSocket(worker.url.replace("http", "ws") + "/ws/match", { origin: ORIGIN });
    const timer = setTimeout(() => reject(new Error("no match")), 10_000);
    ws.on("open", () => ws.send(JSON.stringify({ t: "queue", name, ticket: ("ticket" + n + Date.now()).padEnd(30, "t"), device: ("device" + n).padEnd(30, "d"), ...(session ? { session } : {}), ...(guestKey ? { guestKey } : {}) })));
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.t === "matched" || m.t === "error") {
        clearTimeout(timer);
        resolve(m);
      }
    });
  });
}
async function playOut(clients: Client[]) {
  for (let guard = 0; guard < 200; guard++) {
    await new Promise((r) => setTimeout(r, 30));
    const views = clients.map((c) => c.view!);
    if (views.some((v) => v?.status === "finished")) return;
    const current = clients.find((c) => c.view?.legal);
    if (!current) continue;
    if (current.view!.turn!.rolls === 0) await current.cmd({ type: "roll", keep: [] });
    else {
      const best = [...current.view!.legal!.scores].sort((x, y) => y.points - x.points)[0];
      await current.cmd({ type: "score", category: best.category });
    }
  }
}

const key = (c: string) => c.repeat(43);
function playSolo(seed: number) {
  let g = createGameFor(1, seed);
  const out: Action[] = [];
  while (!g.done) {
    g = transitionMulti(g, { type: "roll" });
    out.push({ type: "roll" });
    const a: Action = { type: "score", category: available(g.cards[g.player])[0] };
    g = transitionMulti(g, a);
    out.push(a);
  }
  return out;
}
const guest = async (path: string, guestKey: string, extra: Record<string, unknown> = {}) => {
  const r = await fetch(worker.url + path, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ guestKey, ...extra }) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
const open = async (code: string, token: string) => {
  const c = new Client(worker.url, code);
  await c.hello(token);
  return c;
};

describe("게스트 지갑 통합 시나리오 (wrangler dev, GUEST_WALLET=on)", () => {
  it("게스트 경기 적립 → 게스트 상점 → 로그인 연결(한 번만)", async () => {
    const A = key("A"), B = key("B");
    const features = await (await fetch(worker.url + "/api/features", { headers: { origin: ORIGIN } })).json();
    expect(features.guestWallet).toBe(true);
    const first = await guest("/api/guest/economy", A);
    expect(first, JSON.stringify(first)).toMatchObject({ status: 200 });
    expect((await guest("/api/guest/economy", A)).body.snapshot.wallet).toEqual({ coins: 0, gems: 0 });
    expect((await guest("/api/guest/economy", "short")).status).toBe(400);

    // friend room between two guests (invite code)
    const created = await fetch(worker.url + "/api/rooms", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ name: "게스트에이", guestKey: A }) }).then((r) => r.json());
    const joined = await fetch(worker.url + `/api/rooms/${created.code}/join`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ name: "게스트비", guestKey: B }) }).then((r) => r.json());
    const ca = await open(created.code, created.token), cb = await open(created.code, joined.token);
    expect((await ca.cmd({ type: "start" })).ok).toBe(true);
    await playOut([ca, cb]);
    await expect.poll(async () => (await guest("/api/guest/economy", A)).body.snapshot.wallet.coins, { timeout: 8000 }).toBeGreaterThan(0);
    const afterFriend = (await guest("/api/guest/economy", A)).body.snapshot;
    expect(afterFriend.ledger.some((l: { kind: string }) => l.kind === "welcome")).toBe(false); // GW-P3: the welcome is an account grant
    expect(afterFriend.ledger.some((l: { kind: string }) => l.kind === "match")).toBe(true);

    // quick match between the same two guests (random)
    const [qa, qb] = await Promise.all([queue(null, "게스트에이", 91, A), queue(null, "게스트비", 92, B)]);
    expect(qa.t).toBe("matched");
    const ma = await open(qa.code, qa.token), mb = await open(qb.code, qb.token);
    await playOut([ma, mb]);
    await expect.poll(async () => (await guest("/api/guest/economy", B)).body.snapshot.ledger.filter((l: { kind: string }) => l.kind === "match").length, { timeout: 8000 }).toBe(2);

    // GW-P3 has no guest welcome: top up with verified offline games into the same wallet (OFFLINE-I), then shop
    const tr = await guest("/api/play/tickets", A);
    expect(tr.status, JSON.stringify(tr.body)).toBe(200);
    const tickets = tr.body.tickets as { id: string; seed: number }[];
    expect(tickets.length).toBe(10); // A already has a wallet: no new-wallet budget used
    for (const t of tickets) expect((await guest("/api/play/submit", A, { ticketId: t.id, mode: "solo", players: 1, actions: playSolo(t.seed) })).status).toBe(200);
    for (let n = 0; n < 4 && (await guest("/api/guest/economy", A)).body.snapshot.wallet.coins < 165; n++) {
      // a new opponent each time (the same-opponent daily limit would stop the rewards)
      const [xa, xb] = await Promise.all([queue(null, "게스트에이", 93 + 2 * n, A), queue(null, "게스트상대", 94 + 2 * n, key("JKLM"[n]))]);
      const done = (await guest("/api/guest/economy", A)).body.snapshot.ledger.length;
      await playOut([await open(xa.code, xa.token), await open(xb.code, xb.token)]);
      await expect.poll(async () => (await guest("/api/guest/economy", A)).body.snapshot.ledger.length, { timeout: 8000, interval: 300 }).toBeGreaterThan(done);
    }
    // the guest shops before signing in
    const before = (await guest("/api/guest/economy", A)).body.snapshot;
    const cheap = ITEMS.filter((i) => !i.season && i.acquisition !== "achievement" && (priceOf(i, "coins") ?? Infinity) <= before.wallet.coins).sort((x, y) => priceOf(x, "coins")! - priceOf(y, "coins")!)[0];
    expect(cheap, "coins " + before.wallet.coins).toBeTruthy();
    const shop = await guest("/api/guest/shop/buy", A, { itemId: cheap.id, currency: "coins", requestId: "req-guest-0001" });
    expect(shop.status).toBe(200);
    expect(shop.body.snapshot.inventory.map((x: { id: string }) => x.id)).toContain(cheap.id);
    expect((await guest("/api/guest/shop/buy", A, { itemId: "__none__", currency: "coins", requestId: "req-guest-0003" })).status).toBe(400);

    // sign in and link the wallet
    const alice = await login("guest-wallet-alice");
    const moved = await call(alice.session, "/api/me/guest-wallet/merge", { guestKey: A });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ merged: true, duplicate: false });
    const accountCoins = moved.body.snapshot.wallet.coins;
    expect(accountCoins).toBe(before.wallet.coins - priceOf(cheap, "coins")!);
    // the account's own one-time welcome comes when its economy opens, once (GW-P3: the guest never had one)
    const opened = await call(alice.session, "/api/me/economy");
    expect(opened.body.snapshot.wallet.coins).toBe(accountCoins + ECONOMY.newUser.coins);
    expect(opened.body.snapshot.ledger.filter((l: { kind: string }) => l.kind === "welcome")).toHaveLength(1);
    const accountAfterWelcome = opened.body.snapshot.wallet.coins;
    expect(moved.body.snapshot.inventory.map((x: { id: string }) => x.id)).toContain(cheap.id);
    // retry: nothing twice
    const again = await call(alice.session, "/api/me/guest-wallet/merge", { guestKey: A });
    expect(again.body).toMatchObject({ merged: true, duplicate: true });
    expect(again.body.snapshot.wallet.coins).toBe(accountAfterWelcome);
    // the guest wallet is closed
    expect((await guest("/api/guest/economy", A)).body.snapshot.wallet).toEqual({ coins: 0, gems: 0 });
    expect((await guest("/api/guest/shop/slot", A, { kind: "emote", currency: "coins", requestId: "req-guest-0002" })).status).toBe(409);
    // another account cannot take it; the same account cannot take a second guest (and does not tie it)
    const bob = await login("guest-wallet-bob");
    expect((await call(bob.session, "/api/me/guest-wallet/merge", { guestKey: A })).status).toBe(409);
    expect((await call(alice.session, "/api/me/guest-wallet/merge", { guestKey: B })).body.error.code).toBe("GUEST_ALREADY_MERGED");
    const bobTakesB = await call(bob.session, "/api/me/guest-wallet/merge", { guestKey: B });
    expect(bobTakesB.body).toMatchObject({ merged: true });
    // ledgers verify on both accounts (admin endpoint)
    for (const who of [alice, bob]) expect((await call(ADMIN, `/api/admin/ledger/${who.userId}`)).body).toMatchObject({ ok: true });
    // M-2: deleting the account releases the linked guest object (another account can claim the device again)
    expect((await call(alice.session, "/api/me/delete", { confirm: "DELETE" })).status).toBe(200);
    expect((await call(bob.session, "/api/me/import", { records: [], guestKey: A })).status).toBe(200);
  }, 90_000);

  it("오프라인 경기: 티켓 발급 → 기록 재검증 → 같은 지갑 적립(게스트·회원), 재제출 거부", async () => {
    const play = (seed: number, players: number) => {
      let g = createGameFor(players, seed);
      const out: Action[] = [];
      while (!g.done) {
        g = transitionMulti(g, { type: "roll" });
        out.push({ type: "roll" });
        const a: Action = { type: "score", category: available(g.cards[g.player])[0] };
        g = transitionMulti(g, a);
        out.push(a);
      }
      return out;
    };
    const C = key("C");
    const issued = await guest("/api/play/tickets", C);
    expect(issued.status, JSON.stringify(issued.body)).toBe(200);
    expect(issued.body.tickets.length).toBe(3); // a wallet created by a ticket request starts small (re-verification N-1)
    const tk = issued.body.tickets[0];
    const sub = { ticketId: tk.id, mode: "ai", players: 2, actions: play(tk.seed, 2) };
    const ok = await guest("/api/play/submit", C, sub);
    expect(ok.status).toBe(200);
    expect(ok.body.reason).toBe("ok");
    expect((await guest("/api/play/submit", C, sub)).status).toBe(409);
    // the same move list on another ticket is a legal game with that ticket's dice (score is the server's): credited once
    expect((await guest("/api/play/submit", C, { ...sub, ticketId: issued.body.tickets[1].id })).status).toBe(200);
    expect((await guest("/api/play/submit", C, { ...sub, ticketId: issued.body.tickets[2].id, actions: sub.actions.slice(0, -2) })).status).toBe(400); // unfinished
    const kept = (await guest("/api/play/tickets", C)).body.tickets as { id: string; seed: number }[];
    expect(kept.length).toBe(10); // an existing wallet tops up as usual
    // PR #170 L-E: a game on a ticket fetched before the link is credited to the linked account, once
    const frank = await login("offline-frank");
    expect((await call(frank.session, "/api/me/guest-wallet/merge", { guestKey: C })).body).toMatchObject({ merged: true });
    const late = { ticketId: kept[9].id, mode: "solo", players: 1, actions: play(kept[9].seed, 1) };
    const lateOk = await guest("/api/play/submit", C, late);
    expect(lateOk.status, JSON.stringify(lateOk.body)).toBe(200);
    expect((await guest("/api/play/submit", C, late)).status).toBe(409);
    expect((await call(frank.session, "/api/me/economy")).body.snapshot.ledger.some((l: { id: string }) => l.id === "o:" + kept[9].id)).toBe(true);
    expect((await call(ADMIN, `/api/admin/ledger/${frank.userId}`)).body).toMatchObject({ ok: true });
    expect((await call(frank.session, "/api/me/economy")).body.snapshot.ledger.some((l: { kind: string }) => l.kind === "guest-merge")).toBe(true);
    // a member: same path with the session
    const carol = await login("offline-carol");
    const mt = await call(carol.session, "/api/play/tickets", {});
    expect(mt.status).toBe(200);
    const m0 = mt.body.tickets[0];
    const done = await call(carol.session, "/api/play/submit", { ticketId: m0.id, mode: "solo", players: 1, actions: play(m0.seed, 1) });
    expect(done.status).toBe(200);
    const econ = await call(carol.session, "/api/me/economy");
    expect(econ.body.snapshot.ledger.some((l: { id: string }) => l.id === "o:" + m0.id)).toBe(true);
    expect((await call(ADMIN, `/api/admin/ledger/${carol.userId}`)).body).toMatchObject({ ok: true });
    // BUG-SEED (D-310): an abandoned game's ticket is voided — never paid, its slot refilled with a new seed
    const m1 = mt.body.tickets[1];
    const rel = await call(carol.session, "/api/play/release", { ticketIds: [m1.id, "bogus"] });
    expect(rel.status, JSON.stringify(rel.body)).toBe(200);
    expect(rel.body.released).toBe(1);
    expect((await call(carol.session, "/api/play/submit", { ticketId: m1.id, mode: "solo", players: 1, actions: play(m1.seed, 1) })).status).toBe(409);
    const refill = (await call(carol.session, "/api/play/tickets", {})).body.tickets as { id: string }[];
    expect(refill.some((t) => t.id === m1.id)).toBe(false);
    const G = key("G");
    const none = await guest("/api/play/release", G, { ticketIds: [m1.id] }); // no wallet: nothing is created
    expect(none.status).toBe(200);
    expect(none.body.released).toBe(0);
  }, 60_000);
  it("검증 후속: 빈 지갑은 저장·연결 없이 거절, 같은 게스트 키 두 좌석은 한 번만 적립", async () => {
    const E = key("E"), F = key("F");
    // M-3: shop / reroll on a key that never earned: refused, nothing created
    const reroll = await guest("/api/guest/quests/reroll", E, { slot: 0, requestId: "req-guest-e001" });
    expect(reroll.status, JSON.stringify(reroll.body)).toBeGreaterThanOrEqual(400);
    expect(reroll.body.error.code).toBe("EMPTY");
    expect((await guest("/api/guest/shop/buy", E, { itemId: "__none__", currency: "coins", requestId: "req-guest-e002" })).body.error.code).toBe("EMPTY");
    // L-1: an empty merge does not tie the device to the account
    const dan = await login("guest-wallet-dan"), eve = await login("guest-wallet-eve");
    expect((await call(dan.session, "/api/me/guest-wallet/merge", { guestKey: E })).body).toMatchObject({ merged: false, reason: "EMPTY" });
    expect((await call(eve.session, "/api/me/import", { records: [], guestKey: E })).status).toBe(200);
    // L-2: one device key in two seats of one room earns for one seat only
    const created = await fetch(worker.url + "/api/rooms", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ name: "게스트에프", guestKey: F }) }).then((r) => r.json());
    const joined = await fetch(worker.url + `/api/rooms/${created.code}/join`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ name: "게스트에프둘", guestKey: F }) }).then((r) => r.json());
    const c1 = await open(created.code, created.token), c2 = await open(created.code, joined.token);
    expect((await c1.cmd({ type: "start" })).ok).toBe(true);
    await playOut([c1, c2]);
    await expect.poll(async () => (await guest("/api/guest/economy", F)).body.snapshot.ledger.filter((l: { kind: string }) => l.kind === "match").length, { timeout: 8000 }).toBe(1);
    await new Promise((r) => setTimeout(r, 1500));
    expect((await guest("/api/guest/economy", F)).body.snapshot.ledger.filter((l: { kind: string }) => l.kind === "match").length).toBe(1);
    // N-2: a wallet with nothing to move (tickets only) is not a link — the account keeps its one link for a real wallet
    const P = key("P");
    const pt = await guest("/api/play/tickets", P);
    expect(pt.status, JSON.stringify(pt.body)).toBe(200);
    expect((await call(dan.session, "/api/me/guest-wallet/merge", { guestKey: P })).body).toMatchObject({ merged: false, reason: "EMPTY" });
    expect((await call(dan.session, "/api/me/guest-wallet/merge", { guestKey: F })).body).toMatchObject({ merged: true, duplicate: false });
    // N-1: new wallets from ticket requests have a small per-client budget (C and P used it this minute)
    const fresh = await Promise.all(["Q", "R", "S"].map((c) => guest("/api/play/tickets", key(c))));
    expect(fresh.filter((r) => r.status === 429).length).toBeGreaterThan(0);
  }, 60_000);

});
