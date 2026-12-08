/**
 * GACHA-CRANE-4 timeline. Cheap named marks (performance.now) kept in `window.__cranePerf` so a run can be measured the same way every time
 * (scripts/crane/measure-shop.cjs). Nothing here is shown to the player and nothing reads it back at runtime.
 */
export type PerfMark = { name: string; t: number };
export function mark(name: string) {
  try {
    const w = window as unknown as { __cranePerf?: PerfMark[] };
    const list = (w.__cranePerf ??= []);
    if (list.length < 400) list.push({ name, t: Math.round(performance.now() * 10) / 10 });
  } catch { /* no window */ }
}
