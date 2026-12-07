/**
 * DAILY-UX-4: where the dice of a puzzle lie when the 3D table opens mid-turn. Pure and seeded: the same puzzle always lays its dice
 * the same way, whatever the screen size does later. Positions are in die edges on the tray (0..W, 0..trayH). No two dice come closer
 * than `MIN_GAP` (the spacing `freeSpot` keeps for resting dice) and none rests nearer a wall than `EDGE` (the table's `REST_EDGE`).
 */
export const SCATTER_EDGE = 0.7;
export const SCATTER_MIN_GAP = 1.15;

export type Spot = { x: number; z: number; yaw: number };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    let t = (s = (s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scatterSpots(count: number, W: number, trayH: number, seed: number): Spot[] {
  const rnd = rng(seed);
  const x0 = SCATTER_EDGE, z0 = SCATTER_EDGE;
  const w = Math.max(0, W - 2 * SCATTER_EDGE), h = Math.max(0, trayH - 2 * SCATTER_EDGE);
  const yaw = () => rnd() * Math.PI * 2;
  // loose first (a settled throw), then as close as resting dice may lie
  for (const gap of [1.4, 1.25, SCATTER_MIN_GAP]) {
    const placed: Spot[] = [];
    for (let i = 0; i < count; i++) {
      let found: Spot | null = null;
      for (let tries = 0; tries < 80 && !found; tries++) {
        const c = { x: x0 + rnd() * w, z: z0 + rnd() * h, yaw: 0 };
        if (placed.every((o) => Math.hypot(o.x - c.x, o.z - c.z) >= gap)) found = c;
      }
      if (!found) break;
      placed.push(found);
    }
    if (placed.length === count) return placed.map((p) => ({ ...p, yaw: yaw() }));
  }
  // a small tray: a jittered grid whose cells are at least MIN_GAP apart
  const cols = Math.max(1, Math.floor(w / SCATTER_MIN_GAP) + 1), rows = Math.max(1, Math.floor(h / SCATTER_MIN_GAP) + 1);
  const dx = cols > 1 ? w / (cols - 1) : 0, dz = rows > 1 ? h / (rows - 1) : 0;
  const cells: { x: number; z: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ x: x0 + c * dx, z: z0 + r * dz });
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells.slice(0, count).map((c) => ({ ...c, yaw: yaw() }));
}
