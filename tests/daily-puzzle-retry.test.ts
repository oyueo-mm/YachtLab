import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { dayStart } from "../src/daily/calendar";
import { DAILY_PUZZLE_RETRY, mockRetryReceipt } from "../src/daily/contract";
import { grade, type PuzzleResult } from "../src/daily/puzzles/types";
import { DailyPlayStore, type DailySql } from "../worker/src/daily";
import { handleDailyRoute, retryKeyHidden, puzzlesOf, type DailyDeps, type DailyUserApi } from "../worker/src/daily-api";

/** PUZZLE-AD-RETRY: a wrong puzzle may be answered once more after a (test) rewarded ad; tickets, caps and replays. */
function sqlite(db = new DatabaseSync(":memory:")): DailySql {
  let depth = 0;
  return {
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*(select|pragma)/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      if (depth) return fn();
      depth++;
      db.exec("BEGIN");
      try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } finally { depth--; }
    },
  };
}
const DATE = "2026-12-05";
const T0 = dayStart(DATE) + 3600_000;
const ps = puzzlesOf(DATE);
const answerOf = (p: (typeof ps)[number], correct: boolean): PuzzleResult => {
  const key = correct ? p.key.best[0] : p.key.values.find((v) => !p.key.best.includes(v.key))!.key;
  return { puzzleId: p.id, answer: key, ...grade(p.key, key)!, at: T0 };
};
const fresh = () => { const s = new DailyPlayStore(sqlite()); s.init(); return s; };

describe("재도전 저장소", () => {
  it("틀린 첫 답 뒤에만 티켓이 열리고, 광고 시청 전에는 두 번째 답이 반영되지 않는다", () => {
    const s = fresh();
    expect(s.retryStart(DATE, ps[1].id, "t1", T0, 2)).toEqual({ ok: false, code: "NOT_RETRYABLE" });
    s.answerPuzzle(DATE, answerOf(ps[1], false));
    expect(s.retryStart(DATE, ps[1].id, "t1", T0, 2)).toEqual({ ok: true, ticket: "t1", state: "issued" });
    // before the claim the stored (wrong) result stays
    const early = s.answerPuzzle(DATE, answerOf(ps[1], true));
    expect(early.result.correct).toBe(false);
    expect(early.retried).toBeUndefined();
  });
  it("티켓은 같은 문제에 대해 다시 열어도 같고, 맞는 티켓만 시청 시간 뒤에 인정된다", () => {
    const s = fresh();
    s.answerPuzzle(DATE, answerOf(ps[1], false));
    s.retryStart(DATE, ps[1].id, "t1", T0, 2);
    expect(s.retryStart(DATE, ps[1].id, "t2", T0 + 1, 2)).toMatchObject({ ok: true, ticket: "t1" });
    expect(s.retryClaim(ps[1].id, "wrong", T0 + 9999, 3000)).toEqual({ ok: false, code: "NO_TICKET" });
    expect(s.retryClaim(ps[1].id, "t1", T0 + 2999, 3000)).toEqual({ ok: false, code: "TOO_EARLY" });
    expect(s.retryClaim(ps[1].id, "t1", T0 + 3000, 3000)).toEqual({ ok: true });
    expect(s.retryClaim(ps[1].id, "t1", T0 + 9000, 3000)).toEqual({ ok: true });
    expect(s.retryInfo(DATE, [ps[1].id]).states[ps[1].id]).toBe("claimed");
  });
  it("시청 뒤 한 번만 다시 답할 수 있고, 그 뒤에는 고정된다", () => {
    const s = fresh();
    s.answerPuzzle(DATE, answerOf(ps[2], false));
    s.retryStart(DATE, ps[2].id, "t", T0, 2);
    s.retryClaim(ps[2].id, "t", T0 + 4000, 3000);
    const again = s.answerPuzzle(DATE, { ...answerOf(ps[2], true), at: T0 + 5000 });
    expect(again).toMatchObject({ first: false, retried: true });
    expect(again.result.correct).toBe(true);
    expect(s.puzzleResults([ps[2].id])[0].correct).toBe(true);
    expect(s.retryInfo(DATE, [ps[2].id]).states[ps[2].id]).toBe("used");
    // a third submission neither changes nor re-opens anything
    const third = s.answerPuzzle(DATE, answerOf(ps[2], false));
    expect(third.result.correct).toBe(true);
    expect(third.retried).toBeUndefined();
    expect(s.retryStart(DATE, ps[2].id, "x", T0, 2)).toEqual({ ok: false, code: "NOT_RETRYABLE" });
  });
  it("오답 재도전은 기회를 소모하고, 한 번 더는 없다", () => {
    const s = fresh();
    s.answerPuzzle(DATE, answerOf(ps[0], false));
    s.retryStart(DATE, ps[0].id, "t", T0, 2);
    s.retryClaim(ps[0].id, "t", T0 + 4000, 3000);
    expect(s.answerPuzzle(DATE, answerOf(ps[0], false))).toMatchObject({ retried: true });
    expect(s.retryStart(DATE, ps[0].id, "u", T0, 2)).toEqual({ ok: false, code: "ALREADY_USED" });
    expect(s.retryClaim(ps[0].id, "t", T0 + 9000, 3000)).toEqual({ ok: false, code: "ALREADY_USED" });
  });
  it("하루 상한(광고 빈도): 날짜별 티켓 수가 perDay를 넘지 못한다", () => {
    const s = fresh();
    const per = DAILY_PUZZLE_RETRY.perDay;
    for (let i = 0; i < per + 1; i++) s.answerPuzzle(DATE, answerOf(ps[i % ps.length], false));
    const ids = ps.slice(0, per + 1).map((p) => p.id);
    expect(new Set(ids).size).toBe(Math.min(ps.length, per + 1));
    let opened = 0;
    for (const id of ids) { const r = s.retryStart(DATE, id, "t" + id, T0, per); if (r.ok) opened++; else expect(r.code).toBe("LIMIT"); }
    expect(opened).toBe(Math.min(per, ids.length));
  });
});

describe("재도전 포기·키 공개 순서", () => {
  it("포기하면 재도전이 사라지고 하루 상한 칸을 쓰지 않는다", () => {
    const s = fresh();
    s.answerPuzzle(DATE, answerOf(ps[0], false));
    expect(s.retryForfeit(DATE, ps[0].id, T0)).toEqual({ ok: true });
    expect(s.retryForfeit(DATE, ps[0].id, T0)).toEqual({ ok: true });
    expect(s.retryStart(DATE, ps[0].id, "t", T0, 2)).toEqual({ ok: false, code: "ALREADY_USED" });
    expect(s.retryInfo(DATE, [ps[0].id])).toEqual({ states: { [ps[0].id]: "used" }, opened: 0 });
    expect(s.retryForfeit(DATE, ps[1].id, T0)).toEqual({ ok: false, code: "NOT_RETRYABLE" });
  });
  it("키는 재도전이 남아 있는 동안만 숨긴다", () => {
    const info = (states: Record<string, string>, opened: number) => ({ states, opened });
    expect(retryKeyHidden(null, "p", false)).toBe(false);
    expect(retryKeyHidden(info({}, 0), "p", false)).toBe(true);
    expect(retryKeyHidden(info({}, 0), "p", true)).toBe(false);
    expect(retryKeyHidden(info({ p: "issued" }, 2), "p", false)).toBe(true);
    expect(retryKeyHidden(info({ p: "claimed" }, 2), "p", false)).toBe(true);
    expect(retryKeyHidden(info({ p: "used" }, 0), "p", false)).toBe(false);
    expect(retryKeyHidden(info({}, DAILY_PUZZLE_RETRY.perDay), "p", false)).toBe(false);
  });
});

describe("재도전 경로", () => {
  const store = fresh();
  let nowMs = T0;
  const user = {
    dailyPuzzleResults: async (ids: string[]) => store.puzzleResults(ids),
    dailyAnswer: async (date: string, r: PuzzleResult) => ({ ...store.answerPuzzle(date, r), reward: null }),
    dailyRetryInfo: async (d: string, ids: string[]) => store.retryInfo(d, ids),
    dailyRetryStart: async (d: string, id: string, per: number) => store.retryStart(d, id, "ticket-1", nowMs, per),
    dailyRetryClaim: async (id: string, tk: string, ms: number) => store.retryClaim(id, tk, nowMs, ms),
    dailyRetryForfeit: async (d: string, id: string) => store.retryForfeit(d, id, nowMs),
  } as unknown as DailyUserApi;
  const deps = (mode: "mock" | null, signedIn = true): DailyDeps => ({
    secretFor: () => "s".repeat(40), now: () => nowMs, rewards: true, puzzleRetry: mode,
    me: async () => (signedIn ? { userId: "u1" } : null), user: () => user,
    board: () => ({ puzzleFlags: async () => ({}), puzzleAnswered: async () => undefined }) as never,
    limited: () => false, clientKey: async () => "c", reply: (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  });
  const call = async (d: DailyDeps, path: string, body?: Record<string, unknown>) => {
    const res = await handleDailyRoute(new Request("http://x" + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), new URL("http://x" + path), d, async () => (body ?? {}) as Record<string, unknown>);
    return { status: res!.status, body: (await res!.json()) as Record<string, any> };
  };
  const wrong = (p: (typeof ps)[number]) => p.key.values.find((v) => !p.key.best.includes(v.key))!.key;
  it("꺼져 있으면 404, 로그인이 없으면 401, 맞힌 문제나 지난 날은 거절한다", async () => {
    expect((await call(deps(null), "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: ps[0].id })).status).toBe(404);
    expect((await call(deps("mock", false), "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: ps[0].id })).status).toBe(401);
    expect((await call(deps("mock"), "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: ps[0].id })).body.error.code).toBe("NOT_RETRYABLE");
    const closed = { ...deps("mock"), now: () => dayStart(DATE) + 3 * 86_400_000 };
    expect((await call(closed, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: ps[0].id })).status).toBe(409);
  });
  it("오답 → 시작 → 너무 이른 완료 거절 → 완료 → 같은 문제를 다시 풀면 정답이 인정된다", async () => {
    const d = deps("mock");
    const p = ps[1];
    const first = await call(d, "/api/daily/puzzles/answer", { date: DATE, puzzleId: p.id, answer: wrong(p) });
    expect(first.body.key).toBeNull();
    const list0 = await call(d, `/api/daily/puzzles?date=${DATE}`);
    expect(list0.body.retry).toMatchObject({ mode: "mock", perDay: DAILY_PUZZLE_RETRY.perDay, left: DAILY_PUZZLE_RETRY.perDay });
    expect(list0.body.puzzles.find((x: any) => x.question.id === p.id).retry).toBe("available");
    expect(list0.body.puzzles.find((x: any) => x.question.id === p.id).key).toBeNull();
    const started = await call(d, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: p.id });
    expect(started.status).toBe(200);
    const early = await call(d, "/api/daily/puzzles/retry/claim", { date: DATE, puzzleId: p.id, ticket: "ticket-1", receipt: mockRetryReceipt("ticket-1") });
    expect(early.body.error.code).toBe("TOO_EARLY");
    nowMs += DAILY_PUZZLE_RETRY.minWatchMs + 1;
    expect((await call(d, "/api/daily/puzzles/retry/claim", { date: DATE, puzzleId: p.id, ticket: "forged", receipt: mockRetryReceipt("forged") })).status).toBe(404);
    expect((await call(d, "/api/daily/puzzles/retry/claim", { date: DATE, puzzleId: p.id, ticket: "ticket-1", receipt: "mock-receipt:other" })).body.error.code).toBe("BAD_RECEIPT");
    expect((await call(d, "/api/daily/puzzles/retry/claim", { date: DATE, puzzleId: p.id, ticket: "ticket-1", receipt: mockRetryReceipt("ticket-1") })).status).toBe(200);
    const retry = await call(d, "/api/daily/puzzles/answer", { date: DATE, puzzleId: p.id, answer: p.key.best[0] });
    expect(retry.body).toMatchObject({ first: false, retried: true, result: { correct: true } });
    expect(retry.body.key).not.toBeNull();
    const list1 = await call(d, `/api/daily/puzzles?date=${DATE}`);
    expect(list1.body.puzzles.find((x: any) => x.question.id === p.id)).toMatchObject({ result: { correct: true }, retry: "used" });
    expect(list1.body.retry.left).toBe(DAILY_PUZZLE_RETRY.perDay - 1);
  });
});
