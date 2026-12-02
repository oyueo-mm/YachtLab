import { useEffect, useMemo } from "react";
import type { ReviewMatch } from "../review/model";
import { useReviewAnalysis } from "../review/useAnalysis";
import { NO_REVIEW, PENDING_REVIEW, type ReviewStats } from "./result-review";

/**
 * Runs the review analysis on this device (no server cost) as soon as the popup opens and hands the per-seat numbers
 * to the popup. Loaded lazily so the analysis code stays out of the main bundle until a match ends.
 */
export default function ResultReviewAnalyzer({ match, onStats }: { match: ReviewMatch; onStats: (stats: ReviewStats) => void }) {
  const { status } = useReviewAnalysis(match);
  const stats = useMemo<ReviewStats>(() => {
    if (status.state === "preparing" || status.state === "analyzing") return PENDING_REVIEW;
    if (status.state !== "complete") return NO_REVIEW;
    const seats = match.solo ? [0] : [0, 1];
    return { state: "ready", unit: match.solo ? "pt" : "%p",
      seats: seats.map((seat) => ({ accuracy: status.report.players[seat]?.totals.accuracy ?? null, luck: status.report.players[seat]?.totals.luck ?? null })) };
  }, [status, match.solo]);
  useEffect(() => onStats(stats), [stats, onStats]);
  return null;
}
