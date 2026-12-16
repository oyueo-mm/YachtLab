import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { categories, score } from "../src/engine";
import { dayStart } from "../src/daily/calendar";
import { ACHIEVEMENTS_V3 } from "../src/economy/live/config";
import { DAILY_CHALLENGE_REWARDS, DAILY_PUZZLE_REWARDS } from "../src/daily/contract";

/**
 * DAILY-REWARD-1 in the real Workers runtime (wrangler dev --local, ECONOMY + RETENTION on): first-correct puzzle coins per
 * level, the all-clear bonus, no double payout, nothing for wrong answers / a Worker with RETENTION off.
 */
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-03";
const OFFSET = dayStart(DATE) + 3600_000 - Date.now();
const SECRET = "worker-test-daily-secret-".padEnd(48, "z");
let on: LocalWorker, off: LocalWorker;
let idp: FakeIdp;
const base = { ALLOWED_ORIGINS: ORIGIN, CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on" };
beforeAll(async () => {
  idp = await startFakeIdp();
  const v = { ...base, TEST_OIDC_ISSUER: idp.issuer, DAILY: "on", DAILY_SECRET: SECRET, DAILY_TEST_OFFSET_MS: String(OFFSET) };
  [on, off] = await Promise.all([startLocalWorker({ ...v, RETENTION: "on", DAILY_RANKING: "on", DAILY_EXTRAS: "on" }), startLocalWorker({ ...v, RETENTION: "off" })]);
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
/** QUEST-ACHIEVE-EXPAND-1: the first Today's Yacht day / puzzle answer / cleared day also unlock a new achievement once (paid on top of the daily coins). */
const ach = (id: string) => ACHIEVEMENTS_V3.find((a) => a.id === id)!.coins;
const coins = async (w: LocalWorker, s: string) => { const b = (await call(w, s, "/api/me/economy")).body; return (b.wallet ?? b.snapshot?.wallet ?? b.economy?.wallet)?.coins as number; };

describe("DAILY-REWARD-1 오늘의 퍼즐 보상", () => {
  it("정답 첫 채점만 난이도별로 지급하고, 셋 모두 맞히면 전체 클리어 보너스를 한 번 더한다", async () => {
    const s = await fakeLogin(on.url, idp, "reward-a", ORIGIN, "198.51.100.31");
    const start = await coins(on, s);
    expect(Number.isFinite(start), JSON.stringify((await call(on, s, "/api/me/economy")).body).slice(0, 300)).toBe(true);
    const list = await call(on, s, `/api/daily/puzzles?date=${DATE}`);
    expect(list.body.rewards).toMatchObject({ enabled: true, ...DAILY_PUZZLE_REWARDS });
    const got: Record<string, any> = {};
    let paid = 0;
    // the key is only sent after answering, so a throw-away account learns the best actions first
    const probe = await fakeLogin(on.url, idp, "reward-probe", ORIGIN, "198.51.100.32");
    const best: Record<string, string> = {};
    for (const it of list.body.puzzles) {
      const q = it.question;
      const r = await call(on, probe, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: anyAnswer(q) });
      expect(r.status).toBe(200);
      best[q.id] = r.body.key.best[0];
    }
    const levels: string[] = [];
    for (const it of list.body.puzzles) {
      const q = it.question;
      const r = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: best[q.id] });
      expect(r.status).toBe(200);
      expect(r.body.result.correct).toBe(true);
      const coinsPaid = DAILY_PUZZLE_REWARDS[q.level as "intro" | "normal" | "advanced"];
      expect(r.body.reward?.coins).toBe(coinsPaid);
      paid += coinsPaid;
      levels.push(q.level);
      got[q.id] = r.body.reward;
      const dup = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: best[q.id] });
      expect(dup.body.first).toBe(false);
      expect(dup.body.reward ?? null).toBeNull(); // no second payout
    }
    expect(new Set(levels).size).toBe(3);
    const last = Object.values(got).at(-1);
    expect(last.allClear).toBe(DAILY_PUZZLE_REWARDS.allClear);
    expect(Object.values(got).filter((g: any) => g.allClear > 0)).toHaveLength(1);
    paid += DAILY_PUZZLE_REWARDS.allClear;
    expect(paid).toBe(95);
    expect((await coins(on, s)) - start).toBe(95 + ach("pz.1") + ach("pz.clr.1"));
  }, 240_000);

  it("오답은 지급하지 않고, 이후 맞혀도 첫 채점이 아니라 지급하지 않는다", async () => {
    const s = await fakeLogin(on.url, idp, "reward-wrong", ORIGIN, "198.51.100.33");
    const start = await coins(on, s);
    const list = await call(on, s, `/api/daily/puzzles?date=${DATE}`);
    const q = list.body.puzzles.find((x: any) => x.question.objective === "probability")?.question ?? list.body.puzzles[0].question;
    // whatever the first answer grades as, the second submission of the same puzzle never pays
    const r1 = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: anyAnswer(q) });
    expect(r1.status).toBe(200);
    const after1 = await coins(on, s);
    expect(after1 - start).toBe(r1.body.result.correct ? DAILY_PUZZLE_REWARDS[q.level as "intro" | "normal" | "advanced"] + ach("pz.1") : 0);
    const r2 = await call(on, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: r1.body.key.best[0] });
    expect(r2.body.first).toBe(false);
    expect(await coins(on, s)).toBe(after1);
  }, 240_000);

  it("RETENTION이 꺼진 Worker는 보상을 보이지도 지급하지도 않는다(비상 정지)", async () => {
    const s = await fakeLogin(off.url, idp, "reward-off", ORIGIN, "198.51.100.34");
    const list = await call(off, s, `/api/daily/puzzles?date=${DATE}`);
    expect(list.body.rewards.enabled).toBe(false);
    const q = list.body.puzzles[0].question;
    const r = await call(off, s, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: anyAnswer(q) });
    expect(r.status).toBe(200);
    expect(r.body.reward ?? null).toBeNull();
  }, 240_000);

  it("무료 도전 완료마다 10·5·5코인을 한 번씩만, 연습은 0", async () => {
    const s = await fakeLogin(on.url, idp, "reward-challenge", ORIGIN, "198.51.100.36");
    const start = await coins(on, s);
    const play = async (mode: "official" | "practice" | "extra1" | "extra2") => {
      let r = await call(on, s, "/api/daily/start", { date: DATE, mode });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      let v = r.body.attempt.state;
      while (!v.done) {
        const open = categories.filter((c) => v.card[c] === undefined);
        const c = open.reduce((b, x) => (score(v.dice, x) > score(v.dice, b) ? x : b), open[0]);
        r = await call(on, s, "/api/daily/play", { date: DATE, mode, seq: v.seq, step: { t: "score", c } });
        expect(r.status).toBe(200);
        v = r.body.attempt.state;
      }
    };
    await play("official");
    await call(on, s, "/api/daily/today"); // later calls retry the after-completion steps
    // plus the first-day achievement (and the 200+ one when this greedy run scored that high)
    const first = (await coins(on, s)) - start - DAILY_CHALLENGE_REWARDS.official;
    expect([ach("dy.1"), ach("dy.1") + ach("dy.s200.1")]).toContain(first);
    expect((await call(on, s, "/api/daily/start", { date: DATE, mode: "practice" })).body.error?.code).toBe("PRACTICE_OFF");
    await call(on, s, "/api/daily/today");
    expect((await coins(on, s)) - start - first).toBe(DAILY_CHALLENGE_REWARDS.official); // practice pays nothing
    await play("extra1");
    await play("extra2");
    await call(on, s, "/api/daily/today");
    const total = DAILY_CHALLENGE_REWARDS.official + DAILY_CHALLENGE_REWARDS.extra1 + DAILY_CHALLENGE_REWARDS.extra2;
    expect((await coins(on, s)) - start - first).toBe(total);
    await call(on, s, "/api/daily/today");
    expect((await coins(on, s)) - start - first).toBe(total);
  }, 240_000);
});
