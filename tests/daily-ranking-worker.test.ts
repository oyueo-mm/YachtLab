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
  worker = await startLocalWorker({ ...base, TEST_OIDC_ISSUER: idp.issuer, DAILY: "on", DAILY_RANKING: "on", DAILY_EXTRAS: "on", DAILY_NEW_ACCOUNTS_RANKED: "on", DAILY_SECRET: SECRET, DAILY_TEST_OFFSET_MS: String(OFFSET), DAILY_PRACTICE_PER_DAY: "2" });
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

describe("DAILY-2 C안 (DAILY_RANKING=on, wrangler dev)", () => {
  it("추가 도전 2회, 첫 도전/최고 기록 두 보드, 친구·비공개, 켜짐 표시", async () => {
    expect((await call(worker, null, "/api/features")).body.daily).toBe(true);
    expect((await call(worker, null, "/api/daily/today")).body.ranking).toBe(true);
    const [a, b] = await Promise.all(["rk-a", "rk-b"].map((sub) => fakeLogin(worker.url, idp, sub, ORIGIN)));
    await call(worker, a, "/api/me/nickname", { nickname: "에이" });
    await call(worker, b, "/api/me/nickname", { nickname: "비" });
    // extras stay locked until the official attempt is over
    await call(worker, a, "/api/daily/start", { date: DATE, mode: "official" });
    expect((await call(worker, a, "/api/daily/start", { date: DATE, mode: "extra1" })).body.error.code).toBe("PRACTICE_LOCKED");
    const sa = await call(worker, a, "/api/daily/start", { date: DATE, mode: "official" });
    const officialA = await playThrough(worker, a, "official" as never, sa.body.attempt.state);
    const sb = await call(worker, b, "/api/daily/start", { date: DATE, mode: "official" });
    const officialB = await playThrough(worker, b, "official" as never, sb.body.attempt.state);
    expect((await call(worker, a, "/api/daily/start", { date: DATE, mode: "extra2" })).body.error.code).toBe("EXTRA_LOCKED");
    const e1 = await call(worker, a, "/api/daily/start", { date: DATE, mode: "extra1" });
    expect(e1.status).toBe(200);
    expect(e1.body.attempt.state.dice).toEqual(sa.body.attempt.state.dice); // same tape as the official roll
    const extraA = await playThrough(worker, a, "extra1" as never, e1.body.attempt.state);
    const e2 = await call(worker, a, "/api/daily/start", { date: DATE, mode: "extra2" });
    expect(e2.status).toBe(200);
    await playThrough(worker, a, "extra2" as never, e2.body.attempt.state);
    expect((await call(worker, a, "/api/daily/start", { date: DATE, mode: "extra3" })).status).toBe(400);
    const best = Math.max(officialA.score, extraA.score);
    // boards
    const first = await call(worker, null, `/api/daily/ranking?date=${DATE}&kind=first`);
    expect(first.status).toBe(200);
    expect(first.body.entries.map((e: any) => e.score).sort()).toEqual([officialA.score, officialB.score].sort());
    const bestBoard = await call(worker, a, `/api/daily/ranking?date=${DATE}&kind=best`);
    expect(bestBoard.body.me.score).toBeGreaterThanOrEqual(best);
    expect(bestBoard.body.entries.some((e: any) => e.me)).toBe(true);
    expect(JSON.stringify(bestBoard.body)).not.toMatch(/u_[A-Za-z0-9_-]{22}/); // no internal ids
    // the first board keeps the official result even if an extra was better
    expect((await call(worker, a, `/api/daily/ranking?date=${DATE}&kind=first`)).body.me.score).toBe(officialA.score);
    // OWNER-FEEDBACK-1216: the range setting is gone; the record stays public for everyone
    expect((await call(worker, a, "/api/daily/visibility", { visibility: "private" })).status).toBe(410);
    const others = await call(worker, b, `/api/daily/ranking?date=${DATE}&kind=best&limit=19`);
    expect(others.body.entries.some((e: any) => e.nickname === "에이")).toBe(true);
    // minimal public fields: nickname, score and rank only
    for (const e of others.body.entries) expect(Object.keys(e).filter((k) => k !== "me").sort()).toEqual(["nickname", "rank", "score"]);
    expect((await call(worker, a, "/api/daily/ranking/friends?date=" + DATE + "&kind=best")).status).toBe(200);
  }, 240_000);
});
