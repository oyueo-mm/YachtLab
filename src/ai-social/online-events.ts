import { total, type Card } from "../engine";
import type { OnlineEvent } from "../online/protocol";
import type { PlayerView } from "../online/server-engine";
import type { PublicEvent } from "./reactor";

/**
 * Online server-AI game: turns the table-visible events of a match view (dice rolled, category scored, match end)
 * into the same PublicEvent the offline reactor reads. Display only and client-side: nothing is sent to the
 * server, the AI's own decision or evaluation never enters (the server does not send them), and the bubble is
 * always shown as the AI's.
 */
export class OnlineReactionFeed {
  private cards = new Map<string, Card>();
  private seen = -1;
  private ended = false;

  /** Joining or refreshing mid-match: learn the cards so far, react to nothing that already happened. */
  prime(view: PlayerView) {
    this.ingest(view);
    this.ended = view.status === "finished";
  }

  /** Public events for the events of `view` newer than the last call. */
  ingest(view: PlayerView): PublicEvent[] {
    const seatOf = new Map(view.players.map((p) => [p.playerId, p.seat]));
    const out: PublicEvent[] = [];
    for (const e of view.events) {
      if (e.seq <= this.seen) continue;
      this.seen = e.seq;
      const ev = this.convert(e, seatOf, view);
      if (ev) out.push(ev);
    }
    if (view.status === "finished" && !this.ended && view.players.length > 0) {
      this.ended = true;
      const totals = [...view.players].sort((a, b) => a.seat - b.seat).map((p) => p.total);
      const top = Math.max(...totals);
      const lead = totals.filter((t) => t === top).length > 1;
      out.push({ t: "end", totals, winner: lead ? "draw" : totals.indexOf(top) });
    }
    return out;
  }

  private convert(e: OnlineEvent, seatOf: Map<string, number>, view: PlayerView): PublicEvent | null {
    if (e.type === "diceRolled") {
      const seat = seatOf.get(e.playerId);
      return seat === undefined ? null : { t: "roll", seat, rollNo: e.roll, dice: [...e.dice] };
    }
    if (e.type === "categoryScored") {
      const seat = seatOf.get(e.playerId);
      if (seat === undefined) return null;
      const before = this.cards.get(e.playerId) ?? {};
      const after: Card = { ...before, [e.category]: e.points };
      this.cards.set(e.playerId, after);
      const totalsOf = (override?: { id: string; card: Card }) =>
        [...view.players].sort((a, b) => a.seat - b.seat).map((p) => total(p.playerId === override?.id ? override.card : this.cards.get(p.playerId) ?? {}));
      return {
        t: "score", seat, category: e.category, points: e.points, cardBefore: before, cardAfter: after,
        totalsBefore: totalsOf({ id: e.playerId, card: before }), totalsAfter: totalsOf(), round: Math.min(12, Object.keys(before).length + 1),
      };
    }
    return null;
  }
}
