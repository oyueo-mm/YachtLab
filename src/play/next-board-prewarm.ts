import { nextBoardWanted, nextBoardFailed } from "./next-board-rollout";

/**
 * ENGINE-NEXT-PERF-1: schedules the shader warm-up of ONE board at idle time (the board the player has equipped, so the first game or preview does not
 * pay for the context and the compile). Loads nothing eagerly: the WebGL code stays behind a dynamic import and runs only when the browser is idle,
 * never on a data-saver connection or a low-memory device, and never twice for the same board.
 *
 * MOBILE-PERF-1 (D-1270): the warm-up is one synchronous block (hundreds of ms on a phone at 4x CPU), so it must not land on top of the screens where
 * the player is signing in, shopping or otherwise busy. It waits (a) while such a page is open, (b) for a quiet moment with no tap, key or scroll in the
 * last 1.5 s, and (c) while the browser reports input waiting. Whatever it waited for is re-checked on page change and on a timer, so the board is still
 * warm by the time a game is opened from home.
 */
const done = new Set<string>();
const waiting = new Set<string>();
type Idle = (cb: () => void, o?: { timeout: number }) => number;

/** Pages where the player is mid-task and a long block would be felt: sign-in return, shop, draw, inventory, profile, quests, rewards, mailbox. */
const BUSY_PAGE = /^#(login=|login-error=|shop|draw|inventory|profile|quests|achievements|rewards|mailbox|friends|suggestions|account)/;
const QUIET_MS = 1500;
const RETRY_MS = 2000;
let lastInput = 0;
let hooked = false;

function hook() {
  if (hooked) return;
  hooked = true;
  const mark = () => { lastInput = performance.now(); };
  for (const type of ["pointerdown", "keydown", "scroll", "touchmove"]) window.addEventListener(type, mark, { capture: true, passive: true });
  window.addEventListener("hashchange", () => window.setTimeout(drain, 300));
}
function ready() {
  if (BUSY_PAGE.test(location.hash)) return false;
  if (performance.now() - lastInput < QUIET_MS) return false;
  const pending = (navigator as Navigator & { scheduling?: { isInputPending?: () => boolean } }).scheduling?.isInputPending?.();
  return !pending;
}
function drain() {
  const idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback;
  for (const itemId of [...waiting]) {
    if (!ready()) { window.setTimeout(drain, RETRY_MS); return; }
    waiting.delete(itemId);
    done.add(itemId);
    const run = () => { void import("./next-board-mount").then((m) => m.prewarmNextBoard(itemId)).catch(() => done.delete(itemId)); };
    // after the first screens are up: the idle callback waits for a quiet main thread, the timeout keeps it from never running
    if (idle) idle(run, { timeout: 8000 });
    else window.setTimeout(run, 3000);
    return; // one board per pass; the next one (if any) is checked again after this one ran
  }
}

export function scheduleNextBoardPrewarm(itemId?: string | null) {
  if (typeof window === "undefined" || !itemId || done.has(itemId) || waiting.has(itemId) || !nextBoardWanted(itemId) || nextBoardFailed(itemId)) return;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData || (nav.deviceMemory !== undefined && nav.deviceMemory <= 2)) return;
  hook();
  waiting.add(itemId);
  // never in the first seconds of the page (images, fonts and the first screen come first)
  window.setTimeout(drain, 2500);
}
