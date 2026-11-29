import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** ROOM-RECOVERY / BUG-REMATCH (NEXT-2 ADDENDUM-3): which saved seat a page goes back into, and a confirmed leave. */
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const seat = (code: string, extra: object = {}) => ({ code, playerId: "p", token: "t".repeat(30) + code, name: "나", at: Date.now() - 1000, ...extra });

describe("자동 복귀 대상 고르기", () => {
  it("서버가 resume이라 한 좌석 하나만 들어가고, 끝난 방·관전·이전 서버·확인 실패는 들어가지 않는다", async () => {
    const { saveSeat } = await import("../src/online/client");
    const { findResume } = await import("../src/online/resume");
    saveSeat(seat("PLAYNG"));
    saveSeat(seat("DONEAA"));
    saveSeat(seat("OLDSRV"));
    saveSeat(seat("NETERR"));
    vi.stubGlobal("fetch", (url: string) => {
      const code = url.split("/")[5];
      if (code === "PLAYNG") return reply(200, { code, status: "playing", seat: "active", left: false, resume: true });
      if (code === "DONEAA") return reply(200, { code, status: "finished", seat: "active", left: false, resume: false });
      if (code === "OLDSRV") return reply(200, { code, status: "lobby", seat: "active", left: false }); // no resume field
      return Promise.reject(new TypeError("offline"));
    });
    expect(await findResume("https://srv")).toEqual({ kind: "one", code: "PLAYNG", resume: "playing" });
    // asked once per page load: a second caller (React remount) gets the same answer without asking again
    let asked = 0;
    vi.stubGlobal("fetch", () => (asked++, reply(200, {})));
    expect(await findResume("https://srv")).toEqual({ kind: "one", code: "PLAYNG", resume: "playing" });
    expect(asked).toBe(0);
  });

  it("재대결 대기 중인 끝난 방은 rematch로 복귀, 여러 개면 고르지 않는다", async () => {
    const { chooseResume } = await import("../src/online/resume");
    const row = (code: string, state: "lobby" | "playing" | "finished", resume: boolean, extra: object = {}) => ({ ...seat(code, extra), state, resume });
    expect(chooseResume([row("AAAAAA", "finished", true)], () => false)).toEqual({ kind: "one", code: "AAAAAA", resume: "rematch" });
    expect(chooseResume([row("AAAAAA", "lobby", true)], () => false)).toEqual({ kind: "one", code: "AAAAAA", resume: "lobby" });
    expect(chooseResume([row("AAAAAA", "lobby", true), row("BBBBBB", "playing", true)], () => false)).toEqual({ kind: "many", codes: ["AAAAAA", "BBBBBB"] });
    // left on purpose, parked by navigating away, or open in another tab: never entered by itself
    expect(chooseResume([row("AAAAAA", "playing", true, { leaving: true })], () => false)).toEqual({ kind: "none" });
    expect(chooseResume([row("AAAAAA", "finished", true, { parked: true })], () => false)).toEqual({ kind: "none" });
    expect(chooseResume([row("AAAAAA", "playing", true)], (c) => c === "AAAAAA")).toEqual({ kind: "none" });
  });

  it("다른 탭에 열린 방은 그 탭이 답할 때만 열린 것으로 보고, 닫힌 탭은 답하지 않는다", async () => {
    const { announceRoom, openElsewhere } = await import("../src/online/resume");
    const stop = announceRoom("AAAAAA");
    expect([...(await openElsewhere(["AAAAAA", "BBBBBB"], 50))]).toEqual(["AAAAAA"]);
    stop();
    expect([...(await openElsewhere(["AAAAAA"], 50))]).toEqual([]);
  });
});

describe("확인되는 방 나가기", () => {
  it("left / playing(재대결이 먼저 시작됨) / failed(네트워크)를 구분하고, 확인 못 한 나가기는 다음 확인 때 다시 보낸다", async () => {
    const { leaveSeat, saveSeat, flagSeat, refreshSeats, savedSeats } = await import("../src/online/client");
    const bodies: unknown[] = [];
    let answer: () => Promise<Response> = () => reply(200, { code: "AAAAAA", status: "finished", seat: "gone", left: true });
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return answer();
    });
    const s = seat("AAAAAA");
    expect(await leaveSeat("https://srv", s)).toBe("left");
    expect(bodies.at(-1)).toMatchObject({ leave: true });
    answer = () => reply(200, { code: "AAAAAA", status: "playing", seat: "active", left: false, resume: true });
    expect(await leaveSeat("https://srv", s)).toBe("playing");
    answer = () => reply(404, { error: { code: "ROOM_NOT_FOUND", message: "x" } });
    expect(await leaveSeat("https://srv", s)).toBe("left");
    answer = () => Promise.reject(new TypeError("offline"));
    expect(await leaveSeat("https://srv", s)).toBe("failed");
    // unconfirmed leave: flagged, the next list check sends the leave again and forgets the seat
    saveSeat(s);
    flagSeat("AAAAAA", s.token, { leaving: true, parked: true });
    answer = () => reply(200, { code: "AAAAAA", status: "finished", seat: "gone", left: true });
    expect(await refreshSeats("https://srv")).toEqual([]);
    expect(bodies.at(-1)).toMatchObject({ leave: true });
    expect(savedSeats()).toEqual([]);
  });
});
