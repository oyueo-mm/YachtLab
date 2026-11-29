import { useContext, useEffect, useRef } from "react";
import { currentRoute, type Route } from "../routes";
import { ActivityVisible } from "./activity-visible";

/**
 * BUG-NAV (D-315~D-317): the app's own record of the browser history it created.
 *
 * Every entry the app pushes carries `history.state.idx` (App.tsx). The browser does not let a page read the
 * URL of earlier entries, so the app remembers which screen each index showed (per tab, sessionStorage).
 * With that, an in-app "뒤로" can step back to the screen the player actually came from (history.go(-n))
 * instead of pushing a fixed destination, and a modal that pushed its own entry (review, item detail) is
 * closed by the browser / phone back button instead of leaving the page under it.
 */
const KEY = "yachtlab.nav-trail.v1";
const KEEP = 120;

type Trail = Record<string, Route>;
function read(): Trail {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function write(trail: Trail) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail));
  } catch {
    /* storage blocked: in-app back falls back to its fixed destination */
  }
}

const stateIdx = (): number | undefined => (typeof history.state?.idx === "number" ? (history.state.idx as number) : undefined);
/** The index of the current entry, shared by App.tsx and the modal entries below. */
export const navIndex = { current: (typeof history !== "undefined" && stateIdx()) || 0 };

/**
 * Remembers the screen of entry `idx`. `pushed`: a new entry replaced everything after it (the browser drops
 * the forward entries on pushState), so their records go too.
 */
export function recordEntry(idx: number, route: Route, pushed = false) {
  const trail = read();
  if (pushed) for (const k of Object.keys(trail)) if (Number(k) > idx) delete trail[k];
  for (const k of Object.keys(trail)) if (Number(k) < idx - KEEP) delete trail[k];
  trail[idx] = route;
  write(trail);
}
export const routeAt = (idx: number): Route | undefined => read()[idx];

/**
 * The nearest earlier entry whose screen is not skipped. Null when the record has a gap (an entry the app did
 * not number, storage cleared) or the player opened the app at this entry: the caller uses a fixed fallback.
 */
export function stepsBack(skip: (route: Route) => boolean, from = navIndex.current): { steps: number; route: Route } | null {
  const trail = read();
  for (let idx = from - 1, steps = 1; idx >= 0 && steps <= KEEP; idx--, steps++) {
    const route = trail[idx];
    if (!route) return null;
    if (!skip(route)) return { steps, route };
  }
  return null;
}

/* ------------------------------------------------------------ modal entries ------------------------------------------------------------ */

type Overlay = { id: number; idx: number; close: () => void };
let seq = 0;
const overlays = new Map<number, Overlay>();
/** An overlay closed by the app whose entry is still the current one (consumed on the next tick). */
let releasing: number | null = null;
/** True while the app itself steps back over a closed overlay's entry (App.tsx keeps the same screen). */
let selfBack = false;

const overlayOfState = (): number | undefined => (typeof history.state?.overlay === "number" ? (history.state.overlay as number) : undefined);
export const isOverlayEntry = () => overlayOfState() !== undefined;
/** An entry left by a modal that is no longer open (the player left the page by the address bar, for example). */
export function staleOverlayEntry() {
  const id = overlayOfState();
  return id !== undefined && !overlays.has(id);
}
/** For App.tsx: the popstate was the app consuming a closed modal's entry (no screen change). */
export function takeSelfBack() {
  const v = selfBack;
  selfBack = false;
  return v;
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    const idx = stateIdx() ?? -1;
    for (const o of [...overlays.values()]) {
      if (o.idx <= idx) continue;
      overlays.delete(o.id);
      o.close();
    }
  });
}

/**
 * Pushes a history entry for an open modal (same URL). Back closes the modal; the returned release is for a
 * modal closed by its own button, and steps back over the entry so the next back leaves the page as usual.
 */
export function pushOverlay(close: () => void, route: Route = currentRoute()): () => void {
  const id = ++seq;
  let idx: number;
  if (releasing !== null && overlayOfState() === releasing) {
    // A modal closed and another opened in the same moment (switching items, React's development re-mount):
    // reuse the entry instead of stacking one per modal.
    idx = stateIdx() ?? navIndex.current;
    history.replaceState({ ...history.state, idx, overlay: id }, "");
    releasing = null;
  } else {
    idx = ++navIndex.current;
    history.pushState({ idx, overlay: id }, "", location.href);
    recordEntry(idx, route, true);
  }
  navIndex.current = idx;
  overlays.set(id, { id, idx, close });
  return () => {
    if (!overlays.delete(id)) return;
    if (overlayOfState() !== id) return;
    releasing = id;
    setTimeout(() => {
      if (releasing !== id) return;
      releasing = null;
      // A navigation in between replaced the entry (App.tsx pushRoute): nothing to step over.
      if (overlayOfState() !== id) return;
      selfBack = true;
      history.back();
    }, 0);
  };
}

/** A modal closed by the browser / phone back button. Inactive while its page is hidden (suspended activity). */
export function useBackDismiss(onClose: () => void, active = true) {
  const visible = useContext(ActivityVisible);
  const close = useRef(onClose);
  close.current = onClose;
  const on = active && visible;
  useEffect(() => {
    if (!on || typeof window === "undefined") return;
    return pushOverlay(() => close.current());
  }, [on]);
}
