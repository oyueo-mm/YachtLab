import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Coins, PartyPopper, X } from "lucide-react";
import { countValue } from "../feedback/feedback";
import { t } from "../i18n";
import { motionLevel } from "../settings";

/**
 * DAILY-PUZZLE-REWARD-FX: the correct-answer popup. It only exists after the server has judged the answer, and its
 * coin line only after the server reported a coin grant for THIS answer (`PuzzleReward`); a correct answer whose grant
 * was not confirmed says so instead of claiming coins. Presentation only: no ledger or policy value is computed here.
 *
 * - "paid": +coins (one level), "all": level coins + all-clear bonus, "unconfirmed": correct, grant not confirmed.
 * - Motion: transform/opacity only; `motionLevel()` "none" (system reduced motion) shows the final state at once and
 *   "lite" (low-end or the reduced-effects setting) drops the coin burst.
 */
export type RewardPopupState =
  | { kind: "paid"; level: string; coins: number }
  | { kind: "all"; level: string; coins: number; bonus: number }
  | { kind: "unconfirmed"; level: string; retry: "idle" | "busy" | "failed" }
  /** DAILY-UX-4: every answer ends in this one short popup: right without coins (past day, no payout screen), or wrong. */
  | { kind: "right"; level: string }
  | { kind: "wrong"; level: string; again: boolean };

const COUNT_MS = 600;

function useCount(to: number, animate: boolean) {
  const [shown, setShown] = useState(animate ? 0 : to);
  useEffect(() => {
    if (!animate) return setShown(to);
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const v = countValue(0, to, now - t0, COUNT_MS);
      setShown(v);
      if (v !== to) raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [to, animate]);
  return shown;
}

export function PuzzleRewardPopup({ state, hasNext, allCleared = false, onContinue, onNext, onBack, onRetry, onAdRetry }: {
  state: RewardPopupState; hasNext: boolean; allCleared?: boolean; onContinue: () => void; onNext: () => void; onBack?: () => void; onRetry: () => void;
  /** PUZZLE-AD-RETRY: set only when the server offers a retry after this wrong answer (test ads). */
  onAdRetry?: () => void;
}) {
  const motion = motionLevel();
  const total = state.kind === "paid" ? state.coins : state.kind === "all" ? state.coins + state.bonus : 0;
  const shown = useCount(total, motion !== "none");
  const primary = useRef<HTMLButtonElement>(null);
  const previous = useRef<Element | null>(null);
  useEffect(() => {
    previous.current = document.activeElement;
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onContinue();
      // two or three buttons: keep Tab inside the dialog
      if (e.key === "Tab") {
        const buttons = [...document.querySelectorAll<HTMLButtonElement>(".daily-reward-pop button:not(:disabled)")];
        if (!buttons.length) return;
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.shiftKey ? (i <= 0 ? buttons.length - 1 : i - 1) : (i + 1) % buttons.length;
        e.preventDefault();
        buttons[next].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      (previous.current as HTMLElement | null)?.focus?.();
    };
    // the handlers are stable enough for one open dialog; re-binding on every render would lose focus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const plain = state.kind === "right" || state.kind === "wrong";
  const confirmed = state.kind !== "unconfirmed";
  const title = state.kind === "wrong" ? t("daily.reward.wrong") : state.kind === "all" ? t("daily.reward.allClear") : t("daily.reward.correct");
  return createPortal(
    <div className="daily-reward-layer" data-motion={motion} role="presentation">
      <div className={"daily-reward-pop" + (state.kind === "all" ? " is-all" : "") + (state.kind === "wrong" ? " is-wrong" : "")} role="dialog" aria-modal="true" aria-labelledby="daily-reward-title" aria-describedby="daily-reward-body">
        <div className="daily-reward-badge" aria-hidden="true">{state.kind === "all" ? <PartyPopper size={30} /> : state.kind === "wrong" ? <X size={30} /> : <Check size={30} />}</div>
        <h2 id="daily-reward-title">{title}</h2>
        <div id="daily-reward-body" className="daily-reward-body">
          {plain ? (
            state.kind === "wrong" && state.again ? <p className="daily-reward-unconfirmed">{t("daily.reward.again")}</p> : null
          ) : confirmed ? (
            <>
              <p className="daily-reward-coins" aria-label={t("daily.reward.coinsLabel", { n: total })}>
                <Coins size={22} aria-hidden="true" />
                <span aria-hidden="true">{t("daily.reward.coins", { n: shown })}</span>
                {motion === "full" && <i className="daily-reward-burst" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((n) => <b key={n} style={{ "--n": n } as React.CSSProperties} />)}</i>}
              </p>
              {state.kind === "all" && <p className="daily-reward-split">{t("daily.reward.split", { level: state.level, coins: state.coins, bonus: state.bonus })}</p>}
            </>
          ) : (
            <p className="daily-reward-unconfirmed" role="status">
              {state.retry === "failed" ? t("daily.reward.unconfirmedAgain") : t("daily.reward.unconfirmed")}
            </p>
          )}
        </div>
        <div className="daily-reward-actions">
          {state.kind === "unconfirmed" && <button type="button" className="secondary" disabled={state.retry === "busy"} onClick={onRetry}>{state.retry === "busy" ? t("daily.reward.retrying") : t("daily.reward.retry")}</button>}
          {state.kind === "wrong" && onAdRetry && <button type="button" className="secondary" onClick={onAdRetry}>{t("daily.retry.button")}</button>}
          {plain ? (
            hasNext
              ? <button type="button" className="primary" ref={primary} onClick={onNext}>{t("daily.reward.next")}</button>
              : <button type="button" className="primary" ref={primary} onClick={onBack ?? onContinue}>{allCleared ? t("daily.reward.toChallenge") : t("daily.reward.back")}</button>
          ) : (
            <>
              {hasNext && confirmed && <button type="button" className="secondary" onClick={onNext}>{t("daily.reward.next")}</button>}
              <button type="button" className="primary" ref={primary} onClick={onContinue}>{t("daily.reward.continue")}</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
