/**
 * Canvas2D living layer of the heaven and hell boards (CELESTIAL-INFERNAL-3), for a device that cannot run their WebGL2 scene (no WebGL2, a software
 * renderer, a shader error, a lost context, "off"). The floor is the build-time still of the real scene (D-1430, board-fallback-floor.ts); this layer draws
 * only the moving parts (doves and feathers over the temple, embers, cracks' glow and winged shadows over the fortress) and the landing reactions on top,
 * and follows the equipped die's collection (src/play/board-affinity.ts). Loaded lazily, only for these two boards at Lv.2+. Presentation only.
 */
export const hasCelestialOverlay = (id?: string | null) => id === "board.heaven" || id === "board.hell";

export async function mountCelestialOverlay(tray: HTMLElement, id: string, level: number): Promise<{ dispose(): void } | null> {
  const m = await import("./nextgfx/scenes/celestial/fallback");
  return m.mountCelestialFallback(tray, id, level, 0, true);
}
