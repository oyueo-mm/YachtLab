/**
 * How loud each hand is on the two courts, 0 to 1 (D-1696): small straight, large straight, bonus, full house, yacht, win. The oftener a hand comes, the quieter; a yacht is
 * the loudest thing in a game. Light on pale stone needs more than fire on dark stone to be seen at all, so heaven's small hands stand higher.
 */
export const FORCE = { heaven: [0.7, 0.74, 0.62, 0.62, 0.88, 0.74], hell: [0.55, 0.68, 0.55, 0.55, 0.88, 0.7] } as const;
const KINDS = ["small", "straight", "bonus", "full", "yacht", "win"];
/** The same by the name of the event, for the Canvas2D floor. */
export const forceOf = (theme: keyof typeof FORCE, kind: string) => FORCE[theme][KINDS.indexOf(kind)] ?? 0.6;
