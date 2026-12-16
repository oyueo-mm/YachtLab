import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { categories } from "../src/engine";
import { dayStart } from "../src/daily/calendar";
import { ACHIEVEMENTS_V3 } from "../src/economy/live/config";
import { DAILY_PUZZLE_REWARDS, DAILY_PUZZLE_RETRY, mockRetryReceipt } from "../src/daily/contract";

/** PUZZLE-AD-RETRY in the real Workers runtime: test ad → one more answer → coins once; off by default. */
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-03";
const OFFSET = dayStart(DATE) + 3600_000 - Date.now();
const SECRET = "worker-test-daily-secret-".padEnd(48, "z");
let on: LocalWorker, off: LocalWorker;
let idp: FakeIdp;
const base = { ALLOWED_ORIGINS: ORIGIN, CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on" };
beforeAll(async () => {
  idp = await startFakeIdp();
  const v = { ...base, TEST_OIDC_ISSUER: idp.issuer, DAILY: "on", DAILY_SECRET: SECRET, DAILY_TEST_OFFSET_MS: String(OFFSET), RETENTION: "on" };
  [on, off] = await Promise.all([startLocalWorker({ ...v, DAILY_PUZZLE_RETRY: "mock" }), startLocalWorker(v)]);
}, 180_000);
afterAll(async () => {
  await Promise.all([on?.stop(), off?.stop()]);
  idp?.close();
});
const call = async (w: LocalWorker, session: string | null, path: string, body?: unknown) => {
  const r = await fetch(w.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
const anyAnswer = (q: any) => (q.objective === "probability" ? "o:" + q.choices[0].id : q.position.rollsLeft > 0 ? "k:" : "s:" + categories.find((c) => q.position.card[c] === undefined));
const coins = async (w: LocalWorker, s: string) => { const b = (await call(w, s, "/api/me/economy")).body; return (b.wallet ?? b.snapshot?.wallet ?? b.economy?.wallet)?.coins as number; };
/** The key is withheld after a wrong first answer while a retry is open; a throw-away probe gives the retry up to read it. */
const probeKey = async (probe: string, id: string, q: any) => {
  const r = await call(on, probe, "/api/daily/puzzles/answer", { date: DATE, puzzleId: id, answer: anyAnswer(q) });
  if (r.body.key) return r.body.key;
  return (await call(on, probe, "/api/daily/puzzles/retry/forfeit", { date: DATE, puzzleId: id })).body.key;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("PUZZLE-AD-RETRY (테스트 광고)", () => {
  it("기본(변수 없음)에서는 재도전 경로가 없다", async () => {
    const s = await fakeLogin(off.url, idp, "retry-off", ORIGIN, "198.51.100.41");
    const list = await call(off, s, `/api/daily/puzzles?date=${DATE}`);
    expect(list.body.retry).toBeUndefined();
    expect((await call(off, s, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: list.body.puzzles[0].question.id })).status).toBe(404);
  }, 240_000);

  it("오답 → 광고 → 한 번 더 답해 맞히면 그 난이도 코인을 한 번만 받고, 셋 다 맞히면 전체 클리어도 한 번", async () => {
    const s = await fakeLogin(on.url, idp, "retry-a", ORIGIN, "198.51.100.42");
    const list = await call(on, s, `/api/daily/puzzles?date=${DATE}`);
    expect(list.body.retry).toMatchObject({ mode: "mock", perDay: DAILY_PUZZLE_RETRY.perDay, left: DAILY_PUZZLE_RETRY.perDay });
    // the keys come from a throw-away account
    const probe = await fakeLogin(on.url, idp, "retry-probe", ORIGIN, "198.51.100.43");
    const keys: Record<string, any> = {};
    for (const it of list.body.puzzles) keys[it.question.id] = await probeKey(probe, it.question.id, it.question);
    const start = await coins(on, s);
    const [a, b, c] = list.body.puzzles.map((x: any) => x.question);
    const wrongOf = (id: string) => keys[id].values.find((v: any) => !keys[id].best.includes(v.key)).key;
    // b: wrong first
    const w = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: b.id, answer: wrongOf(b.id) });
    expect(w.body.result.correct).toBe(false);
    expect(w.body.key).toBeNull(); // the answer is not revealed while a retry is open
    expect((await call(on, s, `/api/daily/puzzles?date=${DATE}`)).body.puzzles.find((x: any) => x.question.id === b.id).key).toBeNull();
    expect(await coins(on, s)).toBe(start);
    // answering again before any ad changes nothing
    expect((await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: b.id, answer: keys[b.id].best[0] })).body.result.correct).toBe(false);
    const t = await call(on, s, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: b.id });
    expect(t.status).toBe(200);
    const claim = (receipt: string) => call(on, s, "/api/daily/puzzles/retry/claim", { date: DATE, puzzleId: b.id, ticket: t.body.ticket, receipt });
    expect((await claim(mockRetryReceipt(t.body.ticket))).body.error?.code).toBe("TOO_EARLY");
    await sleep(DAILY_PUZZLE_RETRY.minWatchMs + 300);
    expect((await claim("mock-receipt:nope")).body.error?.code).toBe("BAD_RECEIPT");
    expect((await claim(mockRetryReceipt(t.body.ticket))).status).toBe(200);
    // the retry: correct → normal coins once
    const r = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: b.id, answer: keys[b.id].best[0] });
    expect(r.body).toMatchObject({ first: false, retried: true, result: { correct: true } });
    expect(r.body.key).not.toBeNull();
    expect(r.body.reward?.coins).toBe(DAILY_PUZZLE_REWARDS[b.level as "normal"]);
    const dup = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: b.id, answer: keys[b.id].best[0] });
    expect(dup.body.reward ?? null).toBeNull();
    // the other two (first answers) complete the set: all-clear exactly once
    const ra = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: a.id, answer: keys[a.id].best[0] });
    const rc = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: c.id, answer: keys[c.id].best[0] });
    expect([ra, rc].filter((x) => x.body.reward?.allClear > 0)).toHaveLength(1);
    // 95 of puzzle coins plus the one-time achievements of the first correct answer and the first cleared day (QUEST-ACHIEVE-EXPAND-1)
    const ach = (id: string) => ACHIEVEMENTS_V3.find((a) => a.id === id)!.coins;
    expect((await coins(on, s)) - start).toBe(95 + ach("pz.1") + ach("pz.clr.1"));
    // a retry that was used cannot be opened again
    expect((await call(on, s, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: b.id })).status).toBe(409);
  }, 240_000);

  it("오답 재도전도 한 번뿐이고 코인은 없다", async () => {
    const s = await fakeLogin(on.url, idp, "retry-b", ORIGIN, "198.51.100.44");
    const list = await call(on, s, `/api/daily/puzzles?date=${DATE}`);
    const probe = await fakeLogin(on.url, idp, "retry-probe2", ORIGIN, "198.51.100.45");
    const q = list.body.puzzles[0].question;
    const key = await probeKey(probe, q.id, q);
    const wrong = key.values.find((v: any) => !key.best.includes(v.key)).key;
    const start = await coins(on, s);
    await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: wrong });
    const t = await call(on, s, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: q.id });
    await sleep(DAILY_PUZZLE_RETRY.minWatchMs + 300);
    expect((await call(on, s, "/api/daily/puzzles/retry/claim", { date: DATE, puzzleId: q.id, ticket: t.body.ticket, receipt: mockRetryReceipt(t.body.ticket) })).status).toBe(200);
    const r = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: wrong });
    expect(r.body).toMatchObject({ retried: true, result: { correct: false } });
    expect(r.body.reward ?? null).toBeNull();
    expect(r.body.key).not.toBeNull(); // spent retry: the key opens
    expect((await call(on, s, "/api/daily/puzzles/retry/start", { date: DATE, puzzleId: q.id })).body.error.code).toBe("ALREADY_USED");
    expect(await coins(on, s)).toBe(start);
  }, 240_000);
});
