import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import WebSocket from "ws";
import { b64url } from "../worker/src/oidc";
import { authConfig } from "../worker/src/accounts-api";
import { Client, closeAllClients } from "./helpers/online-client";
import { ITEMS, priceOf } from "../src/economy/live/catalog";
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
  const r = await fetch(worker.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + session }, body: body === undefined ? undefined : JSON.stringify(body) });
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
    await expect.poll(async () => (await guest("/api/guest/economy", A)).body.snapshot.wallet.coins, { timeout: 8000 }).toBeGreaterThan(200);
    const afterFriend = (await guest("/api/guest/economy", A)).body.snapshot;
    expect(afterFriend.ledger.some((l: { kind: string }) => l.kind === "welcome")).toBe(true);
    expect(afterFriend.ledger.some((l: { kind: string }) => l.kind === "match")).toBe(true);

    // quick match between the same two guests (random)
    const [qa, qb] = await Promise.all([queue(null, "게스트에이", 91, A), queue(null, "게스트비", 92, B)]);
    expect(qa.t).toBe("matched");
    const ma = await open(qa.code, qa.token), mb = await open(qb.code, qb.token);
    await playOut([ma, mb]);
    await expect.poll(async () => (await guest("/api/guest/economy", B)).body.snapshot.ledger.filter((l: { kind: string }) => l.kind === "match").length, { timeout: 8000 }).toBe(2);

    // the guest shops before signing in
    const before = (await guest("/api/guest/economy", A)).body.snapshot;
    const cheap = ITEMS.filter((i) => !i.season && i.acquisition !== "achievement" && (priceOf(i, "coins") ?? Infinity) <= before.wallet.coins).sort((x, y) => priceOf(x, "coins")! - priceOf(y, "coins")!)[0];
    expect(cheap).toBeTruthy();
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
    expect(accountCoins).toBe(before.wallet.coins - priceOf(cheap, "coins")! + 200 /* the new member's welcome is not paid again: guest got it */ - 200);
    expect(moved.body.snapshot.inventory.map((x: { id: string }) => x.id)).toContain(cheap.id);
    // retry: nothing twice
    const again = await call(alice.session, "/api/me/guest-wallet/merge", { guestKey: A });
    expect(again.body).toMatchObject({ merged: true, duplicate: true });
    expect(again.body.snapshot.wallet.coins).toBe(accountCoins);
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
  }, 90_000);
});
