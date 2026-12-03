/**
 * RESULT-LATENCY-1: how long the match-end popup takes to appear after the final state reaches the screen.
 * Measured on the device, kept in memory only (no personal data, nothing sent anywhere); tests and the console read
 * `window.__resultLatency`. The popup never waits longer than RESULT_OPEN_MAX_MS for a score effect to lead in.
 */
export const RESULT_OPEN_MAX_MS = 250;

export type ResultLatencySample = { matchId: string; ms: number };
const samples: ResultLatencySample[] = [];
const started = new Map<string, number>();

/** The final state is on screen (the result panel just mounted for this match). Only the first call per match counts. */
export function markResultFinal(matchId: string, now = performance.now()): void {
  if (!started.has(matchId)) started.set(matchId, now);
}

/** The popup opened. Records final → open once per match. */
export function markResultShown(matchId: string, now = performance.now()): number | null {
  const from = started.get(matchId);
  if (from === undefined) return null;
  started.delete(matchId);
  const ms = Math.max(0, now - from);
  samples.push({ matchId, ms });
  if (samples.length > 50) samples.shift();
  if (typeof window !== "undefined") (window as unknown as { __resultLatency?: ResultLatencySample[] }).__resultLatency = samples;
  return ms;
}

/** Nearest-rank percentile of a sample list (p in 0..100). Empty → null. */
export function percentile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

/** How long to wait before opening: a running big score effect leads in, but never longer than the cap. */
export function openDelay(effectRemainingMs: number): number {
  return Math.min(RESULT_OPEN_MAX_MS, Math.max(0, effectRemainingMs));
}
