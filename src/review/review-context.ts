import { createContext, useContext } from "react";
import type { Assessment, ReviewMatch } from "./model";
import type { ReviewAnalysisStatus, ReviewedAction, ReviewReport } from "./report";
import type { SeatInfo } from "./view-model";

/**
 * REVIEW-2 (D-288): state shared by every review section. The page (`MatchAnalysis`) owns the state and the
 * analysis; sections read it with `useReview()` instead of receiving long prop lists, so the summary, key moments,
 * replay player and tutorial can live in their own files. Nothing here re-computes analysis values.
 */
export type ReviewMode = "simple" | "detail";

export type ReviewState = {
  match: ReviewMatch;
  /** Finished report, or undefined while preparing/analyzing/failed. */
  report?: ReviewReport;
  values?: Assessment[];
  status: ReviewAnalysisStatus;
  seats: SeatInfo[];
  solo: boolean;
  /** "점" (1인) or "%p" (대전). */
  unit: string;
  /** Reviewed action by step index. */
  actions: Map<number, ReviewedAction>;
  mode: ReviewMode;
  setMode: (mode: ReviewMode) => void;
  /** Selected step index (kept when switching mode). */
  selected: number;
  /** Select a step and stop playback. */
  move: (index: number) => void;
  /** Select a step from outside the replay player (key moments, charts) and bring the player into view if needed. */
  open: (index: number) => void;
  /** Reference seat for per-player panels (key moments, loss/luck bars). */
  focus: 0 | 1;
  setFocus: (seat: 0 | 1) => void;
};

export const ReviewContext = createContext<ReviewState | null>(null);

export function useReview(): ReviewState {
  const state = useContext(ReviewContext);
  if (!state) throw new Error("useReview() outside the review page");
  return state;
}
