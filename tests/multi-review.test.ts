// MULTI-REVIEW-2: the 3·4-seat review in the product (src/review/multi). Real server-engine event logs and a real local
// replay go through the app's own adapters; the numbers come from the same PMF bank the 1:1 review uses.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { dpActionValues, dpFutureValue, setDPTable } from "../src/dp";
import { categories, createGame, total, type Category, type Game } from "../src/engine";
import { createMultiGame, transitionMulti } from "../src/multi-engine";
import type { MultiReplay } from "../src/multi-replay";
import type { OnlineAction } from "../src/online/protocol";
import { applyCommand, createOnlineMatch, viewFor } from "../src/online/server-engine";
import { analyzeMulti } from "../src/review/multi/analyze";
import { fromMultiReplayN, fromOnlineMulti } from "../src/review/multi/source";
import type { MultiReviewMatch } from "../src/review/multi/model";
import { TurnCache, evaluateStep, type PmfSource } from "../src/review/multi/review";
import { bankFromWasm, buildBankWasm } from "../src/research-v6/wasm-pmf";
import { loadDPTable } from "../scripts/research-v5/load-dp";
import { rankLabel } from "../src/review/multi/MultiReviewPage";
import { rng } from "./helpers/review-decomposition";

let bank: PmfSource;
beforeAll(async () => {
  const table = loadDPTable();
  setDPTable(table.buffer as ArrayBuffer);
  const wasm = readFileSync(new URL("../training/v6-wasm/pmf.wasm", import.meta.url));
  const built = bankFromWasm(await buildBankWasm(wasm, table, { f32: true }));
  void dpFutureValue;
  bank = { get: (m, u) => built.get(m, u) };
}, 60_000);

type Scenario = "turns" | "simultaneous" | "resign";
function pick(q: number[], random: () => number, eps: number) {
  const legal = q.flatMap((value, index) => (Number.isFinite(value) && index !== 31 ? [index] : []));
  return random() < eps ? legal[Math.floor(random() * legal.length)] : legal.reduce((a, b) => (q[b] > q[a] ? b : a));
}

/** A real match from the server engine for `seats` players, read back by the app's multi adapter. */
function onlineMatch(seats: number, seed: number, eps: number[], scenario: Scenario) {
  const random = rng(seed * 15485863 + 7);
  const dice = { rollDie: () => 1 + Math.floor(random() * 6) };
  const ids = Array.from({ length: seats }, (_, i) => "p" + i);
  const simultaneous = scenario === "simultaneous";
  let now = 1_000;
  let state = createOnlineMatch({ matchId: `mm${seats}-${seed}`, seats, turnTimeoutMs: simultaneous ? 60_000 : null, ...(simultaneous ? { mode: "simultaneous" as const } : {}) }, now);
  let n = 0;
  const run = (playerId: string, action: OnlineAction) => {
    const result = applyCommand(state, { playerId, commandId: "c" + n++, action }, { now: now += 10, dice });
    if (!result.ok) throw Error(result.error.message);
    state = result.state;
  };
  ids.forEach((id, i) => run(id, { type: "join", name: "P" + i }));
  run(ids[0], { type: "start" });
  const resignAt = scenario === "resign" ? 40 + Math.floor(random() * 60) : Infinity;
  for (let commands = 1; state.status === "playing"; commands++) {
    const waiting = simultaneous ? Object.keys(state.turns ?? {}) : [state.turn!.playerId];
    const playerId = waiting[Math.floor(random() * waiting.length)];
    const turn = simultaneous ? state.turns![playerId] : state.turn!;
    if (commands === resignAt) { run(playerId, { type: "resign" }); continue; }
    if (simultaneous && turn.rolls > 0 && random() < 0.01) { now = state.roundDeadline! + 1; run(playerId, { type: "claimTimeout" }); continue; }
    if (!turn.rolls) { run(playerId, { type: "roll", keep: [] }); continue; }
    const card = state.players.find((p) => p.playerId === playerId)!.card;
    const game = { ...createGame(0), cards: [card, {}], player: 0, rolls: turn.rolls, dice: turn.dice.map((value, id) => ({ id, value, held: false })) } as Game;
    const index = pick(dpActionValues(game), random, eps[ids.indexOf(playerId)] ?? 0.1);
    if (index >= 32) run(playerId, { type: "score", category: categories[index - 32] as Category });
    else run(playerId, { type: "roll", keep: [0, 1, 2, 3, 4].filter((id) => index & (1 << id)) });
  }
  const view = viewFor(state, ids[0], now);
  const match = fromOnlineMulti(view, state.log);
  if (typeof match === "string") throw Error(match);
  return { match, view, state };
}

describe("online 3·4-seat record", () => {
  for (const seats of [3, 4]) for (const scenario of ["turns", "simultaneous"] as const) {
    it(`${seats} seats, ${scenario}: every seat's decisions are recorded exactly once, sheets and totals line up`, () => {
      const { match, view } = onlineMatch(seats, 11 + seats, Array(seats).fill(0.12), scenario);
      expect(match.players).toHaveLength(seats);
      expect(match.scores).toEqual(view.players.map((p) => p.total));
      expect(match.simultaneous).toBe(scenario === "simultaneous");
      expect(match.starts.map((s) => s.round)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
      // 12 scores per seat; a score is the last decision of a turn.
      for (let seat = 0; seat < seats; seat++) expect(match.steps.filter((s) => s.seat === seat && s.action.type === "score")).toHaveLength(12);
      // The first round's sheets are empty for everyone.
      for (const s of match.starts[0].seats) expect(s).toEqual({ mask: 4095, upper: 0, total: 0 });
      // Simultaneous rounds see only the round-start sheets.
      if (scenario === "simultaneous") for (const step of match.steps) expect(step.seats).toEqual(match.starts[step.round - 1].seats);
      // Sequential: a decision sees the sheet of every seat at that moment, so the actor's own total never exceeds its final.
      else for (const step of match.steps) expect(step.seats[step.seat].total).toBeLessThanOrEqual(match.scores[step.seat]);
    });
  }

  it("analysis is exact, finite and consistent: curve credit sums to 1, equal start, accuracy in 0..100", async () => {
    for (const seats of [3, 4]) {
      const { match } = onlineMatch(seats, 21 + seats, Array(seats).fill(0.1), "turns");
      const report = await analyzeMulti(match, bank);
      expect(report.curve).toHaveLength(13);
      for (const point of report.curve) {
        expect(point.share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
        expect(point.rank.reduce((a, b) => a + b, 0)).toBeCloseTo((seats * (seats + 1)) / 2, 5);
      }
      for (const s of report.curve[0].share) expect(s).toBeCloseTo(1 / seats, 6);
      for (const seat of report.seats) {
        expect(seat.accuracy).not.toBeNull();
        expect(seat.accuracy!).toBeGreaterThan(0);
        expect(seat.accuracy!).toBeLessThanOrEqual(100);
        expect(Number.isFinite(seat.luck)).toBe(true);
        expect(seat.loss).toBeGreaterThanOrEqual(0);
      }
      // Same record, same bank: identical numbers (no randomness anywhere).
      expect(await analyzeMulti(match, bank)).toEqual(report);
    }
  }, 120_000);

  it("a careful table grades above an erratic one", async () => {
    const accuracy = async (eps: number) => {
      const values: number[] = [];
      for (let seed = 1; seed <= 4; seed++) {
        const { match } = onlineMatch(4, 300 + seed, Array(4).fill(eps), "turns");
        values.push(...(await analyzeMulti(match, bank)).seats.map((s) => s.accuracy!));
      }
      return values.reduce((a, b) => a + b, 0) / values.length;
    };
    expect(await accuracy(0)).toBeGreaterThan(await accuracy(0.4) + 10);
    expect(await accuracy(0)).toBeGreaterThan(99);
  }, 120_000);

  it("a seat that resigns is graded only up to its last decision; its score stays fixed in everyone's outlook", async () => {
    const { match, view } = onlineMatch(4, 5, [0.1, 0.1, 0.1, 0.1], "resign");
    expect(match.forfeited.length).toBe(1);
    const out = match.forfeited[0];
    expect(view.players[out].status).toBe("forfeited");
    // Its sheet no longer plays: later sheets of other seats show it with nothing left to record.
    const later = match.steps.filter((s) => s.seat !== out).at(-1)!;
    expect(later.seats[out].mask).toBe(0);
    const report = await analyzeMulti(match, bank);
    expect(report.seats[out].decisions).toBeLessThan(report.seats.find((_, i) => i !== out)!.decisions);
    for (const point of report.curve) expect(point.share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
  }, 60_000);

  it("shared first place splits the win credit and is labelled 공동 1위; a clear win and a tie in the middle", async () => {
    const { match } = onlineMatch(3, 9, [0.1, 0.1, 0.1], "turns");
    const tied: MultiReviewMatch = { ...match, scores: [200, 200, 150], winners: [0, 1] };
    const report = await analyzeMulti(tied, bank);
    expect(report.curve.at(-1)!.share).toEqual([0.5, 0.5, 0]);
    expect(report.curve.at(-1)!.rank).toEqual([1.5, 1.5, 3]);
    expect(rankLabel(tied.scores, 0)).toBe("공동 1위");
    expect(rankLabel(tied.scores, 2)).toBe("3위");
    const threeWay: MultiReviewMatch = { ...match, scores: [180, 180, 180], winners: [0, 1, 2] };
    expect((await analyzeMulti(threeWay, bank)).curve.at(-1)!.share.map((x) => +x.toFixed(6))).toEqual([0.333333, 0.333333, 0.333333]);
    const mid: MultiReviewMatch = { ...match, scores: [210, 180, 180], winners: [0] };
    expect(rankLabel(mid.scores, 1)).toBe("공동 2위");
    expect((await analyzeMulti(mid, bank)).curve.at(-1)!.rank).toEqual([1, 2.5, 2.5]);
  });

  it("an analysis that is cancelled stops between decisions and a record that is too long is refused", async () => {
    const { match } = onlineMatch(3, 31, [0.1, 0.1, 0.1], "turns");
    let calls = 0;
    await expect(analyzeMulti(match, bank, () => { if (++calls === 5) throw new DOMException("aborted", "AbortError"); })).rejects.toThrow();
    expect(calls).toBe(5);
    await expect(analyzeMulti({ ...match, steps: [...match.steps, ...match.steps] }, bank)).rejects.toThrow();
  });

  it("incomplete logs and unsupported sizes give a message, never numbers", () => {
    const { view, state } = onlineMatch(3, 41, [0.1, 0.1, 0.1], "turns");
    expect(typeof fromOnlineMulti(view, state.log.slice(3))).toBe("string");
    expect(typeof fromOnlineMulti({ ...view, status: "playing" }, state.log)).toBe("string");
    expect(typeof fromOnlineMulti({ ...view, you: undefined } as never, state.log)).toBe("string");
    expect(fromOnlineMulti({ ...view, you: undefined } as never, state.log, undefined, true)).toMatchObject({ kind: "multi" });
    const five = onlineMatch(4, 42, [0.1, 0.1, 0.1, 0.1], "turns");
    expect(typeof fromOnlineMulti({ ...five.view, players: [...five.view.players, five.view.players[0]] }, five.state.log)).toBe("string");
  });

  it("4 seats analyse in well under a second on this machine (the browser budget is tracked in the PR)", async () => {
    const { match } = onlineMatch(4, 51, [0.1, 0.1, 0.1, 0.1], "turns");
    const t0 = performance.now();
    await analyzeMulti(match, bank);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("local 3·4-player replay", () => {
  it("turns a real replay into the same record and numbers match the direct evaluation", async () => {
    const random = rng(77);
    let state = createMultiGame(3, 123);
    const actions: MultiReplay["actions"] = [];
    const act = (action: MultiReplay["actions"][number]) => { actions.push(action); state = transitionMulti(state, action); };
    while (!state.done) {
      if (!state.rolls) { act({ type: "roll" }); continue; }
      const index = pick(dpActionValues({ ...createGame(0), ...state } as unknown as Game), random, 0.1);
      if (index >= 32) act({ type: "score", category: categories[index - 32] });
      else { act({ type: "hold", ids: [0, 1, 2, 3, 4].filter((id) => index & (1 << id)) }); act({ type: "roll" }); }
    }
    const replay = { format: "YachtLabMultiReplay", version: 2, metadata: { id: "local3", name: "x", createdAt: "", ruleVersion: "YachtLab-12-multi-v2",
      players: ["a", "b", "c"].map((name) => ({ type: "human", name })) }, seed: 123, actions, finalState: state } as unknown as MultiReplay;
    const match = fromMultiReplayN(replay);
    if (typeof match === "string") throw Error(match);
    expect(match.scores).toEqual(state.cards.map(total));
    expect(match.winners).toEqual(state.winners);
    for (let seat = 0; seat < 3; seat++) expect(match.steps.filter((s) => s.seat === seat && s.action.type === "score")).toHaveLength(12);
    const report = await analyzeMulti(match, bank);
    const cache = new TurnCache();
    const direct = match.steps.map((s) => evaluateStep(s, { metric: "share", bank }, cache));
    expect(direct.every((row) => row.loss >= 0)).toBe(true);
    expect(report.seats.reduce((a, s) => a + s.decisions, 0)).toBe(direct.filter((r) => r.choices >= 2 && !r.step.automatic).length);
    expect(typeof fromMultiReplayN({ ...replay, finalState: { ...state, done: false } })).toBe("string");
  }, 60_000);
});
