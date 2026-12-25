import { beforeEach, describe, expect, it } from "vitest";
import { listRecords13, saveRecord13 } from "../src/rules/records13";
import { allLocalRecords } from "../src/identity/local";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
});
const view = (matchId: string, winners: string[]) => ({
  matchId,
  winners,
  players: [{ playerId: "a", name: "가", total: 200 }, { playerId: "b", name: "나", total: 250 }],
  events: [{ type: "matchFinished", at: 5 }],
});

describe("13칸 온라인 전적(이 기기)", () => {
  it("경기마다 한 번, 승·패·무를 내 자리 기준으로 남기고 12칸 전적 저장소는 건드리지 않는다", () => {
    saveRecord13(view("m1", ["b"]), "a");
    saveRecord13(view("m1", ["b"]), "a");
    saveRecord13(view("m2", ["a", "b"]), "a");
    saveRecord13(view("m3", ["a"]), "a");
    saveRecord13(view("m4", ["a"]), "watcher");
    expect(listRecords13().map((r) => [r.matchId, r.outcome])).toEqual([["m3", "win"], ["m2", "draw"], ["m1", "loss"]]);
    expect(listRecords13()[0].players).toEqual([{ name: "나", total: 250 }, { name: "가", total: 200, me: true }]);
    expect([...store.keys()]).toEqual(["yachtlab.records13.v1"]);
    expect(allLocalRecords()).toEqual([]);
  });
  it("깨진 저장값은 빈 목록으로 읽는다", () => {
    store.set("yachtlab.records13.v1", "{oops");
    expect(listRecords13()).toEqual([]);
  });
});
