import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** BUG-ROOM (D-320, D-322): the "참가 중인 방" list keeps only seats the server still knows. */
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

describe("refreshSeats", () => {
  it("정리된 방·사라진 좌석·오래된 좌석은 지우고, 서버에 묻지 못한 좌석은 남긴다", async () => {
    const now = 10 * 86_400_000;
    const { saveSeat, savedSeats, refreshSeats, SEAT_MAX_AGE_MS } = await import("../src/online/client");
    const seat = (code: string, at: number) => ({ code, playerId: "p", token: "t".repeat(30) + code, name: "나", at });
    saveSeat(seat("AAAAAA", now - 1000)); // room still waiting
    saveSeat(seat("BBBBBB", now - 2000)); // room cleaned up
    saveSeat(seat("CCCCCC", now - 3000)); // seat freed
    saveSeat(seat("DDDDDD", now - 4000)); // network error
    saveSeat(seat("EEEEEE", now - SEAT_MAX_AGE_MS - 1)); // too old: never asked
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      const code = url.split("/")[5];
      asked.push(code);
      expect(url).not.toContain("tttt"); // the token is never in the URL
      expect(JSON.parse(String(init.body)).token).toContain(code);
      if (code === "AAAAAA") return reply(200, { code, status: "lobby", seat: "active", left: false });
      if (code === "BBBBBB") return reply(404, { error: { code: "ROOM_NOT_FOUND", message: "x" } });
      if (code === "CCCCCC") return reply(200, { code, status: "lobby", seat: "gone", left: false });
      return Promise.reject(new TypeError("offline"));
    });
    const list = await refreshSeats("https://srv", now);
    expect(asked.sort()).toEqual(["AAAAAA", "BBBBBB", "CCCCCC", "DDDDDD"]);
    expect(list.map((s) => [s.code, s.state])).toEqual([["AAAAAA", "lobby"], ["DDDDDD", "unknown"]]);
    expect(savedSeats().map((s) => s.code)).toEqual(["AAAAAA", "DDDDDD"]);
  });

  it("엔드포인트가 없는 이전 서버(NOT_FOUND)는 좌석을 지우지 않는다", async () => {
    const { saveSeat, savedSeats, refreshSeats } = await import("../src/online/client");
    saveSeat({ code: "FFFFFF", playerId: "p", token: "t".repeat(30), name: "나", at: Date.now() });
    vi.stubGlobal("fetch", () => reply(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } }));
    expect((await refreshSeats("https://srv")).map((s) => s.state)).toEqual(["unknown"]);
    expect(savedSeats()).toHaveLength(1);
  });
});
