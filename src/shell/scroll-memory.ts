import { useEffect, useLayoutEffect } from "react";

/**
 * PROFILE (D-268): coming back (browser/app back) to the profile or the record list puts the page where it
 * was. The app scrolls every new page to the top, so a page remembers its own position when it leaves and
 * restores it only when it is entered by a history step back — a fresh visit from a menu still starts at the
 * top. Records arrive late (server, IndexedDB), so the restore retries for a short while until the page is
 * tall enough (holding the spot for up to 1.5 s), and stops at once if the player scrolls or taps.
 */
const KEY = "yachtlab.scroll-memory.v1";
const BACK_WINDOW_MS = 1500;
const TRY_MS = 1500;
let poppedAt = 0;
let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("popstate", () => (poppedAt = Date.now()));
}
listen();

type Saved = Record<string, { y: number; at: number }>;
function read(): Saved {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function write(key: string, y: number) {
  try {
    const all = read();
    all[key] = { y: Math.max(0, Math.round(y)), at: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: nothing to restore later */
  }
}
export const savedScroll = (key: string) => read()[key]?.y ?? null;
/** For tests and the review dialog: whether the last navigation was a history step back. */
export const enteredByBack = () => Date.now() - poppedAt < BACK_WINDOW_MS;

export function useScrollMemory(key: string, active = true) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const target = enteredByBack() ? savedScroll(key) : null;
    let frame = 0;
    let cancelled = false;
    const stop = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(e, stop);
    };
    if (target && target > 0) {
      for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(e, stop, { passive: true });
      const until = Date.now() + TRY_MS;
      const step = () => {
        if (cancelled) return;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const want = Math.min(target, Math.max(0, max));
        if (Math.abs(window.scrollY - want) > 2) window.scrollTo(0, want);
        // Keep holding the spot for the whole window: late content and the browser's own history scroll
        // restoration can move the page after the first successful jump. Any player input ends it.
        if (Date.now() > until) return stop();
        frame = requestAnimationFrame(step);
      };
      // After the app's own "new page starts at the top" effect.
      frame = requestAnimationFrame(step);
    }
    return stop;
  }, [key, active]);
  // Saved in the synchronous commit that removes the page: by the time passive effects run, the next page
  // is laid out and the browser may already have moved the scroll position.
  useLayoutEffect(() => {
    if (!active || typeof window === "undefined") return;
    return () => write(key, window.scrollY);
  }, [key, active]);
}
