import type { FxTier } from "../fx-quality";

/**
 * GFX-AUDIT-1225: the three boards that stay heavy while nothing happens (their whole picture is redrawn every frame) rest at 30 frames a second, only
 * when the effect tier is already down (the throw-time governor found the device slow, a heavy stack started it down, or the player chose 낮음).
 * Throws and combination moments keep the full rate. To undo: empty the set.
 */
const HEAVY_AT_REST = new Set(["board.aurora", "board.ocean", "board.deep_sea"]);

export const restFrameMs = (itemId: string, tier: FxTier) => (tier >= 1 && HEAVY_AT_REST.has(itemId) ? 1000 / 30 : 0);
