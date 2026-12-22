import { useEffect } from "react";
import { createPortal } from "react-dom";
import App from "../App";
import { openSettings } from "../shell/settings-open";
import "./notice-scene.css";

/** DESIGN-REVIEW-1 (OWNER 12-22): the real app with its settings already open; the button opens them again after they were closed. */
export default function SettingsScene() {
  useEffect(() => { const timer = setTimeout(openSettings, 300); return () => clearTimeout(timer); }, []);
  return <><App />{createPortal(<nav className="notice-picker" aria-label="비교 화면 도구"><button type="button" onClick={openSettings}>설정 열기</button></nav>, document.body)}</>;
}
