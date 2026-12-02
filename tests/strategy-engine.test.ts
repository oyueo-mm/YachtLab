import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "../src/dp-manifest.json";
import { requireDPTable, setDPTable } from "../src/dp";
import { FutureModel } from "../src/strategy/future";
import { solveTable, STANDARD_RULES } from "../src/strategy/solve";
import { actionValues, bestSet, profileAction, WinDistributions, type Pos } from "../src/strategy/position";
import { drivers } from "../src/strategy/attribution";
import { explainExpected, explainWin } from "../src/strategy/explain";
import { hasBatchim, particle } from "../src/strategy/util";
import { expectedValues } from "../src/daily/puzzles/solver";
import type { PuzzleBank } from "../src/daily/puzzles/types";

const bank = JSON.parse(readFileSync("src/daily/puzzles/bank.json", "utf8")) as PuzzleBank;
const puzzles = Object.values(bank.puzzles);
const posOf = (p: (typeof puzzles)[number]): Pos => ({ card: p.position!.card, dice: p.position!.dice, rollsLeft: p.position!.rollsLeft });
let model: FutureModel;

beforeAll(() => {
  const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
  setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  model = new FutureModel(requireDPTable(), STANDARD_RULES);
});

describe("EXPLAIN-2 shared strategy engine — exactness", () => {
  it("re-solving the standard rules reproduces the shipped DP table", () => {
    const mine = solveTable(STANDARD_RULES), shipped = requireDPTable();
    let worst = 0;
    for (let i = 0; i < mine.length; i += 7) worst = Math.max(worst, Math.abs(mine[i] - shipped[i])); // stride keeps the test fast; the full compare is in the research run
    expect(worst).toBeLessThan(1e-9);
    expect(Math.abs(mine[4095 * 64] - manifest.initialExpectedScore)).toBeLessThan(1e-9);
  }, 120000);

  it("action values equal the shipped puzzle solver on bank positions", () => {
    for (const p of puzzles.filter((x) => x.position && x.objective === "expected").slice(0, 25)) {
      const pos = posOf(p), mine = actionValues(model, pos), ref = expectedValues(pos.card, pos.dice, pos.rollsLeft);
      expect(mine.length).toBe(ref.length);
      for (const r of ref) expect(mine.find((m) => m.key === r.key)!.value).toBeCloseTo(r.value, 8);
    }
  });

  it("profile mean = action value; distribution sums to 1 and has the same mean; sd and bonus probability are sane", () => {
    const small = puzzles.filter((p) => p.position && p.objective === "expected" && Object.keys(p.position.card).length >= 6).slice(0, 12);
    expect(small.length).toBeGreaterThan(5);
    for (const p of small) {
      const pos = posOf(p);
      for (const v of actionValues(model, pos).slice(0, 3)) {
        const pr = profileAction(model, pos, v.key);
        expect(pr.q).toBeCloseTo(v.value, 8);
        expect(pr.turn.reduce((s, t) => s + t.prob, 0)).toBeCloseTo(1, 9);
        expect(pr.pBonus).toBeGreaterThanOrEqual(0);
        expect(pr.pBonus).toBeLessThanOrEqual(1 + 1e-9);
        expect(pr.sd).toBeGreaterThanOrEqual(0);
        if (pr.pmf) {
          expect(pr.pmf.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 9);
          expect(pr.pmf.reduce((s, x, i) => s + x * i, 0) + pr.base).toBeCloseTo(pr.q, 7);
          const sd = Math.sqrt(pr.pmf.reduce((s, x, i) => s + x * i * i, 0) - (pr.q - pr.base) ** 2);
          expect(sd).toBeCloseTo(pr.sd, 6);
        }
      }
    }
  });

  it("the category split of a value gap adds up exactly", () => {
    const keeps = puzzles.filter((p) => p.position && p.objective === "expected" && p.position.rollsLeft > 0 && Object.keys(p.position.card).length >= 5).slice(0, 15);
    for (const p of keeps) {
      const pos = posOf(p), v = actionValues(model, pos), best = bestSet(v), runner = v.find((x) => !best.includes(x.key));
      if (!runner) continue;
      const { residual } = drivers(profileAction(model, pos, best[0], { pmf: false }), profileAction(model, pos, runner.key, { pmf: false }));
      expect(Math.abs(residual)).toBeLessThan(1e-9);
    }
  }, 120000);

  it("win distribution reproduces the exact win probability of the shipped key", () => {
    for (const p of puzzles.filter((x) => x.objective === "win").slice(0, 8)) {
      const pos = posOf(p), dist = new WinDistributions(p.position!.opponent!.total, STANDARD_RULES);
      for (const v of p.key.values.slice(0, 3)) expect(dist.profile(pos, v.key).win).toBeCloseTo(v.value, 5);
    }
  });
});

describe("EXPLAIN-2 claims — only what computation supports", () => {
  const BANNED = /(때문에|이유는|원인|반드시|항상|무조건)/;
  it("every claim carries checks and evidence, and avoids causal wording unless it is a re-solved counterfactual", () => {
    let seen = 0;
    for (const p of puzzles.filter((x) => x.position && x.objective !== "probability" && Object.keys(x.position.card).length >= 4).slice(0, 40)) {
      const pos = posOf(p);
      const ins = p.objective === "win" ? explainWin(model, pos, p.position!.opponent!.total, p.key.values, p.key.expected) : explainExpected(model, pos);
      expect(ins.assumptions.length).toBeGreaterThan(0);
      for (const c of ins.claims) {
        seen++;
        expect(c.checks.length).toBeGreaterThan(0);
        expect(Object.keys(c.evidence).length).toBeGreaterThan(0);
        expect(c.text).not.toMatch(BANNED);
        expect(c.text).not.toMatch(/NaN|undefined|Infinity/);
        if (c.kind !== "counterfactual" && c.kind !== "switch-point") expect(c.text).not.toMatch(/만약|바뀌어요/);
      }
    }
    expect(seen).toBeGreaterThan(40);
  }, 240000);

  it("counterfactual claims name an action that really differs from the original best", () => {
    for (const p of puzzles.filter((x) => x.position && x.objective === "expected" && Object.keys(x.position.card).length >= 4).slice(0, 60)) {
      const pos = posOf(p), ins = explainExpected(model, pos), best = bestSet(actionValues(model, pos));
      for (const c of ins.claims.filter((x) => x.kind === "counterfactual")) {
        const keys = String(c.evidence.newBest).split(",");
        expect(keys.some((k) => best.includes(k))).toBe(false);
      }
    }
  }, 240000);

  it("value never depends on the tie-break rule", () => {
    const last = new FutureModel(requireDPTable(), STANDARD_RULES, "last");
    for (const p of puzzles.filter((x) => x.position && x.objective === "expected" && Object.keys(x.position.card).length >= 6).slice(0, 10)) {
      const pos = posOf(p), a = actionValues(model, pos), b = actionValues(last, pos);
      for (const v of a) expect(b.find((x) => x.key === v.key)!.value).toBeCloseTo(v.value, 9);
    }
  }, 120000);
});

describe("Korean particles", () => {
  it("chooses 이/가 and 은/는 by the last sound, including digits and brackets", () => {
    expect(hasBatchim("요트")).toBe(false);
    expect(hasBatchim("풀 하우스")).toBe(false);
    expect(hasBatchim("포커 기록")).toBe(true);
    expect(hasBatchim("5·5 고정")).toBe(true);
    expect(hasBatchim("에이스 (1)")).toBe(true);
    expect(hasBatchim("듀스 (2)")).toBe(false);
    expect(particle("요트 기록", "이", "가")).toBe("이");
    expect(particle("모두 다시 굴리기", "이", "가")).toBe("가");
  });
});
