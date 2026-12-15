import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";

/**
 * TEST rewarded ad (PUZZLE-AD-RETRY, mock mode only). It contacts no network and shows no real ad: a labelled placeholder that counts down,
 * can be closed at any time (closing = no reward, nothing is lost) and reports "completed" once the time is up. A real provider adapter
 * replaces this component behind the same `onFinish` contract; none exists and none may be enabled before the ads activation gates.
 */
export type RewardedAdResult = "completed" | "closed";
export function RewardedAdDialog({ durationMs, onFinish }: { durationMs: number; onFinish: (r: RewardedAdResult) => void }) {
  const [left, setLeft] = useState(Math.ceil(durationMs / 1000));
  const done = useRef(false);
  const finish = (r: RewardedAdResult) => {
    if (done.current) return;
    done.current = true;
    onFinish(r);
  };
  useEffect(() => {
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const rest = durationMs - (performance.now() - t0);
      setLeft(Math.max(0, Math.ceil(rest / 1000)));
      if (rest <= 0) {
        window.clearInterval(id);
        finish("completed");
      }
    }, 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs]);
  return createPortal(
    <div className="rewarded-ad-layer" role="presentation">
      <div className="rewarded-ad" role="dialog" aria-modal="true" aria-label={t("daily.retry.adLabel")} data-ad-mock="rewarded">
        <p className="rewarded-ad-tag">{t("daily.retry.adTag")}</p>
        <div className="rewarded-ad-box" aria-hidden="true" />
        <p className="rewarded-ad-count" role="status">{left > 0 ? t("daily.retry.adCount", { n: left }) : t("daily.retry.adDone")}</p>
        <button type="button" className="secondary" onClick={() => finish("closed")}>{t("daily.retry.close")}</button>
      </div>
    </div>,
    document.body,
  );
}
