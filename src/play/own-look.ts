import { useSyncExternalStore } from "react";
import { GUEST_LOOK, sanitizeLook, type PublicLook } from "../economy/live/catalog";
import { session } from "../identity/account-client";
import { scheduleNextBoardPrewarm } from "./next-board-prewarm";

/**
 * The signed-in player's own equipped look for screens without a server (offline AI, local games,
 * 1인 플레이). It comes from the account's economy snapshot (server-validated loadout) and is cached
 * on this device per account, so offline screens keep the look after a reload. Guests use the default
 * look. Presentation only: nothing here touches rules, dice values or AI.
 */
const KEY = "yachtlab.own-look.v1";
type Cached = { account: string; look: PublicLook };
/** A signed-out browser with a guest wallet keeps its own equipped look under this key (BUG-CHAT-EQUIP). */
const GUEST_KEY = "guest";
const accountOf = (s: string | null) => (s ? s.split(".")[1] ?? null : null);
let current: PublicLook = read();
scheduleNextBoardPrewarm(current.board);
const listeners = new Set<() => void>();

function read(): PublicLook {
  try {
    const account = accountOf(session()) ?? GUEST_KEY;
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Cached | null;
    return raw && raw.account === account ? sanitizeLook(raw.look) : GUEST_LOOK;
  } catch {
    return GUEST_LOOK;
  }
}
/** Called with the latest economy snapshot look (or null when signed out). */
export function setOwnLook(look: PublicLook | null) {
  const member = accountOf(session());
  const account = member ?? (look ? GUEST_KEY : null);
  // No snapshot yet (offline, server unreachable): the player keeps the cached look of this account / guest wallet.
  const next = look && account ? sanitizeLook(look) : account ? read() : GUEST_LOOK;
  try {
    if (look && account) localStorage.setItem(KEY, JSON.stringify({ account, look: next } satisfies Cached));
    else if (!account) localStorage.removeItem(KEY); // signed out without a guest wallet: nothing to keep
  } catch {
    /* storage blocked: memory only */
  }
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  scheduleNextBoardPrewarm(next.board);
  listeners.forEach((fn) => fn());
}
export const ownLook = () => current;
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onSession = () => {
    current = read();
    fn();
  };
  window.addEventListener("yachtlab-session", onSession);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("yachtlab-session", onSession);
  };
};
export const useOwnLook = () => useSyncExternalStore(subscribe, ownLook, () => GUEST_LOOK);

/**
 * Board look for offline screens: only a board the player actually equipped changes the table; the
 * default board keeps each screen's original matte table exactly as before.
 */
export const equippedBoard = (look: PublicLook) => (look.board === GUEST_LOOK.board ? null : look);
