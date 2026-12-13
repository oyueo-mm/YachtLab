import type { Scene } from "./board-scene";
import type { CanvasCreatures } from "./nextgfx/creatures/canvas";

/**
 * NATURE-CREATURES-1: the Canvas2D fallback of the five nature boards gets the same creatures as the WebGL2 board. Wraps the board's own Canvas2D scene (if it has
 * one) and paints the creatures over it; the heavy part (painted sheets, simulation) is loaded on first use. Lv.1 is the board as it always was plus a still picture
 * of creatures; Lv.2 and Lv.3 draw the scene and the moving creatures.
 */
const SET_OF: Record<string, string> = { "board.deep_sea": "deep", "board.ocean": "ocean", "board.forest": "forest", "board.meadow": "meadow", "board.flower_field": "flowers" };
export const hasCreatures = (boardId: string) => boardId in SET_OF;

export function withCreatures(boardId: string, inner: Scene | null): Scene | null {
  const key = SET_OF[boardId];
  if (!key) return inner;
  let cc: CanvasCreatures | null = null, loading = false;
  let w = 1, h = 1, lastT = -1;
  let lv: number | undefined;
  const load = () => {
    if (loading) return;
    loading = true;
    void import("./nextgfx/creatures/canvas").then((m) => { cc = new m.CanvasCreatures(key); cc.layout(w, h); });
  };
  const s: Scene & { stillLife: boolean } = {
    stillLife: true,
    get quality() { return inner?.quality as Scene["quality"]; },
    set quality(q) { if (inner) inner.quality = q; },
    get clock() { return inner?.clock ?? 0; },
    set clock(c) { if (inner) inner.clock = c; },
    get calmReactions() { return inner?.calmReactions; },
    // Lv.1 is a still picture: a slow redraw is enough
    get envMs() { return s.level! < 2 ? 1000 : inner?.envMs; },
    get lv2Hits() { return inner?.lv2Hits; },
    // until the layer sets a level the board's own default applies (as before this wrapper)
    get level() { return lv ?? inner?.level ?? 2; },
    set level(v) { lv = v; if (inner) inner.level = v; },
    layout(nw, nh) { w = nw; h = nh; inner?.layout(nw, nh); cc?.layout(nw, nh); },
    ambient(g, t, dt) {
      const lvl = s.level!;
      if (lvl >= 2) inner?.ambient(g, t, dt);
      if (!cc) { load(); return; }
      const d = lastT < 0 ? 0 : Math.max(0, t - lastT);
      lastT = t;
      cc.paint(g, lvl >= 2 ? (d > 0 ? d : dt) : 0, lvl, inner?.quality?.particles ?? 1);
    },
    hit(x, y, st, kind) { if (s.level! >= 2) inner?.hit(x, y, st, kind); },
    big(kind) { if (s.level! >= 2) inner?.big?.(kind); },
    roll() { if (s.level! >= 2) inner?.roll?.(); },
    hold(x, y) { if (s.level! >= 2) inner?.hold?.(x, y); },
    busy() { return s.level! >= 2 && (inner?.busy() ?? false); },
    set onStir(f: (() => void) | undefined) { if (inner) inner.onStir = f; },
  } as Scene & { stillLife: boolean };
  return s;
}
