/**
 * Seasonal collections. COLLECTION-6 (OWNER 2026-12-13): period-limited sales are paused for the early-growth stage, so every
 * season is on sale all the time — the server and the client share this table and both answer "on sale" for every clock.
 * The theme identity (name, family chip) stays; there is no start/end, countdown or "limited" wording. Owners, levels and
 * acquisition routes are untouched. New period-limited products are not introduced until the OWNER asks (D-1360).
 * A product's other acquisition rules (achievement-only, discontinued) still apply and are not relaxed here.
 */
export const SEASONS = {
  "christmas-2026": { name: "크리스마스 컬렉션" },
} as const;

export type SeasonId = keyof typeof SEASONS;

/** Always true: no season has a sale window any more. Kept as the single question so a window could come back deliberately. */
export function seasonActive(_id: SeasonId, _now?: number) {
  return true;
}
