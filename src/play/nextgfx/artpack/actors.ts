import type { ActorDef } from "./manifest";

/**
 * ART-NEXT-GENERATION-1: the creatures of an art pack (fish, jellyfish, whales, cranes, pixel ships). A pure simulation with no GL in it: the scene draws what it
 * reports, and a test (or the lab's statistics panel) can run it without a browser. Everything is seeded, so one pack always plays the same sequence.
 *
 * What it does, in order: an appearance is scheduled (`every`), enters from outside the board, follows a curved cubic path (arc-length parameterised, with
 * speed that changes along it and a heading that turns smoothly instead of snapping), swims through its sprite sheet, and leaves. A group follows the same
 * path with its own spacing and lateral offsets. Depth sets size, opacity and speed. At Lv.3 the dice scare it: it veers away and drifts back.
 * What it does not do: random teleports, a left-right pacing, or a size that pulses to fake motion.
 */
export type Env = {
  /** Tray aspect (width / height); world x runs 0..A, world y 0..1 (up). */
  A: number;
  /** Art space to tray scale (the cover fit), see coverK. */
  kx: number;
  ky: number;
  artAspect: number;
};
export type DieNow = { x: number; y: number; vx: number; vy: number; resting: boolean };

export type ActorDraw = {
  def: ActorDef;
  /** Centre in world units. */
  x: number;
  y: number;
  /** Width and height in tray uv (what the sprite program takes). */
  w: number;
  h: number;
  /** 1 or -1: mirror horizontally. */
  flip: number;
  /** Radians, counter-clockwise. */
  rot: number;
  frame: number;
  opacity: number;
  depth: number;
};

export type ActorStats = {
  /** Seconds simulated. */
  seconds: number;
  /** Per actor id. */
  actors: Record<string, { spawns: number; visibleSeconds: number; dwellMean: number; dwellMax: number }>;
  /** Fraction of the time at least one creature was on the board. */
  anyVisible: number;
  /** Longest stretch with no creature on the board (seconds). */
  longestEmpty: number;
  /** Creatures on the board now. */
  now: number;
};

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

type V = { x: number; y: number };
class Path {
  readonly pts: [V, V, V, V];
  readonly len: number;
  private cum: number[] = [0];
  private readonly N = 48;
  constructor(p: [V, V, V, V]) {
    this.pts = p;
    let prev = this.bez(0), total = 0;
    for (let i = 1; i <= this.N; i++) { const q = this.bez(i / this.N); total += Math.hypot(q.x - prev.x, q.y - prev.y); this.cum.push(total); prev = q; }
    this.len = total;
  }
  private bez(t: number): V {
    const [a, b, c, d] = this.pts, u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    return { x: w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x, y: w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y };
  }
  private tan(t: number): V {
    const [a, b, c, d] = this.pts, u = 1 - t;
    const x = 3 * u * u * (b.x - a.x) + 6 * u * t * (c.x - b.x) + 3 * t * t * (d.x - c.x);
    const y = 3 * u * u * (b.y - a.y) + 6 * u * t * (c.y - b.y) + 3 * t * t * (d.y - c.y);
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  }
  /** Position and direction at distance `s` along the path; before the start and past the end it continues straight (that is how a creature enters and leaves). */
  at(s: number): { x: number; y: number; tx: number; ty: number } {
    if (s <= 0) { const t = this.tan(0); return { x: this.pts[0].x + t.x * s, y: this.pts[0].y + t.y * s, tx: t.x, ty: t.y }; }
    if (s >= this.len) { const t = this.tan(1); return { x: this.pts[3].x + t.x * (s - this.len), y: this.pts[3].y + t.y * (s - this.len), tx: t.x, ty: t.y }; }
    let lo = 0, hi = this.N;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.cum[mid] <= s) lo = mid; else hi = mid; }
    const f = (s - this.cum[lo]) / Math.max(1e-6, this.cum[hi] - this.cum[lo]);
    const t = (lo + f) / this.N, p = this.bez(t), d = this.tan(t);
    return { x: p.x, y: p.y, tx: d.x, ty: d.y };
  }
}

type Member = { lat: number; back: number; phase: number; heading: number; first: boolean; ox: number; oy: number; vx: number; vy: number; frame: number; fp: number; x: number; y: number; seen: boolean };
type Group = { def: ActorDef; path: Path; s: number; base: number; depth: number; ph: number; ph2: number; members: Member[]; scare: number; hopClock: number; hopRest: number; born: number; firstSeen: number; lastSeen: number; gapWorld: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class ActorSim {
  private time = 0;
  private groups: Group[] = [];
  private next = new Map<string, number>();
  private rngs = new Map<string, () => number>();
  private spawnCount = new Map<string, number>();
  private visSec = new Map<string, number>();
  private dwells = new Map<string, number[]>();
  private anySec = 0;
  private empty = 0;
  private longestEmpty = 0;
  private visibleNow = 0;

  /**
   * @param defs   the actors to run (already filtered by level and quality)
   * @param aspect image aspect (w/h) of each actor's frame, by id
   * @param seed   pack-level seed; each actor gets its own stream, so adding an actor never changes another's schedule
   * @param scale  0..1: how many members of a group (and how many concurrent appearances) the quality tier allows
   */
  constructor(private defs: ActorDef[], private aspect: (id: string) => number, seed: string, private scale = 1) {
    for (const d of defs) {
      const r = mulberry32(hashSeed(seed + "|" + d.id));
      this.rngs.set(d.id, r);
      this.next.set(d.id, d.delay ?? d.every[0] * 0.3);
    }
  }

  private rng(id: string) { return this.rngs.get(id)!; }
  private range(id: string, a: number, b: number) { return a + (b - a) * this.rng(id)(); }

  private spawn(d: ActorDef, env: Env, force = false) {
    const r = this.rng(d.id);
    const range = (a: number, b: number) => a + (b - a) * r();
    const maxC = Math.max(1, Math.round((d.maxConcurrent ?? 1) * (0.5 + 0.5 * this.scale)));
    if (!force && this.groups.filter((g) => g.def === d).length >= maxC) return;
    const depthR = d.depth ?? [0.3, 1];
    const depth = range(depthR[0], depthR[1]);
    const sd = d.scaleByDepth ?? [0.55, 1];
    const size = lerp(sd[0], sd[1], depth);
    const wUv = d.size * env.kx * size;
    const halfW = (wUv * env.A) / 2 + 0.05;
    const side = d.path?.from ?? "left";
    const from = side === "any" ? (["left", "right", "top", "bottom"] as const)[Math.floor(r() * 4)] : side;
    const yLo = 0.14, yHi = 0.86, xLo = 0.12 * env.A, xHi = 0.88 * env.A;
    let p0: V, p3: V;
    const mY = 0.12 + halfW * 0.2;
    if (from === "left") { p0 = { x: -halfW, y: range(yLo, yHi) }; p3 = { x: env.A + halfW, y: range(yLo, yHi) }; }
    else if (from === "right") { p0 = { x: env.A + halfW, y: range(yLo, yHi) }; p3 = { x: -halfW, y: range(yLo, yHi) }; }
    else if (from === "top") { p0 = { x: range(xLo, xHi), y: 1 + mY }; p3 = { x: range(xLo, xHi), y: -mY }; }
    else { p0 = { x: range(xLo, xHi), y: -mY }; p3 = { x: range(xLo, xHi), y: 1 + mY }; }
    const dx = p3.x - p0.x, dy = p3.y - p0.y, dl = Math.hypot(dx, dy) || 1;
    const nx = -dy / dl, ny = dx / dl;
    const curve = d.path?.curve ?? 0.5;
    const bend = (t: number, sign: number) => {
      const off = sign * curve * 0.42 * range(0.4, 1);
      let x = p0.x + dx * t + nx * off, y = p0.y + dy * t + ny * off;
      y = Math.max(0.06, Math.min(0.94, y));
      x = Math.max(-halfW * 0.5, Math.min(env.A + halfW * 0.5, x));
      return { x, y };
    };
    const s1 = r() < 0.5 ? 1 : -1;
    const path = new Path([p0, bend(0.33, s1), bend(0.66, r() < 0.7 ? -s1 : s1), p3]);
    const g = d.group;
    const n = g ? Math.max(1, Math.round(range(g.count[0], g.count[1] + 0.999) * (0.4 + 0.6 * this.scale))) : 1;
    const speedMul = lerp((d.speedByDepth ?? [0.6, 1])[0], (d.speedByDepth ?? [0.6, 1])[1], depth);
    const base = range(d.speed[0], d.speed[1]) * speedMul * env.kx * env.A;
    const members: Member[] = [];
    for (let k = 0; k < n; k++) {
      members.push({
        lat: k === 0 ? 0 : (r() - 0.5) * (g?.spread ?? 0) * env.kx * env.A, back: k === 0 ? 0 : k * (0.55 + 0.9 * r()), phase: r() * 6.28,
        heading: Math.atan2(path.at(0).ty, path.at(0).tx), first: true, ox: 0, oy: 0, vx: 0, vy: 0, frame: 0, fp: r() * (d.sheet?.frames ?? 1), x: p0.x, y: p0.y, seen: false,
      });
    }
    this.groups.push({ def: d, path, s: -halfW * 0.0, base, depth, ph: r() * 6.28, ph2: r() * 6.28, members, scare: 0, hopClock: 0, hopRest: 0, born: this.time, firstSeen: -1, lastSeen: -1, gapWorld: (g?.gap ?? 0.05) * env.kx * env.A });
    this.spawnCount.set(d.id, (this.spawnCount.get(d.id) ?? 0) + 1);
  }

  /** An actor appears now, whatever its timer says (a special moment). */
  force(id: string, env: Env) {
    const d = this.defs.find((x) => x.id === id);
    if (d) this.spawn(d, env, this.groups.filter((g) => g.def === d).length < (d.maxConcurrent ?? 1) + 1);
  }

  advance(dt: number, env: Env, dice: DieNow[] = [], react = false) {
    dt = Math.min(0.1, Math.max(0, dt));
    this.time += dt;
    for (const d of this.defs) {
      if (this.time >= (this.next.get(d.id) ?? Infinity)) {
        this.spawn(d, env);
        this.next.set(d.id, this.time + this.range(d.id, d.every[0], d.every[1]));
      }
    }
    let visible = 0;
    const seenIds = new Set<string>();
    for (const g of this.groups) {
      const d = g.def;
      const sv = d.speedVar ?? 0.35;
      const wob = 1 + sv * 0.5 * (Math.sin(this.time * 0.9 + g.ph) + Math.sin(this.time * 0.37 + g.ph2) * 0.8);
      g.scare = Math.max(0, g.scare - dt * 0.5);
      // a hopping group moves only while it is in the air; the average speed stays what `speed` says
      let hopFrac = -1, hopMul = 1;
      if (d.hop) {
        const cyc = d.hop.duration + g.hopRest;
        g.hopClock += dt;
        if (g.hopClock >= cyc) { g.hopClock -= cyc; g.hopRest = this.range(d.id, d.hop.rest[0], d.hop.rest[1]); }
        hopFrac = g.hopClock < d.hop.duration ? g.hopClock / d.hop.duration : -1;
        hopMul = hopFrac >= 0 ? (d.hop.duration + (d.hop.rest[0] + d.hop.rest[1]) / 2) / d.hop.duration : 0;
      }
      g.s += g.base * Math.max(0.25, wob) * (1 + 0.6 * g.scare) * dt * hopMul;
      const turn = d.turn ?? 2.5;
      const wUv = d.size * env.kx * lerp((d.scaleByDepth ?? [0.55, 1])[0], (d.scaleByDepth ?? [0.55, 1])[1], g.depth);
      const asp = this.aspect(d.id);
      const hUv = d.size * (env.artAspect / asp) * env.ky * lerp((d.scaleByDepth ?? [0.55, 1])[0], (d.scaleByDepth ?? [0.55, 1])[1], g.depth);
      let groupVisible = false;
      for (const m of g.members) {
        const sk = g.s - m.back * g.gapWorld;
        const p = g.path.at(sk);
        let lat = m.lat + Math.sin(this.time * 0.8 + m.phase) * 0.12 * Math.abs(m.lat);
        if (d.flutter) lat += d.flutter.amp * Math.sin(this.time * d.flutter.freq * 6.2832 + m.phase * 3) * (0.7 + 0.3 * Math.sin(this.time * 1.3 + m.phase));
        let x = p.x - p.ty * lat, y = p.y + p.tx * lat;
        if (d.hop && hopFrac >= 0) y += d.hop.height * Math.sin(Math.PI * hopFrac);
        if (react && d.avoid) {
          const rad = d.avoid.radius, str = d.avoid.strength;
          for (const die of dice) {
            const px = die.x + die.vx * 0.2, py = die.y + die.vy * 0.2;
            const ex = x + m.ox - px, ey = y + m.oy - py, dist = Math.hypot(ex, ey) + 1e-4;
            if (dist < rad) {
              const f = str * (1 - dist / rad) ** 2 * (die.resting ? 0.5 : 1);
              m.vx += (ex / dist) * f * 14 * dt; m.vy += (ey / dist) * f * 14 * dt;
              g.scare = Math.min(1, g.scare + f * dt * 4);
            }
          }
        }
        m.vx += (-6 * m.ox - 2.2 * m.vx) * dt; m.vy += (-6 * m.oy - 2.2 * m.vy) * dt;
        m.ox += m.vx * dt; m.oy += m.vy * dt;
        const target = Math.atan2(p.ty + m.vy * 0.6, p.tx + m.vx * 0.6);
        m.heading = m.first ? target : m.heading + wrap(target - m.heading) * Math.min(1, turn * dt);
        m.first = false;
        m.x = x + m.ox; m.y = y + m.oy;
        const sheet = d.sheet;
        if (sheet) { m.fp += dt * sheet.fps * (0.6 + 0.4 * (g.base * wob) / Math.max(1e-3, g.base)); m.frame = Math.floor(m.fp) % sheet.frames; }
        const on = m.x > -wUv * env.A * 0.5 && m.x < env.A + wUv * env.A * 0.5 && m.y > -hUv * 0.5 && m.y < 1 + hUv * 0.5;
        if (on) { groupVisible = true; visible++; m.seen = true; }
      }
      if (groupVisible) { if (g.firstSeen < 0) g.firstSeen = this.time; g.lastSeen = this.time; seenIds.add(d.id); }
    }
    for (const id of seenIds) this.visSec.set(id, (this.visSec.get(id) ?? 0) + dt);
    this.visibleNow = visible;
    if (visible > 0) { this.anySec += dt; this.empty = 0; } else { this.empty += dt; this.longestEmpty = Math.max(this.longestEmpty, this.empty); }
    // groups that have left: every member is past the end of its path
    this.groups = this.groups.filter((g) => {
      const last = g.s - Math.max(...g.members.map((m) => m.back)) * g.gapWorld;
      const gone = last > g.path.len + 0.4;
      if (gone && g.firstSeen >= 0) { const a = this.dwells.get(g.def.id) ?? []; a.push(g.lastSeen - g.firstSeen); this.dwells.set(g.def.id, a); }
      return !gone;
    });
  }

  /** Plays `seconds` ahead so a freshly shown world is already populated. */
  warmup(seconds: number, env: Env) {
    const step = 0.1;
    for (let t = 0; t < seconds; t += step) this.advance(step, env);
    this.reset();
  }
  /** Forgets the statistics (not the creatures). */
  private reset() { this.spawnCount.clear(); this.visSec.clear(); this.dwells.clear(); this.anySec = 0; this.empty = 0; this.longestEmpty = 0; this.statStart = this.time; }
  private statStart = 0;

  draw(env: Env): ActorDraw[] {
    const out: ActorDraw[] = [];
    for (const g of this.groups) {
      const d = g.def;
      const sd = d.scaleByDepth ?? [0.55, 1], od = d.opacityByDepth ?? [0.6, 1];
      const sc = lerp(sd[0], sd[1], g.depth), op = lerp(od[0], od[1], g.depth);
      const asp = this.aspect(d.id);
      const w = d.size * env.kx * sc, h = d.size * (env.artAspect / asp) * env.ky * sc;
      for (const m of g.members) {
        const side = (d.facing ?? "side") === "side";
        const hx = Math.cos(m.heading), hy = Math.sin(m.heading);
        const flip = side && hx < 0 ? -1 : 1;
        const rot = side ? Math.max(-0.7, Math.min(0.7, Math.atan2(hy, Math.abs(hx) + 0.001) * 0.5)) * flip : m.heading;
        out.push({ def: d, x: m.x, y: m.y, w, h, flip, rot, frame: m.frame, opacity: op, depth: g.depth });
      }
    }
    return out.sort((a, b) => a.depth - b.depth);
  }

  stats(): ActorStats {
    const seconds = Math.max(1e-3, this.time - this.statStart);
    const actors: ActorStats["actors"] = {};
    for (const d of this.defs) {
      const dw = this.dwells.get(d.id) ?? [];
      actors[d.id] = { spawns: this.spawnCount.get(d.id) ?? 0, visibleSeconds: this.visSec.get(d.id) ?? 0, dwellMean: dw.length ? dw.reduce((a, b) => a + b, 0) / dw.length : 0, dwellMax: dw.length ? Math.max(...dw) : 0 };
    }
    return { seconds, actors, anyVisible: this.anySec / seconds, longestEmpty: this.longestEmpty, now: this.visibleNow };
  }
}

/** Runs a pack's actors for `seconds` with no dice and reports how often and how long they are on the board (no GL, for tests and the lab). */
export function measureActors(defs: ActorDef[], aspect: (id: string) => number, seed: string, env: Env, seconds: number, opts: { warmup?: number; scale?: number } = {}): ActorStats {
  const sim = new ActorSim(defs, aspect, seed, opts.scale ?? 1);
  if (opts.warmup) sim.warmup(opts.warmup, env);
  const step = 0.05;
  for (let t = 0; t < seconds; t += step) sim.advance(step, env);
  return sim.stats();
}
