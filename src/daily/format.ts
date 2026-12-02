/** Value formatting of puzzle results. Points show 2 decimals, probabilities 0.1 %; a gap is the difference of the SHOWN values, so the numbers on screen always add up. */
export const fmtValue = (v: number, unit: string) => (unit === "%" ? (v * 100).toFixed(1) + "%" : v.toFixed(2) + "점");
/** Values as shown: points to 2 decimals, probabilities to 0.1 %. Gaps are the difference of the SHOWN values, so the numbers on screen always add up. */
const shown = (v: number, unit: string) => (unit === "%" ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100);
export const fmtGapOf = (best: number, mine: number, unit: string) => {
  const gap = shown(best, unit) - shown(mine, unit);
  const rounded = unit === "%" ? Math.round(gap * 10) / 10 : Math.round(gap * 100) / 100;
  if (rounded > 0) return "−" + (unit === "%" ? rounded.toFixed(1) + "%p" : rounded.toFixed(2) + "점");
  return best - mine > 1e-9 ? (unit === "%" ? "0.1%p 미만" : "0.01점 미만") : "없음";
};

