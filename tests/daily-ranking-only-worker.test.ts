import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { categories, score, total, type Category } from "../src/engine";
import { closesAt, dayStart } from "../src/daily/calendar";
import { commitmentOf, deriveDayKey } from "../src/daily/tape";
import { fromHex } from "../src/daily/sha256";
import { replayLog } from "../src/daily/game";

/**
 * 오늘의 요트 in the real Workers runtime (wrangler dev --local, UserStore + DailyBoard objects, migration v5)
 * with a FAKE local sign-in. The daily clock is shifted to 2026-12-03 01:00 KST (DAILY_TEST_OFFSET_MS,
 * loopback only) so the test does not depend on today's date.
 */
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-03";
const OFFSET = dayStart(DATE) + 3600_000 - Date.now();
const ADMIN = "a".repeat(40);
const SECRET = "worker-test-daily-secret-".padEnd(48, "z");
let worker: LocalWorker;
let idp: FakeIdp;
const base = { ALLOWED_ORIGINS: ORIGIN, CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", ECONOMY: "on" };
beforeAll(async () => {
  idp = await startFakeIdp();
  // (the flag-off state is covered by tests/ui/daily.spec.ts and by the default wrangler.toml value)
  worker = await startLocalWorker({ ...base, TEST_OIDC_ISSUER: idp.issuer, DAILY: "on", DAILY_RANKING: "on", DAILY_NEW_ACCOUNTS_RANKED: "on", DAILY_SECRET: SECRET, DAILY_TEST_OFFSET_MS: String(OFFSET), DAILY_PRACTICE_PER_DAY: "2" });
}, 180_000);
afterAll(async () => {
  await worker?.stop();
  idp?.close();
});

const call = async (w: LocalWorker, session: string | null, path: string, body?: unknown) => {
  const r = await fetch(w.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, cache: r.headers.get("cache-control"), body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
type View = { round: number; rolls: number; dice: number[]; card: Partial<Record<Category, number>>; seq: number; done: boolean; score: number };

/** Plays an official/practice attempt to the end through the API; checks every server score against the dice it showed. */
async function playThrough(w: LocalWorker, s: string, mode: "official" | "practice", start: View) {
  let v = start;
  while (!v.done) {
    if (v.rolls === 1) {
      const counts = [0, 0, 0, 0, 0, 0, 0];
      v.dice.forEach((x) => counts[x]++);
      const face = counts.indexOf(Math.max(...counts));
      const keep = v.dice.reduce((m, x, i) => (x === face ? m | (1 << i) : m), 0);
      const r = await call(w, s, "/api/daily/play", { date: DATE, mode, seq: v.seq, step: { t: "roll", keep } });
      expect(r.status).toBe(200);
      const nv = r.body.attempt.state as View;
      v.dice.forEach((x, i) => keep & (1 << i) && expect(nv.dice[i]).toBe(x)); // held dice stay
      v = nv;
    }
    const open = categories.filter((c) => v.card[c] === undefined);
    const c = open.reduce((b, x) => (score(v.dice, x) > score(v.dice, b) ? x : b), open[0]);
    // a forged "points" field is ignored: the server scores the dice it rolled
    const r = await call(w, s, "/api/daily/play", { date: DATE, mode, seq: v.seq, step: { t: "score", c, points: 50 } });
    expect(r.status).toBe(200);
    const nv = r.body.attempt.state as View;
    expect(nv.card[c]).toBe(score(v.dice, c));
    v = nv;
  }
  expect(v.score).toBe(total(v.card));
  return v;
}

describe("DAILY-NEXT-1 (DAILY_RANKING=on, DAILY_EXTRAS 없음, wrangler dev)", () => {
  it("순위만 켜지고 추가 도전·최고 기록·추가 보상은 닫혀 있다, 연습은 순위에 안 들어간다, 공동 순위", async () => {
    const t = (await call(worker, null, "/api/daily/today")).body;
    expect(t.ranking).toBe(true);
    expect(t.extras).toBe(false);
    const [a, b, c] = await Promise.all(["rn-a", "rn-b", "rn-c"].map((sub) => fakeLogin(worker.url, idp, sub, ORIGIN)));
    await Promise.all([a, b, c].map((s, i) => call(worker, s, "/api/me/nickname", { nickname: "닉" + "abc"[i] })));
    const sa = await call(worker, a, "/api/daily/start", { date: DATE, mode: "official" });
    const officialA = await playThrough(worker, a, "official" as never, sa.body.attempt.state);
    // extras are closed even after the official attempt, with the ranking on
    for (const mode of ["extra1", "extra2"]) expect((await call(worker, a, "/api/daily/start", { date: DATE, mode })).body.error?.code).toBe("EXTRA_OFF");
    // practice never reaches the board
    const pr = await call(worker, a, "/api/daily/start", { date: DATE, mode: "practice" });
    await playThrough(worker, a, "practice" as never, pr.body.attempt.state);
    const empty = await call(worker, b, `/api/daily/ranking?date=${DATE}&kind=first`);
    expect(empty.body.me).toBeNull(); // b has not played an official attempt
    expect(empty.body.total).toBe(1);
    // the result is on the board by the time the last step was answered; a new account ranks the same day
    const mine = await call(worker, a, `/api/daily/ranking?date=${DATE}&kind=first`);
    expect(mine.body.me).toMatchObject({ rank: 1, score: officialA.score });
    // "best" has no data without extras: the request answers the first board
    const best = await call(worker, a, `/api/daily/ranking?date=${DATE}&kind=best`);
    expect(best.body.kind).toBe("first");
    expect(best.body.total).toBe(1);
    const sc = await call(worker, c, "/api/daily/start", { date: DATE, mode: "official" });
    const officialC = await playThrough(worker, c, "official" as never, sc.body.attempt.state);
    const all = await call(worker, null, `/api/daily/ranking?date=${DATE}&kind=first&limit=19`); // (another page key: the 15 s page cache)
    expect(all.body.total).toBe(2);
    const scores = all.body.entries.map((e: any) => [e.rank, e.score]);
    if (officialA.score === officialC.score) expect(scores.map((x: number[]) => x[0])).toEqual([1, 1]);
    else expect(scores.map((x: number[]) => x[0])).toEqual([1, 2]);
    expect(JSON.stringify(all.body)).not.toMatch(/u_[A-Za-z0-9_-]{22}/);
  }, 240_000);
});
