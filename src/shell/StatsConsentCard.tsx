import { useState } from "react";
import { needsConsentPrompt, writeConsent } from "../analytics/consent";
import { resumePlayStats, setServerEnabled } from "../analytics/play-stats";
import { updateSettings } from "../settings";
import { t } from "../i18n";
import "./stats-consent.css";

/** Opt-in mode only (STATS_CONSENT_MODE): asks once, on the home screen. Renders nothing in the current opt-out mode. */
export default function StatsConsentCard({ active }: { active: boolean }) {
  const [open, setOpen] = useState(needsConsentPrompt);
  if (!open || !active) return null;
  const decide = (granted: boolean) => {
    writeConsent(granted ? "granted" : "declined");
    updateSettings({ usageStats: granted });
    if (granted) void resumePlayStats();
    else setServerEnabled(false);
    setOpen(false);
  };
  return (
    <div className="stats-consent" role="dialog" aria-label={t("stats.consent.title")}>
      <strong>{t("stats.consent.title")}</strong>
      <p>{t("stats.consent.body")}</p>
      <div className="stats-consent-actions">
        <button type="button" className="secondary" onClick={() => decide(false)}>{t("stats.consent.decline")}</button>
        <button type="button" onClick={() => decide(true)}>{t("stats.consent.accept")}</button>
      </div>
    </div>
  );
}
