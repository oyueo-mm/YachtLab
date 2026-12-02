/**
 * REVIEW-SUMMARY-1: per-seat review numbers shown on the match-end popup. They come straight from the review report
 * (the same engine, values and units as the review screen); a seat with no value shows "—", never an estimate.
 */
export type SeatReview = { accuracy: number | null; luck: number | null };
export type ReviewStats = {
  /** pending: analysis is running; ready: values below are final; none: this match cannot be analysed here. */
  state: "pending" | "ready" | "none";
  seats: SeatReview[];
  unit: "%p" | "점";
};

export const NO_REVIEW: ReviewStats = { state: "none", seats: [], unit: "%p" };
export const PENDING_REVIEW: ReviewStats = { state: "pending", seats: [], unit: "%p" };
