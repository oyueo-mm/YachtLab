import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { categories } from "../src/engine";
import { dayStart } from "../src/daily/calendar";
import { ACHIEVEMENTS_V3 } from "../src/economy/live/config";
import { sealKeys, toB64 } from "../src/daily/puzzles/sealed";
import { DAILY_PUZZLE_REWARDS, DAILY_PUZZLE_SLOT4_FROM } from "../src/daily/contract";

/**
 * PUZZLE-4 in the real Workers runtime (wrangler dev --local, ECONOMY + RETENTION on), on the activation day: four puzzles
 * (쉬움·보통·보통·어려움), the second 보통 pays like the first under its own grant id, the all-clear bonus once for four correct,
 * no double payout, and the day before still has exactly three.
 */
const ORIGIN = "http://127.0.0.1:5173";
const DATE = DAILY_PUZZLE_SLOT4_FROM!;
const SECRET = "worker-test-daily-secret-".padEnd(48, "z");
const BEFORE = "2026-12-16";
const OFFSET = dayStart(DATE) + 3600_000 - Date.now();
let w: LocalWorker;
let idp: FakeIdp;
beforeAll(async () => {
  idp = await startFakeIdp();
  w = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on",
    TEST_OIDC_ISSUER: idp.issuer, DAILY: "on", DAILY_SECRET: SECRET, DAILY_TEST_OFFSET_MS: String(OFFSET), RETENTION: "on" });
}, 180_000);
afterAll(async () => { await w?.stop(); idp?.close(); });
const call = async (session: string | null, path: string, body?: unknown) => {
  const r = await fetch(w.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
const anyAnswer = (q: any) => (q.objective === "probability" ? "o:" + q.choices[0].id : q.position.rollsLeft > 0 ? "k:" : "s:" + categories.find((c) => q.position.card[c] === undefined));
const coins = async (s: string) => { const b = (await call(s, "/api/me/economy")).body; return (b.wallet ?? b.snapshot?.wallet ?? b.economy?.wallet)?.coins as number; };

/** QUEST-ACHIEVE-EXPAND-1: coins of a one-time achievement unlocked by these answers. */
const ach = (id: string) => ACHIEVEMENTS_V3.find((a) => a.id === id)!.coins;
describe("PUZZLE-4 4번째 문제 (실제 Worker)", () => {
  it("PUZZLE-SEAL-1: workerd가 Node와 같은 공개 키를 만들고 비밀은 내보내지 않는다", async () => {
    const keys = await sealKeys(SECRET);
    const r = await call(null, "/api/daily/puzzle-key");
    expect(r.body).toEqual({ scheme: "yachtlab/puzzle-seal@1", kid: keys.kid, publicKey: toB64(keys.publicKey) });
  }, 60_000);

  it("활성화 날짜는 4문제(쉬움·보통·보통·어려움), 전날은 3문제", async () => {
    const s = await fakeLogin(w.url, idp, "p4-list", ORIGIN, "198.51.100.51");
    const list = await call(s, `/api/daily/puzzles?date=${DATE}`);
    expect(list.body.puzzles.map((x: any) => x.question.level)).toEqual(["intro", "normal", "normal", "advanced"]);
    expect(list.body.puzzles[2].question.id).toBe(`${DATE}-normal2`);
    expect(list.body.rewards).toMatchObject({ enabled: true, ...DAILY_PUZZLE_REWARDS });
    const before = await call(s, `/api/daily/puzzles?date=${BEFORE}`);
    expect(before.body.puzzles.map((x: any) => x.question.level)).toEqual(["intro", "normal", "advanced"]);
    const today = await call(s, "/api/daily/today");
    expect(today.body.puzzles).toHaveLength(4);
  }, 240_000);

  it("네 문제를 모두 맞히면 10+20+20+35에 전체 클리어 +30을 한 번, 합계 115", async () => {
    const s = await fakeLogin(w.url, idp, "p4-all", ORIGIN, "198.51.100.52");
    const probe = await fakeLogin(w.url, idp, "p4-probe", ORIGIN, "198.51.100.53");
    const list = await call(s, `/api/daily/puzzles?date=${DATE}`);
    const best: Record<string, string> = {};
    for (const it of list.body.puzzles) best[it.question.id] = (await call(probe, "/api/daily/puzzles/answer", { date: DATE, puzzleId: it.question.id, answer: anyAnswer(it.question) })).body.key.best[0];
    const start = await coins(s);
    const rewards: any[] = [];
    for (const it of list.body.puzzles) {
      const q = it.question;
      const r = await call(s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: best[q.id] });
      expect(r.body.result.correct).toBe(true);
      expect(r.body.reward?.coins).toBe(DAILY_PUZZLE_REWARDS[q.level as "intro" | "normal" | "advanced"]);
      rewards.push(r.body.reward);
      // a repeat pays nothing
      expect((await call(s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: best[q.id] })).body.reward ?? null).toBeNull();
    }
    expect(rewards.map((r) => r.allClear)).toEqual([0, 0, 0, DAILY_PUZZLE_REWARDS.allClear]);
    expect((await coins(s)) - start).toBe(115 + ach("pz.1") + ach("pz.clr.1")); // plus the one-time achievements
    // reloading changes nothing
    await call(s, "/api/daily/today");
    expect((await coins(s)) - start).toBe(115 + ach("pz.1") + ach("pz.clr.1")); // plus the one-time achievements
  }, 240_000);

  it("두 번째 보통만 맞히면 20코인이고 전체 클리어는 없다 (같은 난이도 지급 ID 분리)", async () => {
    const s = await fakeLogin(w.url, idp, "p4-second", ORIGIN, "198.51.100.54");
    const probe = await fakeLogin(w.url, idp, "p4-probe2", ORIGIN, "198.51.100.55");
    const q = (await call(s, `/api/daily/puzzles?date=${DATE}`)).body.puzzles[2].question;
    const key = (await call(probe, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: anyAnswer(q) })).body.key;
    const start = await coins(s);
    const r = await call(s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: key.best[0] });
    expect(r.body.reward).toEqual({ coins: 20, allClear: 0 });
    // the first 보통 of the same account still pays on its own
    const first = (await call(s, `/api/daily/puzzles?date=${DATE}`)).body.puzzles[1].question;
    const key1 = (await call(probe, "/api/daily/puzzles/answer", { date: DATE, puzzleId: first.id, answer: anyAnswer(first) })).body.key;
    const r1 = await call(s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: first.id, answer: key1.best[0] });
    expect(r1.body.reward).toEqual({ coins: 20, allClear: 0 });
    expect((await coins(s)) - start).toBe(40 + ach("pz.1")); // plus the first-answer achievement
  }, 240_000);
});
