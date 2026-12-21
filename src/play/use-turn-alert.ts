import { useEffect } from "react";
import { tr } from "../i18n/tm";

/**
 * MULTI-ENGAGEMENT (tempo): when it becomes my turn while this tab is in the background, mark the tab title
 * ("내 차례 · …") and give one short vibration where the device supports it, so waiting for others in a long
 * 3+ player match does not mean watching the screen. No sound, no notification permission, no storage.
 * The title is restored as soon as the tab is visible again or the turn passes.
 */
export function useTurnAlert(myTurn: boolean, enabled: boolean) {
  useEffect(() => {
    if (typeof document === "undefined" || !enabled || !myTurn) return;
    const original = document.title.replace(/^내 차례 · /, "");
    const mark = () => {
      document.title = document.hidden ? tr("내 차례 · ") + original : original;
    };
    if (document.hidden) {
      try {
        navigator.vibrate?.(120);
      } catch {
        /* unsupported */
      }
    }
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => {
      document.removeEventListener("visibilitychange", mark);
      document.title = original;
    };
  }, [myTurn, enabled]);
}
