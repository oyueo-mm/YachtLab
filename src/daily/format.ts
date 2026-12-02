import { t } from "../i18n";

/** Value formatting of puzzle results. Points show 2 decimals, probabilities 0.1 %; a gap is the difference of the SHOWN values, so the numbers on screen always add up. */
export const fmtValue = (v: number, unit: string) => (unit === "%" ? (v * 100).toFixed(1) + "%" : t("daily.value.points", { n: v.toFixed(2) }));
/** Values as shown: points to 2 decimals, probabilities to 0.1 %. Gaps are the difference of the SHOWN values, so the numbers on screen always add up. */
const shown = (v: number, unit: string) => (unit === "%" ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100);
export const fmtGapOf = (best: number, mine: number, unit: string) => {
  const gap = shown(best, unit) - shown(mine, unit);
  const rounded = unit === "%" ? Math.round(gap * 10) / 10 : Math.round(gap * 100) / 100;
  if (rounded > 0) return unit === "%" ? "−" + rounded.toFixed(1) + "%p" : t("daily.gap.points", { n: rounded.toFixed(2) });
  return best - mine > 1e-9 ? t(unit === "%" ? "daily.gap.belowPct" : "daily.gap.belowPoints") : t("daily.gap.none");
};

