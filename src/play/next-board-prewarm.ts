import { nextBoardWanted, nextBoardFailed } from "./next-board-rollout";

/**
 * ENGINE-NEXT-PERF-1: schedules the shader warm-up of ONE board at idle time (the board the player has equipped, so the first game or preview does not
 * pay for the context and the compile). Loads nothing eagerly: the WebGL code stays behind a dynamic import and runs only when the browser is idle,
 * never on a data-saver connection or a low-memory device, and never twice for the same board.
 */
const done = new Set<string>();
type Idle = (cb: () => void, o?: { timeout: number }) => number;

export function scheduleNextBoardPrewarm(itemId?: string | null) {
  if (typeof window === "undefined" || !itemId || done.has(itemId) || !nextBoardWanted(itemId) || nextBoardFailed(itemId)) return;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData || (nav.deviceMemory !== undefined && nav.deviceMemory <= 2)) return;
  done.add(itemId);
  const run = () => { void import("./next-board-mount").then((m) => m.prewarmNextBoard(itemId)).catch(() => done.delete(itemId)); };
  const idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback;
  // after the first screens are up: the idle callback waits for a quiet main thread, the timeout keeps it from never running
  if (idle) idle(run, { timeout: 8000 });
  else window.setTimeout(run, 3000);
}
