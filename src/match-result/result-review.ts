/**
 * REVIEW-SUMMARY-1: per-seat review numbers shown on the match-end popup. They come straight from the review report
 * (the same engine, values and units as the review screen); a seat with no value shows "—", never an estimate.
 */
import { t } from "../i18n";

/** "%p" for a match, "pt" for a one-player game (shown as 점, the same unit as the review screen). */
export type ScoreUnit = "%p" | "pt";
export const unitText = (unit: ScoreUnit) => (unit === "pt" ? t("review.unit.points") : unit);

export type SeatReview = { accuracy: number | null; luck: number | null };
export type ReviewStats = {
  /** pending: analysis is running; ready: values below are final; none: this match cannot be analysed here. */
  state: "pending" | "ready" | "none";
  seats: SeatReview[];
  unit: ScoreUnit;
};

export const NO_REVIEW: ReviewStats = { state: "none", seats: [], unit: "%p" };
export const PENDING_REVIEW: ReviewStats = { state: "pending", seats: [], unit: "%p" };
