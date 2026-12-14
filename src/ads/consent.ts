/**
 * Ad consent, separate from the usage-statistics consent (src/analytics/consent.ts). An ad provider sets its own
 * cookies/identifiers, so it needs its own decision, recorded on this device and withdrawable in the settings.
 * Default (no decision) = no ad provider is loaded. COMMERCIALIZATION-1 C (D-1483): the question is shown once, inside the
 * ad slot itself (src/ads/AdConsentNotice.tsx), with two equal buttons and the 14+ requirement stated; withdrawal is a
 * settings switch (src/shell/Chrome.tsx). Neither appears while ads are off.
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

const listeners = new Set<() => void>();
/** Re-evaluate whoever shows or hides an ad because of the decision (slots, the settings switch). */
export const subscribeAdConsent = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function writeAdConsent(decision: Exclude<AdConsent, null>) {
  try {
    globalThis.localStorage?.setItem(AD_CONSENT_KEY, decision);
  } catch {
    /* storage unavailable: treated as no consent */
  }
  listeners.forEach((l) => l());
}

/**
 * Whether the one-time question may be shown. Only while nothing has been decided: a "declined" answer is never asked
 * again (no repeated popups, no nudging); the settings switch is the way back.
 */
export const needsAdConsentPrompt = (decision: AdConsent = readAdConsent()) => decision === null;
