import { useContext, useRef, useState, type ComponentType } from "react";
import { ActivityVisible } from "../shell/activity-visible";
import { useBackDismiss } from "../shell/nav-history";
import type { ReviewSource } from "./sources";
import type { MultiReviewMatch } from "./multi/model";
import { isMultiSource } from "./multi/source";
import { trackFeature } from "../analytics/play-stats";
import { tr } from "../i18n/tm";

type AnySource = ReviewSource | MultiReviewMatch;
type DialogProps = { source: AnySource; close: () => void; position: { current: number } };

/** `label`: the button text ("게임 리뷰" by default; a list row may use a shorter one). */
export default function ReviewLauncher({ source, label = tr("게임 리뷰"), className = "secondary" }: { source: () => AnySource | Promise<AnySource>; label?: string; className?: string }) {
  const visible = useContext(ActivityVisible);
  const [opened, open] = useState<{ source: AnySource; Dialog: ComponentType<DialogProps>; position: { current: number } } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // PROFILE (D-268): closing the review puts the list where it was (the dialog's own scrolling and the
  // focus return could otherwise move the page).
  const [scroll] = useState(() => ({ y: 0 }));
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    open(null);
    const y = scroll.y;
    const page = trigger.current;
    // DEVOPS-8: on a busy device this frame can run after the player has already left this page (seen in CI: a fresh profile
    // visit pulled down to the old list position 0.7 s late). Only put the list back while the page it belongs to is still shown.
    requestAnimationFrame(() => { if (page?.isConnected && Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); });
  };
  // BUG-NAV (D-317): the browser / phone back closes the review and stays on the page under it.
  useBackDismiss(close, !!opened);
  async function show() {
    scroll.y = window.scrollY;
    setLoading(true);
    setFailed(false);
    try {
      let match: AnySource;
      try { match = await source(); }
      catch { match = tr("기보를 읽을 수 없어요. 원본 경기 기록은 그대로 저장돼 있어요."); }
      const { default: Dialog } = (isMultiSource(match) ? await import("./multi/MultiReviewPage") : await import("./ReviewPage")) as { default: ComponentType<DialogProps> };
      open({ source: match, Dialog, position: { current: 0 } });
      trackFeature("review.open");
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <button ref={trigger} type="button" className={className} disabled={loading} onClick={() => void show()}>{label}</button>
      {loading && <span role="status">{tr("리뷰 화면을 불러오는 중…")}</span>}
      {failed && <span role="alert">{tr("리뷰 화면을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.")}</span>}
      {visible && opened && <opened.Dialog position={opened.position} source={opened.source} close={close} />}
    </>
  );
}
