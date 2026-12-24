import { useEffect, useState } from "react";
import { clearAttribution } from "../analytics/attribution";
import { needsConsentPrompt, writeConsent } from "../analytics/consent";
import { SERVER_STATS_EVENT, resumePlayStats, serverStatsOn, setServerEnabled } from "../analytics/play-stats";
import { updateSettings } from "../settings";
import { t } from "../i18n";
import { LEGAL_VISIBLE } from "../legal/release";
import { keepNoticeSpace } from "../ui/notice-space";
import "./stats-consent.css";

/** The one place a consent answer is applied (the home card and the welcome dialog both call it). Declining clears everything, as before. */
const LATER_KEY = "yachtlab.statsConsent.later";
const CHANGED = "yachtlab:consent-changed";
/** "Decide later" in the welcome dialog: stays undecided, but this session's home card does not ask again. */
export function deferStatsConsent() {
  try { sessionStorage.setItem(LATER_KEY, "1"); } catch {}
  window.dispatchEvent(new Event(CHANGED));
}
export const deferred = () => { try { return sessionStorage.getItem(LATER_KEY) === "1"; } catch { return false; } };

export function decideStatsConsent(granted: boolean) {
  window.setTimeout(() => window.dispatchEvent(new Event(CHANGED)), 0);
  writeConsent(granted ? "granted" : "declined");
  updateSettings({ usageStats: granted });
  if (granted) void resumePlayStats();
  else { setServerEnabled(false); clearAttribution(); }
}

/** Opt-in mode only (STATS_CONSENT_MODE): asks once, on the home screen. Renders nothing in opt-out mode or while the server's PLAY_STATS is off. */
export default function StatsConsentCard({ active }: { active: boolean }) {
  // Re-read on every change: the card may already be mounted behind the welcome dialog when the answer is given there.
  const [, setTick] = useState(0);
  const open = needsConsentPrompt() && !deferred();
  // The question only makes sense while the server collects at all (PLAY_STATS on): no card while it is off or not yet known.
  const [serverOn, setServerOn] = useState(serverStatsOn);
  useEffect(() => {
    const sync = () => { setServerOn(serverStatsOn()); setTick((n) => n + 1); };
    window.addEventListener(SERVER_STATS_EVENT, sync);
    window.addEventListener(CHANGED, sync);
    sync();
    return () => { window.removeEventListener(SERVER_STATS_EVENT, sync); window.removeEventListener(CHANGED, sync); };
  }, []);
  if (!open || !active || !serverOn) return null;
  const decide = (granted: boolean) => {
    decideStatsConsent(granted);
  };
  return (
    <div ref={keepNoticeSpace} className="stats-consent" role="dialog" aria-label={t("stats.consent.title")}>
      <strong>{t("stats.consent.title")}</strong>
      <p>{t("stats.consent.body")}{LEGAL_VISIBLE && <> <a href="#privacy">{t("stats.consent.more")}</a></>}</p>
      <div className="stats-consent-actions">
        <button type="button" className="secondary" onClick={() => decide(false)}>{t("stats.consent.decline")}</button>
        <button type="button" className="secondary" onClick={() => decide(true)}>{t("stats.consent.accept")}</button>
      </div>
    </div>
  );
}
