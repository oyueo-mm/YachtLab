import { useEffect, useRef, useState } from "react";
import { motionLevel } from "../settings";
import { playSfx, type Sfx } from "../sound";

/**
 * FEEDBACK-1: one small, shared vocabulary for "something happened" feedback (taps, selections, confirmed
 * results, rewards). Presentation only: nothing here changes a rule, a price, a roll or a server value.
 *
 * Contract (D-feedback):
 *  - `tap` and `select` are immediate and local. They never claim a result.
 *  - `confirm`, `reward` and `special` are only to be called AFTER the server (or the local engine) has
 *    confirmed the outcome. A pending request shows a neutral busy state, not these.
 *  - Nothing blocks input: no overlay, no pointer-events lock, animations are CSS-only and short.
 *  - The same cue on the same kind inside `MIN_GAP_MS` is dropped, so a burst cannot become a wall of sound.
 */
export type FeedbackKind = "tap" | "select" | "confirm" | "reward" | "special" | "error";

/** Which existing sound a kind uses (null = silent). Reuses the shipped Sfx set; no new audio assets. */
export const FEEDBACK_SFX: Record<FeedbackKind, Sfx | null> = {
  tap: null,
  select: "hold",
  confirm: "fxBell",
  reward: "fxCoin",
  special: "achievement",
  error: null,
};

/** CSS class (see feedback.css) that carries each kind's one-shot visual. */
export const FEEDBACK_CLASS: Record<FeedbackKind, string> = {
  tap: "fb-tap",
  select: "fb-select",
  confirm: "fb-confirm",
  reward: "fb-reward",
  special: "fb-special",
  error: "fb-error",
};

export const MIN_GAP_MS = 120;
const lastAt = new Map<FeedbackKind, number>();

/** True when this kind may fire now; records the time. Exported for tests. */
export function admitCue(kind: FeedbackKind, now: number, gap = MIN_GAP_MS, memory: Map<FeedbackKind, number> = lastAt): boolean {
  const prev = memory.get(kind);
  if (prev !== undefined && now - prev < gap) return false;
  memory.set(kind, now);
  return true;
}

/**
 * Plays the cue for `kind`: the sound (when allowed by the user's sound settings) and, when `el` is given
 * and motion is not reduced, a one-shot class on it. Safe to call from any handler.
 */
export function cue(kind: FeedbackKind, el?: Element | null) {
  if (typeof window === "undefined") return;
  if (!admitCue(kind, performance.now())) return;
  const sfx = FEEDBACK_SFX[kind];
  if (sfx) playSfx(sfx);
  if (el) pulse(el, kind);
}

/** Restart-safe one-shot animation class. Removed on animationend (or after a timeout as a backstop). */
export function pulse(el: Element, kind: FeedbackKind) {
  if (motionLevel() === "none") return;
  const cls = FEEDBACK_CLASS[kind];
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth; // restart the animation when the same cue repeats
  el.classList.add(cls);
  const done = () => el.classList.remove(cls);
  el.addEventListener("animationend", done, { once: true });
  window.setTimeout(done, 1200);
}

/* ------------------------------------------------------------------ count up ------------------------------------------------------------------ */

export const COUNT_MS = 700;
/** easeOutCubic on t in 0..1. */
export const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
/** Value shown `elapsedMs` into a count from `from` to `to`; always an integer, always ends exactly on `to`. */
export function countValue(from: number, to: number, elapsedMs: number, durationMs = COUNT_MS): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return to; // never show NaN: fall straight to the confirmed value
  if (durationMs <= 0 || elapsedMs >= durationMs) return to;
  return Math.round(from + (to - from) * easeOut(elapsedMs / durationMs));
}

/**
 * Whether a balance change deserves an animation: only an increase from a known previous value. The first
 * load (previous undefined), a decrease (purchase) and no change just show the number.
 */
export function balanceGain(previous: number | undefined, next: number | undefined): number {
  if (previous === undefined || next === undefined || !Number.isFinite(previous) || !Number.isFinite(next)) return 0;
  return next > previous ? next - previous : 0;
}

/**
 * Ids that are done in `next` but were known and not done in `prev` (same id). A first load (no `prev`) and a
 * re-rolled slot (different id) are not completions, so opening a page never replays old results.
 */
export function newlyDone(prev: readonly { id: string; done: boolean }[] | undefined, next: readonly { id: string; done: boolean }[]): string[] {
  if (!prev) return [];
  const before = new Map(prev.map((q) => [q.id, q.done]));
  return next.filter((q) => q.done && before.get(q.id) === false).map((q) => q.id);
}

/**
 * Animated display value for a number that always comes from a confirmed source (a server snapshot). The
 * real `value` is what accessible labels must use; this only affects the visible digits. Under reduced
 * motion the digits jump straight to the value.
 */
export function useCountUp(input: number | undefined): { shown: number | undefined; gain: number; key: number } {
  const value = typeof input === "number" && Number.isFinite(input) ? input : undefined; // a missing/invalid balance shows "–", never NaN
  const [shown, setShown] = useState(value);
  const [gain, setGain] = useState(0);
  const [key, setKey] = useState(0);
  const prev = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    window.cancelAnimationFrame(raf.current);
    const g = balanceGain(before, value);
    if (value === undefined || before === undefined || g === 0 || motionLevel() === "none") {
      setShown(value);
      setGain(0);
      return;
    }
    setGain(g);
    setKey((k) => k + 1);
    const from = shown ?? before;
    const t0 = performance.now();
    const step = (now: number) => {
      const v = countValue(from, value, now - t0);
      setShown(v);
      if (v !== value) raf.current = window.requestAnimationFrame(step);
    };
    raf.current = window.requestAnimationFrame(step);
    const clear = window.setTimeout(() => setGain(0), 1400);
    return () => {
      window.cancelAnimationFrame(raf.current);
      window.clearTimeout(clear);
    };
    // `shown` is deliberately not a dependency: it is the animation's own output.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return { shown, gain, key };
}
