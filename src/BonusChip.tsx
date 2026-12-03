import { categories, type Card } from "./engine";
import { t } from "./i18n";

/** Phones: how far the player is from the upper-section bonus (63 → +35), shown in the score strip. */
export function BonusChip({ card }: { card: Card }) {
  const points = categories.slice(0, 6).reduce((sum, c) => sum + (card[c] ?? 0), 0);
  const done = categories.slice(0, 6).every((c) => card[c] !== undefined);
  const text = points >= 63 ? t("bonus.achieved") : done ? t("bonus.failed") : t("bonus.left", { n: 63 - points });
  return (
    <div className={"bonus-chip" + (points >= 63 ? " achieved" : "")} aria-label={t("bonus.aria", { points, text })}>
      <span>{t("bonus.upper", { points })}</span>
      <strong>{text}</strong>
    </div>
  );
}
