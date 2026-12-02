import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { t } from "../i18n";
import { trackFeature } from "../analytics/play-stats";
import { canvasBlob, copyImage, saveImage, shareCaps, shareImage, shareNote, shareStatName } from "./image-share";

/**
 * SHARE-FIX-1: state and handlers for any canvas share card (match result, daily, review share).
 * Call `ready` after drawing (the PNG is rendered up front so the share tap needs no await).
 * `imgUrl` is set when the browser cannot download (in-app browsers): show it as an <img> to long-press.
 */
export function useCardShare(canvas: RefObject<HTMLCanvasElement | null>, o: { filename: string; text: string; url?: string }) {
  const caps = useMemo(() => shareCaps(), []);
  const blob = useRef<Blob | null>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [ready, setReady] = useState(false);
  const [rev, setRev] = useState(0);
  useEffect(() => () => { if (imgUrl) URL.revokeObjectURL(imgUrl); }, [imgUrl]);
  /** Call after every redraw of the canvas. */
  const redrawn = useCallback(() => setRev((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    blob.current = null;
    setReady(false);
    void canvasBlob(canvas.current).then((b) => {
      if (!live) return;
      blob.current = b;
      setReady(!!b);
      setImgUrl(b && !caps.download ? URL.createObjectURL(b) : null);
    });
    return () => { live = false; };
  }, [rev, canvas, caps.download]);
  const done = (kind: "share" | "save" | "copy", r: Parameters<typeof shareNote>[1]) => {
    const ok = r === "shared" || r === "saved" || r === "copied" || r === "manual";
    if (r !== "cancelled") trackFeature(shareStatName(kind, ok));
    const n = shareNote(kind, r);
    if (n !== null) setNote(n);
  };
  const missing = () => setNote(t("share.note.notReady"));
  return {
    caps, ready, imgUrl, note, setNote, redrawn,
    share: () => { const b = blob.current; if (!b) return missing(); void shareImage(b, { filename: o.filename, text: o.text, url: o.url }).then((r) => done("share", r)); },
    save: () => { const b = blob.current; if (!b) return missing(); done("save", saveImage(b, o.filename, caps)); },
    copy: () => { const b = blob.current; if (!b) return missing(); void copyImage(b).then((r) => done("copy", r)); },
  };
}
