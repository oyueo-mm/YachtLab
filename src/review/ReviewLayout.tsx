import type { ReactNode } from "react";
import type { ReviewMode } from "./review-context";

/**
 * REVIEW-2 (D-288): page skeleton of the game review. Pure layout, no data: each section is a slot so the summary
 * (REV-UI), key moments and replay player (REV-SCENE) and tutorial (REV-EDU) are built in their own files.
 *
 * Order (§12, also the mobile reading order): toolbar → summary + verdict → status → moments → breakdown →
 * flow + player → detail (OWNER-FEEDBACK-1216: what to look at first comes before the numbers that explain it). On wide screens moments|breakdown and flow|player sit side by side.
 * `data-review-slot` names the slot for tests; `data-review-anchor` is what the tutorial highlights.
 */
export type ReviewSlots = {
  /** Mode switch and the tutorial's "사용법" button. */
  toolbar?: ReactNode;
  summary: ReactNode;
  /** One-line verdict under the summary. */
  verdict?: ReactNode;
  /** Analysis progress / errors. */
  status?: ReactNode;
  breakdown?: ReactNode;
  moments?: ReactNode;
  /** Match flow chart(s) and, in the detailed view, the action timeline. */
  flow?: ReactNode;
  /** Replay player: scene, choices, board at that moment, stepping controls. */
  player?: ReactNode;
  /** Detailed-only extras below the player (distribution, legend, technical info). */
  detail?: ReactNode;
};

/** `pending`: analysis still running — the breakdown/moments row keeps room for its results so the flow and player
 * below do not jump when they arrive (REV-QA CLS finding on #189). */
export function ReviewLayout({ mode, solo, pending = false, slots }: { mode: ReviewMode; solo: boolean; pending?: boolean; slots: ReviewSlots }) {
  const { toolbar, summary, verdict, status, breakdown, moments, flow, player, detail } = slots;
  return <div className={`review-shell mode-${mode}${solo ? " solo" : ""}${pending ? " pending" : ""}`}>
    {toolbar && <div className="review-toolbar" data-review-slot="toolbar">{toolbar}</div>}
    <div className="review-slot-summary" data-review-slot="summary">
      {summary}
      {verdict}
    </div>
    {status}
    {(breakdown || moments) && <div className={"review-overview" + (breakdown && moments ? "" : " single")}>
      {moments && <div className="review-slot" data-review-slot="moments" data-review-anchor="moments">{moments}</div>}
      {breakdown && <div className="review-slot" data-review-slot="breakdown">{breakdown}</div>}
    </div>}
    {(flow || player) && <div className={"review-layout" + (mode === "simple" ? " simple" : "")}>
      {flow && <div className="review-side" data-review-slot="flow" data-review-anchor="flow">{flow}</div>}
      {player}
    </div>}
    {detail && <div className="review-slot" data-review-slot="detail">{detail}</div>}
  </div>;
}
