// MULTI-REVIEW-2: review of 3- and 4-seat matches. The model is the 1:1 product review generalised to N seats
// (docs/review/MULTI-REVIEW-1.md): win credit is shared on ties, accuracy and luck use the 1:1 formula and thresholds,
// and every number comes from the device's own DP Expert PMF bank. No bank → no numbers (never an approximation).
import type { PublicLook } from "../../economy/live/catalog";
import type { SeatState, Step } from "./review";

/** Seat counts the validated model covers (MULTI-REVIEW-1). Other counts show no analysis. */
export const MULTI_MIN_SEATS = 3;
export const MULTI_MAX_SEATS = 4;
export const multiReviewVersion = "multi-share-v1";

export type MultiReviewMatch = {
  kind: "multi";
  id: string;
  /** Seat order = the result popup's seat order. */
  players: string[];
  looks?: (PublicLook | undefined)[];
  scores: number[];
  winners: number[];
  me?: number;
  /** Simultaneous rounds are judged from the round-start score sheets: shown as an estimate. */
  simultaneous: boolean;
  /** Seats that forfeited / left: graded only up to their last decision. */
  forfeited: number[];
  steps: Step[];
  /** Score sheets at the start of every round (the AI-baseline curve's points). */
  starts: { round: number; seats: SeatState[] }[];
};

export type MultiSeatReport = {
  /** Graded decisions (two or more distinct choices, not auto-recorded). */
  decisions: number;
  /** 0..100, null with no graded decision. */
  accuracy: number | null;
  /** Total win-credit lost to judgment, in %p. */
  loss: number;
  /** Dice luck in %p (positive = lucky). */
  luck: number;
  /** Auto-recorded turns (time out): not graded. */
  automatic: number;
};

export type MultiCurvePoint = { round: number; /** Win credit per seat, 0..1, sums to 1. */ share: number[]; /** Expected rank per seat. */ rank: number[] };

export type MultiReport = {
  version: typeof multiReviewVersion;
  seats: MultiSeatReport[];
  /** AI-baseline standing at the start of every round plus the actual result (round 13). */
  curve: MultiCurvePoint[];
};

export type MultiReviewResult = { report: MultiReport };

export type MultiReviewStatus =
  | { state: "preparing" | "analyzing" }
  | { state: "complete"; report: MultiReport }
  | { state: "failed"; message: string };
