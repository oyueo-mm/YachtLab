/**
 * Lab-only design proposals for a board's big moments (TRACK-D, ART-RESET-1 proposal-first): the admin lab picks a variant per board, production never does,
 * so every board stays at variant 0 (the current look) until the OWNER chooses a proposal. A scene reads it per frame as the `uVar` draw uniform.
 */
/** Ids of the lab-only proposals per board (names and notes: src/lab/nextgfx/labtext.ts). 0 is always the current look. */
export const MOMENT_VARIANT_IDS: Record<string, number[]> = { "board.marble": [0, 1, 2] };
const chosen = new Map<string, number>();
/** The variant in force for a board (0 = current look). */
export const momentVariant = (id: string) => chosen.get(id) ?? 0;
export function setMomentVariant(id: string, v: number) {
  if (v === 0) chosen.delete(id); else chosen.set(id, v);
}
