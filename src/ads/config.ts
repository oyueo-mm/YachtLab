/**
 * ADS-DISPLAY-1 (COMMERCIALIZATION-1 track A, D-1450): ad management layer — configuration.
 *
 * Nothing here loads a real ad. The default mode is "off" and every unknown value also means "off" (fail closed).
 * "mock" renders a labelled placeholder (tests, local demos, placement review). "live" is deliberately NOT
 * accepted yet: a real provider needs the OWNER's account, a published privacy policy that names the ad provider
 * and an approved activation (docs/commercialization/ADS-ACTIVATION-GATES.md). Rewarded video ads are a
 * separate server-side system (src/monetization, worker/src/monetization.ts) and are not touched here.
 */
export type AdMode = "off" | "mock";

export type AdSlotId = "home_banner" | "records_banner" | "content_inline";

export type AdSlotDef = {
  id: AdSlotId;
  /** Screens that may show this slot. Everything else is blocked (allow-list, not deny-list). */
  routes: readonly string[];
  /** Space reserved before the ad loads, so a late or missing ad never moves the page (layout shift 0). */
  reserve: { width: number; height: number };
  /** The slot shows only when the window is at least this big, so an ad never pushes a one-screen page into scrolling. */
  minViewport?: { width: number; height: number };
};

/** Initial candidates (docs/commercialization/ADS-PLACEMENT-UX.md). Non-intrusive, outside any play surface. */
export const AD_SLOTS: Record<AdSlotId, AdSlotDef> = {
  home_banner: { id: "home_banner", routes: ["home"], reserve: { width: 320, height: 100 }, minViewport: { width: 360, height: 700 } },
  records_banner: { id: "records_banner", routes: ["records"], reserve: { width: 320, height: 100 } },
  content_inline: { id: "content_inline", routes: ["learn"], reserve: { width: 336, height: 280 } },
};

/**
 * Screens that never show an ad, whatever the slot table says (OWNER 12-14: dice area, category pick, turn timer,
 * real-time match, gacha controls, sign-in and payment, admin). Checked first and tested to cover every game shell.
 */
export const AD_FORBIDDEN_ROUTES: readonly string[] = [
  "play", "pvp", "solo", "online-room", "spectate", "play-setup", "pvp-setup", "practice", "tutorial",
  "draw", "shop", "account", "admin", "daily", "lab", "watch", "tournament", "analysis", "dice-lab",
  "economy-lab", "cosmetics-lab", "test-lab", "tutorial-lab", "privacy", "terms", "policy", "contact",
];

/** Reads `ADS_MODE`-like input. Only the exact string "mock" enables anything; "live" is rejected until activation. */
export function adMode(value: unknown): AdMode {
  return value === "mock" ? "mock" : "off";
}

/** Local-storage key for the developer kill switch (the remote kill switch is `AdRemoteConfig.killed`). */
export const AD_KILL_KEY = "yachtlab.ads.kill";

export type AdRemoteConfig = {
  /** Emergency stop: true disables every slot immediately, whatever else is configured. */
  killed?: boolean;
  /** Slots switched off individually. */
  disabledSlots?: readonly AdSlotId[];
};

export function slotAllowedOn(slot: AdSlotId, route: string): boolean {
  if (AD_FORBIDDEN_ROUTES.includes(route)) return false;
  return AD_SLOTS[slot]?.routes.includes(route) ?? false;
}
