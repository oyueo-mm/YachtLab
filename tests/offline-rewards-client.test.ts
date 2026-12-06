import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { available, type Action } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";
import { OFFLINE } from "../src/economy/live/offline";
import { ECONOMY } from "../src/economy/live/config";
import type { EconSql } from "../worker/src/economy";
import { GuestWalletStore } from "../worker/src/guest-wallet";
import { replayOffline } from "../worker/src/offline-play";

vi.mock("../src/online/client", () => ({ serverFeatures: async () => ({ quickMatch: true, publicSpectate: false, signIn: true, guestWallet: true, offlineRewards: flags.on }) }));
const flags = { on: true };

function sql(): EconSql {
  const db = new DatabaseSync(":memory:");
  let depth = 0;
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      if (depth > 0) return fn();
      depth++;
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      } finally {
        depth--;
      }
    },
  };
}
/** A game with every kind of action a real screen sends: holds that change, re-orders, three rolls. */
function noisyGame(seed: number, players: number): Action[] {
  let s = createGameFor(players, seed);
  const out: Action[] = [];
  const push = (a: Action) => { s = transitionMulti(s, a); out.push(a); };
  while (!s.done) {
    push({ type: "roll" });
    push({ type: "order", ids: [4, 3, 2, 1, 0] });
    push({ type: "hold", ids: [0] });
    push({ type: "hold", ids: [0, 1] });
    push({ type: "roll" });
    push({ type: "hold", ids: [2] });
    push({ type: "roll" });
    push({ type: "hold", ids: [1, 2, 3] });
    push({ type: "score", category: available(s.cards[s.player])[0] });
  }
  return out;
}

let store: Map<string, string>;
let wallet: GuestWalletStore;
let online = true;
/** An older Worker has no release route (the client must keep its releases until it does). */
const routes = { release: true };
const listeners: Record<string, ((e: unknown) => void)[]> = {};
const now = Date.UTC(2026, 10, 29, 3);
const requests: { path: string; auth: boolean; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  vi.resetModules();
  // Issue and consume tickets on the same test clock.
  vi.spyOn(Date, "now").mockReturnValue(now);
  store = new Map();
  online = true;
  routes.release = true;
  for (const k of Object.keys(listeners)) delete listeners[k];
  flags.on = true;
  requests.length = 0;
  wallet = new GuestWalletStore(sql(), "g_" + "c".repeat(22));
  wallet.init();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    window: { dispatchEvent: () => true, addEventListener: (type: string, fn: (e: unknown) => void) => void (listeners[type] ??= []).push(fn) },
    fetch: async (url: string, init: { headers: Record<string, string>; body: string }) => {
      if (!online) throw new TypeError("offline");
      const path = new URL(url).pathname;
      const body = JSON.parse(init.body) as Record<string, unknown>;
      requests.push({ path, auth: !!init.headers.authorization, body });
      if (path === "/api/play/release" && !routes.release) return new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "없는 주소입니다." } }), { status: 404 });
      const r =
        path === "/api/play/tickets" ? { ok: true as const, tickets: wallet.offlineTickets(now) }
        : path === "/api/play/release" ? { ok: true as const, released: wallet.releaseOffline((body as { ticketIds: unknown }).ticketIds, now) }
        : wallet.submitOffline(body as never, now);
      if (!r.ok) return new Response(JSON.stringify({ error: { code: r.code, message: r.message } }), { status: r.code === "DUPLICATE" ? 409 : 400 });
      const { ok: _ok, ...rest } = r as { ok: true };
      return new Response(JSON.stringify(rest), { status: 200 });
    },
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const k of ["localStorage", "window", "fetch"]) delete (globalThis as Record<string, unknown>)[k];
});

const SERVER = "https://example.invalid";

describe("오프라인 보상 클라이언트", () => {
  it("압축한 행동 목록도 서버 재생 결과(점수·승패)가 같고, 6인 로컬도 행동 상한 안에 든다", async () => {
    const { compactActions } = await import("../src/offline/rewards");
    for (const [seed, players, mode] of [[11, 1, "solo"], [12, 2, "ai"], [13, 6, "local"]] as const) {
      const full = noisyGame(seed, players);
      const short = compactActions(full);
      expect(short.length).toBeLessThanOrEqual(OFFLINE.maxActions);
      expect(short.some((a) => a.type === "order")).toBe(false);
      for (const seat of mode === "ai" ? [0, 1] : [0]) {
        const sub = { ticketId: "x", mode, players, seat, actions: short };
        expect(replayOffline(seed, sub)).toEqual(replayOffline(seed, { ...sub, actions: full.length <= OFFLINE.maxActions ? full : short }));
      }
    }
  });

  it("게스트: 티켓 시드로 둔 경기는 끝난 뒤 서버 재생 후에만 지급, 오프라인이면 대기했다가 한 번만 반영", async () => {
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    expect(requests[0]).toMatchObject({ path: "/api/play/tickets", auth: false });
    expect(requests[0].body.guestKey).toBeTypeOf("string");
    const t = m.takeTicket(SERVER)!;
    expect(t.owner).toBe("guest");
    expect(m.offlineRewardsOn()).toBe(true);
    online = false;
    const queued = await m.submitOfflineGame(SERVER, t, { mode: "solo", players: 1, actions: noisyGame(t.seed, 1) });
    expect(queued).toEqual({ status: "queued" });
    expect(m.outcomeText(queued)).toContain("온라인에 연결되면");
    expect(wallet.econ.balance().coins).toBe(0);
    online = true;
    await m.flushOffline(SERVER);
    expect(wallet.econ.balance().coins).toBe(OFFLINE.match.solo.complete + ECONOMY.dailyMatchBonus.offline[0]);
    await m.flushOffline(SERVER); // nothing left to send
    expect(requests.filter((r) => r.path === "/api/play/submit")).toHaveLength(1);
    expect(wallet.econ.balance().coins).toBe(OFFLINE.match.solo.complete + ECONOMY.dailyMatchBonus.offline[0]);
  });

  it("끝나지 않은 기록·같은 티켓 재전송은 지급되지 않고, 티켓은 로컬에서 다시 나오지 않는다", async () => {
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const t = m.takeTicket(SERVER)!;
    const broken = await m.submitOfflineGame(SERVER, t, { mode: "ai", players: 2, seat: 0, actions: noisyGame(t.seed, 2).slice(0, -1) });
    expect(broken.status).toBe("rejected"); // an unfinished game is never paid
    expect(wallet.econ.balance().coins).toBe(0);
    // BUG-SEED: a taken ticket is never handed to a second game (it was, and the next game rolled the same dice)
    const again = m.takeTicket(SERVER)!;
    expect(again.id).not.toBe(t.id); // t was finished (rejected) and is gone
    expect(m.takeTicket(SERVER)?.id).not.toBe(again.id);
    m.leaveTicket(again);
    const good = m.takeTicket(SERVER)!;
    expect(good.id).not.toBe(t.id);
    expect((await m.submitOfflineGame(SERVER, good, { mode: "ai", players: 2, seat: 1, actions: noisyGame(good.seed, 2) })).status).toBe("paid");
    const after = wallet.econ.balance();
    // C-3: the same ticket finished again (a second tab) is never shown as paid and pays nothing
    const second = await m.submitOfflineGame(SERVER, good, { mode: "ai", players: 2, seat: 1, actions: noisyGame(good.seed, 2) });
    expect(second.status).toBe("rejected");
    expect(m.outcomeText(second)).not.toContain("+");
    expect(wallet.econ.balance()).toEqual(after);
    expect(wallet.econ.verify().ok).toBe(true);
  });

  it("보상이 꺼진 서버에서는 티켓을 받지 않고 경기는 로컬 시드로 진행된다", async () => {
    flags.on = false;
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    expect(requests).toHaveLength(0);
    expect(m.takeTicket(SERVER)).toBeNull();
    expect(m.takeTicket(null)).toBeNull();
    expect(m.offlineRewardsOn()).toBe(false);
  });
});

/**
 * BUG-SEED (NEXT-2 §2.1, D-310): a new game, a rematch or a restart never reuses the seed of an earlier
 * game; only the same (kept) game keeps it. Independence is checked on the ticket seeds and the engine's
 * RNG state, not on the first roll (two independent seeds can roll the same dice by chance).
 */
describe("오프라인 티켓 생명주기 — 새 경기는 새 시드", () => {
  const start = (m: typeof import("../src/offline/rewards")) => {
    const t = m.takeTicket(SERVER);
    if (t) m.touchTicket(t); // the first roll
    return t;
  };

  it("중간에 그만두고 다시 시작해도 매번 다른 티켓·시드·난수 상태로 시작하고, 그만둔 티켓은 서버에서 무효가 된다", async () => {
    const { createGame } = await import("../src/engine");
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const seen = new Map<string, number>();
    const rng = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const t = start(m)!;
      expect(t, `game ${i}`).not.toBeNull();
      expect(seen.has(t.id)).toBe(false);
      seen.set(t.id, t.seed);
      rng.add(JSON.stringify(createGame(t.seed, true).rng));
      m.leaveTicket(t); // restart in the middle of the game
      await m.refillTickets(SERVER); // the app refills after each game; retired tickets are released first
    }
    expect(new Set(seen.values()).size).toBe(seen.size);
    expect(rng.size).toBe(seen.size);
    await m.flushOffline(SERVER);
    // every abandoned ticket was voided on the server: never paid, no longer outstanding
    const open = new Set(wallet.offlineTickets(now).map((t) => t.id));
    for (const id of seen.keys()) expect(open.has(id)).toBe(false);
    const [first] = seen.keys();
    const late = await m.submitOfflineGame(SERVER, { owner: "guest", id: first, seed: seen.get(first)! }, { mode: "solo", players: 1, actions: noisyGame(seen.get(first)!, 1) });
    expect(late.status).toBe("rejected");
    expect(wallet.econ.balance().coins).toBe(0);
    expect(wallet.econ.verify().ok).toBe(true);
  });

  it("첫 굴림 전에 나가면 티켓은 다음 경기로 돌아가고(본 주사위가 없음), 같은 화면의 경기는 같은 티켓을 유지한다", async () => {
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const peek = m.peekTicket(SERVER)!;
    expect(m.peekTicket(SERVER)!.id).toBe(peek.id); // peeking writes nothing (React may call the initializer twice)
    expect(m.claimTicket(peek)).toBe(true);
    expect(m.claimTicket(peek)).toBe(true); // StrictMode re-mount / the app's suspend-and-return: same game, same seed
    expect(m.peekTicket(SERVER)!.id).not.toBe(peek.id);
    m.leaveTicket(peek); // left before any roll
    expect(m.peekTicket(SERVER)!.id).toBe(peek.id);
    const t = start(m)!;
    expect(t.id).toBe(peek.id);
    expect(m.leaveNote(t)).toContain("티켓은 사용한 것으로");
    m.leaveTicket(t);
    expect(m.peekTicket(SERVER)?.id).not.toBe(t.id);
  });

  it("다른 탭이 잡은 티켓은 쓰지 않고, 아무도 건드리지 않은 오래된 점유는 정리된다", async () => {
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const t = m.peekTicket(SERVER)!;
    const otherTab = (at: number, started = true) =>
      store.set("yachtlab.offline.claims.v1", JSON.stringify({ [t.id]: { owner: "guest", tab: "other-tab", at, started, expiresAt: Date.now() + 7 * 86_400_000 } }));
    otherTab(Date.now());
    expect(m.claimTicket(t)).toBe(false);
    expect(m.takeTicket(SERVER)!.id).not.toBe(t.id);
    otherTab(Date.now() - m.STALE - 1);
    await m.refillTickets(SERVER);
    expect(JSON.parse(store.get("yachtlab.offline.claims.v1")!)[t.id]).toBeUndefined();
    expect(m.peekTicket(SERVER)?.id).not.toBe(t.id); // it was started: retired, never reused
  });

  it("새로고침·탭 닫기(pagehide)는 이 탭의 경기를 끝내고, 뒤로-앞으로 캐시에 들어갈 때는 유지한다", async () => {
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const kept = start(m)!;
    for (const fn of listeners.pagehide ?? []) fn({ persisted: true });
    expect(m.claimTicket(kept)).toBe(true);
    for (const fn of listeners.pagehide ?? []) fn({ persisted: false });
    expect(m.claimTicket(kept)).toBe(false);
    expect(m.peekTicket(SERVER)?.id).not.toBe(kept.id);
  });

  it("반복 재시작으로 티켓이 바닥나도 로컬 시드로 계속 플레이하고, 보상이 없는 이유를 정확히 안내한다", async () => {
    const m = await import("../src/offline/rewards");
    expect(m.outcomeText(m.noTicketOutcome())).toContain("온라인에 한 번 연결된 뒤");
    const ids = new Set<string>();
    for (let i = 0; i < 40; i++) {
      await m.refillTickets(SERVER);
      const t = start(m);
      if (!t) break;
      ids.add(t.id);
      m.leaveTicket(t);
    }
    // the server's daily issuance budget bounds how many seeds restarts can draw
    expect(ids.size).toBeLessThanOrEqual(OFFLINE.ticketsPerDay);
    expect(ids.size).toBeGreaterThan(OFFLINE.maxOutstanding);
    await m.refillTickets(SERVER);
    expect(m.takeTicket(SERVER)).toBeNull();
    const text = m.outcomeText(m.noTicketOutcome());
    expect(text).toContain("지금 쓸 수 있는 티켓이 없어요");
    expect(text).toContain(String(OFFLINE.ticketsPerDay));
    expect(wallet.econ.balance().coins).toBe(0);
  });

  it("해제 경로가 없는 이전 Worker에서도 동작하고, 해제는 서버가 받을 때까지 보관했다가 한 번 보낸다", async () => {
    routes.release = false;
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const a = start(m)!;
    m.leaveTicket(a);
    const b = m.takeTicket(SERVER)!;
    expect(b.id).not.toBe(a.id); // no repeat even without the server route
    await m.flushOffline(SERVER);
    expect(JSON.parse(store.get("yachtlab.offline.release.v1")!)).toHaveLength(1);
    expect(wallet.offlineTickets(now).some((t) => t.id === a.id)).toBe(true); // still open on the old server
    routes.release = true;
    await m.flushOffline(SERVER);
    expect(JSON.parse(store.get("yachtlab.offline.release.v1")!)).toHaveLength(0);
    expect(wallet.offlineTickets(now).some((t) => t.id === a.id)).toBe(false);
    const sent = requests.filter((r) => r.path === "/api/play/release").length;
    await m.flushOffline(SERVER);
    expect(requests.filter((r) => r.path === "/api/play/release")).toHaveLength(sent); // nothing left to send
    // the finished game on b is still paid once
    expect((await m.submitOfflineGame(SERVER, b, { mode: "ai", players: 2, seat: 0, actions: noisyGame(b.seed, 2) })).status).toBe("paid");
    expect(wallet.econ.verify().ok).toBe(true);
  });
});
