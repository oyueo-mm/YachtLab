/**
 * Live check of the guest wallet and verified offline rewards on a deployed Worker (NEXT-1 GUEST-I, D-231).
 * Uses 1 room and two fresh random guest keys (their wallets expire with the 180-day guest retention):
 *   1) features: guestWallet and offlineRewards on
 *   2) a new guest wallet starts empty and has no welcome grant (GW-P3: welcome is an account grant)
 *   3) a full friend-room game between the two guests pays both wallets (server-verified match result)
 *   4) offline: tickets issued; a replayed finished game is paid once, the same ticket again is refused,
 *      an unfinished game is refused; the 11th finished game of the day pays nothing (10 a day)
 *   5) guest shop: the cheapest affordable coin item can be bought (skipped and said so if none is affordable)
 * The account link needs a real Google sign-in and is NOT checked here.
 * Usage: npx tsx scripts/guest-wallet-live-check.ts https://<worker host> https://<allowed origin>
 */
import { Client, api, closeAllClients } from "../tests/helpers/online-client";
import { ITEMS, priceOf } from "../src/economy/live/catalog";
import { available, type Action } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";

const [base, origin] = process.argv.slice(2);
if (!base || !origin) throw new Error("usage: guest-wallet-live-check.ts <server> <origin>");
const ok = (cond: unknown, label: string) => {
  if (!cond) throw new Error("FAIL: " + label);
  console.log("ok  " + label);
};
const randomKey = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"); // 43 chars
const post = async (path: string, body: Record<string, unknown>) => {
  const r = await fetch(base + path, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
const wallet = async (guestKey: string) => (await post("/api/guest/economy", { guestKey })).body.snapshot as { wallet: { coins: number; gems: number }; ledger: { kind: string }[]; inventory: { id: string }[] };
async function poll<T>(fn: () => Promise<T>, done: (v: T) => boolean, ms = 15_000): Promise<T> {
  let v = await fn();
  for (const end = Date.now() + ms; !done(v) && Date.now() < end; v = await fn()) await new Promise((r) => setTimeout(r, 500));
  return v;
}
async function playOut(clients: Client[]) {
  for (let guard = 0; guard < 400; guard++) {
    await new Promise((r) => setTimeout(r, 40));
    if (clients.some((c) => c.view?.status === "finished")) return true;
    const current = clients.find((c) => c.view?.legal);
    if (!current) continue;
    if (current.view!.turn!.rolls === 0) await current.cmd({ type: "roll", keep: [] });
    else await current.cmd({ type: "score", category: [...current.view!.legal!.scores].sort((x, y) => y.points - x.points)[0].category });
    await current.settled();
  }
  return false;
}
function playSolo(seed: number): Action[] {
  let g = createGameFor(1, seed);
  const out: Action[] = [];
  while (!g.done) {
    for (const a of [{ type: "roll" }, { type: "score", category: available(g.cards[g.player])[0] }] as Action[]) {
      g = transitionMulti(g, a);
      out.push(a);
    }
  }
  return out;
}

const started = Date.now();
try {
  // 1. features
  const f = await (await fetch(base + "/api/features", { headers: { origin } })).json();
  ok(f.guestWallet === true && f.offlineRewards === true, `기능 플래그 guestWallet=${f.guestWallet} offlineRewards=${f.offlineRewards} (signIn=${f.signIn} economy=${f.economy})`);

  // 2. new wallets
  const A = randomKey(), B = randomKey();
  const a0 = await wallet(A);
  ok(a0 && a0.wallet.coins === 0 && a0.wallet.gems === 0 && !a0.ledger.some((l) => l.kind === "welcome"), "새 게스트 지갑은 0, 가입 보상 없음");
  ok((await post("/api/guest/economy", { guestKey: "short" })).status === 400, "잘못된 게스트 키 거부");

  // 3. a friend-room game between the two guests
  const created = await api(base, "/api/rooms", { name: "라이브게스트A", guestKey: A }, origin);
  ok(created.status === 201, `게스트 방 생성 ${created.status}`);
  const joined = await api(base, `/api/rooms/${created.body.code}/join`, { name: "라이브게스트B", guestKey: B }, origin);
  ok(joined.status === 201, "게스트 입장");
  const ca = new Client(base, created.body.code, origin), cb = new Client(base, created.body.code, origin);
  ok((await ca.hello(created.body.token)).t === "welcome" && (await cb.hello(joined.body.token)).t === "welcome", "WebSocket 연결");
  ok((await ca.cmd({ type: "start" })).ok, "경기 시작");
  ok(await playOut([ca, cb]), "12라운드 경기 종료");
  const a1 = await poll(() => wallet(A), (s) => s.wallet.coins > 0);
  const b1 = await poll(() => wallet(B), (s) => s.wallet.coins > 0);
  ok(a1.wallet.coins > 0 && a1.ledger.some((l) => l.kind === "match"), `게스트 A 경기 적립 +${a1.wallet.coins}코인`);
  ok(b1.wallet.coins > 0 && b1.ledger.some((l) => l.kind === "match"), `게스트 B 경기 적립 +${b1.wallet.coins}코인`);

  // 4. offline tickets
  const tr = await post("/api/play/tickets", { guestKey: A });
  const tickets = (tr.body.tickets ?? []) as { id: string; seed: number }[];
  ok(tr.status === 200 && tickets.length > 0, `오프라인 티켓 발급 ${tickets.length}장`);
  const [t0, t1, ...rest] = tickets;
  const unfinished = await post("/api/play/submit", { guestKey: A, ticketId: t0.id, mode: "solo", players: 1, actions: playSolo(t0.seed).slice(0, -1) });
  ok(unfinished.status >= 400, `끝나지 않은 경기 거부 ${unfinished.status} ${unfinished.body.error?.code ?? ""}`);
  const before = (await wallet(A)).wallet.coins;
  const paid = await post("/api/play/submit", { guestKey: A, ticketId: t1.id, mode: "solo", players: 1, actions: playSolo(t1.seed) });
  const after = (await wallet(A)).wallet.coins;
  ok(paid.status === 200 && after > before, `재생 검증된 경기 지급 +${after - before}코인`);
  const again = await post("/api/play/submit", { guestKey: A, ticketId: t1.id, mode: "solo", players: 1, actions: playSolo(t1.seed) });
  ok(again.status === 409 && (await wallet(A)).wallet.coins === after, `같은 티켓 재제출 거부 ${again.status} ${again.body.error?.code ?? ""}`);
  // daily cap: 10 paid offline games a day (tickets themselves are issued up to 20 a day)
  let paidGames = 1, cappedSeen = false;
  const more = (((await post("/api/play/tickets", { guestKey: A })).body.tickets ?? []) as { id: string; seed: number }[]).filter((t) => !tickets.some((x) => x.id === t.id));
  for (const t of [...rest, ...more, t0]) { // t0 was refused unfinished and stays unused
    const c0 = (await wallet(A)).wallet.coins;
    const r = await post("/api/play/submit", { guestKey: A, ticketId: t.id, mode: "solo", players: 1, actions: playSolo(t.seed) });
    const gained = (await wallet(A)).wallet.coins - c0;
    if (r.status !== 200) throw new Error(`FAIL: 오프라인 제출 ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    if (r.body.reason === "ok" && gained > 0) paidGames++;
    else {
      cappedSeen = true;
      ok(gained === 0, `하루 상한 뒤 제출은 지급 없음 (reason=${r.body.reason})`);
      break;
    }
  }
  ok(cappedSeen && paidGames === 10, `오프라인 지급 ${paidGames}경기에서 하루 상한 도달 (more=${more.length}, capped=${cappedSeen})`);

  // 5. guest shop
  const s = await wallet(A);
  const cheap = ITEMS.filter((i) => !i.season && i.acquisition !== "achievement" && (priceOf(i, "coins") ?? Infinity) <= s.wallet.coins && !s.inventory.some((x) => x.id === i.id)).sort((x, y) => priceOf(x, "coins")! - priceOf(y, "coins")!)[0];
  if (!cheap) console.log(`skip 게스트 상점: ${s.wallet.coins}코인으로 살 수 있는 상품 없음 (확인하지 않음)`);
  else {
    const shop = await post("/api/guest/shop/buy", { guestKey: A, itemId: cheap.id, currency: "coins", requestId: "live-" + randomKey().slice(0, 20) });
    ok(shop.status === 200 && shop.body.snapshot.inventory.some((x: { id: string }) => x.id === cheap.id), `게스트 상점 구매 ${cheap.id} (${priceOf(cheap, "coins")}코인)`);
  }
  console.log("not checked: 로그인 연결(실제 Google 로그인 필요)");
  console.log(`guest wallet live check passed in ${Math.round((Date.now() - started) / 1000)} s`);
} finally {
  closeAllClients();
}
