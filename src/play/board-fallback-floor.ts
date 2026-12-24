import { staticStill } from "../dice3d/static-stills";
import { hasNextScene } from "./board-scene-def";

/**
 * Low-spec fallback artwork (D-1430): when a board's WebGL2 scene cannot run (no WebGL2, a software renderer, a shader error, a lost context, "off"),
 * the Canvas2D layer used to show the board's OLD floor. The base artwork is now the same picture the WebGL2 scene draws: build-time stills of the real scene
 * at Lv.1 (without the living layer, whose Canvas2D twin paints its own creatures), laid as the tray floor in CSS. Only effects are simplified; the
 * artwork is not. Two shapes cover the trays seen in play (wide PC/landscape and tall phone portrait); a board without a still keeps the floor it had.
 * Stills ride the same optional channel as the shop thumbnails (static-stills.ts): missing file / no flag → null → nothing changes.
 */
export const FALLBACK_SHAPES = { wide: { w: 720, h: 300 }, tall: { w: 540, h: 380 } } as const;
export type FallbackShape = keyof typeof FALLBACK_SHAPES;
/** Bump when a still must be regenerated for the same board (the name hashes this key, so old files are simply not found). */
const FALLBACK_REV = 5;
export const fallbackFloorKey = (id: string, shape: FallbackShape) => `boardfb:${id}:lv1:${shape}${FALLBACK_SHAPES[shape].w}x${FALLBACK_SHAPES[shape].h}:r${FALLBACK_REV}`;
export const hasFallbackFloor = (id?: string | null) => hasNextScene(id);
/** Which shape fits a tray of this size (the scene lays itself out by aspect, so the nearer shape crops least). */
export const fallbackShapeFor = (w: number, h: number): FallbackShape => (w / Math.max(1, h) >= 1.9 ? "wide" : "tall");

/**
 * Boards whose Canvas2D scene paints scenery of the earlier picture (a lava river, puddles, flat fish and flowers, a painted bough): over the still of the real-time 3D
 * place (D-1734) it would be a second, different drawing. With a still under them they keep the shared particles, rings and sounds only.
 */
const OWN_SCENERY = new Set(["board.volcano", "board.storm", "board.gold_table", "board.deep_sea", "board.ocean", "board.flower_field", "board.sakura", "board.cafe", "board.navy"]);
export const fallbackHidesScene = (id?: string | null) => !!id && OWN_SCENERY.has(id);

const cache = new Map<string, Promise<string | null>>();
export function fallbackFloorUrl(id: string, shape: FallbackShape): Promise<string | null> {
  if (!hasFallbackFloor(id)) return Promise.resolve(null);
  const k = `${id}|${shape}`;
  let p = cache.get(k);
  if (!p) cache.set(k, (p = staticStill(fallbackFloorKey(id, shape))));
  return p;
}

/**
 * Lays the fallback floor on a game board section (CSS `--fb-floor`, `data-fb-floor`) and keeps it in step with the tray shape. Returns the cleanup.
 * A board whose still is missing leaves the section untouched.
 */
export function attachFallbackFloor(section: HTMLElement, id: string): () => void {
  let dead = false;
  const apply = async () => {
    const r = (section.querySelector(".dice-tray-area, .dice-row") ?? section).getBoundingClientRect();
    const { width: w, height: h } = r;
    const url = await fallbackFloorUrl(id, fallbackShapeFor(w, h));
    if (dead) return;
    if (url) {
      section.style.setProperty("--fb-floor", `url("${url}")`);
      section.dataset.fbFloor = id;
    }
  };
  void apply();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => void apply()) : null;
  ro?.observe(section);
  return () => {
    dead = true;
    ro?.disconnect();
    section.style.removeProperty("--fb-floor");
    delete section.dataset.fbFloor;
  };
}
