import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script
import { runway } from "../scripts/daily/bank-runway.mjs";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const banks = () => ({ main: read("src/daily/puzzles/bank.json"), duel: read("src/daily/puzzles/duel-bank.json"), slot4: read("src/daily/puzzles/slot4-bank.json") });

describe("퍼즐 은행 잔여 감시 (bank-runway)", () => {
  it("현재 은행은 중복·빈 날짜가 없고, 잔여 일수는 두 은행 중 짧은 쪽", () => {
    const r = runway(banks(), "2026-12-16");
    expect(r).toMatchObject({ gaps: [], dups: [], mainLast: "2027-02-22", slot4Last: "2027-02-22", daysLeft: 68, level: "ok" });
  });
  it("임계값: 21일 미만 경고, 14일 미만 실패", () => {
    expect(runway(banks(), "2027-02-05").level).toBe("warn");
    expect(runway(banks(), "2027-02-10").level).toBe("fail");
    expect(runway(banks(), "2027-03-01")).toMatchObject({ daysLeft: 0, level: "fail" });
  });
  it("4번째 문제가 모자란 날짜와 지문 중복을 잡는다", () => {
    const b = banks();
    delete b.slot4.schedule["2026-12-20"];
    expect(runway(b, "2026-12-16")).toMatchObject({ gaps: ["2026-12-20"], level: "fail" });
    const c = banks();
    const some = Object.values<any>(c.slot4.puzzles)[0];
    Object.values<any>(c.main.puzzles)[0].fingerprint = some.fingerprint;
    expect(runway(c, "2026-12-16").dups.length).toBe(1);
  });
  it("봉인된 날짜가 이어지면 그 끝까지 세고, 사이가 비면 실패", () => {
    const days = (list: string[]) => ({ days: Object.fromEntries(list.map((d) => [d, {}])) });
    expect(runway({ ...banks(), sealed: days(["2027-02-22", "2027-02-23", "2027-02-24"]) }, "2027-02-10")).toMatchObject({ sealedLast: "2027-02-24", daysLeft: 14, gaps: [], level: "warn" });
    expect(runway({ ...banks(), sealed: days(["2027-02-24"]) }, "2027-01-01").level).toBe("fail");
    expect(runway({ ...banks(), sealed: days(["2027-02-20", "2027-02-22"]) }, "2027-01-01").level).toBe("fail");
    expect(runway({ ...banks(), sealed: days([]) }, "2026-12-16").daysLeft).toBe(68);
  });
  it("오늘 날짜 기준으로 실제 은행에서 실행해 종료 코드 0", async () => {
    const { execFileSync } = await import("node:child_process");
    expect(() => execFileSync("node", ["scripts/daily/bank-runway.mjs", "check", "--today", "2026-12-16"], { stdio: "pipe" })).not.toThrow();
  });
});
