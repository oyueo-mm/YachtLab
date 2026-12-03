import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { setDPTable } from "../src/dp";
import manifest from "../src/dp-manifest.json";
import { PRACTICE } from "../src/daily/daily-tutorial-data";
import { bestKeys, expectedValues } from "../src/daily/puzzles/solver";

const bytes = gunzipSync(readFileSync("public/ai/" + manifest.asset));
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

/** DAILY-TUTORIAL-1: the hand-made practice answers are the real optimum of the DP solver (so the guide never teaches a wrong move). */
describe("오늘의 요트 연습 퍼즐", () => {
  for (const q of PRACTICE) {
    it(`${q.id}: 정답이 DP 최선과 같다`, () => {
      const values = expectedValues(q.card, q.dice, q.rollsLeft);
      const best = bestKeys(values);
      for (const key of q.correct) expect(best).toContain(key);
      expect(best.length).toBe(q.correct.length);
      for (const key of Object.keys(q.wrong)) expect(values.some((v) => v.key === key)).toBe(true);
    });
  }
});
