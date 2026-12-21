import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Share2, X } from "lucide-react";
import { promptInstall, useInstallState } from "../pwa/install";
import "./install-banner.css";
import { tr } from "../i18n/tm";

const DISMISS_KEY = "yachtlab.install-dismissed.v1";

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The one-time home banner on phones (D-055, MOBILE-PWA D-246). It appears only where installing works
 * right here (native dialog, or iOS Safari's Share menu), never in in-app browsers, and once closed it
 * stays closed on this browser. The always-available entry is 설정·메뉴 → 앱 설치.
 */
export default function InstallBanner({ active }: { active: boolean }) {
  const state = useInstallState();
  const [dismissed, setDismissed] = useState(wasDismissed);
  const [instructions, setInstructions] = useState(false);
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 760px)").matches);

  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 760px)");
    if (!query) return;
    const sync = () => setPhone(query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // The banner remains dismissed for the current tab.
    }
  };

  const install = async () => {
    if ((await promptInstall()) === "dismissed") dismiss();
  };

  const offer = state.path === "prompt";
  if (!active || !phone || dismissed || state.installed || (!offer && state.path !== "ios-safari")) return null;
  return createPortal(
    <aside className="install-banner" aria-label={tr("앱 설치")}>
      <img src={`${import.meta.env.BASE_URL}icons/app-192.png`} alt="" width={32} height={32} />
      <div>
        <strong>{tr("요트다이스랩 설치")}</strong>
        <p>{instructions ? tr("Safari의 공유 메뉴에서 ‘홈 화면에 추가’를 선택하세요.") : tr("홈 화면에서 바로 열어요.")}</p>
      </div>
      {offer ? (
        <button type="button" className="secondary" onClick={() => void install()}><Download size={16} aria-hidden="true" /> {tr("설치")}</button>
      ) : (
        <button type="button" className="secondary" aria-expanded={instructions} onClick={() => setInstructions(!instructions)}><Share2 size={16} aria-hidden="true" /> {tr("추가 방법")}</button>
      )}
      <button type="button" className="icon-button" aria-label={tr("설치 안내 닫기")} onClick={dismiss}><X size={18} aria-hidden="true" /></button>
    </aside>, document.body
  );
}
