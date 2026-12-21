import { categories, names, type Card } from "../engine";
import { tr } from "../i18n/tm";

/**
 * Daily result sharing. Only the outcome is shared — score and which categories scored —
 * never dice faces, so a shared result says nothing about the day's tape to someone who has not
 * played yet (and the text is the same before and after the day closes).
 */
export type ShareInput = { date: string; score: number; card: Card; rank?: number | null; players?: number | null; url: string };

const mark = (card: Card, c: (typeof categories)[number]) => {
  const v = card[c];
  if (v === undefined) return "⬜";
  if (v === 0) return "⬛";
  if (c === "yacht") return "⭐";
  return "🟩";
};

export function shareText(input: ShareInput): string {
  const { card } = input;
  const upperRow = categories.slice(0, 6).map((c) => mark(card, c)).join("");
  const lowerRow = categories.slice(6).map((c) => mark(card, c)).join("");
  const upper = categories.slice(0, 6).reduce((s, c) => s + (card[c] ?? 0), 0);
  const lines = [
    tr("오늘의 요트 {date} · {score}점", { date: input.date, score: input.score }),
    // D-141: no rank in a share (non-competitive daily content)
    `${upperRow} ${upper >= 63 ? tr("보너스 +35") : tr("상단 {upper}/63", { upper })}`,
    lowerRow,
    input.url,
  ];
  return lines.filter(Boolean).join("\n");
}

/** Accessible one-line summary (alt text of the share image). */
export function shareSummary(input: ShareInput) {
  const zeros = categories.filter((c) => input.card[c] === 0).map((c) => names[c]);
  return tr("오늘의 요트 {date} {score}점", { date: input.date, score: input.score })  + (zeros.length ? tr(", 0점 칸: {p0}", { p0: zeros.join(", ") }) : "");
}
