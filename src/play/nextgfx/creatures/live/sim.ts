import { mulberry32, hashSeed } from "../../artpack/actors";

/**
 * How the live creatures move. Every body only ever travels along its own heading, and its heading turns at a rate its species can manage; schools are
 * bodies that keep a place near a leader and away from each other. World: x 0..A, y 0..1 (up).
 */
export type Gait = "swim" | "glide" | "drift" | "bird" | "flutter" | "buzz" | "crawl" | "hop";
/** Manners of flight: wingbeats a second, seconds of beating and of resting between, how far the wings close while resting, rise and fall, weaving, tilt in a turn. */
const FLIGHT: Record<"bound" | "sweep" | "row", { hz: number; beat: [number, number]; rest: [number, number]; close: number; bob: number; weave: number; tilt: number }> = {
  bound: { hz: 7.4, beat: [0.45, 0.95], rest: [0.22, 0.42], close: 1, bob: 0.022, weave: 0.18, tilt: 0.4 },
  sweep: { hz: 5.4, beat: [0.4, 0.9], rest: [0.6, 1.4], close: 0.3, bob: 0.014, weave: 0.6, tilt: 0.55 },
  row: { hz: 4.3, beat: [1.4, 2.8], rest: [0.5, 0.9], close: 0.08, bob: 0.01, weave: 0.12, tilt: 0.42 },
};
export type Kind = {
  id: string; body: string; gait: Gait;
  /** Body length in tray heights, and how much it varies. */
  size: number; vary?: number;
  /** Cruising speed in body lengths per second. */
  speed: number;
  /** Fastest turn (radians per second). */
  turn: number;
  /** Members of a group and the room each keeps (body lengths). */
  n?: [number, number]; gap?: number;
  /** Groups on the board at Lv.2 and Lv.3. */
  groups: [number, number];
  /** Depth under the surface 0 (near) .. 1 (far), and height over the ground in tray heights. */
  depth?: [number, number]; height: [number, number];
  /** Seconds off the board between visits. */
  rest?: [number, number];
  /** Birds: the manner of flight. */
  wing?: keyof typeof FLIGHT;
  /** Dice within this distance send it away (Lv.3). */
  shy?: number;
  /** How strongly it keeps to the rim of the tray: the middle is where the dice rest and would cover it. */
  rim?: number;
};
export type Body = {
  k: Kind; x: number; y: number; h: number; w: number; size: number; depth: number; z: number; zt: number; seed: number;
  phase: number; amp: number; bend: number; bank: number; pitch: number; open: number; glide: number; fade: number;
  sx: number; sy: number; v: number; clock: number; mode: number; ang: number;
};
type Group = { k: Kind; b: Body[]; way: { x: number; y: number }[]; at: number; wait: number; scare: number; done: boolean; born: number };
export type Dice = { x: number; y: number; vx: number; vy: number; resting: boolean }[];

const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class LiveSim {
  groups: Group[] = [];
  time = 0;
  private r: () => number;
  private placed = 0;
  constructor(kinds: Kind[], private A: number, private level: 2 | 3, seed: string, private share = 1) {
    this.r = mulberry32(hashSeed(seed));
    // a wide tray is a low one: its creatures are drawn a little larger so that they still read next to the dice
    const grow = clamp(0.85 + 0.17 * A, 1, 1.28);
    for (const kind of kinds) {
      const k = kind.size > 0.3 ? kind : { ...kind, size: kind.size * grow };
      const n = k.groups[level - 2];
      for (let i = 0; i < n; i++) { const g: Group = { k, b: [], way: [], at: 0, wait: 0, scare: 0, done: false, born: 0 }; this.enter(g, true); this.groups.push(g); }
    }
  }
  private range(a: number, b: number) { return a + (b - a) * this.r(); }

  /** Picks a side to come in from, a few points to pass by, and a way out. */
  private enter(g: Group, first: boolean) {
    const k = g.k, A = this.A, m = k.size * 0.75 + 0.05, r = this.r;
    const ground = k.gait === "crawl" || k.gait === "hop";
    const side = Math.floor(r() * (k.gait === "drift" ? 1 : 4));
    const edge = (s: number) => s === 0 ? { x: this.range(0.12, 0.88) * A, y: -m } : s === 1 ? { x: -m, y: this.range(0.15, 0.85) } : s === 2 ? { x: A + m, y: this.range(0.15, 0.85) } : { x: this.range(0.12, 0.88) * A, y: 1 + m };
    const a = edge(side), n = k.gait === "bird" ? 1 : k.gait === "drift" ? 1 : 2 + Math.floor(r() * 3);
    g.way = [];
    // passing points lie toward the rim more often than the middle, where the dice come to rest
    for (let i = 0; i < n; i++) { const ring = r() < 0.72, t = r() * 6.283; g.way.push(ring ? { x: A * (0.5 + 0.4 * Math.cos(t)), y: 0.5 + 0.37 * Math.sin(t) } : { x: A * this.range(0.2, 0.8), y: this.range(0.2, 0.8) }); }
    if ((k.rim ?? 0) > 1) {   // a large one goes round, by neighbouring points of the rim, instead of across
      const t0 = Math.atan2(a.y - 0.5, a.x / A - 0.5), dir = r() < 0.5 ? 1 : -1;
      g.way = []; for (let i = 0; i < 4; i++) { const t = t0 + dir * (0.5 + i * 0.75); g.way.push({ x: A * (0.5 + 0.42 * Math.cos(t)), y: 0.5 + 0.4 * Math.sin(t) }); }
    }
    g.way.push(edge(k.gait === "drift" ? 3 : (side + 1 + Math.floor(r() * 3)) % 4));
    g.at = 0; g.scare = 0; g.done = false; g.born = this.time;
    const count = k.n ? Math.max(1, Math.round(this.range(k.n[0], k.n[1]) * (0.45 + 0.55 * this.share))) : 1;
    // the first ones are spread over the board (a low-discrepancy walk), later ones come in from an edge
    const q = this.placed++, start = first ? { x: A * (0.1 + 0.8 * ((0.31 + q * 0.6180339) % 1)), y: 0.12 + 0.76 * ((0.17 + q * 0.7548777) % 1) } : a;
    if (ground && first) { const t = r() * 6.283; start.x = A * (0.5 + 0.4 * Math.cos(t)); start.y = 0.5 + 0.38 * Math.sin(t); }
    if ((k.rim ?? 0) > 1 && first) { start.x = g.way[0].x; start.y = g.way[0].y; g.at = 1; }
    const h0 = Math.atan2(g.way[g.at].y - start.y, g.way[g.at].x - start.x), depth = this.range(...(k.depth ?? [0, 0]));
    g.b = [];
    for (let i = 0; i < count; i++) {
      const ring = i === 0 ? 0 : Math.sqrt(i) * (k.gap ?? 1) * k.size * 0.62, th = i * 2.4 + r() * 0.7, size = k.size * (1 + (r() - 0.5) * 2 * (k.vary ?? 0.12));
      const sx = -Math.abs(Math.cos(th)) * ring * 1.25 * (i ? 1 : 0) + (i ? (r() - 0.5) * k.size * 0.5 : 0) + (i ? ring * 0.35 : 0), sy = Math.sin(th) * ring * 0.85;
      const c = Math.cos(h0), s = Math.sin(h0), z = this.range(k.height[0], k.height[1]);
      g.b.push({ k, x: start.x + c * sx - s * sy, y: start.y + s * sx + c * sy, h: h0 + (r() - 0.5) * 0.2, w: 0, size, depth: clamp(depth + (r() - 0.5) * (count > 1 ? 0.12 : 0), 0, 1), z, zt: z, seed: r() * 100, phase: r() * 6.283, amp: 1, bend: 0, bank: 0, pitch: 0, open: 0.4, glide: 0, fade: 1, sx, sy, v: k.speed * size, clock: r() * 3, mode: 0, ang: 0 });
    }
  }

  /** Room to settle: no die over it and no other butterfly beside it. */
  private free(g: Group, b: Body, dice: Dice) {
    return !dice.some((d) => Math.hypot(d.x - b.x, d.y - b.y) < 0.2) && !this.groups.some((q) => q !== g && !q.done && q.k.gait === "flutter" && Math.hypot(q.b[0].x - b.x, q.b[0].y - b.y) < 0.24);
  }

  /** Turns `b` toward `want` as its body allows: the turn rate eases in and out, so there is no snap and no sliding. */
  private steer(b: Body, want: number, dt: number, max: number, quick = 4) {
    const goal = clamp(wrap(want - b.h) * 2.2, -max, max);
    b.w += (goal - b.w) * Math.min(1, dt * quick);
    b.h = wrap(b.h + b.w * dt);
  }

  step(dt: number, dice: Dice = []) {
    dt = clamp(dt, 0, 0.05);
    this.time += dt;
    for (const g of this.groups) {
      const k = g.k;
      if (g.done) { g.wait -= dt; if (g.wait <= 0) this.enter(g, false); continue; }
      const lead = g.b[0], goal = g.way[g.at], last = g.at === g.way.length - 1;
      if (Math.hypot(goal.x - lead.x, goal.y - lead.y) < Math.max(0.09, k.size * 0.7) && !last) g.at++;
      g.scare = Math.max(0, g.scare - dt * 0.45);
      let out = true;
      for (let i = 0; i < g.b.length; i++) {
        const b = g.b[i];
        b.clock -= dt;
        this.move(g, b, i, goal, dt, dice);
        const m = b.size * 0.8 + b.z * 0.7;
        if (b.x > -m && b.x < this.A + m && b.y > -m && b.y < 1 + m) out = false;
      }
      if (out && (last || this.time - g.born > 60)) { g.done = true; g.wait = this.range(...(k.rest ?? [1, 5])); }
      else if (out && this.time - g.born > 14) { g.at = g.way.length - 1; }
    }
  }

  private move(g: Group, b: Body, i: number, goal: { x: number; y: number }, dt: number, dice: Dice) {
    const k = b.k, L = b.size, t = this.time;
    let gx = goal.x - b.x, gy = goal.y - b.y, sp = k.speed * L;
    const gl = Math.hypot(gx, gy) || 1; gx /= gl; gy /= gl;
    if (i > 0) {
      const a = g.b[0], c = Math.cos(a.h), s = Math.sin(a.h), wob = 0.25 * k.size;
      const ox = b.sx + wob * Math.sin(t * 0.6 + b.seed), oy = b.sy + wob * Math.cos(t * 0.47 + b.seed * 2);
      const ex = a.x + c * ox - s * oy - b.x, ey = a.y + s * ox + c * oy - b.y, along = Math.cos(b.h) * ex + Math.sin(b.h) * ey;
      gx = c + ex / (k.size * 1.6); gy = s + ey / (k.size * 1.6);
      sp = a.v * clamp(1 + (along / (k.size * 1.5)) * 0.6, 0.55, 1.9);
      const room = (k.gap ?? 1) * k.size * 0.5;
      for (let j = 0; j < g.b.length; j++) if (j !== i) { const q = g.b[j], dx = b.x - q.x, dy = (b.y - q.y) * 1.3, d = Math.hypot(dx, dy); if (d < room && d > 1e-5) { const f = (1 - d / room) * (k.gait === "bird" ? 3 : 1.1); gx += (dx / d) * f; gy += (dy / d) * f; } }
    }
    else for (const q of this.groups) if (q !== g && !q.done && q.b[0]) {
      // groups give each other room, so that the board does not gather everything in one corner
      const dx = b.x - q.b[0].x, dy = b.y - q.b[0].y, d = Math.hypot(dx, dy) + 1e-4, R = 0.3 + (k.size + q.k.size) * 0.4;
      if (d < R) { const f = (1 - d / R) * 1.3; gx += (dx / d) * f; gy += (dy / d) * f; }
      // two butterflies never fly through each other
      const near = (k.size + q.k.size) * 0.95;
      if (k.gait === "flutter" && q.k.gait === "flutter" && d < near) { const f = (1 - d / near) * 7; gx += (dx / d) * f; gy += (dy / d) * f; }
    }
    if (k.rim) { const ux = (b.x / this.A - 0.5) / 0.38, uy = (b.y - 0.5) / 0.34, e = Math.hypot(ux, uy) + 1e-4; if (e < 1) { const f = (1 - e) * k.rim; gx += (ux / e) * f; gy += (uy / e) * f; } }
    let flee = 0;
    if (this.level >= 3 && k.shy) for (const d of dice) {
      const dx = b.x - d.x - d.vx * 0.15, dy = b.y - d.y - d.vy * 0.15, q = Math.hypot(dx, dy) + 1e-4, R = (k.shy + k.size * 0.25) * (d.resting ? 0.8 : 1.15);
      if (q < R) { const f = (1 - q / R) * (d.resting ? 2.8 : 3.4); gx += (dx / q) * f; gy += (dy / q) * f; if (!d.resting) flee = Math.max(flee, 1 - q / R); }
    }
    g.scare = Math.max(g.scare, flee);
    const fear = g.scare, want = Math.atan2(gy, gx), agile = k.turn * (1 + 1.8 * fear);
    switch (k.gait) {
      case "swim": case "glide": {
        // burst and coast: a few strong beats, then a glide with the body nearly straight
        const slow = k.gait === "glide", cyc = Math.sin(t * (slow ? 0.42 : 0.95) + b.seed), burst = slow ? 0.75 + 0.25 * cyc : clamp(0.62 + 0.62 * cyc, 0.12, 1.15);
        this.steer(b, want + (slow ? 0.12 : 0.22) * Math.sin(t * 0.7 + b.seed * 3), dt, agile, 3.2 + 6 * fear);
        sp *= (0.86 + 0.24 * burst) * (1 + 1.9 * fear);
        b.v += (sp - b.v) * Math.min(1, dt * (sp > b.v ? 3 : 1.2));
        const beat = slow ? (L > 0.4 ? 0.62 : 0.85) : 1.7;
        b.phase += dt * 6.283 * beat * clamp(b.v / (k.speed * L), 0.6, 2.4) * (slow ? 0.62 : 1);
        b.amp += ((slow ? 0.72 + 0.35 * burst : 0.35 + 0.75 * burst) * (1 + 0.5 * fear) - b.amp) * Math.min(1, dt * 3);
        b.bend += (clamp((b.w * L) / Math.max(b.v, 1e-4), -1.5, 1.5) * 0.62 - b.bend) * Math.min(1, dt * 5);
        b.bank += (clamp(b.w * (slow ? 0.55 : 0.3), -0.55, 0.55) - b.bank) * Math.min(1, dt * 3);
        b.pitch = 0.05 * Math.sin(t * 0.5 + b.seed);
        break;
      }
      case "drift": {
        // a pulse pushes, then it sinks into a slow glide
        b.phase += dt * (2.1 + 1.6 * fear);
        const push = Math.max(0, Math.sin(b.phase - 0.4)) ** 2;
        this.steer(b, want + 0.5 * Math.sin(t * 0.21 + b.seed), dt, k.turn, 1);
        b.v += (sp * (0.35 + 1.7 * push) - b.v) * Math.min(1, dt * 1.6);
        b.bend = clamp(b.w * 2, -0.8, 0.8); b.bank = 0.4 * Math.sin(t * 0.15 + b.seed);
        break;
      }
      case "bird": {
        // how it crosses the air tells the kind: small ones beat in bursts and shoot on with closed wings, rising and falling; swallows sweep and tilt; doves row steadily
        const f = FLIGHT[k.wing ?? "bound"], still = b.mode === 1 && fear < 0.2;
        if (b.clock <= 0) { b.mode = b.mode ? 0 : 1; b.clock = b.mode ? this.range(...f.rest) : this.range(...f.beat); }
        b.glide += ((still ? 1 : 0) - b.glide) * Math.min(1, dt * 11);
        b.open += ((still ? f.close : 0) - b.open) * Math.min(1, dt * (still ? 12 : 16));
        this.steer(b, want + f.weave * Math.sin(t * 1.15 + b.seed) * (0.6 + 0.4 * Math.sin(t * 0.43 + b.seed * 2)), dt, agile, 3.2);
        b.v += (sp * (still ? 0.94 : 1.05) * (1 + 0.45 * fear) - b.v) * Math.min(1, dt * 2);
        if (!still) b.phase += dt * 6.283 * f.hz * (1 + 0.2 * fear) * (0.94 + 0.12 * ((b.seed * 7.3) % 1));
        b.amp += ((still ? 0.6 : 1) - b.amp) * Math.min(1, dt * 8);
        b.bank += (clamp(-b.w * f.tilt, -0.85, 0.85) - b.bank) * Math.min(1, dt * 6); b.bend = clamp(b.w * 0.6, -1, 1);   // leans into the turn
        const z0 = b.z; b.z += (b.zt + (still ? -f.bob : f.bob) - b.z) * Math.min(1, dt * 2.6);
        b.pitch += (clamp(((b.z - z0) / Math.max(dt, 1e-3) / Math.max(b.v, 0.05)) * 0.9, -0.35, 0.35) - b.pitch) * Math.min(1, dt * 6);
        break;
      }
      case "flutter": {
        // fly in loops, then settle for a while with the wings slowly opening and closing
        if (b.mode === 0 && b.clock <= 0) { b.clock = this.range(4, 9); if (this.r() < 0.6 && b.x > 0.08 && b.x < this.A - 0.08 && b.y > 0.1 && b.y < 0.92 && this.free(g, b, dice)) { b.mode = 1; b.clock = this.range(3.5, 7); } }
        else if (b.mode === 1 && (b.clock <= 0 || fear > 0.15)) { b.mode = 0; b.clock = this.range(5, 9); }
        const sit = b.mode === 1, near = clamp(b.z / 0.05, 0, 1);
        b.z += ((sit ? 0.006 : b.zt * (0.8 + 0.4 * Math.sin(t * 1.1 + b.seed))) - b.z) * Math.min(1, dt * (sit ? 1.5 : 2.2));
        const erratic = 1.25 * Math.sin(t * 2.3 + b.seed) + 0.8 * Math.sin(t * 3.9 + b.seed * 2);
        this.steer(b, want + erratic * near, dt, sit ? 0.6 : agile, 5);
        b.v += (sp * (sit ? near * 0.4 : 0.8 + 0.5 * Math.sin(t * 3.1 + b.seed)) * (1 + 1.2 * fear) - b.v) * Math.min(1, dt * 3);
        const air = sit ? near : 1;
        b.phase += dt * 6.283 * (5.6 * air + 0.01);
        const flap = 0.42 + 0.72 * Math.sin(b.phase), rest = 0.62 + 0.5 * Math.sin(t * 1.25 + b.seed);
        b.open = flap * air + rest * (1 - air);
        b.pitch = 0.32 * air; b.bank = clamp(b.w * 0.14, -0.35, 0.35) * air; b.amp = air;
        break;
      }
      case "buzz": {
        // short darts between points where it hangs in the air
        if (b.clock <= 0) { b.mode = b.mode ? 0 : 1; b.clock = b.mode ? this.range(0.8, 2.2) : this.range(1, 2.4); b.ang = (this.r() - 0.5) * 2.2; }
        this.steer(b, want + b.ang + 0.5 * Math.sin(t * 2.7 + b.seed), dt, agile, 7);
        b.v += (sp * (b.mode ? 0.12 : 1.25) * (1 + fear) - b.v) * Math.min(1, dt * 4);
        b.z = b.zt + 0.012 * Math.sin(t * 5 + b.seed) + 0.01 * Math.sin(t * 2.1 + b.seed);
        b.phase += dt * 6.283 * 23; b.amp = 2; b.pitch = b.mode ? 0.22 : -0.1; b.bank = clamp(b.w * 0.12, -0.4, 0.4);
        break;
      }
      case "crawl": {
        if (b.clock <= 0) { b.mode = b.mode ? 0 : 1; b.clock = b.mode ? this.range(0.8, 2.4) : this.range(3, 7); }
        this.steer(b, want + 0.7 * Math.sin(t * 0.5 + b.seed), dt, b.mode ? 0 : agile, 3);
        b.v += (sp * (b.mode ? 0 : 1) * (1 + fear) - b.v) * Math.min(1, dt * 6);
        b.phase += dt * (b.v / L) * 11; b.amp = 1; b.z = 0;
        break;
      }
      case "hop": {
        // sits, turns toward the next jump, then one ballistic leap with the hind legs thrown straight
        if (b.mode === 0) {
          this.steer(b, want, dt, agile, 4); b.v = 0; b.z += -b.z * Math.min(1, dt * 20); b.open += -b.open * Math.min(1, dt * 9); b.pitch += (0.12 - b.pitch) * Math.min(1, dt * 6);
          if (b.clock <= 0 || fear > 0.3) { b.mode = 1; b.clock = 0.52; b.ang = 0; }
        } else {
          b.ang += dt / 0.52; const q = Math.min(1, b.ang);
          b.v = sp; b.z = k.height[1] * 4 * q * (1 - q); b.open = q < 0.75 ? 1 : 1 - (q - 0.75) * 4; b.pitch = 0.6 * (0.5 - q);
          if (q >= 1) { b.mode = 0; b.clock = this.range(1.4, 4.2); }
        }
        b.w *= 0.9;
        break;
      }
    }
    b.x += Math.cos(b.h) * b.v * dt; b.y += Math.sin(b.h) * b.v * dt;
  }

  bodies(): Body[] { const o: Body[] = []; for (const g of this.groups) if (!g.done) o.push(...g.b); return o; }
}
