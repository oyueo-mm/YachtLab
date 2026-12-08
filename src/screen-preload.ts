/**
 * DEVOPS-7 (D-1204): the game, profile and tutorial screens are separate chunks (see App.tsx `screen()`). After the home
 * page is up they are fetched one at a time in idle time, most likely next screen first, so a tap on "AI 대전" or "프로필"
 * finds the code already loaded. Skipped when the browser asks to save data. A screen's own `preload` loads it into
 * the screen holder, so its first render is immediate. Failures are ignored: the screen then loads on demand, exactly as it would without this file.
 */
type Loader = () => Promise<unknown>;
let loaders: Loader[] = [];
let started = false;
let active = false;
let next = 0;
let timer = 0;
let busy = false;
const idle = (fn: () => void) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 4000 }) : window.setTimeout(fn, 1500));
function step() {
  if (!active || busy) return;
  const load = loaders[next++];
  // Loading a chunk also runs it. One at a time, and only while the visitor is still on the home page: a tap on a room, a roll
  // or a score must never wait behind code for a screen that was not asked for.
  if (!load) return;
  busy = true;
  load().catch(() => undefined).finally(() => { busy = false; if (active) idle(step); });
}
/** Idle prefetch runs only while `home` is true (the home page is showing); it pauses on any other page and resumes on return.
 * `order` is the screens' `preload` functions, most likely next screen first (see App.tsx). */
export function preloadScreensWhenIdle(home: boolean, order: Loader[]) {
  loaders = order;
  if (typeof window === "undefined") return;
  active = home;
  window.clearTimeout(timer);
  if (!home) return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  if (started) { idle(step); return; }
  started = true;
  // Not in the first moments after the home page appears: the page's own images and fonts come first.
  timer = window.setTimeout(() => idle(step), 1200);
}
