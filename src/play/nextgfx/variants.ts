/**
 * Lab-only design proposals for a board's big moments (TRACK-D, ART-RESET-1 proposal-first): the admin lab picks a variant per board, production never does,
 * so every board stays at variant 0 (the current look) until the OWNER chooses a proposal. A scene reads it per frame as the `uVar` draw uniform.
 */
/** Ids of the lab-only proposals per board (names and notes: src/lab/nextgfx/labtext.ts). 0 is always the current look. */
export const MOMENT_VARIANT_IDS: Record<string, number[]> = { "board.marble.v2": [0, 1, 2], "board.ink_landscape.v2": [0, 1], "board.heaven.v1": [0, 1], "board.hell.v1": [0, 1], "board.heaven.v2": [0, 1], "board.hell.v2": [0, 1], "board.heaven.r3": [0, 1, 2], "board.hell.r3": [0, 1, 2], "board.heaven.r4": [0, 1, 2, 3], "board.hell.r4": [0, 1, 2, 3] };
const chosen = new Map<string, number>();
/** The variant in force for a board (0 = current look). */
export const momentVariant = (id: string) => chosen.get(id) ?? 0;
const listeners = new Set<(id: string) => void>();
export function setMomentVariant(id: string, v: number) {
  if (v === 0) chosen.delete(id); else chosen.set(id, v);
  listeners.forEach((f) => f(id));
}
/** A scene that must redraw its still frame when the lab changes a variant (Lv.1 draws only on change). Returns the unsubscribe. */
export function onMomentVariant(f: (id: string) => void) { listeners.add(f); return () => { listeners.delete(f); }; }
