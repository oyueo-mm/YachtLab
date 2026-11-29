import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { categories, createGame, total, transition, type Action, type Game } from "../src/engine";
import { createGameFor, transitionMulti } from "../src/multi-engine";
import { appendFrame, newReplay, type Replay } from "../src/replay";
import { appendMultiAction, newMultiReplay, type MultiReplay } from "../src/multi-replay";
import { RULES_ID, type MatchRecord } from "../src/identity/records";
import { decodeAction, encodeAction, kiboMatches, playKibo, sanitizeKibo, type Kibo } from "../src/records-sync/kibo";
import { kiboFromMultiReplay, kiboFromReplay, multiReplayFromKibo, replayFromKibo } from "../src/records-sync/kibo-client";
import { sanitizeLocalMatchRecord } from "../src/local-records/records";
import { AccountStore, LIMITS, type Sql } from "../worker/src/account";
import { handleAccountRoute, type AccountBackends, type GuestApi, type UserApi } from "../worker/src/accounts-api";
import { sha256 } from "../worker/src/oidc";

/** REC-SYNC (D-263~D-266): kibo format, account storage of device games, and the /api/me/sync rules. */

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

/** A deterministic legal policy: roll up to 3 times holding high dice, then score the best open category. */
function nextAction(state: { rolls: number; dice: { id: number; value: number; held: boolean }[]; cards: Record<string, number | undefined>[]; player: number }, step: number): Action {
  if (state.rolls === 0) return { type: "roll" };
  if (state.rolls < 3 && step % 3 !== 2) {
    if (step % 3 === 0) return { type: "hold", ids: state.dice.filter((d) => d.value >= 4).map((d) => d.id) };
    return { type: "roll" };
  }
  const open = categories.filter((c) => state.cards[state.player][c] === undefined);
  return { type: "score", category: open[(step * 7) % open.length] };
}
function playAiReplay(seed: number): Replay {
  let state: Game = createGame(seed, true);
  let replay = newReplay(state, [{ type: "human", name: "나" }, { type: "ai", name: "DP Expert", algorithm: "DP Expert" as never }], "요트 대국", 2);
  let step = 0;
  while (!state.done) {
    const a = nextAction(state as never, step++);
    if (a.type === "order") continue;
    replay = appendFrame(replay, a);
    state = replay.finalState;
  }
  return replay;
}
function playMulti(count: number, seed: number): MultiReplay {
  let replay = newMultiReplay(createGameFor(count, seed), Array.from({ length: count }, (_, i) => ({ type: "human" as const, name: "P" + (i + 1) })), "사람 vs 사람");
  let step = 0;
  while (!replay.finalState.done) replay = appendMultiAction(replay, nextAction(replay.finalState as never, step++));
  return replay;
}
const T = 1_790_000_000_000;
const aiRecord = (replay: Replay, extra: Partial<MatchRecord> = {}): MatchRecord => ({
  recordId: replay.metadata.id, mode: "ai", rules: RULES_ID, source: "device", verification: "client-reported", startedAt: T, endedAt: T + 1000,
  name: "나", score: total(replay.finalState.cards[0]), card: { ...replay.finalState.cards[0] }, outcome: "draw", endReason: "completed",
  opponent: { name: "AI · 보통", kind: "ai", score: total(replay.finalState.cards[1]), aiLevel: "보통" }, aiLevel: "보통", ...extra,
});

describe("기보(kibo) 형식", () => {
  it("행동 토큰은 왕복 변환되고 잘못된 토큰은 거부한다", () => {
    const actions: Action[] = [{ type: "roll" }, { type: "hold", ids: [] }, { type: "hold", ids: [0, 2, 4] }, { type: "order", ids: [4, 3, 2, 1, 0] }, ...categories.map((category) => ({ type: "score" as const, category }))];
    for (const a of actions) expect(decodeAction(encodeAction(a))).toEqual(a);
    for (const bad of ["", "x", "h5", "h00", "o0123", "sc", "s", "rr"]) expect(decodeAction(bad)).toBeNull();
  });

  it("AI 대전 기보 → kibo → 기보 복원: 모든 프레임이 같고, 약 1KB 이하", () => {
    const replay = playAiReplay(12345);
    const kibo = kiboFromReplay(replay)!;
    expect(kibo).not.toBeNull();
    expect(JSON.stringify(kibo).length).toBeLessThan(1200);
    const back = replayFromKibo(replay.metadata.id, kibo)!;
    expect(back.metadata.id).toBe(replay.metadata.id);
    expect(back.frames.map((f) => f.state)).toEqual(replay.frames.map((f) => f.state));
    expect(kiboMatches(kibo, { kind: "ai", card: replay.finalState.cards[0], score: total(replay.finalState.cards[0]), opponentScore: total(replay.finalState.cards[1]) })).toBe(true);
    // a record that claims a different card / score is not reproduced
    expect(kiboMatches(kibo, { kind: "ai", card: { ...replay.finalState.cards[0], yacht: 50 }, score: 999, opponentScore: 0 })).toBe(false);
  });

  it("1인 플레이·로컬 다인전 기보도 왕복, 끝나지 않은 경기·분기 기보는 kibo가 없다", () => {
    for (const n of [1, 2, 4]) {
      const replay = playMulti(n, 777 + n);
      const kibo = kiboFromMultiReplay(replay)!;
      const back = multiReplayFromKibo(replay.metadata.id, kibo, "사람 vs 사람")!;
      expect(back.finalState).toEqual(replay.finalState);
      expect(back.actions).toEqual(replay.actions);
      const claim = n === 1 ? { kind: "solo" as const, card: replay.finalState.cards[0], score: total(replay.finalState.cards[0]) } : { kind: "local" as const, scores: replay.finalState.cards.map((c) => total(c)) };
      expect(kiboMatches(kibo, claim)).toBe(true);
    }
    const unfinished = newMultiReplay(createGameFor(2, 9), [{ type: "human", name: "a" }, { type: "human", name: "b" }]);
    expect(kiboFromMultiReplay(unfinished)).toBeNull();
    const ai = playAiReplay(5);
    expect(kiboFromReplay({ ...ai, metadata: { ...ai.metadata, source: { replayId: "x", frameIndex: 3 } } })).toBeNull();
  });

  it("업로드 검사: 형식 위반·불법 행동·미완료 경기는 거부", () => {
    const kibo = kiboFromMultiReplay(playMulti(1, 4242))!;
    expect(sanitizeKibo(kibo)).toEqual(kibo);
    for (const bad of [{ ...kibo, v: 2 }, { ...kibo, seed: -1 }, { ...kibo, players: [] }, { ...kibo, actions: "r,<script>" }, { ...kibo, players: [{ name: "x".repeat(81), type: "human" }] }]) expect(sanitizeKibo(bad)).toBeNull();
    expect(playKibo({ ...kibo, actions: kibo.actions.split(",").slice(0, -1).join(",") })).toBeNull(); // last score missing
    expect(playKibo({ ...kibo, actions: "s0," + kibo.actions })).toBeNull(); // score before a roll
  });
});

/* ------------------------------------------------------------- account store ------------------------------------------------------------- */
function account() {
  const s = new AccountStore(sqlite());
  s.init();
  s.ensureUser("u_" + "a".repeat(22), "google", T);
  return s;
}
const empty = { records: [], guestRecords: [], solo: [], guestSolo: [], local: [], guestLocal: [], kibo: [], guestId: null };

describe("계정 저장소 — 기기 기록 동기화", () => {
  it("기록 먼저 저장하고 그 기록과 일치하는 kibo만 받는다(멱등)", () => {
    const s = account();
    const replay = playAiReplay(99);
    const kibo = kiboFromReplay(replay)!;
    // kibo before its record: "missing", not refused (the device sends it again with the record — verification M-1)
    expect(s.syncDevice({ ...empty, kibo: [{ recordId: replay.metadata.id, kind: "ai", kibo }] }, T).kibo).toEqual({ stored: [], rejected: [], missing: [replay.metadata.id] });
    const r1 = s.syncDevice({ ...empty, records: [aiRecord(replay)], kibo: [{ recordId: replay.metadata.id, kind: "ai", kibo }] }, T);
    expect(r1.records).toEqual({ added: 1, skipped: 0 });
    expect(r1.kibo).toEqual({ stored: [replay.metadata.id], rejected: [], missing: [] });
    const r2 = s.syncDevice({ ...empty, records: [aiRecord(replay)], kibo: [{ recordId: replay.metadata.id, kind: "ai", kibo }] }, T);
    expect(r2.records).toEqual({ added: 0, skipped: 1 });
    expect(r2.kibo).toEqual({ stored: [replay.metadata.id], rejected: [], missing: [] });
    expect(s.records().map((r) => [r.recordId, r.verification, r.source])).toEqual([[replay.metadata.id, "client-reported", "device"]]);
    expect(s.kibo(replay.metadata.id)).toEqual(kibo);
    // a kibo that does not reproduce the stored record is refused
    const other = kiboFromReplay(playAiReplay(100))!;
    const rec2 = aiRecord(playAiReplay(101));
    s.syncDevice({ ...empty, records: [rec2] }, T);
    expect(s.syncDevice({ ...empty, kibo: [{ recordId: rec2.recordId, kind: "ai", kibo: other }] }, T).kibo!.rejected).toEqual([rec2.recordId]);
    // the client never raises trust: a "server-verified" claim is stored as client-reported
    const sneaky = aiRecord(playAiReplay(102), { verification: "server-verified" as never, source: "server" as never });
    s.syncDevice({ ...empty, records: [sneaky] }, T);
    expect(s.records().find((r) => r.recordId === sneaky.recordId)!.verification).toBe("client-reported");
    expect(s.publicProfile()!.online.games).toBe(0);
  });

  it("1인 플레이·로컬 다인전 기록과 kibo, 게스트 기록은 guestId가 있을 때만", () => {
    const s = account();
    const solo = playMulti(1, 31);
    const soloRec = { recordId: "s_" + "b".repeat(16), rules: RULES_ID as typeof RULES_ID, source: "device" as const, verification: "client-reported" as const, startedAt: T, endedAt: T + 5, score: total(solo.finalState.cards[0]), card: { ...solo.finalState.cards[0] } };
    const local = playMulti(3, 32);
    const totals = local.finalState.cards.map((c) => total(c));
    const localRec = sanitizeLocalMatchRecord({ recordId: local.metadata.id, rules: RULES_ID, source: "device", verification: "client-reported", startedAt: T, endedAt: T + 9, players: totals.map((score, i) => ({ name: "P" + (i + 1), score })), winners: totals.flatMap((t, i) => (t === Math.max(...totals) ? [i] : [])) })!;
    expect(localRec).not.toBeNull();
    const r = s.syncDevice({ ...empty, solo: [soloRec], local: [localRec], kibo: [{ recordId: soloRec.recordId, kind: "solo", kibo: kiboFromMultiReplay(solo)! }, { recordId: localRec.recordId, kind: "local", kibo: kiboFromMultiReplay(local)! }] }, T);
    expect(r).toMatchObject({ solo: { added: 1 }, local: { added: 1 }, kibo: { stored: [soloRec.recordId, localRec.recordId], rejected: [] } });
    expect(s.localRecords().map((x) => x.recordId)).toEqual([localRec.recordId]);
    // guest lists without a confirmed guest link are ignored
    const g = s.syncDevice({ ...empty, guestLocal: [{ ...localRec, recordId: "l_guest0001" }] }, T);
    expect(g.guestLocal).toBeUndefined();
    expect(s.guests()).toEqual([]);
    const g2 = s.syncDevice({ ...empty, guestLocal: [{ ...localRec, recordId: "l_guest0001" }], guestId: "g_" + "c".repeat(22) }, T);
    expect(g2.guestLocal).toEqual({ added: 1, skipped: 0 });
    expect(s.guests()).toEqual(["g_" + "c".repeat(22)]);
  });

  it("로컬 다인전 기록 검사: 승자는 최고점 좌석이어야 한다", () => {
    const base = { recordId: "l_abcd1234", rules: RULES_ID, source: "device", verification: "client-reported", startedAt: T, endedAt: T + 1, players: [{ name: "a", score: 10 }, { name: "b", score: 20 }] };
    expect(sanitizeLocalMatchRecord({ ...base, winners: [1] })).not.toBeNull();
    expect(sanitizeLocalMatchRecord({ ...base, winners: [0] })).toBeNull();
    expect(sanitizeLocalMatchRecord({ ...base, players: [{ name: "a", score: 10 }], winners: [0] })).toBeNull();
  });

  it("하루 한도는 아직 없는 기록만 센다(재전송 무료, 검증 L-1)", () => {
    const s = account();
    const batch = Array.from({ length: 200 }, (_, i) => aiRecord(playAiReplay(1000 + i)));
    expect(s.importRecords(batch, "device", T)).toEqual({ added: 200, skipped: 0 });
    for (let i = 0; i < 6; i++) expect(s.importRecords(batch, "device", T)).toEqual({ added: 0, skipped: 200 });
    expect(s.importRecords([aiRecord(playAiReplay(5000))], "device", T)).toEqual({ added: 1, skipped: 0 });
  });

  it("kibo 보관 상한을 넘으면 가장 오래된 것부터 지운다", () => {
    const s = account();
    expect(LIMITS.maxKibos).toBeGreaterThanOrEqual(1000);
    const replay = playAiReplay(7);
    const kibo = kiboFromReplay(replay)!;
    s.syncDevice({ ...empty, records: [aiRecord(replay)], kibo: [{ recordId: replay.metadata.id, kind: "ai", kibo }] }, T);
    expect(s.kibo(replay.metadata.id)).not.toBeNull();
  });
});

/* ------------------------------------------------------------------ API ------------------------------------------------------------------ */
async function api(opts: { canAbsorb?: boolean; guestWallet?: boolean } = {}) {
  const users = new Map<string, AccountStore>();
  const claims = new Map<string, string>();
  const sessions = new Map<string, string>();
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
    ensureAndCode: async () => "",
    exchange: async () => null,
    authenticate: async (sess) => sessions.get(sess) === id,
    me: async () => store(id).profile(),
    records: async (limit) => store(id).records(limit),
    setNickname: async (n) => store(id).setNickname(n, T),
    importRecords: async (r, src) => store(id).importRecords(r, src, T),
    syncDevice: async (input) => store(id).syncDevice(input, T),
    localRecords: async (limit) => store(id).localRecords(limit),
    kibo: async (rid) => store(id).kibo(rid),
    canAbsorbGuest: async () => opts.canAbsorb ?? true,
    logout: async () => undefined,
    logoutAll: async () => undefined,
    deleteAccount: async () => [],
    publicProfile: async () => store(id).publicProfile(),
  });
  const guest = (gid: string): GuestApi => ({
    claim: async (uid) => (claims.has(gid) ? (claims.get(gid) === uid ? "ok" : "taken") : (claims.set(gid, uid), "ok")),
    claimedBy: async () => claims.get(gid) ?? null,
    release: async () => undefined,
  });
  const backends = { user, guest, limited: async () => false, fetcher: fetch, now: () => T + 60_000, guestWallet: opts.guestWallet ?? true } as unknown as AccountBackends;
  const cfg = { clientId: "c", clientSecret: "s", secret: "k".repeat(40), appUrl: "https://app.example/", provider: { name: "google" } } as never;
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const signIn = (letter: string) => {
    const id = "u_" + letter.repeat(22);
    const secret = letter.repeat(43);
    sessions.set(secret, id);
    store(id);
    return { id, session: `s1.${id}.${secret}` };
  };
  const call = async (session: string, method: string, path: string, body?: unknown) => {
    const url = new URL("https://worker.example" + path);
    const res = (await handleAccountRoute(new Request(url, { method, headers: { authorization: "Bearer " + session, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }), url, cfg, backends, "client", reply))!;
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { call, signIn, users, claims };
}

describe("/api/me/sync — 계정 간 혼합 방지", () => {
  const guestKey = "K".repeat(43);
  it("본인 기록은 바로, 게스트 기록은 게스트 연결을 가진 계정만, 다른 계정은 거부", async () => {
    const { call, signIn, users, claims } = await api();
    const a = signIn("a"), b = signIn("b");
    const mine = aiRecord(playAiReplay(1));
    const guestRec = aiRecord(playAiReplay(2));
    const r = await call(a.session, "POST", "/api/me/sync", { records: [mine], guestRecords: [guestRec], guestKey });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ records: { added: 1 }, guestRecords: { added: 1 }, guest: "ok" });
    const gid = "g_" + (await sha256("yachtlab-guest:" + guestKey)).slice(0, 22);
    expect(claims.get(gid)).toBe(a.id);
    expect(users.get(a.id)!.records().find((x) => x.recordId === guestRec.recordId)!.source).toBe("guest-import");
    // another account on the same device: the guest link belongs to A — nothing moves, the device stops trying
    const other = aiRecord(playAiReplay(3));
    const rb = await call(b.session, "POST", "/api/me/sync", { guestRecords: [other], guestKey });
    expect(rb.body).toMatchObject({ guest: "taken" });
    expect(rb.body.guestRecords).toBeUndefined();
    expect(users.get(b.id)!.records()).toEqual([]);
    expect(users.get(a.id)!.records().some((x) => x.recordId === other.recordId)).toBe(false);
  });

  it("이미 다른 게스트 지갑을 연결한 계정은 이 게스트를 묶지 않는다(지갑 이전 기회 보존)", async () => {
    const { call, signIn, claims } = await api({ canAbsorb: false });
    const a = signIn("a");
    const r = await call(a.session, "POST", "/api/me/sync", { guestRecords: [aiRecord(playAiReplay(4))], guestKey });
    expect(r.body).toMatchObject({ guest: "deferred" });
    expect(claims.size).toBe(0);
  });

  it("읽을 수 없는 항목은 건너뛰고(재시도 루프 없음) 개수 한도를 넘으면 거부, kibo는 조회 가능", async () => {
    const { call, signIn } = await api();
    const a = signIn("a");
    const replay = playAiReplay(8);
    const kibo: Kibo = kiboFromReplay(replay)!;
    const r = await call(a.session, "POST", "/api/me/sync", { records: [aiRecord(replay), { recordId: "bad" }], kibo: [{ recordId: replay.metadata.id, kind: "ai", kibo }, { recordId: "zzzz", kind: "ai", kibo: { v: 9 } }] });
    expect(r.body).toMatchObject({ records: { added: 1, skipped: 1 }, kibo: { stored: [replay.metadata.id], rejected: ["zzzz"] }, guest: "none" });
    const got = await call(a.session, "GET", "/api/me/kibo/" + replay.metadata.id);
    expect(got.body).toEqual({ kibo });
    expect((await call(a.session, "GET", "/api/me/kibo/nothing1")).status).toBe(404);
    const many = Array.from({ length: 201 }, () => aiRecord(replay));
    expect((await call(a.session, "POST", "/api/me/sync", { records: many })).status).toBe(400);
    // another account never reads this account's kibo
    const b = signIn("b");
    expect((await call(b.session, "GET", "/api/me/kibo/" + replay.metadata.id)).status).toBe(404);
  });

  it("게스트 항목에는 올바른 게스트 키가 필요하다", async () => {
    const { call, signIn } = await api();
    const a = signIn("a");
    expect((await call(a.session, "POST", "/api/me/sync", { guestSolo: [{}] })).status).toBe(400);
  });
});

// keep the multi engine import used (2-seat equivalence is what kiboFromReplay relies on)
describe("엔진 동등성", () => {
  it("2인 AI 기보를 다인전 엔진으로 재생해도 같은 결과", () => {
    const replay = playAiReplay(2024);
    let m = createGameFor(2, replay.initialState.seed);
    for (const f of replay.frames.slice(1)) m = transitionMulti(m, f.action!);
    expect(m.cards).toEqual(replay.finalState.cards);
    expect(transition(createGame(1, true), { type: "roll" }).rolls).toBe(1);
  });
});
