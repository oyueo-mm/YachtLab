import { useEffect, useMemo } from "react";
import type { ReviewMatch } from "../review/model";
import type { MultiReviewMatch } from "../review/multi/model";
import { useMultiReview } from "../review/multi/useMultiReview";
import { isMultiSource } from "../review/multi/source";
import { useReviewAnalysis } from "../review/useAnalysis";
import { NO_REVIEW, PENDING_REVIEW, type ReviewStats } from "./result-review";

/**
 * Runs the review analysis on this device (no server cost) as soon as the popup opens and hands the per-seat numbers
 * to the popup. Loaded lazily so the analysis code stays out of the main bundle until a match ends.
 */
export default function ResultReviewAnalyzer({ match, onStats }: { match: ReviewMatch | MultiReviewMatch; onStats: (stats: ReviewStats) => void }) {
  return isMultiSource(match) ? <MultiAnalyzer match={match} onStats={onStats} /> : <DuelAnalyzer match={match} onStats={onStats} />;
}

/** 3·4인: exact numbers from the device's PMF bank, or "—" (never an approximation). */
function MultiAnalyzer({ match, onStats }: { match: MultiReviewMatch; onStats: (stats: ReviewStats) => void }) {
  const { status } = useMultiReview(match);
  const stats = useMemo<ReviewStats>(() => {
    if (status.state === "preparing" || status.state === "analyzing") return PENDING_REVIEW;
    if (status.state !== "complete") return NO_REVIEW;
    return { state: "ready", unit: "%p", seats: status.report.seats.map((seat) => ({ accuracy: seat.accuracy, luck: seat.decisions || seat.automatic ? seat.luck : null })) };
  }, [status]);
  useEffect(() => onStats(stats), [stats, onStats]);
  return null;
}

function DuelAnalyzer({ match, onStats }: { match: ReviewMatch; onStats: (stats: ReviewStats) => void }) {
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
