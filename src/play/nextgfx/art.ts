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
