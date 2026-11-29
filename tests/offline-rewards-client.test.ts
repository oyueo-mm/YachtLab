import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { available, type Action } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";
import { OFFLINE } from "../src/economy/live/offline";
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
let now = Date.UTC(2026, 10, 29, 3);
const requests: { path: string; auth: boolean; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  vi.resetModules();
  store = new Map();
  online = true;
  flags.on = true;
  requests.length = 0;
  wallet = new GuestWalletStore(sql(), "g_" + "c".repeat(22));
  wallet.init();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    window: { dispatchEvent: () => true },
    fetch: async (url: string, init: { headers: Record<string, string>; body: string }) => {
      if (!online) throw new TypeError("offline");
      const path = new URL(url).pathname;
      const body = JSON.parse(init.body) as Record<string, unknown>;
      requests.push({ path, auth: !!init.headers.authorization, body });
      const r = path === "/api/play/tickets" ? { ok: true as const, tickets: wallet.offlineTickets(now) } : wallet.submitOffline(body as never, now);
      if (!r.ok) return new Response(JSON.stringify({ error: { code: r.code, message: r.message } }), { status: r.code === "DUPLICATE" ? 409 : 400 });
      const { ok: _ok, ...rest } = r as { ok: true };
      return new Response(JSON.stringify(rest), { status: 200 });
    },
  });
});
afterEach(() => {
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
    expect(wallet.econ.balance().coins).toBe(OFFLINE.match.solo.complete);
    await m.flushOffline(SERVER); // nothing left to send
    expect(requests.filter((r) => r.path === "/api/play/submit")).toHaveLength(1);
    expect(wallet.econ.balance().coins).toBe(OFFLINE.match.solo.complete);
  });

  it("끝나지 않은 기록·같은 티켓 재전송은 지급되지 않고, 티켓은 로컬에서 다시 나오지 않는다", async () => {
    const m = await import("../src/offline/rewards");
    await m.refillTickets(SERVER);
    const t = m.takeTicket(SERVER)!;
    const broken = await m.submitOfflineGame(SERVER, t, { mode: "ai", players: 2, seat: 0, actions: noisyGame(t.seed, 2).slice(0, -1) });
    expect(broken.status).toBe("rejected"); // an unfinished game is never paid
    expect(wallet.econ.balance().coins).toBe(0);
    // C-1: leaving or restarting a game does not spend its ticket; a finished (queued) game does
    const again = m.takeTicket(SERVER)!;
    expect(again.id).not.toBe(t.id); // t was finished (rejected) and is gone
    for (let i = 0; i < 12; i++) expect(m.takeTicket(SERVER)!.id).toBe(again.id);
    await m.refillTickets(SERVER);
    expect(m.takeTicket(SERVER)!.id).toBe(again.id);
    const good = m.takeTicket(SERVER)!;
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
