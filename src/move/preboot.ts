import { onlineServerUrl } from "../online/client";
import { askToImport } from "./prompt";
import { readReplayRows, writeReplayRows } from "./replays";
import { cameFromOldSite, parseMoveHash, runInbound, runOutbound, type FetchLike } from "./transfer";

/**
 * DOMAIN-2: runs before the app starts (main.tsx). With no `#move=` in the address and no VITE_MOVE_TARGET in the
 * build it resolves immediately and nothing about today's site changes.
 *
 *  - Inbound (the new site): a `#move=` fragment brings the old origin's saved data.
 *  - Outbound (the old site, built with VITE_MOVE_TARGET): hand the data over and go to the new address; if that is
 *    not possible, resolve and let the app run here as before.
 */
/** The new site asks for the full address of the page that sent the player, so it can tell this build from other pages of the shared origin. */
function sendFullReferrer(): void {
  const meta = document.createElement("meta");
  meta.name = "referrer";
  meta.content = "no-referrer-when-downgrade"; // https -> https keeps the path (never sent over plain http)
  document.head.append(meta);
}

export async function preboot(): Promise<void> {
  if (typeof location === "undefined" || typeof localStorage === "undefined") return;
  const fetcher = ((input, init) => fetch(input, init as RequestInit)) as FetchLike;
  try {
    if (parseMoveHash(location.hash)) {
      await runInbound({ trusted: cameFromOldSite(document.referrer, location.origin), confirm: askToImport, server: onlineServerUrl(), storage: localStorage, location, history, fetch: fetcher, writeReplays: writeReplayRows });
      return;
    }
    const target = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_MOVE_TARGET;
    if (!target || !/^https:\/\//.test(target) || new URLSearchParams(location.search).has("nomove")) return;
    const outcome = await runOutbound({ server: onlineServerUrl(), target, base: import.meta.env.BASE_URL, storage: localStorage, location, fetch: fetcher, beforeLeave: sendFullReferrer, readReplays: readReplayRows });
    // The browser is leaving this page: keep the app from starting (and from creating data) in the meantime.
    // If the navigation does not happen (blocked), the app still starts after a few seconds.
    if (outcome === "moved") await new Promise<void>((resolve) => setTimeout(resolve, 5000));
  } catch {
    /* never block the app */
  }
}
