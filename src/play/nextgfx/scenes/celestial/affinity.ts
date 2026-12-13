/**
 * Lab-only "dice affinity" for the heaven and hell prototype boards (CELESTIAL-INFERNAL-1): which collection the dice on the table are imagined to belong to,
 * so the lab can show the same-theme synergy and the cross-theme synergy without a dice catalogue. 0 = none, 1 = heaven dice, 2 = hell dice.
 * The game never sets it (the boards are not mounted by the game), so every board stays at 0.
 */
let value = 0;
export const affinity = {
  get: () => value,
  set: (v: number) => { value = v === 1 || v === 2 ? v : 0; listeners.forEach((f) => f()); },
};
const listeners = new Set<() => void>();
/** A scene that must redraw its still frame when the lab changes the affinity (Lv.1 draws only on change). Returns the unsubscribe. */
export const onAffinity = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
