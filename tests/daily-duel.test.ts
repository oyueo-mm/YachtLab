import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "../src/dp-manifest.json";
import { setDPTable } from "../src/dp";
import { available, categories, createGame, score, total, transition, type Card } from "../src/engine";
import { analyzeExactLastTurn } from "../src/research-last-turn-br";
import { DuelContext, duelPositionErrors, finalizeDuelPuzzle } from "../src/daily/puzzles/duel-generate";
import { playDuel } from "../src/daily/puzzles/duel-validate";
import { DuelSolver, dpTurnOutcomes, sideOf, turnOf } from "../src/daily/puzzles/duel-solver";
import { EndgameWin, gameFor } from "../src/daily/puzzles/solver";
import { DUEL_KINDS, EPS, grade, KIND_NAMES, LEVELS, questionOf, type DuelBank, type PuzzleBank } from "../src/daily/puzzles/types";

beforeAll(() => {
  const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
  setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
});

const FULL: Card = { aces: 3, deuces: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, four: 22, full: 25, small: 15, large: 30, yacht: 50 };
const open = (...names: string[]): Card => {
  const c: Card = { ...FULL };
  for (const n of names) delete (c as Record<string, number>)[n];
  return c;
};
const finished = (totalPoints: number): Card => ({ ...Object.fromEntries(categories.map((c) => [c, 0])), choice: totalPoints });

describe("DuelSolver: 기존 정확 풀이기와의 대조", () => {
  it("상대가 끝난 경우(후공 마지막 칸)는 EndgameWin과 같다", () => {
    let worst = 0;
    for (const cat of ["full", "yacht", "fours", "large"])
      for (const opp of [150, 175, 200, 215])
        for (const dice of [[3, 3, 4, 4, 4], [1, 2, 3, 4, 5], [6, 6, 6, 6, 2]])
          for (const rolls of [0, 1, 2]) {
            const mine = new DuelSolver("minimax", 1).values(open(cat), finished(opp), dice, rolls);
            const ref = new EndgameWin(opp).values(open(cat), dice, rolls);
            expect(mine).toHaveLength(ref.length);
            for (const r of ref) worst = Math.max(worst, Math.abs(mine.find((m) => m.key === r.key)!.value - r.value));
          }
    expect(worst).toBeLessThan(1e-12);
  });
  it("양쪽 마지막 칸은 research-last-turn-br의 정확 최선 응수와 같다", () => {
    let n = 0;
    for (const cat of ["full", "yacht", "fours"])
      for (const oc of ["full", "small", "four"])
        for (const diff of [-12, 0, 9])
          for (const dice of [[3, 3, 4, 4, 4], [1, 2, 3, 4, 5]]) {
            const me = open(cat), opp = open(oc);
            opp.choice = (opp.choice ?? 0) + diff;
            const g = gameFor(me, dice, 1);
            g.cards = [me, opp];
            g.rolls = 2;
            const ref = analyzeExactLastTurn(g)!;
            const mine = new DuelSolver("minimax", 0).values(me, opp, dice, 1);
            expect(Math.abs(mine[0].value - ref.optimalWin)).toBeLessThan(1e-12);
            n++;
          }
    expect(n).toBe(54);
  });
  it("영합 대칭: 내 값 + 상대 시점의 값 = 1, 그리고 양쪽 최선 ≤ DP Expert 상대 가정(최선 응수)", () => {
    const me = open("full", "yacht", "fours"), opp = open("small", "choice", "deuces");
    const a = sideOf(me), b = sideOf(opp);
    const mine = new DuelSolver("minimax", 0).start(a.mask, a.u, b.mask, b.u, a.s - b.s);
    const theirs = new DuelSolver("minimax", 1).start(b.mask, b.u, a.mask, a.u, b.s - a.s);
    expect(mine + theirs).toBeCloseTo(1, 12);
    const vsDp = new DuelSolver("dp-opponent", 0).start(a.mask, a.u, b.mask, b.u, a.s - b.s);
    expect(vsDp).toBeGreaterThanOrEqual(mine - 1e-12);
  });
  it("점수 보너스 반사실(bonus 0)은 minimax에서만 허용되고, 순서는 선공/후공 개수로만 정해진다", () => {
    expect(() => new DuelSolver("dp-opponent", 0, 0)).toThrow();
    expect(turnOf(3, 3, 0)).toBe("me");
    expect(turnOf(3, 3, 1)).toBe("opp");
    expect(turnOf(3, 2, 1)).toBe("me");
    expect(turnOf(2, 3, 0)).toBe("opp");
    expect(() => turnOf(2, 4, 0)).toThrow();
  });
  it("DP Expert 한 턴 결과 분포의 합은 1이다", () => {
    const sum = dpTurnOutcomes(0b000000001111, 20).reduce((s, o) => s + o.pr, 0);
    expect(sum).toBeCloseTo(1, 12);
  });
});

const bank = JSON.parse(readFileSync("src/daily/puzzles/bank.json", "utf8")) as PuzzleBank;
const duel = JSON.parse(readFileSync("src/daily/puzzles/duel-bank.json", "utf8")) as DuelBank;
const puzzles = Object.values(duel.puzzles);

describe("대전 퍼즐 은행: 구조", () => {
  it("기존 은행은 그대로이고, from 이전 날짜는 건드리지 않으며, 하루 3문제·같은 난이도를 유지한다", () => {
    expect(puzzles.length).toBeGreaterThan(20);
    for (const [date, ids] of Object.entries(duel.schedule)) {
      expect(date >= duel.from).toBe(true);
      expect(ids).toHaveLength(3);
      ids.forEach((id, i) => {
        const p = duel.puzzles[id] ?? bank.puzzles[id];
        expect(p, id).toBeDefined();
        expect(p.level).toBe(LEVELS[i]);
        expect(id.startsWith(date)).toBe(true);
      });
      const replaced = ids.filter((id) => duel.puzzles[id]);
      expect(replaced.length).toBeGreaterThan(0);
      for (const id of replaced) {
        const orig = bank.puzzles[bank.schedule[date][ids.indexOf(id)]];
        expect(["comeback", "protect"]).toContain(orig.kind);
      }
    }
    for (const date of Object.keys(bank.schedule)) if (date < duel.from) expect(duel.schedule[date]).toBeUndefined();
    expect(new Set(puzzles.map((p) => p.fingerprint)).size).toBe(puzzles.length);
  });
  it("모든 문제: 합법 위치·대전 유형·정답 1~3개·질문에 정답 없음·채점 가능", () => {
    for (const p of puzzles) {
      expect(DUEL_KINDS).toContain(p.kind);
      expect(KIND_NAMES[p.kind]).toBeTruthy();
      expect(duelPositionErrors(p.position!), p.id).toEqual([]);
      expect(p.key.best.length).toBeGreaterThanOrEqual(1);
      expect(p.key.best.length).toBeLessThanOrEqual(3);
      expect(p.key.unit).toBe("%");
      expect(p.objective).toBe("win");
      const q = questionOf(p);
      expect(JSON.stringify(q)).not.toContain('"best"');
      expect(q.position!.opponent!.card).toBeDefined(); // the board needs the opponent's card
      expect(grade(p.key, p.key.best[0])!.correct).toBe(true);
      const worse = p.key.values.find((v) => !p.key.best.includes(v.key))!;
      expect(grade(p.key, worse.key)!.correct).toBe(false);
      const gap = p.key.values[0].value - worse.value;
      expect(gap).toBeGreaterThanOrEqual(0.008 - 1e-6);
    }
  });
  it("정답은 두 모델에서 모두 최선(견고): 상대가 DP Expert여도 같은 행동, 0.2%p 이상 차이", () => {
    for (const p of puzzles) {
      const d = p.key.duel!;
      expect(d.vsDpExpert).toHaveLength(p.key.values.length);
      const top = Math.max(...d.vsDpExpert.map((v) => v.value));
      for (const k of p.key.best) expect(d.vsDpExpert.find((v) => v.key === k)!.value).toBeGreaterThanOrEqual(top - 1e-6);
      const bestOther = Math.max(...d.vsDpExpert.filter((v) => !p.key.best.includes(v.key)).map((v) => v.value));
      expect(top - bestOther).toBeGreaterThanOrEqual(0.002 - 1e-6);
    }
  });
  it("승리점수율과 무승부 확률: 이길 확률 = 점수율 − ½·비길 확률 ≥ 0", () => {
    for (const p of puzzles) {
      for (const v of p.key.values) {
        const draw = p.key.duel!.draw[v.key];
        expect(draw).toBeGreaterThanOrEqual(0);
        expect(v.value - draw / 2).toBeGreaterThanOrEqual(-1e-6);
        expect(v.value + draw / 2).toBeLessThanOrEqual(1 + 1e-6);
      }
      expect(p.key.explanation[0]).toContain("비길 확률");
    }
  });
});

describe("대전 퍼즐: 재계산·엔진 플레이아웃으로 독립 확인", () => {
  const sample = puzzles.filter((_, i) => i % Math.max(1, Math.floor(puzzles.length / 6)) === 0).slice(0, 6);
  it("표본을 새 풀이기로 다시 풀면 저장된 값·정답과 같다(두 풀이 경로 일치)", () => {
    const ctx = new DuelContext();
    for (const p of sample) {
      const pos = p.position!;
      const seat = pos.duel!.youFirst ? 0 : 1;
      const m = ctx.minimax[seat].values(pos.card, pos.opponent!.card!, pos.dice, pos.rollsLeft);
      for (const v of m) expect(Math.abs(p.key.values.find((x) => x.key === v.key)!.value - v.value)).toBeLessThan(1e-6);
      const best = m.filter((v) => v.value >= m[0].value - EPS).map((v) => v.key);
      expect(best).toEqual(p.key.best);
      const fin = finalizeDuelPuzzle(ctx, { ...p, key: { ...p.key, duel: { ...p.key.duel!, draw: {} } } });
      expect(fin.key.duel!.draw).toEqual(p.key.duel!.draw);
    }
  });
  it("실제 엔진(transition·LCG 주사위)으로 양쪽 최적 대국을 두면 승리점수율이 정확값과 맞는다(남은 칸 ≤3 표본)", () => {
    const ctx = new DuelContext();
    const small = puzzles.filter((p) => available(p.position!.card).length <= 3).slice(0, 3);
    expect(small.length).toBeGreaterThan(0);
    for (const p of small) {
      const r = playDuel(ctx, p, { trials: 2500, mode: "minimax", seed: 1234 });
      expect(Math.abs(r.rate - p.key.values[0].value), p.id).toBeLessThan(Math.max(0.03, 4.5 * r.se));
    }
  }, 120_000);
  it("엔진에서 모든 합법 행동이 실제로 수행된다(점수 칸·고정 주사위)", () => {
    for (const p of puzzles.slice(0, 20)) {
      const pos = p.position!, seat = pos.duel!.youFirst ? 0 : 1;
      const base = createGame(1, true);
      base.cards = seat === 0 ? [{ ...pos.card }, { ...pos.opponent!.card! }] : [{ ...pos.opponent!.card! }, { ...pos.card }];
      base.player = seat;
      base.dice = pos.dice.map((value, id) => ({ id, value, held: false }));
      base.rolls = 3 - pos.rollsLeft;
      for (const c of available(pos.card)) {
        const next = transition(base, { type: "score", category: c });
        expect(next.cards[seat][c]).toBe(score(pos.dice, c));
      }
      const counts = (c: Card) => available(c).length;
      expect(turnOf(counts(pos.card), counts(pos.opponent!.card!), seat)).toBe("me");
      expect(total(pos.opponent!.card!)).toBe(pos.opponent!.total);
    }
  });
});

describe("대전 후보 판정", () => {
  it("순서가 맞지 않는 위치는 거부한다", () => {
    const bad = { card: open("full", "yacht"), dice: [1, 2, 3, 4, 5], rollsLeft: 1, round: 11, opponent: { total: 100, finished: false, card: open("full") }, duel: { youFirst: true } };
    expect(duelPositionErrors(bad).join()).toContain("open");
    const impossible = { ...bad, card: { ...open("full"), deuces: 3 }, opponent: { total: total(open("full", "yacht")), finished: false, card: open("full", "yacht") } };
    expect(duelPositionErrors(impossible).join()).toContain("deuces=3");
  });
});
