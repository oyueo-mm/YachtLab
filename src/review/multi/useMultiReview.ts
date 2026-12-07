import { useEffect, useState } from "react";
import { reviewMultiV5 } from "../../product-ai/worker-client";
import { multiReviewVersion, type MultiReport, type MultiReviewMatch, type MultiReviewStatus } from "./model";

// The result popup and the detail screen read the same match: analyse it once per tab.
const done = new Map<string, MultiReport>();
const key = (match: MultiReviewMatch) => `${multiReviewVersion}|${match.id}|${match.steps.length}`;

/** Runs the exact N-seat review on this device. A failure leaves no numbers (never an approximation). */
export function useMultiReview(match: MultiReviewMatch, enabled = true): { status: MultiReviewStatus; retry: () => void } {
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState<MultiReviewStatus>(() => {
    const hit = done.get(key(match));
    return hit ? { state: "complete", report: hit } : { state: "preparing" };
  });
  useEffect(() => {
    if (!enabled) return;
    const hit = done.get(key(match));
    if (hit) { setStatus({ state: "complete", report: hit }); return; }
    const controller = new AbortController();
    setStatus({ state: "preparing" });
    reviewMultiV5(match, (message) => {
      if ("completed" in message && !controller.signal.aborted) setStatus({ state: "analyzing" });
    }, controller.signal).then(({ multi }) => {
      if (controller.signal.aborted) return;
      if (done.size >= 8) done.delete(done.keys().next().value!);
      done.set(key(match), multi);
      setStatus({ state: "complete", report: multi });
    }, (error) => {
      if (!controller.signal.aborted) setStatus({ state: "failed", message: error instanceof Error ? error.message : String(error) });
    });
    return () => controller.abort();
  }, [match, enabled, run]);
  return { status, retry: () => setRun((n) => n + 1) };
}
