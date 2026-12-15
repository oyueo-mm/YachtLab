import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { categories } from "../src/engine";
import { keepOptions } from "../src/daily/puzzles/solver";
import { grade, type DuelBank, type PuzzleBank, type Slot4Bank } from "../src/daily/puzzles/types";
import { DAILY_PUZZLE_REWARDS, DAILY_PUZZLE_SLOT4_FROM } from "../src/daily/contract";
import { puzzlesOf, scheduleOf, slot4Active, bank as mainBank, duelBank } from "../worker/src/daily-api";

/** PUZZLE-4 (OWNER-FEEDBACK-1216 §7): the 4th daily puzzle (second 보통). The overlay is data; DAILY_PUZZLE_SLOT4_FROM decides when it shows. */
const slot4 = JSON.parse(readFileSync("src/daily/puzzles/slot4-bank.json", "utf8")) as Slot4Bank;
const main = JSON.parse(readFileSync("src/daily/puzzles/bank.json", "utf8")) as PuzzleBank;
const duel = JSON.parse(readFileSync("src/daily/puzzles/duel-bank.json", "utf8")) as DuelBank;
const dates = Object.keys(slot4.schedule).sort();
const FROM = "2026-12-17";

describe("PUZZLE-4 4번째 퍼즐 은행", () => {
  it("활성화 날짜(OWNER 12-17 KST) 전 날짜는 3문제 그대로, 그날부터 4문제", () => {
    expect(DAILY_PUZZLE_SLOT4_FROM).toBe("2026-12-17");
    for (const d of Object.keys(main.schedule)) expect(puzzlesOf(d).length).toBe(d < "2026-12-17" ? 3 : 4);
    expect(slot4Active("2026-12-16")).toBe(false);
    expect(slot4Active("2026-12-17")).toBe(true);
    expect(slot4Active("2026-12-20", null)).toBe(false); // off switch
  });
  it("켜면 시작일부터 쉬움·보통·보통·어려움 4문제, 시작일 전 날짜는 그대로 3문제", () => {
    expect(dates[0]).toBe(FROM);
    expect(dates[dates.length - 1]).toBe(Object.keys(main.schedule).sort().pop());
    const on = (d: string) => (scheduleOf(d, FROM) ?? []).map((id) => (duelBank.puzzles[id] ?? mainBank.puzzles[id] ?? slot4.puzzles[id]).level);
    for (const d of dates) expect(on(d)).toEqual(["intro", "normal", "normal", "advanced"]);
    expect(scheduleOf("2026-12-16", FROM)).toEqual(duelBank.schedule["2026-12-16"] ?? main.schedule["2026-12-16"]);
    // the original three keep their order and ids
    for (const d of dates) expect(scheduleOf(d, FROM)!.filter((id) => id !== slot4.schedule[d])).toEqual(duel.schedule[d] ?? main.schedule[d]);
  });
  it("최대 보상: 3문제 95 → 4문제 115 (전체 클리어 +30 유지)", () => {
    const R = DAILY_PUZZLE_REWARDS;
    expect(R.intro + R.normal + R.advanced + R.allClear).toBe(95);
    expect(R.intro + 2 * R.normal + R.advanced + R.allClear).toBe(115);
    expect(2 * R.normal - R.normal).toBeGreaterThanOrEqual(20);
  });
  it("문제는 기존 은행과 겹치지 않고, 확률 문제가 아니며, 정확한 키로 풀 수 있다", () => {
    const old = new Set([...Object.values(main.puzzles), ...Object.values(duel.puzzles)].map((p) => p.fingerprint));
    const seen = new Set<string>();
    for (const [date, id] of Object.entries(slot4.schedule)) {
      const p = slot4.puzzles[id];
      expect(id).toBe(`${date}-normal2`);
      expect(p.level).toBe("normal");
      expect(p.kind).not.toBe("probability");
      expect(p.method).toBe("exact");
      expect(old.has(p.fingerprint)).toBe(false);
      expect(seen.has(p.fingerprint)).toBe(false);
      seen.add(p.fingerprint);
      const { best, values } = p.key;
      expect(best.length).toBeGreaterThanOrEqual(1);
      expect(best.length).toBeLessThanOrEqual(3);
      for (const k of best) expect(grade(p.key, k)).toMatchObject({ correct: true, loss: 0 });
      const wrong = values.find((v) => !best.includes(v.key))!;
      expect(grade(p.key, wrong.key)!.correct).toBe(false);
      const { card, dice, rollsLeft } = p.position!;
      expect(values.length).toBe(categories.filter((c) => card[c] === undefined).length + (rollsLeft > 0 ? keepOptions(dice).length : 0));
    }
    expect(Object.keys(slot4.puzzles).length).toBe(dates.length);
  });
  it("같은 날 4문제의 유형이 가능한 한 겹치지 않는다", () => {
    let dup = 0;
    for (const d of dates) {
      const day = (duel.schedule[d] ?? main.schedule[d]).map((id) => (duel.puzzles[id] ?? main.puzzles[id]).kind);
      if (day.includes(slot4.puzzles[slot4.schedule[d]].kind)) dup++;
    }
    expect(dup).toBeLessThanOrEqual(2);
  });
});
