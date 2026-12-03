import { dpDecision } from "../../dp";
import { available, createGame, transition, type Action, type Card, type Game } from "../../engine";
import { mulberry32 } from "./generate";
import type { DuelContext } from "./duel-generate";
import type { Puzzle } from "./types";

/**
 * Independent validation of a duel puzzle by playing it out in the REAL engine (src/engine.ts transition, its LCG
 * dice, hold/roll/score actions): the exact solver never sees the engine, so agreement is evidence for both.
 *
 *  - "minimax":  both seats play the exact optimal action every decision → the win-score rate must equal the best value.
 *  - "dp-expert": the opponent plays DP Expert (src/dp.ts dpDecision); I play the exact best response to that model.
 *
 * `firstKey` forces my first action (to check a non-optimal action's stored value too).
 */
export type DuelPlay = { trials: number; wins: number; draws: number; rate: number; se: number };

function keepIds(dice: readonly number[], kept: readonly number[]): number[] {
  const left = [...kept];
  const ids: number[] = [];
  dice.forEach((v, i) => {
    const j = left.indexOf(v);
    if (j >= 0) {
      left.splice(j, 1);
      ids.push(i);
    }
  });
  return ids;
}

export function playDuel(ctx: DuelContext, puzzle: Puzzle, opts: { trials: number; mode: "minimax" | "dp-expert"; seed: number; firstKey?: string }): DuelPlay {
  const pos = puzzle.position!, mine = pos.card, theirs = pos.opponent!.card!;
  const seat: 0 | 1 = pos.duel!.youFirst ? 0 : 1;
  const rng = mulberry32(opts.seed);
  const cache = new Map<string, string>();
  const cardKey = (c: Card) => JSON.stringify(Object.entries(c).sort());
  const choose = (actor: 0 | 1, g: Game): string => {
    const own = g.cards[actor], other = g.cards[1 - actor as 0 | 1], dice = g.dice.map((d) => d.value), rollsLeft = 3 - g.rolls;
    const key = [actor, cardKey(own), cardKey(other), [...dice].sort().join(""), rollsLeft].join("|");
    const hit = cache.get(key);
    if (hit) return hit;
    const solver = actor === seat || opts.mode === "minimax" ? (opts.mode === "minimax" ? ctx.minimax[actor] : ctx.dpOpp[actor]) : null;
    const best = solver!.values(own, other, dice, rollsLeft)[0].key;
    cache.set(key, best);
    return best;
  };
  let wins = 0, draws = 0;
  for (let t = 0; t < opts.trials; t++) {
    let g = createGame(1, true);
    g.cards = seat === 0 ? [{ ...mine }, { ...theirs }] : [{ ...theirs }, { ...mine }];
    g.player = seat;
    g.round = 13 - available(mine).length;
    g.dice = pos.dice.map((value, id) => ({ id, value, held: false }));
    g.rolls = 3 - pos.rollsLeft;
    g.rng = [Math.floor(rng() * 2 ** 32) >>> 0, Math.floor(rng() * 2 ** 32) >>> 0];
    let forced = opts.firstKey;
    let guard = 0;
    while (!g.done) {
      if (++guard > 400) throw Error("duel playout did not finish");
      if (g.rolls === 0) {
        g = transition(g, { type: "roll" });
        continue;
      }
      const actor = g.player;
      const dice = g.dice.map((d) => d.value);
      let key: string;
      if (actor === seat && forced) [key, forced] = [forced, undefined];
      else if (actor !== seat && opts.mode === "dp-expert") {
        const d = dpDecision(g);
        key = d.type === "score" ? "s:" + d.category : "k:" + dice.filter((_, i) => d.ids.includes(i)).sort((a, b) => a - b).join("");
      } else key = choose(actor, g);
      if (key.startsWith("s:")) g = transition(g, { type: "score", category: key.slice(2) } as Action);
      else {
        const kept = key.slice(2).split("").filter(Boolean).map(Number);
        g = transition(g, { type: "hold", ids: keepIds(dice, kept) });
        g = transition(g, { type: "roll" });
      }
    }
    if (g.winner === "draw") draws++;
    else if (g.winner === seat) wins++;
  }
  const rate = (wins + draws / 2) / opts.trials;
  // per-trial payoff variance: win 1, draw ½, loss 0
  const mean = rate, second = (wins + draws / 4) / opts.trials;
  return { trials: opts.trials, wins, draws, rate, se: Math.sqrt(Math.max(0, second - mean * mean) / opts.trials) };
}
