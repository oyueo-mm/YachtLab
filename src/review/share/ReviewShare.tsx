import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { t } from "../../i18n";
import { unitText } from "../../match-result/result-review";
import { useCardShare } from "../../share/useCardShare";
import { Sheet } from "../../ui/kit";
import { SHARE_URL } from "../../ui/ShareResult";
import { drawReviewCard, formatAccuracy, formatLuck, reviewShareFileName, type ReviewShareFacts } from "./review-card";

/**
 * REVIEW-SHARE-1: "리뷰 공유" — the same button and sheet in the match-end popup and the review screen.
 * Built on the common share base (src/share): the PNG is rendered before the tap, and save / copy / native share
 * appear only where this browser supports them (in-app browsers show the image to long-press). Nothing is uploaded.
 */
export function ReviewShareButton({ facts, className = "secondary", label }: { facts: ReviewShareFacts | null; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className + " review-share-button"} disabled={!facts} onClick={() => setOpen(true)}><Share2 size={16} aria-hidden="true" /> {label ?? t("review.share")}</button>
    {open && facts && <ReviewShareSheet facts={facts} onClose={() => setOpen(false)} />}
  </>;
}

function ReviewShareSheet({ facts, onClose }: { facts: ReviewShareFacts; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const alt = t("review.share.alt", { accuracy: formatAccuracy(facts.accuracy), luck: formatLuck(facts.luck, unitText(facts.unit)) });
  const s = useCardShare(canvas, { filename: reviewShareFileName, text: alt, url: SHARE_URL });
  const { redrawn } = s;
  useEffect(() => {
    if (canvas.current) drawReviewCard(canvas.current, facts);
    redrawn();
  }, [facts, redrawn]);
  return (
    <Sheet open onClose={onClose} title={t("review.share")} className="share-sheet review-share-sheet">
      <canvas ref={canvas} className="share-canvas" role="img" aria-label={alt} style={s.imgUrl ? { display: "none" } : undefined} />
      {s.imgUrl && <img src={s.imgUrl} className="share-canvas" alt={alt} />}
      <div className="share-actions">
        {s.caps.download && <button type="button" className="primary" disabled={!s.ready} onClick={s.save}><Download size={16} aria-hidden="true" /> {t("share.btn.save")}</button>}
        {s.caps.nativeFiles && <button type="button" className="secondary" disabled={!s.ready} onClick={s.share}><Share2 size={16} aria-hidden="true" /> {t("share.btn.share")}</button>}
        {s.caps.clipboardImage && <button type="button" className="secondary" disabled={!s.ready} onClick={s.copy}><Copy size={16} aria-hidden="true" /> {t("share.btn.copy")}</button>}
      </div>
      <p className="share-note" role="status">{s.note || (s.caps.download ? "" : t("share.note.holdToSave"))}</p>
    </Sheet>
  );
}

/** The two numbers of one player's review report, or null while they are missing (nothing is shown or shared then). */
export function shareFactsOf(totals: { accuracy: number | null; luck: number | null } | undefined, solo: boolean): ReviewShareFacts | null {
  if (!totals || totals.accuracy === null || totals.luck === null) return null;
  return { accuracy: totals.accuracy, luck: totals.luck, unit: solo ? "pt" : "%p" };
}
