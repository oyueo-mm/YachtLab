/**
 * Ad consent, separate from the usage-statistics consent (src/analytics/consent.ts). An ad provider sets its own
 * cookies/identifiers, so it needs its own decision, recorded on this device and withdrawable in the settings.
 * Default (no decision) = no ad provider is loaded. Wording and the settings entry belong to the privacy track.
 */
export const AD_CONSENT_KEY = "yachtlab.adsConsent.v1";
export type AdConsent = "granted" | "declined" | null;

export function readAdConsent(): AdConsent {
  try {
    const v = globalThis.localStorage?.getItem(AD_CONSENT_KEY);
    return v === "granted" || v === "declined" ? v : null;
  } catch {
    return null;
  }
}

export function writeAdConsent(decision: Exclude<AdConsent, null>) {
  try {
    globalThis.localStorage?.setItem(AD_CONSENT_KEY, decision);
  } catch {
    /* storage unavailable: treated as no consent */
  }
}
