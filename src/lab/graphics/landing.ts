/** GRAPHICS-METHOD-1: which simulated landing effect belongs to which die. Kept apart from the player (flipbook.ts) so the lab page can list the dice without loading three.js. */
export type FlipId = "fire" | "frost" | "light" | "nova" | "petal" | "volt" | "water";
export const LANDING: Record<string, FlipId> = { lava: "fire", hell_ember: "fire", frost: "frost", heaven_wing: "light", gold: "light", galaxy: "nova", space: "nova", ruby: "light", sakura: "petal", flower: "petal", thunder: "volt", abyss: "water", sea_pearl: "water" };
