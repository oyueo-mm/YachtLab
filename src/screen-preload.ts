/**
 * DEVOPS-7 (D-1204): the game, profile and tutorial screens are separate chunks (see App.tsx `screen()`). After the home
 * page is up they are fetched one at a time in idle time, most likely next screen first, so a tap on "AI 대전" or "프로필"
 * finds the code already loaded. Skipped when the browser asks to save data. Failures are ignored: the screen then
 * loads on demand, exactly as it would without this file.
 */
const loaders: (() => Promise<unknown>)[] = [
  () => import("./play/HumanGame"),
  () => import("./play/Onboarding"),
  () => import("./shell/Profile"),
  () => import("./LocalGame"),
  () => import("./play/SoloGame"),
  () => import("./play/Tutorial"),
  () => import("./play/OnlineEntry"),
  () => import("./play/OnlineGame"),
  () => import("./MyGames"),
  () => import("./play/OnlineWatch"),
  () => import("./shell/MatchRewards"),
];
let started = false;
export function preloadScreensWhenIdle() {
  if (started || typeof window === "undefined") return;
  started = true;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const idle = (fn: () => void) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 4000 }) : window.setTimeout(fn, 1500));
  let next = 0;
  const step = () => {
    const load = loaders[next++];
    if (load) load().catch(() => undefined).finally(() => idle(step));
  };
  idle(step);
}
