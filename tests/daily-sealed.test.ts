import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { addDays, dayStart } from "../src/daily/calendar";
import { addBatch, fromB64, openSealedDay, sealBatch, sealedDatesOf, sealKeys, SEAL_SCHEME, toB64, type SealedBank } from "../src/daily/puzzles/sealed";
import type { Puzzle } from "../src/daily/puzzles/types";
import { bank, handleDailyRoute, lastScheduledDate, openPuzzleDay, puzzleById, puzzleRunway, puzzlesOf, rerunSource, setSealedBankForTest, type DailyDeps } from "../worker/src/daily-api";
import { dailyAdminRoutes } from "../worker/src/daily-admin";

/** PUZZLE-SEAL-1. The fixtures are puzzles of long-past plain days under sealed ids; the real sealed days are never opened here. */
const SECRET = "seal-test-secret-".padEnd(48, "a"), OTHER = "seal-test-other-".padEnd(48, "b");
const past = (id: string, date: string): Puzzle => ({ ...bank.puzzles[id], id: `${date}-${bank.puzzles[id].level}-s` });
const dayOf = (date: string, src: string) => bank.schedule[src].map((id) => past(id, date));
const DAY = "2026-12-20", BEYOND = "2027-04-01"; // covered by the plain bank too / sealed only
const EMPTY: SealedBank = { format: 2, scheme: SEAL_SCHEME, rules: "yacht-12@1", batches: [] };
const sealBank = async (rules: string, days: Record<string, Puzzle[]>, key: Uint8Array<ArrayBuffer>) => addBatch({ ...EMPTY, rules }, await sealBatch(rules, days, key));
/** The single batch of a fixture bank with some fields changed. */
const edit = (s: SealedBank, change: Partial<SealedBank["batches"][number]>): SealedBank => ({ ...s, batches: [{ ...s.batches[0], ...change }] });
const make = async (secret = SECRET) => sealBank("yacht-12@1", { [DAY]: dayOf(DAY, "2026-12-01"), [BEYOND]: dayOf(BEYOND, "2026-12-02") }, (await sealKeys(secret)).publicKey);
const deps = (over: Partial<DailyDeps> = {}): DailyDeps => ({
  secretFor: () => SECRET, now: () => dayStart(DAY) + 3600_000, me: async () => null, user: () => { throw Error("no account"); },
  board: () => ({ puzzleFlags: async () => ({}) }) as never, limited: () => false, clientKey: async () => "c",
  reply: (status, body, cache) => new Response(JSON.stringify(body), { status, headers: cache ? { "cache-control": cache } : {} }), ...over,
});
const get = async (path: string, d = deps(), init?: RequestInit) => {
  const url = new URL("https://x.test" + path);
  const r = (await handleDailyRoute(new Request(url, init), url, d, async () => JSON.parse(String(init?.body ?? "{}"))))!;
  return { status: r.status, body: await r.json() as any, text: "" };
};
afterEach(() => { setSealedBankForTest(null); vi.restoreAllMocks(); });

describe("봉인 형식", () => {
  it("같은 비밀에서 늘 같은 키가 나오고, 봉인한 날짜는 그 키로만 열린다", async () => {
    const [a, again, b] = await Promise.all([sealKeys(SECRET), sealKeys(SECRET), sealKeys(OTHER)]);
    expect(toB64(a.publicKey)).toBe(toB64(again.publicKey));
    expect(a.publicKey).toHaveLength(32);
    expect(a.kid).not.toBe(b.kid);
    const s = await make();
    expect(await openSealedDay(s, DAY, a)).toEqual(dayOf(DAY, "2026-12-01"));
    expect(await openSealedDay(s, "2026-12-21", a)).toBeNull();
    expect(await openSealedDay(s, "constructor", a)).toBeNull();
    await expect(openSealedDay(s, DAY, b)).rejects.toThrow();
    await expect(openSealedDay(edit(s, { kid: b.kid }), DAY, b)).rejects.toThrow(); // a forged kid does not help
    await expect(sealKeys("short")).rejects.toThrow();
  });
  it("암호문·날짜·키 표시가 바뀌면 열리지 않고, 평문 흔적이 없다", async () => {
    const k = await sealKeys(SECRET), s = await make();
    const ct = fromB64(s.batches[0].days[DAY].ct);
    ct[5] ^= 1;
    await expect(openSealedDay(edit(s, { days: { [DAY]: { ...s.batches[0].days[DAY], ct: toB64(ct) } } }), DAY, k)).rejects.toThrow();
    await expect(openSealedDay(edit(s, { days: { [DAY]: s.batches[0].days[BEYOND] } }), DAY, k)).rejects.toThrow(); // moved to another date
    await expect(openSealedDay({ ...s, rules: "other" }, DAY, k)).rejects.toThrow();
    const text = JSON.stringify(s);
    for (const word of ["best", "정답", "intro", "position", "fingerprint"]) expect(text).not.toContain(word);
    expect((await make()).batches[0].epk).not.toBe(s.batches[0].epk); // fresh ephemeral key per file
  });
});

describe("연장", () => {
  it("묶음을 더해도 이전 날짜가 그대로 열리고(키가 달라도), 이미 봉인된 날짜는 바꾸지 못한다", async () => {
    const [a, b] = await Promise.all([sealKeys(SECRET), sealKeys(OTHER)]);
    const first = await make(OTHER), next = addDays(BEYOND, 1);
    const both = addBatch(first, await sealBatch("yacht-12@1", { [next]: dayOf(next, "2026-12-03") }, a.publicKey));
    expect(both.batches[0]).toEqual(first.batches[0]);
    expect(await openSealedDay(both, DAY, b)).toEqual(dayOf(DAY, "2026-12-01"));
    expect(await openSealedDay(both, next, a)).toEqual(dayOf(next, "2026-12-03"));
    expect(() => addBatch(both, first.batches[0])).toThrow("already sealed");
    setSealedBankForTest(both); // the Worker, during a dated secret rotation
    for (const d of [DAY, next]) await openPuzzleDay(d, (x) => (x >= "2027-01-01" ? SECRET : OTHER));
    expect([DAY, next].map((d) => puzzlesOf(d)[0].id)).toEqual([`${DAY}-intro-s`, `${next}-intro-s`]);
  });
});

describe("Worker 조회", () => {
  it("열기 전에는 기존 문제, 연 뒤에는 봉인된 문제가 그 날짜를 대신한다", async () => {
    setSealedBankForTest(await make());
    const plain = puzzlesOf(DAY).map((p) => p.id);
    await openPuzzleDay(DAY, () => SECRET);
    expect(puzzlesOf(DAY)).toEqual(dayOf(DAY, "2026-12-01"));
    expect(puzzlesOf(DAY).map((p) => p.id)).not.toEqual(plain);
    expect(puzzleById(`${DAY}-intro-s`)?.level).toBe("intro");
    expect(puzzlesOf("2026-12-21").every((p) => !p.id.endsWith("-s"))).toBe(true); // other dates unchanged
  });
  it("비밀 교체 중에는 이전 비밀로 봉인한 날짜도 열린다", async () => {
    setSealedBankForTest(await make(OTHER));
    await openPuzzleDay(DAY, (d) => (d >= "2027-01-01" ? SECRET : OTHER));
    expect(puzzlesOf(DAY)[0].id).toBe(`${DAY}-intro-s`);
  });
  it("열 수 없으면 기록을 남기고 기존 문제(없으면 다시 보는 퍼즐)로 이어 간다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setSealedBankForTest(await make(OTHER));
    for (const d of [DAY, BEYOND]) await openPuzzleDay(d, () => SECRET);
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
    expect(puzzlesOf(DAY).some((p) => p.id.endsWith("-s"))).toBe(false);
    expect(puzzlesOf(DAY).length).toBeGreaterThan(0);
    expect(puzzlesOf(BEYOND).length).toBeGreaterThan(0);
    expect(puzzlesOf(BEYOND).every((p) => p.id.startsWith("rerun:"))).toBe(true); // re-runs pay nothing
  });
  it("잔여일·마지막 날짜는 봉인된 날짜까지 세고, 그 뒤는 다시 보는 퍼즐", async () => {
    setSealedBankForTest(await make());
    expect(lastScheduledDate()).toBe(BEYOND);
    expect(puzzleRunway(addDays(BEYOND, -10))).toBe(10);
    await openPuzzleDay(BEYOND, () => SECRET);
    expect(rerunSource(BEYOND)).toBeNull();
    expect(rerunSource(addDays(BEYOND, 1))).not.toBeNull();
  });
  it("다시 보는 퍼즐은 원본 날짜를 열었든 아니든 같은 문제를 준다", async () => {
    setSealedBankForTest(await make());
    const plain = Object.keys(bank.schedule).sort(), at = addDays(plain[0], plain.length * 2 + plain.indexOf(DAY));
    expect(rerunSource(at)).toBe(DAY);
    const before = puzzlesOf(at);
    await openPuzzleDay(DAY, () => SECRET);
    expect(puzzlesOf(DAY)[0].id).toBe(`${DAY}-intro-s`);
    expect(puzzlesOf(at)).toEqual(before);
    for (const p of before) expect(puzzleById(p.id)).toEqual(p);
  });
});

describe("API", () => {
  it("공개 키만 내주고, 그 키로 봉인한 문제를 서버가 연다", async () => {
    const r = await get("/api/daily/puzzle-key");
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(["kid", "publicKey", "scheme"]);
    expect(r.body.scheme).toBe(SEAL_SCHEME);
    setSealedBankForTest(await sealBank("yacht-12@1", { [DAY]: dayOf(DAY, "2026-12-01") }, fromB64(r.body.publicKey)));
    const list = await get(`/api/daily/puzzles?date=${DAY}`);
    expect(list.body.puzzles.map((x: any) => x.question.id)).toEqual(dayOf(DAY, "2026-12-01").map((p) => p.id));
    expect((await get("/api/daily/puzzle-key", deps({ limited: () => true }))).status).toBe(429);
  });
  it("그날이 끝나기 전에는 정답을 보내지 않고, 다음 날짜는 문제도 보여 주지 않는다", async () => {
    setSealedBankForTest(await make());
    const open = await get(`/api/daily/puzzles?date=${DAY}`);
    expect(open.body.puzzles.every((x: any) => x.key === null)).toBe(true);
    expect(JSON.stringify(open.body)).not.toMatch(/"best"|정답:/);
    expect((await get(`/api/daily/puzzles?date=${BEYOND}`)).status).toBe(404);
    const today = await get("/api/daily/today");
    expect(today.body.puzzles.map((p: any) => p.id)).toEqual(dayOf(DAY, "2026-12-01").map((p) => p.id));
    const later = deps({ now: () => dayStart(addDays(DAY, 3)) });
    expect((await get(`/api/daily/puzzles?date=${DAY}`, later)).body.puzzles.every((x: any) => x.key.best.length > 0)).toBe(true);
    const p = dayOf(DAY, "2026-12-01")[0];
    const graded = await get("/api/daily/puzzles/answer", later, { method: "POST", body: JSON.stringify({ date: DAY, puzzleId: p.id, answer: p.key.best[0] }) });
    expect(graded.body).toMatchObject({ result: { correct: true }, recorded: false });
  });
  it("관리자 보고와 문제 내리기도 봉인된 문제를 찾는다", async () => {
    setSealedBankForTest(await make());
    const set = vi.fn(async () => undefined);
    const board = () => ({ stats: async () => ({ started: 0, completed: 0, ranked: 0, buckets: [], average: null, best: null, practice: 0, puzzles: {}, flags: {} }), setPuzzleFlag: set }) as never;
    const [report, withdraw] = dailyAdminRoutes({ board, now: () => dayStart(DAY), secretFor: () => SECRET });
    const ctx = { url: new URL(`https://x.test/api/admin/daily?date=${DAY}`), match: [] as never, body: { date: DAY, puzzleId: `${DAY}-intro-s` }, actor: "a", now: 0 };
    expect(((await report.handle(ctx)).body as any).puzzles[0].id).toBe(`${DAY}-intro-s`);
    expect((await withdraw.handle(ctx)).status).toBe(200);
    expect(set).toHaveBeenCalledOnce();
  });
});

describe("저장소의 봉인 파일", () => {
  const sealed = JSON.parse(readFileSync("src/daily/puzzles/sealed-bank.json", "utf8")) as SealedBank;
  it("암호문만 있고 날짜가 빠짐없이 이어진다", () => {
    expect(Object.keys(sealed).sort()).toEqual(["batches", "format", "rules", "scheme"]);
    expect(sealed).toMatchObject({ format: 2, scheme: SEAL_SCHEME, rules: bank.rules });
    const dates = sealedDatesOf(sealed);
    dates.forEach((d, i) => expect(d).toBe(addDays(dates[0], i))); // no gap, no date twice
    for (const b of sealed.batches) {
      expect(Object.keys(b).sort()).toEqual(["days", "epk", "kid"]);
      expect(b.kid).toMatch(/^[0-9a-f]{16}$/);
      expect(fromB64(b.epk)).toHaveLength(32);
      for (const day of Object.values(b.days)) {
        expect(Object.keys(day).sort()).toEqual(["ct", "iv"]);
        expect(day.ct).toMatch(/^[A-Za-z0-9+/=]{200,}$/);
        expect(fromB64(day.iv)).toHaveLength(12);
      }
    }
    if (dates.length) expect(dates[0] <= addDays(Object.keys(bank.schedule).sort().pop()!, 1)).toBe(true); // no gap after the plain bank
  });
  it("웹 코드는 봉인 모듈·파일을 가져오지 않는다", () => {
    const files: string[] = [];
    const walk = (dir: string) => readdirSync(dir).forEach((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : /\.(ts|tsx)$/.test(f) && files.push(join(dir, f))));
    walk("src");
    expect(files.filter((f) => /["'][^"']*\/sealed(-bank\.json)?["']/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
