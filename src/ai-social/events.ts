import { total, type Action, type Game } from "../engine";
import type { PublicEvent } from "./reactor";

/**
 * Turns one engine step into the table-visible event the reactor may see. Only the dice on the table, the
 * score written and the final totals cross over — never an AI decision or evaluation.
 */
export function publicEventOf(before: Game, action: Action, after: Game): PublicEvent | null {
  if (action.type === "roll") return { t: "roll", seat: before.player, rollNo: after.rolls, dice: after.dice.map((d) => d.value) };
  if (action.type === "score") {
    const seat = before.player;
    if (after.done) return { t: "end", totals: after.cards.map(total), winner: after.winner ?? "draw" };
    return {
      t: "score", seat, category: action.category, points: after.cards[seat][action.category] ?? 0,
      cardBefore: before.cards[seat], cardAfter: after.cards[seat],
      totalsBefore: before.cards.map(total), totalsAfter: after.cards.map(total), round: before.round,
    };
  }
  return null;
}
/** The last score of a game is both a score and the end; the end event replaces it, so callers also want this. */
export function finalScoreEvent(before: Game, action: Action, after: Game): PublicEvent | null {
  if (action.type !== "score" || !after.done) return null;
  const seat = before.player;
  return { t: "score", seat, category: action.category, points: after.cards[seat][action.category] ?? 0, cardBefore: before.cards[seat], cardAfter: after.cards[seat], totalsBefore: before.cards.map(total), totalsAfter: after.cards.map(total), round: before.round };
}
