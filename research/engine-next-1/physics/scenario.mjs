// Shared, engine-independent scenario definitions so every engine starts from identical initial conditions.
// Units: one die edge = 1 (same as src/dice3d/physics.ts). x right, z down the tray, y up.

export function mulberry(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function randomQuat(r) {
  const u1 = r(), u2 = r() * 2 * Math.PI, u3 = r() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
}

/** Same material numbers as THROW_PROFILES.impulse2 in src/dice3d/physics.ts. */
export const DICE_PROFILE = {
  gravity: 92,
  floor: { friction: 0.42, restitution: 0.4 },
  wall: { friction: 0.1, restitution: 0.62 },
  dice: { friction: 0.16, restitution: 0.5 },
  linDamp: 0.06, angDamp: 0.12, chamfer: 0.1,
  steps: 108 * 2, // 108 frames × 2 substeps at 1/120 s (production maxFrames × SUBSTEPS)
  dt: 1 / 120,
};

/** Convex hull vertices of a cube with corners cut by c (die edge 1): 24 points. */
export function chamferedCubePoints(c) {
  const h = 0.5, pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push([sx * (h - c), sy * h, sz * h], [sx * h, sy * (h - c), sz * h], [sx * h, sy * h, sz * (h - c)]);
  }
  return pts;
}

/** A throw of `n` dice from the bottom edge of a W×H tray (mirrors runOnce's first-roll launch, simplified). */
export function diceThrow(seed, n = 5, W = 7, H = 5) {
  const r = mulberry(seed);
  const span = Math.max(0, Math.min(W - 1.6, (n - 1) * 1.25));
  const dice = [];
  for (let i = 0; i < n; i++) {
    const x = W / 2 - span / 2 + (n > 1 ? (span * i) / (n - 1) : 0) + (r() - 0.5) * 0.2;
    const layer = i % 2;
    const power = 0.85 + r() * 0.4;
    const q = randomQuat(r);
    dice.push({
      p: [Math.min(W - 0.9, Math.max(0.9, x)), 1.3 + layer * 1.8 + r() * 0.3, H - 0.95 - r() * 0.15],
      q,
      v: [(r() - 0.5) * 2 * 2.8 * power, -3.2 + r() * 1.6, -(7.2 + r() * 2.6) * power],
      w: [(r() - 0.5) * 2 * 34, (r() - 0.5) * 2 * 20, (r() - 0.5) * 2 * 34],
    });
  }
  return { W, H, dice };
}

/** Large pile for the stress scenarios: n cubes dropped as a loose column in a W×H box. */
export function diceRain(seed, n, W = 12, H = 12) {
  const r = mulberry(seed);
  const dice = [];
  for (let i = 0; i < n; i++) {
    dice.push({ p: [1 + r() * (W - 2), 1 + (i % 10) * 1.9 + r() * 0.4, 1 + r() * (H - 2)], q: randomQuat(r), v: [(r() - 0.5) * 4, 0, (r() - 0.5) * 4], w: [(r() - 0.5) * 20, (r() - 0.5) * 20, (r() - 0.5) * 20] });
  }
  return { W, H, dice };
}

export const CRANE = { R: 0.6, halfW: 5, halfD: 4, gravity: 38, dt: 1 / 60, steps: 240, floor: { friction: 0.7, restitution: 0.18 }, cap: { friction: 0.28, restitution: 0.32 }, wall: { friction: 0.2, restitution: 0.3 } };

/** n capsule spheres dropped in staggered layers inside a halfW×halfD box (centered on x=z=0). */
export function capsulePour(seed, n) {
  const r = mulberry(seed);
  const out = [];
  const perLayer = 36;
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / perLayer);
    out.push({ p: [(r() - 0.5) * 2 * (CRANE.halfW - 0.7), 1 + layer * 1.3 + r() * 0.2, (r() - 0.5) * 2 * (CRANE.halfD - 0.7)], q: randomQuat(r) });
  }
  return out;
}

export function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  return { n: xs.length, mean, sd, min: s[0], p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1] };
}
