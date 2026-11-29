import { useEffect, useLayoutEffect } from "react";

/**
 * PROFILE (D-268): coming back (browser/app back) to the profile or the record list puts the page where it
 * was. The app scrolls every new page to the top, so a page remembers its own position when it leaves and
 * restores it only when it is entered by a history step back — a fresh visit from a menu still starts at the
 * top. Records arrive late (server, IndexedDB), so the restore retries for a short while until the page is
 * tall enough (at most 1.5 s, holding the spot 0.3 s once reached), and stops at once if the player scrolls or taps.
 */
const KEY = "yachtlab.scroll-memory.v1";
const BACK_WINDOW_MS = 1500;
const TRY_MS = 1500;
const HOLD_MS = 300;
let poppedAt = 0;
let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("popstate", () => (poppedAt = Date.now()));
}
listen();

type Saved = Record<string, { y: number; at: number; entry?: number }>;
/** The app numbers every history entry (`history.state.idx`, also for plain hash links). */
const entryIndex = (): number | undefined => (typeof history.state?.idx === "number" ? history.state.idx : undefined);
function read(): Saved {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function write(key: string, y: number, entry: number | undefined) {
  try {
    const all = read();
    all[key] = { y: Math.max(0, Math.round(y)), at: Date.now(), entry };
    sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: nothing to restore later */
  }
}
export const savedScroll = (key: string) => read()[key]?.y ?? null;
/**
 * A return is a popstate (back/forward) that lands on the same history entry the page was saved from.
 * Following a hash link also fires popstate in browsers, but it lands on a new entry number.
 */
function returnTarget(key: string): number | null {
  if (!enteredByBack()) return null;
  const saved = read()[key];
  if (!saved || saved.entry === undefined || saved.entry !== entryIndex()) return null;
  return saved.y;
}
/** For tests and the review dialog: whether the last navigation was a history step back. */
export const enteredByBack = () => Date.now() - poppedAt < BACK_WINDOW_MS;

export function useScrollMemory(key: string, active = true) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const target = returnTarget(key);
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
      let reachedAt = 0;
      const step = () => {
        if (cancelled) return;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const want = Math.min(target, Math.max(0, max));
        if (Math.abs(window.scrollY - want) > 2) window.scrollTo(0, want);
        // Hold the spot a little after reaching it (the browser's own history scroll restoration and late
        // content can still move the page), then let go so later scrolls by the app are not undone.
        if (Math.abs(window.scrollY - target) <= 2) reachedAt ||= Date.now();
        if (Date.now() > until || (reachedAt && Date.now() - reachedAt > HOLD_MS)) return stop();
        frame = requestAnimationFrame(step);
      };
      // After the app's own "new page starts at the top" effect.
      frame = requestAnimationFrame(step);
    }
    return stop;
  }, [key, active]);
  // Remember the position while the page is shown (on scroll), never on unmount: by then the next page
  // may be laid out, and React's development double-mount would overwrite it with the fresh page's 0.
  useLayoutEffect(() => {
    if (!active || typeof window === "undefined") return;
    // Read at scroll time: the app numbers a new history entry only after this page has mounted.
    let last: { y: number; entry: number | undefined } | null = null;
    let frame = 0;
    const onScroll = () => {
      last = { y: window.scrollY, entry: entryIndex() };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (last && last.entry !== undefined) write(key, last.y, last.entry);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [key, active]);
}
