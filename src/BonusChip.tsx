import { categories, type Card } from "./engine";

/** Phones: how far the player is from the upper-section bonus (63 → +35), shown in the score strip. */
export function BonusChip({ card }: { card: Card }) {
  const points = categories.slice(0, 6).reduce((sum, c) => sum + (card[c] ?? 0), 0);
  const done = categories.slice(0, 6).every((c) => card[c] !== undefined);
  const text = points >= 63 ? "보너스 +35" : done ? "보너스 실패" : `보너스까지 ${63 - points}`;
  return (
    <div className={"bonus-chip" + (points >= 63 ? " achieved" : "")} aria-label={`상단 ${points}점, ${text}`}>
      <span>상단 {points}/63</span>
      <strong>{text}</strong>
    </div>
  );
}
