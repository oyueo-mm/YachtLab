/** Floors of the existing boards (BOARD-ART-1), baked on demand as canvases: the hybrid's static artwork. */
const cache = new Map<string, Promise<HTMLCanvasElement | null>>();
const LOADERS: Record<string, () => Promise<HTMLCanvasElement>> = {
  deep: async () => (await import("../board-art/deep")).deepFloor(640, 400, 1.5),
  sakura: async () => (await import("../board-art/sakura")).sakuraFloor(640, 400, 1.5),
  bronze: async () => (await import("../board-art/metal-art")).metalMap("bronze", "alb", 1152, 480, 1.25),
  bronzeH: async () => (await import("../board-art/metal-art")).metalMap("bronze", "hgt", 1152, 480, 1.25),
  silver: async () => (await import("../board-art/metal-art")).metalMap("silver", "alb", 1152, 480, 1.25),
  silverH: async () => (await import("../board-art/metal-art")).metalMap("silver", "hgt", 1152, 480, 1.25),
  ink: async () => (await import("../board-art/ink")).inkFloor(640, 400, 1.5),
  // 수묵 산수 v2: the landscape, what moves in it (masks) and the crane's wing frames. Lighter bake on small CPUs.
  ink2: async () => (await import("../board-art/ink2")).ink2Floor((navigator.hardwareConcurrency || 4) <= 4 ? 1 : 1.25),
  ink2m: async () => (await import("../board-art/ink2")).ink2Masks(0.6),
  // the first draft of the same board, for the lab's before/after (variant 1)
  ink2a: async () => (await import("../board-art/ink2a")).ink2aFloor((navigator.hardwareConcurrency || 4) <= 4 ? 1 : 1.25),
  ink2am: async () => (await import("../board-art/ink2a")).ink2aMasks(0.8),
  ink2ac: async () => (await import("../board-art/ink2a")).ink2aCranes(),
  ink2c: async () => (await import("../board-art/ink2")).ink2Cranes(),
};
export function loadArt(key: string): Promise<HTMLCanvasElement | null> {
  let p = cache.get(key);
  if (!p) {
    const load = LOADERS[key];
    p = load ? load().catch(() => null) : Promise.resolve(null);
    cache.set(key, p);
  }
  return p;
}
