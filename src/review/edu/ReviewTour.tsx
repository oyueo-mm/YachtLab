import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { Coach, coachTarget, type CoachCloseReason, type CoachStep } from "../../ui/Coach";
import { autoPlan, differenceSteps, fullSteps, readTourState, saveTourState, type ReviewKind, type TourPlan } from "./review-tour";
import "./edu.css";
import { tr } from "../../i18n/tm";

/** Detail of the `yachtlab:review-scene` event the scene player sends when the user picks a scene (REV-SCENE). */
export type ReviewSceneEvent = CustomEvent<{ index: number; source: "chart" | "moment" | "list" | "control" }>;
export const REVIEW_SCENE_EVENT = "yachtlab:review-scene";

/**
 * REVIEW-2 §9 tutorial for the review dialog (REV-EDU, D-295). Returns the 사용법 button and the tour itself;
 * the caller places both inside the review dialog (a tour outside a modal dialog would be inert).
 *
 * - `ready`: analysis finished, so the highlighted numbers are real. The first-visit tour waits for it.
 * - `selected`: the current scene index; a change while a "try it" step is open counts as trying it.
 * - `onStart`: e.g. switch to 간편 리뷰 and stop auto play, so every highlighted part is on screen.
 */
export function useReviewTour({ kind, ready, selected, onStart }: { kind: ReviewKind; ready: boolean; selected: number; onStart?: () => void }): { button: ReactNode; tour: ReactNode } {
  const [plan, setPlan] = useState<Exclude<TourPlan, null> | null>(null);
  const [steps, setSteps] = useState<CoachStep[]>([]);
  const [tried, setTried] = useState(false);
  const step = useRef(0);
  const entry = useRef(selected);
  const startRef = useRef(onStart);
  startRef.current = onStart;
  const now = useRef(selected);
  now.current = selected;

  const active = useRef(false);
  const begin = useCallback((next: Exclude<TourPlan, null>) => {
    active.current = true;
    startRef.current?.();
    // Highlight only what this review actually shows (e.g. no 경기 흐름 when there are no values);
    // the first step always stays so the tour never opens empty.
    window.requestAnimationFrame(() => {
      const all = next === "full" ? fullSteps(kind) : differenceSteps(kind);
      setSteps(all.filter((s, i) => i === 0 || !s.target || coachTarget(s.target)));
      setTried(false);
      setPlan(next);
    });
  }, [kind]);

  // First review of this kind on this device: once, after the analysis is ready, never over another modal.
  useEffect(() => {
    if (!ready || plan) return;
    const auto = autoPlan(readTourState(), kind);
    if (!auto) return;
    const t = window.setInterval(() => {
      if (document.querySelector("dialog[open]:not(.review-page)")) return;
      window.clearInterval(t);
      if (!active.current) begin(auto);
    }, 400);
    return () => window.clearInterval(t);
    // `plan` is left out on purpose: closing the tour must not re-arm it (the state is saved by then).
  }, [ready, kind, begin]);

  const onStep = useCallback((index: number) => {
    step.current = index;
    entry.current = now.current;
    setTried(false);
  }, []);
  useEffect(() => {
    if (plan && steps[step.current]?.tryIt && selected !== entry.current) setTried(true);
  }, [plan, steps, selected]);
  useEffect(() => {
    if (!plan) return;
    const on = () => { if (steps[step.current]?.tryIt) setTried(true); };
    window.addEventListener(REVIEW_SCENE_EVENT, on);
    return () => window.removeEventListener(REVIEW_SCENE_EVENT, on);
  }, [plan, steps]);

  const close = useCallback((reason: CoachCloseReason) => {
    saveTourState(kind, reason === "done" ? "done" : "skipped");
    active.current = false;
    setPlan(null);
  }, [kind]);

  const button = <button type="button" className="secondary review-tour-button" data-review-anchor="help"
    aria-haspopup="dialog" onClick={() => begin("full")}><HelpCircle size={16} aria-hidden="true" /> {tr("사용법")}</button>;
  const tour = <Coach label={tr("리뷰")} steps={steps} open={!!plan && steps.length > 0} onClose={close}
    blocker="dialog[open]:not(.review-page)" scopedKeys tried={tried} onStep={onStep} />;
  return { button, tour };
}
