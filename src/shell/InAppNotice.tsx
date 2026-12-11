import { useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, X } from "lucide-react";
import { t } from "../i18n";
import { CopyLink } from "../pwa/InstallGuide";
import { externalOpenUrl, inAppMenuHint, useInstallState } from "../pwa/install";
import "./install-banner.css";

const DISMISS_KEY = "yachtlab.inapp-notice-dismissed.v1";

function wasDismissed() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/** The page the player is on, with any campaign query kept so a visit that began in an app is still counted once it moves to a real browser. */
function hereUrl() {
  return `${location.origin}${import.meta.env.BASE_URL}${location.search}${location.hash || "#home"}`;
}

/**
 * IN-APP-1: a player who arrives from Instagram, KakaoTalk, … lands in an embedded browser where Google
 * sign-in is refused and the app cannot be installed. Say so once, up front, with the shortest way out
 * (a deep link where the app has one, otherwise the app's own menu path and a copyable link). Playing
 * as a guest keeps working, so this is a dismissible hint, never a wall. Hidden once the page runs as an installed app.
 */
export default function InAppNotice({ active }: { active: boolean }) {
  const state = useInstallState();
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (!active || dismissed || state.installed || state.path !== "in-app") return null;
  const open = externalOpenUrl(state.inApp, state.platform, hereUrl());
  const close = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Closed for this view only.
    }
  };
  return createPortal(
    <aside className="install-banner in-app-notice" aria-label={t("inapp.aria")}>
      <img src={`${import.meta.env.BASE_URL}icons/app-192.png`} alt="" width={32} height={32} />
      <div>
        <strong>{t("inapp.title")}</strong>
        <p>{t("inapp.body", { hint: inAppMenuHint(state.inApp, state.platform) })}</p>
      </div>
      <div className="in-app-notice-actions">
        {open && <a className="secondary button-link" href={open}><ExternalLink size={16} aria-hidden="true" /> {t("inapp.open")}</a>}
        <CopyLink url={hereUrl()} />
      </div>
      <button type="button" className="icon-button" aria-label={t("inapp.close")} onClick={close}><X size={18} aria-hidden="true" /></button>
    </aside>, document.body
  );
}
