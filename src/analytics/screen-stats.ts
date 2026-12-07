import { count, statsActive, who } from "./play-stats";
import {
  browserBucket, osBucket, routeBucket, screenTimeBucket, sessionDurBucket, sessionPagesBucket, statKey, vitalRating, type STAT_VITALS,
} from "./play-stats-contract";

/**
 * ANALYTICS-3 (D-900~D-919) — screens, sessions, environment and Web Vitals as COUNTERS (the ANALYTICS-2 pipeline).
 *
 *  - Same flag and same opt-out as every other counter (PLAY_STATS + "이용 통계 보내기"): nothing is measured, and no
 *    session state is written, while statistics are off.
 *  - A screen is a route name from a closed list (STAT_ROUTES). No URL, query, hash, room code or token ever reaches
 *    a key. The admin console and the test labs are not in the list, so their traffic is never counted (D-903).
 *  - Time is FOREGROUND time only: it accrues while the page is visible and stops when it is hidden.
 *  - A session is a run of foreground use that ends after 30 minutes without the page being visible. Its summary is kept
 *    on the device (counters, no identifier) and added once: when the 30-minute timer fires while the page is still
 *    hidden, or at the next visit/screen change after the gap. A device that goes silent before either happens loses
 *    its last session (a known undercount, documented in docs/analytics/ANALYTICS-3-DESIGN.md).
 *  - Counts are credited to the KST day of the moment they are added, not the day the session started.
 */
// Must differ from the sign-in token key (account-client.ts). Sharing it would overwrite or erase a member's login.
const KEY = "yachtlab.stats-session.v1";
export const SESSION_GAP_MS = 30 * 60_000;
type Sess = { lastAt: number; activeMs: number; pages: number; entry: string; exit: string; who: "member" | "guest" };
type Cur = { route: string; activeMs: number; since: number | null };

let cur: Cur | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let perfDone = false;

function readSess(): Sess | null {
  try {
    const r = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null") as Partial<Sess> | null;
    if (!r || typeof r !== "object" || !routeBucket(String(r.entry)) || !routeBucket(String(r.exit))) return null;
    return { lastAt: Number(r.lastAt) || 0, activeMs: Math.max(0, Number(r.activeMs) || 0), pages: Math.max(1, Number(r.pages) || 1), entry: String(r.entry), exit: String(r.exit), who: r.who === "member" ? "member" : "guest" };
  } catch {
    return null;
  }
}
function writeSess(s: Sess | null) {
  try {
    if (s) globalThis.localStorage?.setItem(KEY, JSON.stringify(s));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* private mode / quota: best effort */
  }
}

/** Adds foreground time since the last accrual to the current screen visit and the session. */
function accrue(now: number) {
  if (!cur || cur.since === null) return;
  const d = Math.max(0, Math.min(now - cur.since, SESSION_GAP_MS));
  cur.activeMs += d;
  cur.since = now;
  const s = readSess();
  if (s) {
    s.activeMs += d;
    s.lastAt = now;
    writeSess(s);
  }
}

function emitSession(s: Sess, now: number) {
  count(statKey("session", s.who, sessionDurBucket(s.activeMs), sessionPagesBucket(s.pages)), 1, now);
  count(statKey("session.entry", s.entry), 1, now);
  count(statKey("session.exit", s.exit), 1, now);
}

/** Ends the stored session when it has been quiet for the gap. Returns true when it did (a new one may start). */
export function closeIfStale(now: number): boolean {
  const s = readSess();
  if (!s || now - s.lastAt <= SESSION_GAP_MS) return false;
  writeSess(null); // clear first: a second tab that reads null does nothing (no double count)
  emitSession(s, now);
  return true;
}

function finishScreen(now: number) {
  if (!cur) return;
  accrue(now);
  count(statKey("screen.time", cur.route, screenTimeBucket(cur.activeMs)), 1, now);
  cur = null;
}

let routeSource: () => string = () => "";
/** App registers how to read the current screen, so counting that starts after the server answered (or the switch is turned back on) begins with the screen already showing. */
export function setRouteSource(fn: () => string) {
  routeSource = fn;
}
export const startScreens = (now = Date.now()) => {
  const r = routeSource();
  if (r) trackScreen(r, now);
};

/** Call on every screen change (and once at start). A route outside the closed list (admin, labs) counts nothing. */
export function trackScreen(route: string, now = Date.now(), visible = typeof document === "undefined" || document.visibilityState !== "hidden") {
  if (!statsActive()) {
    cur = null;
    return;
  }
  const r = routeBucket(route);
  if (cur && cur.route === route && r) return; // same screen (a re-render), not a move
  const prev = cur?.route ?? null;
  finishScreen(now);
  if (!r) return;
  closeIfStale(now);
  const user = who();
  let s = readSess();
  if (!s) s = { lastAt: now, activeMs: 0, pages: 0, entry: r, exit: r, who: user };
  s.pages += 1;
  s.exit = r;
  s.lastAt = now;
  s.who = user;
  writeSess(s);
  cur = { route: r, activeMs: 0, since: visible ? now : null };
  count(statKey("screen.view", r, user), 1, now);
  const from = prev && routeBucket(prev);
  if (from) count(statKey("screen.flow", from, r), 1, now);
}

/** Page visibility changed: stop / resume the foreground clock; a long absence ends the session. */
export function trackVisibility(hidden: boolean, now = Date.now()) {
  if (!statsActive()) return;
  if (hidden) {
    accrue(now);
    if (cur) cur.since = null;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (cur?.since === null) closeIfStale(Date.now() + 1);
    }, SESSION_GAP_MS + 1000);
    return;
  }
  clearTimeout(timer);
  if (closeIfStale(now) && cur) {
    // came back after the gap: the visible screen starts a fresh session
    const route = cur.route;
    cur = null;
    trackScreen(route, now, true);
    return;
  }
  if (cur) cur.since = now;
}

/** One per visit: installed app or tab, orientation, coarse OS / browser family. */
export function collectEnv(now = Date.now()) {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  const pwa = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const landscape = window.innerWidth > window.innerHeight;
  const ua = navigator.userAgent ?? "";
  count(statKey("env", pwa ? "pwa" : "browser", landscape ? "landscape" : "portrait", osBucket(ua), browserBucket(ua)), 1, now);
}

/** Web Vitals of this page load → bands only. Reported once, when the page is first hidden. */
export function observePerf(now = () => Date.now()): () => void {
  if (perfDone || typeof PerformanceObserver === "undefined" || typeof document === "undefined") return () => {};
  perfDone = true;
  let lcp = 0;
  let cls = 0;
  const observers: PerformanceObserver[] = [];
  const watch = (type: string, fn: (e: PerformanceEntry) => void) => {
    try {
      const o = new PerformanceObserver((l) => l.getEntries().forEach(fn));
      o.observe({ type, buffered: true });
      observers.push(o);
    } catch {
      /* the browser does not support this entry type: that vital is simply not reported */
    }
  };
  watch("largest-contentful-paint", (e) => void (lcp = e.startTime));
  watch("layout-shift", (e) => {
    const ls = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
    if (!ls.hadRecentInput) cls += ls.value;
  });
  let sent = false;
  const report = () => {
    if (sent || document.visibilityState !== "hidden") return;
    sent = true;
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const put = (m: (typeof STAT_VITALS)[number], v: number | null) => {
      if (v !== null && Number.isFinite(v) && v >= 0) count(statKey("perf", m, vitalRating(m, v)), 1, now());
    };
    put("lcp", lcp > 0 ? lcp : null);
    put("cls", cls);
    put("ttfb", nav ? nav.responseStart : null);
    observers.forEach((o) => o.disconnect());
    document.removeEventListener("visibilitychange", report);
  };
  document.addEventListener("visibilitychange", report);
  return () => {
    document.removeEventListener("visibilitychange", report);
    observers.forEach((o) => o.disconnect());
  };
}

/** Test seam: forget the in-memory screen / timer / perf state. */
export function resetScreenStats() {
  cur = null;
  clearTimeout(timer);
  perfDone = false;
}
