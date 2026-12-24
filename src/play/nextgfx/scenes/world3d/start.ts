import { modestDevice } from "../../../../fx-quality";
import { getSettings } from "../../../../settings";

/**
 * D-1734: how a world starts, decided before anything is measured. No phone has been measured yet, so a touch or small device starts with the light tier (the
 * place is drawn once and then bent). "효과 품질: 높음" is the player's own choice and starts with the full tier, which still gives way when frames are slow.
 */
export const startsLight = (modest = modestDevice(), quality = getSettings().fxQuality) => modest && quality !== "high";

/**
 * Drawing buffer pixels per CSS pixel. Fine lines (grass, stitches, engraving) go soft below the screen's own pixels, and a phone's tray is small, so these
 * boards draw at up to two; the lower effect tiers give that up first.
 */
export const worldDensity = (tier: number, dpr: number) => [Math.max(1.25, dpr), Math.min(dpr, 1.5), Math.min(dpr, 1.25)][tier] ?? 1;
/** The deep sea is the heaviest world, over the cosmetic budget at two pixels: a touch or small device gives it fewer at every tier (docs/design/NATURE-WORLD-1.md). */
export const deepDensity = (tier: number, dpr: number, modest = modestDevice()) => Math.min(worldDensity(tier, dpr), modest ? [1.5, 1.25, 1][tier] ?? 1 : Infinity);
