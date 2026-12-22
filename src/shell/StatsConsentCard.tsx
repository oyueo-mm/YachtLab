import { useEffect, useState } from "react";
import { clearAttribution } from "../analytics/attribution";
import { needsConsentPrompt, writeConsent } from "../analytics/consent";
import { SERVER_STATS_EVENT, resumePlayStats, serverStatsOn, setServerEnabled } from "../analytics/play-stats";
import { updateSettings } from "../settings";
import { t } from "../i18n";
import { LEGAL_VISIBLE } from "../legal/release";
import "./stats-consent.css";

/** The one place a consent answer is applied (the home card and the welcome dialog both call it). Declining clears everything, as before. */
export function decideStatsConsent(granted: boolean) {
  writeConsent(granted ? "granted" : "declined");
  updateSettings({ usageStats: granted });
  if (granted) void resumePlayStats();
  else { setServerEnabled(false); clearAttribution(); }
}

/** Opt-in mode only (STATS_CONSENT_MODE): asks once, on the home screen. Renders nothing in opt-out mode or while the server's PLAY_STATS is off. */
export default function StatsConsentCard({ active }: { active: boolean }) {
  const [open, setOpen] = useState(needsConsentPrompt);
  // The question only makes sense while the server collects at all (PLAY_STATS on): no card while it is off or not yet known.
  const [serverOn, setServerOn] = useState(serverStatsOn);
  useEffect(() => {
    const sync = () => setServerOn(serverStatsOn());
    window.addEventListener(SERVER_STATS_EVENT, sync);
    sync();
    return () => window.removeEventListener(SERVER_STATS_EVENT, sync);
  }, []);
  if (!open || !active || !serverOn) return null;
  const decide = (granted: boolean) => {
    decideStatsConsent(granted);
    setOpen(false);
  };
  return (
    <div className="stats-consent" role="dialog" aria-label={t("stats.consent.title")}>
      <strong>{t("stats.consent.title")}</strong>
      <p>{t("stats.consent.body")}{LEGAL_VISIBLE && <> <a href="#privacy">{t("stats.consent.more")}</a></>}</p>
      <div className="stats-consent-actions">
        <button type="button" className="secondary" onClick={() => decide(false)}>{t("stats.consent.decline")}</button>
        <button type="button" onClick={() => decide(true)}>{t("stats.consent.accept")}</button>
      </div>
    </div>
  );
}
