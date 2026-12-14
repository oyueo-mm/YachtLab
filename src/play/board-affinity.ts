/**
 * Dice affinity of the celestial boards (CELESTIAL-INFERNAL-3): which collection the dice on the table belong to, so the heaven and hell boards can show
 * the same-collection synergy and the cross synergy (a hell die on the heaven board, a heaven die on the hell board). 0 = none, 1 = heaven dice, 2 = hell dice.
 * Presentation only: set by the table's dice item id (BoardFx / SynergyFx), or by the admin lab for its prototype dice; read by the scenes (uniform `uAff`)
 * and by their Canvas2D twin. One table is on screen at a time, so the last writer wins. Not part of the nextgfx chunk (this file is tiny and carries no scene).
 */
let value = 0;
const listeners = new Set<() => void>();
export const affinity = {
  get: () => value,
  set: (v: number) => {
    const n = v === 1 || v === 2 ? v : 0;
    if (n === value) return;
    value = n;
    listeners.forEach((f) => f());
  },
};
/** A scene that must redraw its still frame when the affinity changes (Lv.1 draws only on change). Returns the unsubscribe. */
export const onAffinity = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** The affinity of a dice item id (the two celestial dice; anything else is none). */
export const affinityOfDice = (diceId?: string | null): number => (diceId === "dice.heaven_wing" ? 1 : diceId === "dice.hell_ember" ? 2 : 0);
