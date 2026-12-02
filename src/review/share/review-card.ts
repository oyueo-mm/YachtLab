import { SITE_LABEL } from "../../site";
import { signed } from "../view-model";
import { t } from "../../i18n";
import { unitText, type ScoreUnit } from "../../match-result/result-review";

/**
 * REVIEW-SHARE-1: the minimal review image. Two numbers only (판단 정확도 · 주사위 운), the brand and the address.
 * No score, result, nickname, graph or generated caption — the player adds their own words when sharing.
 * Drawn on a canvas in the browser; nothing is uploaded. Numbers come from the review report unchanged and use the
 * same formatting as the review screen.
 */
export type ReviewShareFacts = {
  accuracy: number;
  luck: number;
  /** "%p" for a match, "점" for a one-player game (same unit as the review screen). */
  unit: ScoreUnit;
};

export const SHARE_CARD_SIZE = { width: 1200, height: 630 } as const;
export const reviewShareFileName = "yachtdicelab-review.png";

export const formatAccuracy = (accuracy: number) => accuracy.toFixed(1);
export const formatLuck = (luck: number, unit: string) => signed(luck) + unit;

export function drawReviewCard(canvas: HTMLCanvasElement, facts: ReviewShareFacts) {
  const { width: W, height: H } = SHARE_CARD_SIZE;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) return;
  const font = (weight: number, size: number) => `${weight} ${size}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#2b2b2b");
  bg.addColorStop(1, "#151515");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#d93636";
  g.fillRect(0, 0, W, 10);

  const luckColor = facts.luck > 0 ? "#ffd166" : facts.luck < 0 ? "#7fb2ff" : "#e8e8e8";
  const columns: { x: number; label: string; value: string; unit: string; color: string }[] = [
    { x: W * 0.27, label: t("review.accuracy"), value: formatAccuracy(facts.accuracy), unit: "/100", color: "#ffffff" },
    { x: W * 0.73, label: t("review.luck"), value: formatLuck(facts.luck, "").replace("-", "−"), unit: unitText(facts.unit), color: luckColor },
  ];
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  for (const column of columns) {
    g.fillStyle = "#b9b9b9";
    g.font = font(700, 46);
    g.fillText(column.label, column.x, 190);
    // Shrink long numbers so they never leave their half of the image.
    let size = 190;
    g.font = font(900, size);
    while (g.measureText(column.value).width > 460 && size > 90) { size -= 8; g.font = font(900, size); }
    g.fillStyle = column.color;
    g.fillText(column.value, column.x, 400);
    g.fillStyle = "#9a9a9a";
    g.font = font(700, 44);
    g.fillText(column.unit, column.x, 470);
  }
  g.fillStyle = "rgba(255,255,255,0.14)";
  g.fillRect(W / 2 - 1.5, 130, 3, 360);
  g.fillStyle = "#8a8a8a";
  g.font = font(700, 26);
  g.fillText(`YachtDiceLab · ${SITE_LABEL}`, W / 2, 586);
}

export const cardToBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
