/**
 * NATURE-CREATURES-1: which painted set the creature layer uses. 3 is the third pass (NATURE-CREATURES-3, ./live: creatures as lit three-dimensional bodies; the lab registers it, the game does not carry it). 2 (default) is the second art direction pass (finer detail, one light direction); 1 is the
 * first version, kept so the lab can compare before and after. Held in memory only (the lab's buttons set it; the game never does).
 */
export type CreatureVariant = 1 | 2 | 3;
let current: CreatureVariant = 2;
export const creatureVariant = (): CreatureVariant => current;
export function setCreatureVariant(v: CreatureVariant) { current = v; }
