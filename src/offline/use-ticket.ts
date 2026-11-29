import { useEffect, type MutableRefObject } from "react";
import { claimTicket, leaveTicket, touchTicket, type HeldTicket } from "./rewards";

/**
 * BUG-SEED (D-310): the life of the offline ticket a local game was seeded with.
 * The game picks its ticket with `peekTicket` in its state initializer (no write, StrictMode-safe) and
 * this hook claims it once mounted. If another tab claimed it first, `renew` starts a fresh game
 * (nothing was rolled yet). Every action keeps the claim fresh; unmounting an unfinished game (leaving
 * the screen) gives the ticket up — back to the pool before the first roll, retired after it.
 * A finished game sets `ticket.current = null` itself, so nothing is given up then.
 */
export function useTicketLifecycle(ticket: MutableRefObject<HeldTicket | null>, actions: number, renew: () => void) {
  useEffect(() => {
    const t = ticket.current;
    if (t && !claimTicket(t)) {
      ticket.current = null;
      renew();
    }
    return () => {
      leaveTicket(ticket.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (actions > 0) touchTicket(ticket.current);
  }, [actions, ticket]);
}
