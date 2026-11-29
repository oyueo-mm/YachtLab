/**
 * REV-MATH reference oracle for the review value decomposition (docs/review/REVIEW2-METRICS.md).
 *
 * Plays games through the real engines, turns them into review input with the app's own adapters
 * (fromSoloReplay / fromReplay / fromOnline over a real server-engine event log) and decomposes the
 * shipped review values. Nothing here re-estimates a value: every term is read from the Assessment rows
 * (src/review/solver.ts, product-analysis.ts) or the C2 report (src/review/report.ts).
 *
 * The games are produced by DP Expert with random deviations drawn from a private PRNG, never from the
 * engine's dice RNG (D-004), so that decision losses, luck, automatic records and model switches all occur.
 */
import { dpActionValues } from "../../src/dp";
import { categories, createGame, transition, type Action, type Category, type Game } from "../../src/engine";
import { createSoloGame, transitionMulti, type MultiGame } from "../../src/multi-engine";
import type { MultiReplay } from "../../src/multi-replay";
import { applyCommand, createOnlineMatch, viewFor } from "../../src/online/server-engine";
import type { OnlineAction } from "../../src/online/protocol";
import { appendFrame, newReplay } from "../../src/replay";
import type { Assessment, OpeningAssessment, ReviewMatch } from "../../src/review/model";
import type { ReviewReport } from "../../src/review/report";
import { fromOnline, fromReplay, fromSoloReplay } from "../../src/review/sources";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** DP Expert index (0..31 keep mask, 32+ category) with probability 1 − eps, otherwise a random legal one. */
function pickIndex(q: number[], random: () => number, eps: number, allowKeepAll = true) {
  const legal = q.flatMap((value, index) => Number.isFinite(value) && (allowKeepAll || index !== 31) ? [index] : []);
  return random() < eps ? legal[Math.floor(random() * legal.length)] : legal.reduce((a, b) => q[b] > q[a] ? b : a);
}

function policyActions(state: Game | MultiGame, random: () => number, eps: number): Action[] {
  if (!state.rolls) return [{ type: "roll" }];
  const pick = pickIndex(dpActionValues({ ...createGame(0), ...state } as Game), random, eps);
  if (pick >= 32) return [{ type: "score", category: categories[pick - 32] }];
  return [{ type: "hold", ids: [0, 1, 2, 3, 4].filter((id) => pick & (1 << id)) }, { type: "roll" }];
}

const ensure = (match: ReviewMatch | string) => {
  if (typeof match === "string") throw Error(match);
  return match;
};

/** 1인 플레이 through the multi engine and the app's solo review adapter. */
export function soloGame(seed: number, eps: number): ReviewMatch {
  const random = rng(seed * 7919 + 1);
  let state = createSoloGame(seed);
  const actions: Action[] = [];
  while (!state.done) for (const action of policyActions(state, random, eps)) {
    state = transitionMulti(state, action);
    actions.push(action);
  }
  const replay: MultiReplay = { format: "YachtLabMultiReplay", version: 2, seed, actions, finalState: state,
    metadata: { id: "solo-" + seed, name: "", createdAt: "", ruleVersion: "YachtLab-12-multi-v2", players: [{ name: "P", type: "human" }] } };
  return ensure(fromSoloReplay(replay));
}

/** A device AI game (turn by turn) through the app's replay review adapter. */
export function aiReplayGame(seed: number, eps: [number, number]): ReviewMatch {
  const random = rng(seed * 104729 + 3);
  let state = createGame(seed);
  let replay = newReplay(state, [{ name: "나", type: "human" }, { name: "Win DP v4-D", type: "ai", algorithm: "Win DP v4-D" }]);
  while (!state.done) for (const action of policyActions(state, random, eps[state.player])) {
    state = transition(state, action);
    replay = appendFrame(replay, action);
  }
  return ensure(fromReplay(replay));
}

export type OnlineScenario = "turns" | "simultaneous" | "resign";

/** A real server-engine match (authoritative event log), read back by the app's online review adapter. */
export function onlineGame(seed: number, eps: [number, number], scenario: OnlineScenario): ReviewMatch {
  const random = rng(seed * 15485863 + 11);
  const dice = { rollDie: () => 1 + Math.floor(random() * 6) };
  const ids = ["pa", "pb"];
  const simultaneous = scenario === "simultaneous";
  let now = 1_000;
  let state = createOnlineMatch({ matchId: "m" + seed, seats: 2, turnTimeoutMs: simultaneous ? 60_000 : null, ...(simultaneous ? { mode: "simultaneous" as const } : {}) }, now);
  let n = 0;
  const run = (playerId: string, action: OnlineAction) => {
    const result = applyCommand(state, { playerId, commandId: "c" + n++, action }, { now: now += 10, dice });
    if (!result.ok) throw Error(result.error.message);
    state = result.state;
  };
  run(ids[0], { type: "join", name: "A" });
  run(ids[1], { type: "join", name: "B" });
  run(ids[0], { type: "start" });
  const resignAt = scenario === "resign" ? 20 + Math.floor(random() * 40) : Infinity;
  for (let commands = 1; state.status === "playing"; commands++) {
    const waiting = simultaneous ? Object.keys(state.turns ?? {}) : [state.turn!.playerId];
    const playerId = waiting[Math.floor(random() * waiting.length)];
    const turn = simultaneous ? state.turns![playerId] : state.turn!;
    if (commands === resignAt) { run(playerId, { type: "resign" }); break; }
    // Simultaneous rounds: now and then the round clock runs out and the server records the rest (auto).
    if (simultaneous && turn.rolls > 0 && random() < 0.01) {
      now = state.roundDeadline! + 1;
      run(playerId, { type: "claimTimeout" });
      continue;
    }
    if (!turn.rolls) { run(playerId, { type: "roll", keep: [] }); continue; }
    const card = state.players.find((p) => p.playerId === playerId)!.card;
    const game = { ...createGame(0), cards: [card, {}], player: 0, rolls: turn.rolls, dice: turn.dice.map((value, id) => ({ id, value, held: false })) } as Game;
    // The server refuses a roll that keeps all five dice, so that keep is never chosen online.
    const pick = pickIndex(dpActionValues(game), random, eps[ids.indexOf(playerId)], false);
    if (pick >= 32) run(playerId, { type: "score", category: categories[pick - 32] as Category });
    else run(playerId, { type: "roll", keep: [0, 1, 2, 3, 4].filter((id) => pick & (1 << id)) });
  }
  return ensure(fromOnline(viewFor(state, ids[0], now), state.log));
}

/* ------------------------------------------------------------------ decomposition ------------------------------------------------------------------ */

/** 1인: start − loss + first-roll luck + re-roll luck = final score (points). */
export function soloDecomposition(match: ReviewMatch, report: ReviewReport) {
  const { totals, rounds } = report.players[0];
  const first = rounds[0]?.actions[0]?.rolls.find(({ kind }) => kind === "first");
  const start = first?.expectedValue ?? NaN;
  const end = match.scores[0];
  const loss = totals.loss ?? 0, firstLuck = totals.firstLuck ?? 0, rerollLuck = totals.rerollLuck ?? 0;
  return { start, loss, firstLuck, rerollLuck, end, residual: end - (start - loss + firstLuck + rerollLuck) };
}

const credit = (match: ReviewMatch, seat: number) => match.winners.includes(seat as 0 | 1) ? (match.winners.length === 2 ? 0.5 : 1) : 0;
const bestCredit = (row: Assessment) => Math.max(...row.options.map(({ winCredit }) => winCredit ?? -Infinity));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * 1:1, all values as win credit (0..1; ×100 = %p). Two decompositions:
 * - `chain` (every mode): this seat's own value from its first turn. Everything that moves it outside its own
 *   decisions and rolls is collected in `outside` (the opponent's turns, model switches, simultaneous interleaving).
 * - `game` (turn-by-turn only): from the game start (seat 0's first pre-roll value, seen from this seat), with the
 *   opponent's loss/luck sign-flipped and the remaining handover gaps as `modelGap`.
 */
export function duelDecomposition(match: ReviewMatch, values: readonly Assessment[], report: ReviewReport, seat: 0 | 1, openings: readonly OpeningAssessment[] = []) {
  const simultaneous = match.steps.some(({ before }) => before.simultaneous);
  const end = credit(match, seat);
  const pct = (x: number | null) => (x ?? 0) / 100;
  const own = report.players[seat].totals, opp = report.players[1 - seat].totals;
  const ownTerms = { loss: pct(own.loss), firstLuck: pct(own.firstLuck), rerollLuck: pct(own.rerollLuck) };
  const ownRows = values.filter((row) => match.steps[row.index].before.player === seat);
  // Automatic records (server timeouts) are unassessed in the report; their value change is still real.
  const automaticLoss = sum(ownRows.filter((row) => match.steps[row.index].automatic && row.actual.winCredit !== undefined)
    .map((row) => bestCredit(row) - row.actual.winCredit!));
  let outside = 0, arrival: number | null = null;
  for (const row of ownRows) {
    if (row.preRollValue !== undefined && row.firstWinLuck !== undefined) {
      if (arrival !== null) outside += row.preRollValue - arrival;
      outside += bestCredit(row) - (row.preRollValue + row.firstWinLuck);
    } else if (arrival !== null) outside += bestCredit(row) - arrival;
    arrival = row.actual.winCredit! + (match.steps[row.index].action.type === "reroll" ? row.winLuck ?? 0 : 0);
  }
  // A first roll without a confirmed action (the match ended before this seat chose) still counts as its luck.
  const lastRound = ownRows.length ? match.steps[ownRows.at(-1)!.index].before.round : 0;
  (match.unpairedFirstRolls ?? []).forEach((position, i) => {
    const row = openings[i];
    if (position.player !== seat || position.round <= lastRound || row?.preRollValue === undefined || row.firstWinLuck === undefined) return;
    if (arrival !== null) outside += row.preRollValue - arrival;
    arrival = row.preRollValue + row.firstWinLuck;
  });
  // A forfeit ends the match before both cards are full: the result is then decided outside the analysed play.
  const forfeited = match.steps.filter(({ action }) => action.type === "score").length < 2 * categories.length;
  const tail = arrival === null ? 0 : end - arrival;
  const chainStart = ownRows[0]?.preRollValue ?? NaN;
  const chain = { start: chainStart, ...ownTerms, automaticLoss, outside, tail, end,
    residual: end - (chainStart - ownTerms.loss - automaticLoss + ownTerms.firstLuck + ownTerms.rerollLuck + outside + tail) };
  if (simultaneous) return { simultaneous, forfeited, chain, game: null };

  const pov = (mover: number, value: number) => mover === seat ? value : 1 - value;
  let modelGap = 0;
  values.forEach((row, i) => {
    const next = values[i + 1];
    if (next && match.steps[i].action.type === "score" && next.preRollValue !== undefined)
      modelGap += pov(match.steps[i + 1].before.player, next.preRollValue) - pov(match.steps[i].before.player, row.actual.winCredit!);
  });
  const start = pov(match.steps[0].before.player, values[0].preRollValue!);
  const oppTerms = { loss: pct(opp.loss), firstLuck: pct(opp.firstLuck), rerollLuck: pct(opp.rerollLuck) };
  const explained = start - ownTerms.loss + ownTerms.firstLuck + ownTerms.rerollLuck + oppTerms.loss - oppTerms.firstLuck - oppTerms.rerollLuck;
  const game = { start, own: ownTerms, opponent: oppTerms, modelGap, end, residual: end - explained, unexplained: end - explained - modelGap };
  return { simultaneous, forfeited, chain, game };
}
