import { t } from "../i18n";

/**
 * The one-time ad question, drawn inside the ad slot's reserved box (so it moves nothing and never appears on a game,
 * sign-in or payment screen). Two buttons of the same size and weight; no pre-selection, no reward, no countdown.
 */
export default function AdConsentNotice({ onDecide }: { onDecide: (granted: boolean) => void }) {
  return (
    <div className="ad-consent" role="group" aria-label={t("ads.consent.title")} style={{ minHeight: "inherit", display: "flex", flexDirection: "column", gap: 8, padding: "10px 12px", border: "1px solid var(--border, #c8c8c8)", borderRadius: 10, boxSizing: "border-box", fontSize: 13, lineHeight: 1.45 }}>
      <strong>{t("ads.consent.title")}</strong>
      <span>{t("ads.consent.body")}</span>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="secondary" style={{ flex: 1, minHeight: 40 }} onClick={() => onDecide(false)}>{t("ads.consent.decline")}</button>
        <button type="button" className="secondary" style={{ flex: 1, minHeight: 40 }} onClick={() => onDecide(true)}>{t("ads.consent.accept")}</button>
      </div>
    </div>
  );
}
