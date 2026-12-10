import { NextGfx, type Level, type QualityName } from "./nextgfx/core";
import { probeCaps } from "./nextgfx/gl";
import { loadArt } from "./nextgfx/art";
import { NEXT_BOARDS } from "./nextgfx/scenes";
import { nextBoardForced } from "./next-board-rollout";
import { fxTier, onFxTier } from "../fx-quality";

/**
 * Mounts the WebGL2 board of `itemId` in a dice tray (ENGINE-NEXT-3). Loaded lazily by BoardFxLayer, only for a rolled-out board.
 *
 * Adaptive quality: the effect tier (src/fx-quality.ts: the player's 효과 품질 setting or the throw-time frame governor) picks the simulation and
 * particle quality and the drawing-buffer density; a tier change (always at a throw start) rebuilds the layer once. A software renderer gets no WebGL2
 * board at all (its Canvas2D scene is cheaper there). Returns null when the board has no scene; throws when the layer cannot run, so the caller falls back.
 */
const QUALITY_OF_TIER: QualityName[] = ["high", "mid", "low"];
const DENSITY_OF_TIER = [1.25, 1, 0.8];

/** Why the WebGL2 board cannot run here (null = it can). A software renderer gets none: the Canvas2D scene is cheaper there. */
export function nextBoardUnusable(): string | null {
  const caps = probeCaps();
  if (!caps.ok) return caps.reason;
  if (caps.software && !nextBoardForced()) return "software-renderer";
  return null;
}

export function mountNextBoard(tray: HTMLElement, itemId: string, level: number, onLost: (why: string) => void): { dispose(): void } | null {
  const board = NEXT_BOARDS.find((b) => b.id === itemId);
  if (!board) return null;
  const why = nextBoardUnusable();
  if (why) throw new Error(why);
  let gfx: NextGfx | null = null;
  let dead = false;
  const build = () => {
    const tier = fxTier();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    gfx = new NextGfx({ tray, factory: board.factory, level: Math.min(3, Math.max(1, level)) as Level, quality: QUALITY_OF_TIER[tier], scale: DENSITY_OF_TIER[tier] / dpr, art: loadArt, onLost: (why) => { if (!dead) onLost(why); } });
  };
  build();
  const offTier = onFxTier(() => {
    if (dead) return;
    gfx?.dispose();
    gfx = null;
    try { build(); } catch (e) { onLost(e instanceof Error ? e.message : String(e)); }
  });
  return { dispose() { dead = true; offTier(); gfx?.dispose(); gfx = null; } };
}
