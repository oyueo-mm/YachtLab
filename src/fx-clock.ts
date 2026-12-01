/**
 * One frame clock for every decorative layer (COSMETIC-PERF-1, 2026-12-01).
 *
 * Before: the living board, the theme synergy, the 3D dice glow (a 66 ms timer) and the trail layer each
 * ran their own rAF loop or timer, so a combined equip (volcano + lava dice …) produced a new browser
 * frame whenever ANY of them was due — roughly the sum of their rates, with every layer repainting and
 * recompositing at a different moment. Now they subscribe here: ONE rAF loop, and a layer that wants
 * 30 / 15 fps runs on every 2nd / 4th frame of the shared counter. Rates are powers of two, so the due
 * frames of a slow layer are always a subset of a faster layer's — the browser produces frames at the
 * rate of the fastest layer only, never more, and all canvases change in the same frame.
 *
 * Presentation only: no dice values, physics, scores or AI are read here. The dice table itself keeps its
 * own animation loop (it has priority); only its idle glow timer is driven from here.
 */
export type ClockSub = {
  /** Is the layer on screen and does it have anything to draw (or one last clear)? */
  want(): boolean;
  /** Run on every n-th frame (1 = 60 fps, 2 = 30, 4 = 15). Read each frame, so a tier change applies at once. */
  every(): number;
  /** Draw one frame. `dt` = seconds since this layer last ran (capped). */
  run(now: number, dt: number): void;
};

/** Frames between runs for a wanted interval in ms (60 Hz base): 1, 2 or 4 only, so due frames nest. */
export const framesFor = (ms: number): 1 | 2 | 4 => (ms <= 24 ? 1 : ms <= 56 ? 2 : 4);

type Entry = { sub: ClockSub; last: number };
const subs = new Set<Entry>();
let raf = 0;
let frame = 0;
/** Diagnostics for tests and the perf probe. */
export const clockStats = { loops: 0, ticks: 0, runs: 0, subs: 0 };
if (typeof window !== "undefined") (window as unknown as { __yachtlabFxClock?: typeof clockStats }).__yachtlabFxClock = clockStats;

function tick(now: number) {
  raf = 0;
  if (typeof document !== "undefined" && document.hidden) return; // resumed by wakeClock on visibilitychange
  frame++;
  clockStats.ticks++;
  let any = false;
  for (const e of [...subs]) {
    if (!e.sub.want()) continue;
    any = true;
    if (frame % e.sub.every() !== 0) continue;
    const dt = e.last ? Math.min(0.1, (now - e.last) / 1000) : 0.03;
    e.last = now;
    clockStats.runs++;
    e.sub.run(now, dt);
  }
  if (any) raf = requestAnimationFrame(tick);
}
/** Start the loop if it is stopped (an event arrived, the tab came back, the board scrolled into view). */
export function wakeClock() {
  if (!raf && subs.size && !(typeof document !== "undefined" && document.hidden)) {
    raf = requestAnimationFrame(tick);
    clockStats.loops++;
  }
}
export function subscribeClock(sub: ClockSub): () => void {
  const e: Entry = { sub, last: 0 };
  subs.add(e);
  clockStats.subs = subs.size;
  wakeClock();
  return () => {
    subs.delete(e);
    clockStats.subs = subs.size;
    if (!subs.size && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => wakeClock());
