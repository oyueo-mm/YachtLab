import { t } from "../../i18n";
import { categories, total, upper, type Card } from "../../engine";
import { createMultiGame, transitionMulti } from "../../multi-engine";
import type { MultiReplay } from "../../multi-replay";
import type { PublicLook } from "../../economy/live/catalog";
import type { OnlineEvent } from "../../online/protocol";
import type { PlayerView } from "../../online/server-engine";
import { MULTI_MAX_SEATS, MULTI_MIN_SEATS, type MultiReviewMatch } from "./model";
import type { SeatState, Step } from "./review";

const missing = t("rm.src.missing");

export const isMultiSource = (value: unknown): value is MultiReviewMatch => !!value && typeof value === "object" && (value as { kind?: string }).kind === "multi";

const seatOf = (card: Card): SeatState => ({
  mask: categories.reduce((mask, category, index) => mask | (card[category] === undefined ? 1 << index : 0), 0),
  upper: upper(card), total: total(card),
});

/** The card sets of every seat → what the analysis may see. A seat that left the match no longer plays: its score is final. */
const sheets = (cards: Card[], out: ReadonlySet<number>): SeatState[] => cards.map((card, i) => {
  const s = seatOf(card);
  return out.has(i) ? { ...s, mask: 0 } : s;
});

/**
 * MULTI-REVIEW-2: the public event log of a finished 3- or 4-seat online match → N-seat decision record.
 * Sequential turns judge a decision from the score sheets at that moment; simultaneous rounds from the sheets at the
 * start of the round (the others' same-round moves are unknown). Returns a message when the log is incomplete.
 */
export function fromOnlineMulti(view: PlayerView, history: readonly OnlineEvent[], looks?: Record<string, PublicLook>, observer = false): MultiReviewMatch | string {
  if (view.status !== "finished") return t("rm.src.notFinished");
  if (!view.you && !observer) return t("rm.src.notMine");
  const n = view.players.length;
  if (n < MULTI_MIN_SEATS || n > MULTI_MAX_SEATS) return t("rm.src.size", { max: MULTI_MAX_SEATS });
  const ordered = [...history].sort((a, b) => a.seq - b.seq);
  if (ordered[0]?.type !== "matchCreated" || ordered.at(-1)?.type !== "matchFinished" ||
      ordered.some((event, index) => event.seq !== index + ordered[0].seq)) return missing;
  const ids = view.players.map((player) => player.playerId);
  const simultaneous = view.mode === "simultaneous";
  const cards: Card[] = ids.map(() => ({}));
  const out = new Set<number>();
  const current: ({ dice: number[]; roll: number; round: number; sheet: SeatState[] } | null)[] = ids.map(() => null);
  const steps: Step[] = [];
  const starts: { round: number; seats: SeatState[] }[] = [];
  let round = 1;
  let roundSheet = sheets(cards, out);
  const startRound = (next: number) => {
    round = next;
    roundSheet = sheets(cards, out);
    if (!starts.some((s) => s.round === next)) starts.push({ round: next, seats: roundSheet });
    current.fill(null);
  };
  for (const event of ordered) {
    if (event.type === "turnStarted" || event.type === "roundStarted") {
      startRound(event.round);
    } else if (event.type === "playerForfeited") {
      const seat = ids.indexOf(event.playerId);
      if (seat >= 0) { out.add(seat); current[seat] = null; }
    } else if (event.type === "diceRolled") {
      const seat = ids.indexOf(event.playerId);
      if (seat < 0) return missing;
      const before = current[seat];
      if (before) {
        // The dice kept at this roll are the decision made on `before`.
        steps.push({
          seat, round: before.round, seats: before.sheet, dice: before.dice,
          rollsDone: before.roll as 1 | 2 | 3,
          action: { type: "keep", values: before.dice.filter((_, id) => event.kept.includes(id)) },
          after: event.dice,
        });
      }
      current[seat] = { dice: event.dice, roll: event.roll, round, sheet: simultaneous ? roundSheet : sheets(cards, out) };
    } else if (event.type === "categoryScored") {
      const seat = ids.indexOf(event.playerId);
      if (seat < 0) return missing;
      const before = current[seat];
      if (before) steps.push({
        seat, round: before.round, seats: before.sheet, dice: before.dice, rollsDone: before.roll as 1 | 2 | 3,
        action: { type: "score", category: categories.indexOf(event.category) }, ...(event.auto ? { automatic: true as const } : {}),
      });
      cards[seat][event.category] = event.points;
      current[seat] = null;
    }
  }
  if (!steps.length) return t("rm.src.noSteps");
  const winners = view.winners.map((id) => ids.indexOf(id)).filter((i) => i >= 0);
  return {
    kind: "multi", id: view.matchId, players: view.players.map((p) => p.name), scores: view.players.map((p) => p.total),
    ...(looks ? { looks: ids.map((id) => looks[id]) } : {}), winners,
    ...(view.you ? { me: ids.indexOf(view.you.playerId) } : {}), simultaneous, forfeited: [...out], steps, starts,
  };
}

/**
 * Local 3·4-player game (one device) → the same N-seat record. Every seat's dice and choices are in the replay, so the
 * numbers are exact; no seat is "mine" on a shared device.
 */
export function fromMultiReplayN(replay: MultiReplay): MultiReviewMatch | string {
  if (!replay.finalState.done) return t("rm.src.notFinished");
  const n = replay.metadata.players.length;
  if (n < MULTI_MIN_SEATS || n > MULTI_MAX_SEATS) return t("rm.src.size", { max: MULTI_MAX_SEATS });
  const steps: Step[] = [];
  const starts: { round: number; seats: SeatState[] }[] = [];
  const none = new Set<number>();
  let before = createMultiGame(n, replay.seed, replay.version === 1);
  for (const action of replay.actions) {
    const after = transitionMulti(before, action);
    if (!starts.some((s) => s.round === before.round)) starts.push({ round: before.round, seats: sheets(before.cards, none) });
    if (before.rolls > 0) {
      const dice = before.dice.map((die) => die.value);
      const base = { seat: before.player, round: before.round, seats: sheets(before.cards, none), dice, rollsDone: before.rolls as 1 | 2 | 3 };
      if (action.type === "score") steps.push({ ...base, action: { type: "score", category: categories.indexOf(action.category) } });
      else if (action.type === "roll") steps.push({ ...base, action: { type: "keep", values: before.dice.filter((die) => die.held).map((die) => die.value) }, after: after.dice.map((die) => die.value) });
    }
    before = after;
  }
  if (!steps.length) return t("rm.src.noSteps");
  const final = replay.finalState;
  return { kind: "multi", id: replay.metadata.id, players: replay.metadata.players.map((p) => p.name), scores: final.cards.map(total), winners: final.winners,
    simultaneous: false, forfeited: [], steps, starts };
}
