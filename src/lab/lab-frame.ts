/**
 * LAB-INTEGRATED-1 (OWNER 12-22 §10): the admin console runs the research labs in an iframe of the game site
 * (src/admin/screens/Labs.tsx). The game site lets ONLY the admin origin frame it (CSP frame-ancestors, scripts/site/build-site.mjs),
 * so "framed by another origin" means "inside the admin console". That page has its own, partitioned storage and no sign-in
 * cookie (SameSite=Lax is not sent to a cross-site frame), and this module makes the isolation explicit instead of relying on
 * browser defaults:
 *  - no member session is read (account-client `session()` → null), so nothing can act on a real account;
 *  - no guest wallet (economy-client), so no guest record, coins or items are created on the production server;
 *  - no usage counters (traffic-class `excludedFromStats`), so lab visits never look like new players;
 *  - only the lab screens and the offline practice screens open (`frameAllows`): online play, matchmaking, the shop, rewards,
 *    friends and every other server-backed screen fall back to the lab (App `enter`).
 * Every rule can only REDUCE what the page does; a page that is not framed by another origin behaves exactly as before
 * (the test lab's own seat frames are same-origin, so they keep working).
 */
import type { Route } from "../routes";

export function framedByOtherOrigin(win: { self: unknown; top: unknown; parent: { location: { href: string } } } | undefined = globalThis.window as never): boolean {
  if (!win || win.self === win.top) return false;
  try {
    // A cross-origin parent's address cannot be read (SecurityError); the same-origin parent of a test-lab seat frame can.
    void win.parent.location.href;
    return false;
  } catch {
    return true;
  }
}

/** Decided once per page load (a frame cannot change who frames it). */
export const ADMIN_FRAMED: boolean = framedByOtherOrigin();

/** The screens a framed lab may open: the labs and the offline practice screens the tutorial test needs. */
export const FRAME_ROUTES: ReadonlySet<Route> = new Set<Route>([
  "lab", "watch", "tournament", "analysis", "dice-lab", "cosmetics-lab", "economy-lab", "test-lab", "tutorial-lab",
  "home", "tutorial", "practice", "learn", "play-setup", "play", "pvp-setup", "pvp", "records", "licenses",
]);

export const frameAllows = (route: Route, framed = ADMIN_FRAMED): boolean => !framed || FRAME_ROUTES.has(route);

/** Admin-only text (src/lab is outside the player-facing Hangul baseline, like TUTORIAL_LAB_TITLE). */
export const FRAME_BLOCKED_TEXT = "관리자 연구실 안에서는 열 수 없는 화면이에요.";
