/**
 * NATURE-CREATURES-1: which painted set the creature layer uses. 2 (default) is the second art direction pass (finer detail, one light direction); 1 is the first
 * version, kept so the lab can compare before and after. Browser-local, lab only: localStorage `yachtlab.creatures` = "1".
 */
export type CreatureVariant = 1 | 2;
let current: CreatureVariant | null = null;
export function creatureVariant(): CreatureVariant {
  if (current) return current;
  try { current = localStorage.getItem("yachtlab.creatures") === "1" ? 1 : 2; } catch { current = 2; }
  return current;
}
export function setCreatureVariant(v: CreatureVariant) {
  current = v;
  try { localStorage.setItem("yachtlab.creatures", String(v)); } catch { /* ignore */ }
}
