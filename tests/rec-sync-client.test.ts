import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { categories, createGame, total, type Action, type Game } from "../src/engine";
import { appendFrame, newReplay, type Replay } from "../src/replay";
import { RULES_ID, type MatchRecord } from "../src/identity/records";
import { AccountStore, type Sql } from "../worker/src/account";
import { handleAccountRoute, type AccountBackends, type GuestApi, type UserApi } from "../worker/src/accounts-api";

/**
 * REC-SYNC client (src/records-sync/sync.ts) against the real account API and account store: automatic upload,
 * owner separation on a shared device, guest-link rule, retries without duplicates, old-Worker fallback.
 */
const replays = new Map<string, Replay>();
vi.mock("../src/replay-storage", () => ({ getReplay: async (id: string) => replays.get(id), saveReplay: async () => undefined, listReplays: async () => [...replays.values()] }));
vi.mock("../src/multi-replay-storage", () => ({ getMultiReplay: async () => undefined, saveMultiReplay: async () => undefined, listMultiReplays: async () => [] }));

function sqlite(): Sql {
  const db = new DatabaseSync(":memory:");
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*(select|pragma)/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
  };
}
const T = Date.now() - 3_600_000;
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
const record = (replay: Replay): MatchRecord => ({
  recordId: replay.metadata.id, mode: "ai", rules: RULES_ID, source: "device", verification: "client-reported", startedAt: T, endedAt: T + 1000,
  name: "나", score: total(replay.finalState.cards[0]), card: { ...replay.finalState.cards[0] }, outcome: "draw", endReason: "completed",
  opponent: { name: "AI · 보통", kind: "ai", score: total(replay.finalState.cards[1]), aiLevel: "보통" }, aiLevel: "보통",
});

let ls: Map<string, string>;
let users: Map<string, AccountStore>;
let claims: Map<string, string>;
let sessions: Map<string, string>;
let net: { down: boolean; oldWorker: boolean; paths: string[] };
const SERVER = "https://worker.example";

beforeEach(() => {
  vi.resetModules();
  replays.clear();
  ls = new Map();
  users = new Map();
  claims = new Map();
  sessions = new Map();
  net = { down: false, oldWorker: false, paths: [] };
  const store = (id: string) => {
    if (!users.has(id)) {
      const s = new AccountStore(sqlite());
      s.init();
      s.ensureUser(id, "google", T);
      users.set(id, s);
    }
    return users.get(id)!;
  };
  const user = (id: string): UserApi => ({
    ensureAndCode: async () => "", exchange: async () => null,
    authenticate: async (sess) => sessions.get(sess) === id,
    me: async () => store(id).profile(),
    records: async (limit) => store(id).records(limit),
    setNickname: async (n) => store(id).setNickname(n, Date.now()),
    importRecords: async (r, src, g) => { const res = store(id).importRecords(r, src, Date.now()); if (g && !("error" in res)) store(id).linkGuest(g, Date.now()); return res; },
    soloRecords: async (limit) => store(id).soloRecords(limit),
    importSolo: async (r) => store(id).importSolo(r, Date.now()),
    ...(net.oldWorker ? {} : { syncDevice: async (input) => store(id).syncDevice(input, Date.now()), localRecords: async (limit: number) => store(id).localRecords(limit), kibo: async (rid: string) => store(id).kibo(rid) }),
    canAbsorbGuest: async () => true,
    logout: async () => undefined, logoutAll: async () => undefined, deleteAccount: async () => [],
    publicProfile: async () => store(id).publicProfile(),
  } as UserApi);
  const guest = (gid: string): GuestApi => ({
    claim: async (uid) => (claims.has(gid) ? (claims.get(gid) === uid ? "ok" : "taken") : (claims.set(gid, uid), "ok")),
    claimedBy: async () => claims.get(gid) ?? null,
    release: async () => undefined,
  });
  const backends = { user, guest, limited: async () => false, fetcher: (async () => new Response("", { status: 404 })) as typeof fetch, now: () => Date.now(), guestWallet: true } as unknown as AccountBackends;
  const cfg = { clientId: "c", clientSecret: "s", secret: "k".repeat(40), appUrl: "https://app.example/", provider: { name: "google" } } as never;
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) },
    window: { dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined },
    fetch: async (url: string, init: RequestInit = {}) => {
      if (net.down) throw new TypeError("network down");
      const u = new URL(url);
      net.paths.push((init.method ?? "GET") + " " + u.pathname);
      // rebuild the backends per call so the oldWorker switch takes effect
      return (await handleAccountRoute(new Request(u, init), u, cfg, backends, "client", reply))!;
    },
  });
});
const realFetch = globalThis.fetch;
afterEach(() => {
  for (const k of ["localStorage", "window"]) delete (globalThis as Record<string, unknown>)[k];
  globalThis.fetch = realFetch;
});
const signIn = (letter: string) => {
  const id = "u_" + letter.repeat(22);
  const secret = letter.repeat(43);
  sessions.set(secret, id);
  ls.set("yachtlab.session.v1", `s1.${id}.${secret}`);
  return id;
};
const signOut = () => ls.delete("yachtlab.session.v1");
async function play(seed: number) {
  const { saveLocalRecord } = await import("../src/identity/local");
  const replay = playAi(seed);
  replays.set(replay.metadata.id, replay);
  saveLocalRecord(record(replay));
  return replay;
}

describe("기기 기록 자동 동기화", () => {
  it("게스트로 둔 기록은 로그인하면 버튼 없이 계정으로, 기보도 함께 — 다시 돌려도 요청·중복 없음", async () => {
    const { syncRecords } = await import("../src/records-sync/sync");
    expect(await syncRecords(SERVER)).toBe("guest");
    const g1 = await play(1);
    const a = signIn("a");
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(a)!.records().map((r) => [r.recordId, r.source])).toEqual([[g1.metadata.id, "guest-import"]]);
    expect(users.get(a)!.kibo(g1.metadata.id)).not.toBeNull();
    const { importedIds } = await import("../src/identity/local");
    expect(importedIds().has(g1.metadata.id)).toBe(true); // the manual button no longer offers it
    const before = net.paths.filter((p) => p.includes("/sync")).length;
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(net.paths.filter((p) => p.includes("/sync")).length).toBe(before);
    // a game played signed in goes to the account at once
    const mine = await play(2);
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(a)!.records().find((r) => r.recordId === mine.metadata.id)!.source).toBe("device");
  });

  it("공용 기기: A의 기록은 B에게 가지 않고, 게스트 연결이 A에 있으면 B는 게스트 기록도 받지 않는다", async () => {
    const { syncRecords, pendingFor } = await import("../src/records-sync/sync");
    const { localRecords } = await import("../src/identity/local");
    const a = signIn("a");
    const aGame = await play(3);
    await play(4); // also A's
    expect(await syncRecords(SERVER)).toBe("synced");
    signOut();
    // the guest view no longer shows A's games
    expect(localRecords().some((r) => r.recordId === aGame.metadata.id)).toBe(false);
    const guestGame = await play(5);
    // A once linked this device's guest: give it the link first
    signIn("a");
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(a)!.records().some((r) => r.recordId === guestGame.metadata.id)).toBe(true);
    signOut();
    const guest2 = await play(6);
    const b = signIn("b");
    expect(pendingFor(b).records).toEqual([]); // A's own games are never offered to B
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(b)?.records() ?? []).toEqual([]);
    expect(users.get(a)!.records().some((r) => r.recordId === guest2.metadata.id)).toBe(false);
    // B is refused once and never tries again
    const tries = net.paths.filter((p) => p.includes("/sync")).length;
    await syncRecords(SERVER);
    expect(net.paths.filter((p) => p.includes("/sync")).length).toBe(tries);
    expect(pendingFor(b).guestRecords).toEqual([]);
  });

  it("태그 도입 전의 표시 없는 옛 기록은 자동 이전하지 않는다(로그인 중 경기였을 수 있음, 검증 M-2)", async () => {
    const legacy = record(playAi(20));
    ls.set("yachtlab.records.v1", JSON.stringify([legacy]));
    const { syncRecords } = await import("../src/records-sync/sync");
    const b = signIn("b");
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(b)?.records() ?? []).toEqual([]);
    expect(claims.size).toBe(0);
    // a guest game saved by this version is marked and moves
    signOut();
    const g = await play(21);
    signIn("b");
    await syncRecords(SERVER);
    expect(users.get(b)!.records().map((r) => r.recordId)).toEqual([g.metadata.id]);
  });

  it("기록이 하루 한도에 걸려도 그 기보는 버리지 않고 기록과 함께 다시 보낸다(검증 M-1)", async () => {
    const { syncRecords } = await import("../src/records-sync/sync");
    const a = signIn("a");
    await fetch(SERVER + "/api/me", { headers: { authorization: "Bearer " + ls.get("yachtlab.session.v1") } }); // creates the account object
    const s = users.get(a)!;
    const g = await play(22);
    // fill today's import budget so the next batch is refused
    (s as unknown as { counters: Map<string, { day: number; n: number }> }).counters.set("import", { day: Math.floor(Date.now() / 86_400_000), n: 1000 });
    expect(await syncRecords(SERVER)).toBe("error");
    (s as unknown as { counters: Map<string, unknown> }).counters.delete("import");
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(a)!.kibo(g.metadata.id)).not.toBeNull();
  });

  it("연결 실패는 error로 끝나고 다음 시도에서 한 번만 저장된다", async () => {
    const { syncRecords } = await import("../src/records-sync/sync");
    const a = signIn("a");
    const g = await play(7);
    net.down = true;
    expect(await syncRecords(SERVER)).toBe("error");
    net.down = false;
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(await syncRecords(SERVER)).toBe("synced");
    expect(users.get(a)!.records().filter((r) => r.recordId === g.metadata.id)).toHaveLength(1);
  });

  it("다른 기기: 같은 계정의 기보를 내려받아 리뷰용 기보로 복원한다", async () => {
    const { syncRecords } = await import("../src/records-sync/sync");
    const a = signIn("a");
    const g = await play(8);
    await syncRecords(SERVER);
    // new device: empty storage, same account
    ls = new Map();
    replays.clear();
    signIn("a");
    const { accountKibo, replayFromKibo } = await import("../src/records-sync/kibo-client");
    const kibo = await accountKibo(SERVER, g.metadata.id);
    const back = replayFromKibo(g.metadata.id, kibo!)!;
    expect(back.finalState).toEqual(g.finalState);
    expect(users.get(a)!.records()[0].recordId).toBe(g.metadata.id);
  });

  it("이전 Worker(/api/me/sync 없음)에서는 기존 가져오기 API로 넘어간다", async () => {
    net.oldWorker = true;
    const { syncRecords } = await import("../src/records-sync/sync");
    const a = signIn("a");
    const g = await play(9);
    expect(await syncRecords(SERVER)).toBe("unsupported");
    expect(net.paths).toContain("POST /api/me/import");
    expect(users.get(a)!.records().map((r) => r.recordId)).toEqual([g.metadata.id]);
  });
});
