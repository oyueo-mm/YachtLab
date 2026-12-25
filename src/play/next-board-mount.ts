import { NextGfx, prewarmScene, type Level, type QualityName } from "./nextgfx/core";
import { probeCaps, perf } from "./nextgfx/gl";
import { loadArt } from "./nextgfx/art";
import { NEXT_BOARDS } from "./nextgfx/scenes";
import { restFrameMs } from "./next-board-rest";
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

export function mountNextBoard(tray: HTMLElement, itemId: string, level: number, onLost: (why: string) => void): { dispose(): void; setLevel(level: number): void } | null {
  const board = NEXT_BOARDS.find((b) => b.id === itemId);
  if (!board) return null;
  const why = nextBoardUnusable();
  if (why) throw new Error(why);
  const density = (tier: number, dpr: number) => board.density?.(tier, dpr) ?? DENSITY_OF_TIER[tier];
  let gfx: NextGfx | null = null;
  let dead = false;
  let lvl = level;
  const build = () => {
    const tier = fxTier();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    gfx = new NextGfx({ tray, factory: board.factory, level: Math.min(3, Math.max(1, lvl)) as Level, quality: QUALITY_OF_TIER[tier], scale: density(tier, dpr) / dpr, art: loadArt, restMs: () => restFrameMs(itemId, fxTier()), onLost: (why) => { if (!dead) onLost(why); } });
  };
  build();
  if (typeof window !== "undefined") {
    (window as unknown as { __yachtlabNextPerf?: typeof perf }).__yachtlabNextPerf = perf;
    // diagnostics, like the counters: lets a test drop the idle warm-up on a mounted board at a chosen moment (it otherwise arrives whenever the browser is quiet)
    (window as unknown as { __yachtlabNextPrewarm?: typeof prewarmNextBoard }).__yachtlabNextPrewarm = prewarmNextBoard;
  }
  const offTier = onFxTier(() => {
    if (dead || !gfx) return;
    // in place when only the simulation / particle / density quality moved (same context and programs); a rebuild only when the context itself must change
    const tier = fxTier();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    try { if (gfx.setQuality(QUALITY_OF_TIER[tier], density(tier, dpr) / dpr)) return; } catch (e) { return onLost(e instanceof Error ? e.message : String(e)); }
    gfx.dispose();
    gfx = null;
    try { build(); } catch (e) { onLost(e instanceof Error ? e.message : String(e)); }
  });
  return {
    dispose() { dead = true; offTier(); gfx?.dispose(); gfx = null; },
    /** A level change keeps the scene, the programs and the context: only the level in force moves (Lv.1 still, Lv.2 moving, Lv.3 reacting). */
    setLevel(next: number) { lvl = next; gfx?.setLevel(Math.min(3, Math.max(1, next)) as Level); },
  };
}

/**
 * Warms the shaders of one board (idle time only; the caller picks the board the player is about to see, never "all of them"): the context is created
 * and the programs queued for compilation, then everything is parked in the context pool for the real mount. Draws nothing, holds no buffers.
 */
export function prewarmNextBoard(itemId: string): void {
  const board = NEXT_BOARDS.find((b) => b.id === itemId);
  if (!board || nextBoardUnusable()) return;
  const tier = fxTier();
  prewarmScene(board.factory, QUALITY_OF_TIER[tier], loadArt);
}
