import { Component, type ReactNode } from "react";
import { t } from "./i18n";

/**
 * DEVOPS-7 (D-1204): what happens when the code of a screen cannot be fetched (a flaky connection, offline without the
 * cache, or a tab from before a deploy whose old chunk names are gone).
 *
 * 1. `loadScreen` asks once more after a short pause (a dropped request often works the second time).
 * 2. If it still fails while the browser reports being online, the page reloads once, so a tab from before a deploy picks
 *    up the new build. A time stamp in session storage stops this from looping: no second reload within a minute. Offline
 *    it does not reload (that would throw away a game in progress and fail again), nor while a game is running or set aside. Only screen chunks do this, not every
 *    failed dynamic import, because optional chunks (review, shop) already handle their own failure.
 * 3. `ScreenBoundary` then shows a message and a retry button in place of that screen only; the shell (menu, settings,
 *    other screens) keeps working. Without it the error would unmount the whole app.
 */
const RELOAD_KEY = "yachtlab.chunk-reload.v1";
const RELOAD_GAP_MS = 60_000;

/** A game that only this page holds is running or set aside: no reload by itself, the screen that failed offers its retry button instead. */
let held = false;
export function holdReload(value: boolean) {
  held = value;
}

export function loadWithRetry<T>(load: () => Promise<T>, pauseMs = 400): Promise<T> {
  return load().catch(() => new Promise<void>((resume) => setTimeout(resume, pauseMs)).then(load));
}

export function reloadOnceWhenOnline(target: Window = window) {
  if (held || target.navigator.onLine === false) return;
  try {
    const last = Number(target.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GAP_MS) return;
    target.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return; // storage blocked: do not risk a reload loop
  }
  target.location.reload();
}

/** Fetch a screen the visitor asked for: one retry, then (online, once a minute) a page reload. */
export function loadScreen<T>(load: () => Promise<T>): Promise<T> {
  return loadWithRetry(load).catch((error) => {
    reloadOnceWhenOnline();
    throw error;
  });
}

export function ScreenFailure({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="econ-note" role="alert">
      <p>{t("screen.load.failed")}</p>
      <button type="button" className="secondary" onClick={onRetry}>{t("screen.load.retry")}</button>
    </div>
  );
}

/** Keeps an error inside one screen from unmounting the whole app. */
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <ScreenFailure onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}
