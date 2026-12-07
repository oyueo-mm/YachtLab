import { useSyncExternalStore } from "react";

/**
 * DAILY-UX-4: while the puzzle screen is open, #daily takes the in-game shell (`shell-game`, `page-play`) so the board and
 * the score sheet use the very layout rules of a real match instead of a copy. A tiny external flag: the puzzle screen
 * sets it while mounted, the app shell reads it. Presentation only.
 */
let open = false;
const listeners = new Set<() => void>();
export function setPuzzleShell(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const usePuzzleShell = () => useSyncExternalStore(subscribe, () => open, () => false);
