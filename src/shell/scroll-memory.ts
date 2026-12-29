import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * PROFILE (D-268): coming back (browser/app back) to the profile or the record list puts the page where it
 * was. The app scrolls every new page to the top, so a page remembers its own position when it leaves and
 * restores it only when it is entered by a history step back — a fresh visit from a menu still starts at the
 * top. Records arrive late (server, IndexedDB), so the restore keeps the spot until the page is ready (`ready`,
 * e.g. the server record list has arrived) and has stopped growing: it lets go once the spot is reached and the
 * page height has not changed for 0.3 s (at most 2.5 s after the page is ready, 15 s in all), and stops at once if
 * the player scrolls or taps. Letting go as soon as the spot was first reached was not enough on
 * slow devices: the record list could still arrive above the spot and the browser's scroll anchoring then moved
 * the page down by the list's height, or the page was still too short and the restore gave up part way.
 */
const KEY = "yachtlab.scroll-memory.v1";
const BACK_WINDOW_MS = 3000;
const TRY_MS = 2500;
const MAX_MS = 15000;
const HOLD_MS = 300;
let poppedAt = 0;
let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("popstate", () => (poppedAt = Date.now()));
  // The app places the page itself (every new page starts at the top, D-268 restores on back). Left on
  // "auto", the browser's own restoration could still land late — after its remembered anchor element
  // reappeared — and move a page the app had already placed (seen as a jump of one record list's height).
  try {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  } catch {
    /* not supported: keep the browser default */
  }
}
listen();

type Saved = Record<string, { y: number; at: number; entry?: number }>;
/** The app numbers every history entry (`history.state.idx`, also for plain hash links). */
export const entryIndex = (): number | undefined => (typeof history.state?.idx === "number" ? history.state.idx : undefined);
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

export function useScrollMemory(key: string, active = true, ready = true) {
  const readyRef = useRef(ready);
  readyRef.current = ready;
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
      const hardStop = Date.now() + MAX_MS;
      let until = 0; // set when the page reports ready
      let height = -1;
      let settledAt = 0; // since when the spot is held and the page height unchanged
      const step = () => {
        if (cancelled) return;
        const h = document.documentElement.scrollHeight;
        const want = Math.min(target, Math.max(0, h - window.innerHeight));
        if (Math.abs(window.scrollY - want) > 2) window.scrollTo(0, want);
        // Hold the spot while late content still changes the page (the browser's own history scroll
        // restoration and scroll anchoring can move it), then let go so later scrolls by the app are not undone.
        const held = Math.abs(window.scrollY - target) <= 2;
        const now = Date.now();
        if (readyRef.current) until ||= now + TRY_MS;
        if (!until || !held || h !== height) settledAt = 0;
        else settledAt ||= now;
        height = h;
        if (now > hardStop || (until && now > until) || (settledAt && now - settledAt > HOLD_MS)) return stop();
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
