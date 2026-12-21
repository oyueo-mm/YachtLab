import { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { BUILD_ID } from "../version";
import "./update-notice.css";
import { tr } from "../i18n/tm";

/**
 * "A newer site is published" notice (NEXT-1 1-H). It floats above the page (portal into <body>) so the
 * home cards never shift or shrink when it appears or leaves. It never reloads by itself: the player
 * chooses 새로고침, or 나중에 hides it for this tab. The caller holds it back while a game is running or a
 * quick match is waiting (a reload would drop the wait).
 */
const KEY = "yachtlab.update-later";

function dismissedBuild(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function UpdateNotice({ show }: { show: boolean }) {
  // The dismissal is remembered per running build: the next update after a reload asks again.
  const [later, setLater] = useState(() => dismissedBuild() === BUILD_ID);
  if (!show || later || typeof document === "undefined") return null;
  const dismiss = () => {
    setLater(true);
    try {
      sessionStorage.setItem(KEY, BUILD_ID);
    } catch {
      // storage unavailable: hidden until this page is reloaded
    }
  };
  return createPortal(
    <div className="update-notice" role="status" aria-live="polite">
      <p>{tr("새 버전이 나왔어요.")}</p>
      <button type="button" className="update-notice-reload" onClick={() => location.reload()}>
        {tr("새로고침")}
      </button>
      <button type="button" className="update-notice-close" onClick={dismiss} aria-label={tr("나중에")}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}
