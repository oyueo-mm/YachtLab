/**
 * DOMAIN-2 (D-690): the public address of this build, in one place.
 *
 * The site is served from GitHub Pages today (`oyueo-mm.github.io/YachtLab/`) and moves to `yachtdicelab.app`.
 * A build names its own address with VITE_SITE_URL (the site build sets it); builds that do not keep the
 * current address, so nothing changes until the move. Never hard-code the address elsewhere: links that must
 * point at "this site" (share cards, daily share) read it from here, and links that must work wherever the page
 * is opened (invites, watch links) use `location`.
 */
const LEGACY_SITE_URL = "https://oyueo-mm.github.io/YachtLab/";

function readSiteUrl(): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SITE_URL;
  if (env && /^https:\/\/[a-z0-9.-]+\/(?:[A-Za-z0-9._~-]+\/)*$/i.test(env)) return env;
  return LEGACY_SITE_URL;
}

/** Absolute address of this build's home page, with a trailing slash. */
export const SITE_URL = readSiteUrl();
/** Host and path without the scheme and trailing slash, for printing (`yachtdicelab.app`). */
export const SITE_LABEL = SITE_URL.replace(/^https:\/\//, "").replace(/\/$/, "");
