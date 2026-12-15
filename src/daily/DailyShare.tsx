import { useContext, useEffect, useRef, useState } from "react";
import { Copy, Download, Link2, Share2, X } from "lucide-react";
import { ActivityVisible } from "../shell/activity-visible";
import { categories, names, upper, type Card } from "../engine";
import { shareSummary, shareText, type ShareInput } from "./share";
import { SITE_LABEL, SITE_URL } from "../site";
import { t } from "../i18n";
import { copyText, shareStatName } from "../share/image-share";
import { trackFeature } from "../analytics/play-stats";
import { useCardShare } from "../share/useCardShare";

/** Daily result image (canvas, nothing uploaded) and text. No dice faces are shown (share.ts). */
export const DAILY_SHARE_URL = SITE_URL + "?utm_source=share&utm_medium=daily_card&utm_campaign=organic#daily";
/** DAILY-2: the shared link names the day (`daily=YYYY-MM-DD`), so whoever opens it lands on that same challenge. Only the date, nothing personal. */
export function dailyShareUrl(date: string) {
  return DAILY_SHARE_URL.replace("?", `?daily=${date}&`);
}

export function drawDailyCard(canvas: HTMLCanvasElement, input: ShareInput) {
  const W = 1080, H = 1080;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) return;
  const font = (w: number, s: number) => `${w} ${s}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  g.fillStyle = "#1f1f1f";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#d93636";
  g.fillRect(0, 0, W, 12);
  g.textAlign = "left";
  g.fillStyle = "#fff";
  g.font = font(800, 44);
  g.fillText("오늘의 요트", 72, 110);
  g.fillStyle = "#bdbdbd";
  g.font = font(600, 32);
  g.textAlign = "right";
  g.fillText(input.date, W - 72, 110);
  g.textAlign = "center";
  g.fillStyle = "#ffd166";
  g.font = font(900, 168);
  g.fillText(String(input.score), W / 2, 330);
  g.fillStyle = "#e6e6e6";
  g.font = font(700, 36);
  g.fillText("점", W / 2, 392);
  const card: Card = input.card;
  const cols = [categories.slice(0, 6), categories.slice(6)];
  cols.forEach((list, col) => {
    list.forEach((c, i) => {
      const x = col === 0 ? 120 : W / 2 + 40, y = 480 + i * 72;
      const v = card[c];
      g.fillStyle = v === 0 ? "#3a3a3a" : c === "yacht" && v ? "#ffd166" : "#2f6f4e";
      g.fillRect(x, y - 40, 380, 56);
      g.fillStyle = "#fff";
      g.textAlign = "left";
      g.font = font(650, 28);
      g.fillText(names[c].replace(/ \(\d\)/, ""), x + 20, y - 2);
      g.textAlign = "right";
      g.font = font(800, 30);
      g.fillText(v === undefined ? "-" : String(v), x + 360, y - 2);
    });
  });
  g.textAlign = "center";
  g.fillStyle = "#bdbdbd";
  g.font = font(650, 30);
  const u = upper(card);
  g.fillText(u >= 63 ? `상단 ${u}점 · 보너스 +35` : `상단 ${u}/63`, W / 2, 960);
  g.fillStyle = "#9a9a9a";
  g.font = font(600, 26);
  g.fillText(SITE_LABEL + " · YachtDiceLab 오늘의 요트", W / 2, 1030);
}

export function DailyShareButton({ input }: { input: Omit<ShareInput, "url"> }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="secondary share-result-button" onClick={() => setOpen(true)}><Share2 size={16} aria-hidden="true" /> 결과 공유</button>
    {open && <Sheet input={{ ...input, url: dailyShareUrl(input.date) }} onClose={() => setOpen(false)} />}
  </>;
}

function Sheet({ input, onClose }: { input: ShareInput; onClose: () => void }) {
  const visible = useContext(ActivityVisible);
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = shareText(input);
  const s = useCardShare(canvas, { filename: `yacht-daily-${input.date}.png`, text });
  const { redrawn } = s;
  useEffect(() => {
    if (visible && !dialog.current?.open) dialog.current?.showModal();
    else if (!visible && dialog.current?.open) dialog.current.close();
  }, [visible]);
  useEffect(() => {
    if (canvas.current) drawDailyCard(canvas.current, input);
    redrawn();
  }, [input, redrawn]);
  const copy = async () => {
    const ok = await copyText(text);
    trackFeature(shareStatName("copy", ok));
    s.setNote(ok ? t("share.textCopied") : t("share.copyFail"));
  };
  return (
    <dialog ref={dialog} className="modal share-sheet" aria-label="오늘의 요트 결과 공유" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="share-head">
        <h2>결과 공유</h2>
        <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}><X size={18} /></button>
      </div>
      <canvas ref={canvas} className="share-canvas daily-share-canvas" role="img" aria-label={shareSummary(input)} style={s.imgUrl ? { display: "none" } : undefined} />
      {s.imgUrl && <img src={s.imgUrl} className="share-canvas daily-share-canvas" alt={shareSummary(input)} />}
      <pre className="daily-share-text">{text}</pre>
      <div className="share-actions">
        {s.caps.download && <button type="button" className="primary" disabled={!s.ready} onClick={s.save}><Download size={16} aria-hidden="true" /> {t("share.btn.save")}</button>}
        {s.caps.nativeFiles && <button type="button" className="secondary" disabled={!s.ready} onClick={s.share}><Share2 size={16} aria-hidden="true" /> {t("share.btn.share")}</button>}
        {s.caps.clipboardImage && <button type="button" className="secondary" disabled={!s.ready} onClick={s.copy}><Copy size={16} aria-hidden="true" /> {t("share.btn.copy")}</button>}
        <button type="button" className="secondary" onClick={() => void copy()}><Link2 size={16} aria-hidden="true" /> {t("share.btn.text")}</button>
      </div>
      <p className="share-note" role="status">{s.note || (s.caps.download ? "" : t("share.note.holdToSave"))}</p>
    </dialog>
  );
}
