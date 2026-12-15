/**
 * Usage-statistics consent mode (ANALYTICS-2/3, prepared for the PIPC answer; docs/legal/LEGAL-OPTIONS-2026-12-02.md §B).
 *
 *  - "opt-out" (not used; kept for reference): counters are collected while the settings switch "이용 통계 보내기" is on (default on).
 *  - "opt-in" (current, OWNER 12-05 decision, in force since GROWTH-EXECUTION-1): nothing is collected until the player agrees (default off, nothing stored or sent before the
 *    decision, agreement is recorded on this device and can be withdrawn in the settings at any time).
 *
 * Switching the mode is this one constant. In opt-in mode a switch value of `true` saved earlier is ignored
 * until the player agrees again, so nobody is counted by an old default.
 */
export type StatsConsentMode = "opt-out" | "opt-in";
export const STATS_CONSENT_MODE: StatsConsentMode = "opt-in";

export const CONSENT_KEY = "yachtlab.statsConsent.v1";
export type ConsentDecision = "granted" | "declined" | null;

export function readConsent(): ConsentDecision {
  try {
    const v = globalThis.localStorage?.getItem(CONSENT_KEY);
    return v === "granted" || v === "declined" ? v : null;
  } catch {
    return null;
  }
}

export function writeConsent(decision: Exclude<ConsentDecision, null>) {
  try {
    globalThis.localStorage?.setItem(CONSENT_KEY, decision);
  } catch {
    /* storage unavailable: treated as no consent */
  }
}

/** True when no counter may be collected: opted out (opt-out mode) or not agreed yet / withdrawn (opt-in mode). */
export function statsOptedOut(usageStats: boolean, mode: StatsConsentMode = STATS_CONSENT_MODE, decision: ConsentDecision = readConsent()): boolean {
  if (mode === "opt-in") return !(usageStats && decision === "granted");
  return !usageStats;
}

/** What the settings switch shows. */
export const statsSwitchOn = (usageStats: boolean, mode: StatsConsentMode = STATS_CONSENT_MODE, decision: ConsentDecision = readConsent()) => !statsOptedOut(usageStats, mode, decision);

/** The one-time consent card is needed only in opt-in mode before any decision. */
export const needsConsentPrompt = (mode: StatsConsentMode = STATS_CONSENT_MODE, decision: ConsentDecision = readConsent()) => mode === "opt-in" && decision === null;
