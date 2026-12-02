import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { t } from "../../i18n";
import { unitText } from "../../match-result/result-review";
import { Sheet } from "../../ui/kit";
import { trackFeature } from "../../analytics/play-stats";
import { SITE_URL } from "../../site";
import { cardToBlob, drawReviewCard, formatAccuracy, formatLuck, reviewShareFileName, type ReviewShareFacts } from "./review-card";

/**
 * REVIEW-SHARE-1: "리뷰 공유" — the same button and sheet in the match-end popup and the review screen.
 * Image copy, PNG save and the device's native share (with the image file) are offered only where the browser
 * supports them; PNG save is always there. Nothing is sent to a server.
 */
export function ReviewShareButton({ facts, className = "secondary", label }: { facts: ReviewShareFacts | null; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className + " review-share-button"} disabled={!facts} onClick={() => setOpen(true)}><Share2 size={16} aria-hidden="true" /> {label ?? t("review.share")}</button>
    {open && facts && <ReviewShareSheet facts={facts} onClose={() => setOpen(false)} />}
  </>;
}

const canCopyImage = () => typeof ClipboardItem !== "undefined" && typeof navigator !== "undefined" && !!navigator.clipboard?.write;

function ReviewShareSheet({ facts, onClose }: { facts: ReviewShareFacts; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!canvas.current) return;
    drawReviewCard(canvas.current, facts);
    // Aggregate counters only: whether the share image could be made (never its numbers).
    void cardToBlob(canvas.current).then((image) => trackFeature(image ? "review.share" : "review.share.fail"), () => trackFeature("review.share.fail"));
  }, [facts]);
  const blob = () => canvas.current ? cardToBlob(canvas.current) : Promise.resolve(null);
  const fail = () => setNote(t("review.share.makeFailed"));
  const save = async () => {
    const image = await blob();
    if (!image) return fail();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(image);
    link.download = reviewShareFileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    setNote(t("review.share.saved"));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob().then((image) => image ?? Promise.reject(new Error("empty"))) })]);
      setNote(t("review.share.copied"));
    } catch {
      setNote(t("review.share.copyFailed"));
    }
  };
  const share = async () => {
    const image = await blob();
    if (!image) return fail();
    const file = new File([image], reviewShareFileName, { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else setNote(t("review.share.unsupported"));
    } catch {
      /* cancelled */
    }
  };
  const alt = t("review.share.alt", { accuracy: formatAccuracy(facts.accuracy), luck: formatLuck(facts.luck, unitText(facts.unit)) });
  return (
    <Sheet open onClose={onClose} title={t("review.share")} className="share-sheet review-share-sheet">
      <canvas ref={canvas} className="share-canvas" role="img" aria-label={alt} />
      <div className="share-actions">
        <button type="button" className="primary" onClick={() => void save()}><Download size={16} aria-hidden="true" /> {t("review.share.save")}</button>
        {canCopyImage() && <button type="button" className="secondary" onClick={() => void copy()}><Copy size={16} aria-hidden="true" /> {t("review.share.copy")}</button>}
        {typeof navigator.share === "function" && typeof navigator.canShare === "function" && <button type="button" className="secondary" onClick={() => void share()}><Share2 size={16} aria-hidden="true" /> {t("review.share.native")}</button>}
      </div>
      <p className="share-note" role="status">{note}</p>
    </Sheet>
  );
}

/** The two numbers of one player's review report, or null while they are missing (nothing is shown or shared then). */
export function shareFactsOf(totals: { accuracy: number | null; luck: number | null } | undefined, solo: boolean): ReviewShareFacts | null {
  if (!totals || totals.accuracy === null || totals.luck === null) return null;
  return { accuracy: totals.accuracy, luck: totals.luck, unit: solo ? "pt" : "%p" };
}
