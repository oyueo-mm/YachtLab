import { useContext, useEffect, useRef, useState } from "react";
import { Download, Link2, Share2, X } from "lucide-react";
import { ActivityVisible } from "../shell/activity-visible";
import { categories, names, upper, type Card } from "../engine";
import { shareSummary, shareText, type ShareInput } from "./share";
import { SITE_LABEL, SITE_URL } from "../site";
import { t } from "../i18n";
import { copyText, shareStatName } from "../share/image-share";
import { trackFeature } from "../analytics/play-stats";
import { useCardShare } from "../share/useCardShare";
import { tr } from "../i18n/tm";

/** Daily result image (canvas, nothing uploaded) and text. No dice faces are shown (share.ts). */
export const DAILY_SHARE_URL = SITE_URL + "?utm_source=share&utm_medium=daily_card&utm_campaign=organic#daily";
/** DAILY-2: the shared link names the day (`daily=YYYY-MM-DD`), so whoever opens it lands on that same challenge. Only the date, nothing personal. */
export function dailyShareUrl(date: string) {
  return DAILY_SHARE_URL.replace("?", `?daily=${date}&`);
}

/**
 * OWNER-FEEDBACK-1216: a 4:5 card for chat apps and feeds. The score is the biggest thing on it, the yacht and the
 * upper bonus are badges under it, the score table is two quiet columns, and only the short site address is printed.
 * It carries no name, no account and no dice faces.
 */
export function drawDailyCard(canvas: HTMLCanvasElement, input: ShareInput) {
  const W = 1080, H = 1350;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) return;
  const font = (w: number, s: number) => `${w} ${s}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const card: Card = input.card;
  const u = upper(card);
  const yacht = (card.yacht ?? 0) > 0;
  const bonus = u >= 63;

  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#2a1d1d");
  bg.addColorStop(1, "#161616");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#d93636";
  g.fillRect(0, 0, W, 14);

  // header: the title on the left, the day on the right
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.fillStyle = "#ffffff";
  g.font = font(800, 48);
  g.fillText(tr("오늘의 요트"), 72, 118);
  g.textAlign = "right";
  g.fillStyle = "#c9c9c9";
  g.font = font(600, 34);
  g.fillText(input.date, W - 72, 118);

  // the score
  g.textAlign = "center";
  g.fillStyle = "#ffd166";
  g.font = font(900, 260);
  g.fillText(String(input.score), W / 2, 420);
  g.fillStyle = "#e6e6e6";
  g.font = font(700, 40);
  g.fillText(tr("점"), W / 2, 484);

  // badges: the yacht, the upper bonus, or how far the upper section got
  const badges: { text: string; fill: string; ink: string }[] = [];
  if (yacht) badges.push({ text: "⭐ YACHT", fill: "#ffd166", ink: "#2a1d1d" });
  badges.push(bonus ? { text: "BONUS +35", fill: "#3fa56b", ink: "#ffffff" } : { text: tr("상단 {u}/63", { u }), fill: "#3a3a3a", ink: "#d6d6d6" });
  g.font = font(800, 36);
  const widths = badges.map((b) => g.measureText(b.text).width + 64);
  const gap = 20;
  let x = (W - (widths.reduce((a, c) => a + c, 0) + gap * (badges.length - 1))) / 2;
  badges.forEach((b, i) => {
    g.fillStyle = b.fill;
    round(x, 530, widths[i], 68, 34);
    g.fill();
    g.fillStyle = b.ink;
    g.textAlign = "center";
    g.fillText(b.text, x + widths[i] / 2, 530 + 47);
    x += widths[i] + gap;
  });

  // the score table: two columns, a scored cell is green, a zero is dim, the yacht is gold
  const cols = [categories.slice(0, 6), categories.slice(6)];
  const left = 72, colW = (W - 144 - 24) / 2, top = 650, rowH = 84;
  cols.forEach((list, col) => {
    list.forEach((c, i) => {
      const cx = left + col * (colW + 24), cy = top + i * rowH;
      const v = card[c];
      g.fillStyle = v === 0 || v === undefined ? "#2b2b2b" : c === "yacht" ? "#ffd166" : "#2f6f4e";
      round(cx, cy, colW, rowH - 12, 16);
      g.fill();
      g.fillStyle = c === "yacht" && v ? "#2a1d1d" : v === 0 || v === undefined ? "#9a9a9a" : "#ffffff";
      g.textAlign = "left";
      g.font = font(650, 32);
      g.fillText(names[c].replace(/ \(\d\)/, ""), cx + 24, cy + 50);
      g.textAlign = "right";
      g.font = font(800, 36);
      g.fillText(v === undefined ? "-" : String(v), cx + colW - 24, cy + 50);
    });
  });

  // brand
  g.textAlign = "center";
  g.fillStyle = "#ffffff";
  g.font = font(800, 38);
  g.fillText("YachtDiceLab", W / 2, 1238);
  g.fillStyle = "#9a9a9a";
  g.font = font(600, 28);
  g.fillText(SITE_LABEL, W / 2, 1286);
}

export function DailyShareButton({ input }: { input: Omit<ShareInput, "url"> }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="secondary share-result-button" onClick={() => setOpen(true)}><Share2 size={16} aria-hidden="true" /> {tr("결과 공유")}</button>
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
    s.setNote(ok ? t("share.linkCopied") : t("share.copyFail"));
  };
  // One main action: share where the browser can send the image, otherwise save it. Saving and copying the link stay beside it.
  const main = s.caps.nativeFiles
    ? <button type="button" className="primary" disabled={!s.ready} onClick={s.share}><Share2 size={16} aria-hidden="true" /> {t("share.btn.share")}</button>
    : s.caps.download ? <button type="button" className="primary" disabled={!s.ready} onClick={s.save}><Download size={16} aria-hidden="true" /> {t("share.btn.save")}</button> : null;
  return (
    <dialog ref={dialog} className="modal share-sheet daily-share-sheet" aria-label={tr("오늘의 요트 결과 공유")} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="share-head">
        <h2>{tr("결과 공유")}</h2>
        <button type="button" className="icon-button" aria-label={tr("닫기")} onClick={onClose}><X size={18} /></button>
      </div>
      <div className="daily-share-stage">
        <canvas ref={canvas} className="share-canvas daily-share-canvas" role="img" aria-label={shareSummary(input)} style={s.imgUrl ? { display: "none" } : undefined} />
        {s.imgUrl && <img src={s.imgUrl} className="share-canvas daily-share-canvas" alt={shareSummary(input)} />}
      </div>
      <div className="share-actions">
        {main}
        {s.caps.nativeFiles && s.caps.download && <button type="button" className="secondary" disabled={!s.ready} onClick={s.save}><Download size={16} aria-hidden="true" /> {t("share.btn.save")}</button>}
        <button type="button" className="secondary" onClick={() => void copy()}><Link2 size={16} aria-hidden="true" /> {t("share.btn.link")}</button>
      </div>
      <p className="share-note" role="status">{s.note || (s.caps.download ? "" : t("share.note.holdToSave"))}</p>
    </dialog>
  );
}
