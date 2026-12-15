/**
 * X06c: what the expected-score DP strategy (the same one the offline AI uses as its baseline) scores on the very same dice of a
 * challenge. The dice are positional (see tape.ts), so this is a fair, deterministic number for a challenge id: it plays the whole
 * game locally, writes nothing and never touches the server. Loaded on demand (the 1.3 MB value table is fetched only after a game).
 */
import { categories, type Game } from "../engine";
import { dpDecision, loadDP } from "../dp";
import { challengeDriver } from "./challenge";

/** The DP decision for a daily state: a hold mask of dice slots (bit = keep) or a category to score. */
function decide(view: ReturnType<ReturnType<typeof challengeDriver>["view"]>) {
  const game: Game = {
    dice: view.dice.map((value, id) => ({ id, value, held: false })),
    order: [0, 1, 2, 3, 4],
    cards: [view.card, {}],
    player: 0,
    round: view.round,
    rolls: view.rolls,
    done: false,
    winner: null,
    seed: 0,
    rng: [0, 0],
    actions: 0,
  };
  return dpDecision(game);
}

/** Plays a whole challenge with the DP strategy and returns its final score. Rejects if the value table cannot be loaded. */
export async function challengeAiScore(id: string): Promise<number> {
  await loadDP();
  return playChallengeWithDp(id);
}

/** The synchronous part (the value table must be loaded): tests call this directly. */
export function playChallengeWithDp(id: string): number {
  const driver = challengeDriver(id);
  let view = driver.view();
  for (let guard = 0; !view.done && guard < 60; guard++) {
    const d = decide(view);
    if (d.type === "score") {
      if (!categories.includes(d.category)) throw Error("unexpected category");
      view = driver.step({ t: "score", c: d.category });
    } else {
      const keep = d.ids.reduce((mask, slot) => mask | (1 << slot), 0);
      view = driver.step({ t: "roll", keep });
    }
  }
  if (!view.done) throw Error("challenge did not finish");
  return view.score;
}
