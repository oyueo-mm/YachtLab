import { useEffect, useRef, useState } from "react";
import { adoptTicket, currentOwner, type HeldTicket } from "../offline/rewards";
import { forgetGame, saveGame, savedGame, takeOver, takenOver, type ResumeSlot, type Saved } from "./resume";
import { tr } from "../i18n/tm";

/**
 * RESUME-1 for one game screen. `saved` is the game found when the screen opened; `restore` rebuilds it (a broken
 * or unfitting record is ignored and the screen starts a new game).
 */
export function useResume<T, R>(slot: ResumeSlot, restore: (data: T) => R | null) {
  const [found] = useState(() => {
    const owner = currentOwner();
    const saved: Saved<T> | null = savedGame<T>(slot, owner);
    let game: R | null = null;
    try {
      game = saved && restore(saved.data);
    } catch {
      game = null;
    }
    return { owner, saved: game ? saved : null, game };
  });
  /** The wallet of the game on screen. */
  const owner = useRef(found.owner);
  const current = useRef<string | null>(found.saved?.id ?? null);
  useEffect(() => {
    if (found.saved) takeOver(found.saved.id);
  }, [found]);
  return {
    game: found.game,
    /** The resumed game's ticket, claimed for this page (null: the game goes on without a reward). */
    ticket: (): HeldTicket | null => (found.saved?.ticket && adoptTicket(found.saved.ticket) ? found.saved.ticket : null),
    /** Throws when another page has taken this game over: it may not be played here any more. */
    check(id: string) {
      if (takenOver(id)) throw Error(tr("이 경기는 다른 창에서 이어 하고 있어요. 여기서 계속하려면 새로고침해 주세요."));
    },
    save(id: string, ticket: HeldTicket | null, data: T) {
      current.current = id;
      saveGame(slot, { owner: owner.current, id, ticket, data });
    },
    /** The game is finished or replaced: it cannot be resumed (and a page holding an older copy stops). */
    end(id: string) {
      if (takenOver(id)) return;
      takeOver(id);
      forgetGame(slot, id);
    },
    /** A new game starts on this screen for whoever is signed in now. */
    renew() {
      owner.current = currentOwner();
      current.current = null;
    },
    /** Is the game on screen kept for later? (leaving the screen is then not abandoning it) */
    kept: () => !!current.current && savedGame(slot, owner.current)?.id === current.current,
  };
}
