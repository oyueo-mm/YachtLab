import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { Sheet } from "../../ui/kit";
import { SITE_URL } from "../../site";
import { cardToBlob, drawReviewCard, formatAccuracy, formatLuck, reviewShareFileName, type ReviewShareFacts } from "./review-card";

/**
 * REVIEW-SHARE-1: "리뷰 공유" — the same button and sheet in the match-end popup and the review screen.
 * Image copy, PNG save and the device's native share (with the image file) are offered only where the browser
 * supports them; PNG save is always there. Nothing is sent to a server.
 */
export function ReviewShareButton({ facts, className = "secondary", label = "리뷰 공유" }: { facts: ReviewShareFacts | null; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className + " review-share-button"} disabled={!facts} onClick={() => setOpen(true)}><Share2 size={16} aria-hidden="true" /> {label}</button>
    {open && facts && <ReviewShareSheet facts={facts} onClose={() => setOpen(false)} />}
  </>;
}

const canCopyImage = () => typeof ClipboardItem !== "undefined" && typeof navigator !== "undefined" && !!navigator.clipboard?.write;

function ReviewShareSheet({ facts, onClose }: { facts: ReviewShareFacts; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (canvas.current) drawReviewCard(canvas.current, facts);
  }, [facts]);
  const blob = () => canvas.current ? cardToBlob(canvas.current) : Promise.resolve(null);
  const fail = () => setNote("이미지를 만들지 못했어요. 다시 시도해 주세요.");
  const save = async () => {
    const image = await blob();
    if (!image) return fail();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(image);
    link.download = reviewShareFileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    setNote("이미지를 저장했어요.");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob().then((image) => image ?? Promise.reject(new Error("empty"))) })]);
      setNote("이미지를 복사했어요.");
    } catch {
      setNote("복사하지 못했어요. 이미지를 저장해 주세요.");
    }
  };
  const share = async () => {
    const image = await blob();
    if (!image) return fail();
    const file = new File([image], reviewShareFileName, { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else setNote("이 기기는 이미지 공유를 지원하지 않아요. 이미지를 저장해 주세요.");
    } catch {
      /* cancelled */
    }
  };
  const alt = `판단 정확도 ${formatAccuracy(facts.accuracy)}, 주사위 운 ${formatLuck(facts.luck, facts.unit)}`;
  return (
    <Sheet open onClose={onClose} title="리뷰 공유" className="share-sheet review-share-sheet">
      <canvas ref={canvas} className="share-canvas" role="img" aria-label={alt} />
      <div className="share-actions">
        <button type="button" className="primary" onClick={() => void save()}><Download size={16} aria-hidden="true" /> 이미지 저장</button>
        {canCopyImage() && <button type="button" className="secondary" onClick={() => void copy()}><Copy size={16} aria-hidden="true" /> 이미지 복사</button>}
        {typeof navigator.share === "function" && typeof navigator.canShare === "function" && <button type="button" className="secondary" onClick={() => void share()}><Share2 size={16} aria-hidden="true" /> 공유</button>}
      </div>
      <p className="share-note" role="status">{note}</p>
    </Sheet>
  );
}

/** The two numbers of one player's review report, or null while they are missing (nothing is shown or shared then). */
export function shareFactsOf(totals: { accuracy: number | null; luck: number | null } | undefined, solo: boolean): ReviewShareFacts | null {
  if (!totals || totals.accuracy === null || totals.luck === null) return null;
  return { accuracy: totals.accuracy, luck: totals.luck, unit: solo ? "점" : "%p" };
}
