/**
 * 네온 회로 기판 배치 (NEON-REBUILD-1, D-1400). Shared by the WebGL2 board (nextgfx/scenes/neon-circuit.ts paints it into textures) and the Canvas2D fallback (board-art/neon.ts). The wiring of the black-glass circuit board: chips, ribbon buses routed with 45° chamfers, edge connectors, vias, capacitors and the
 * LED frame. `layoutCircuit(aspect)` is pure data (deterministic: same aspect, same board) so it can be tested; `paintCircuit` draws it into two canvases the board shader reads:
 *   conduit canvas  r / g / b = the pink / cyan / green nets (a pixel is "wire" when any channel is set; the field simulation spreads only over these)
 *   body canvas     r = relief height of chips and capacitors, g = pads and vias (metal), b = the glass frame (groove 0.55, LED strip 1)
 * Coordinates are in tray-height units, x 0..A to the right and v 0..1 DOWN (the canvas orientation); `sources` are given in world units (y up) for the simulation.
 */
export type Pt = { x: number; y: number };
export type Net = 0 | 1 | 2; // pink, cyan, green
export type Wire = { pts: Pt[]; net: Net; w: number };
export type Rect = { x: number; y: number; hw: number; hh: number };
export type Chip = { cx: number; cy: number; w: number; h: number; net: Net; main: boolean };
export type Layout = { A: number; wires: Wire[]; chips: Chip[]; pads: Rect[]; vias: { x: number; y: number; r: number }[]; caps: Rect[]; frame: Pt[]; screws: Pt[]; sources: Pt[] };

export const PITCH = 0.0165;
export const WIRE = 0.0058;
const PAD_LEN = 0.022;
const PAD_W = 0.0105;

const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export type Side = "W" | "E" | "N" | "S";
export const SIDE: Record<Side, { out: Pt; tan: Pt }> = {
  W: { out: { x: -1, y: 0 }, tan: { x: 0, y: 1 } },
  E: { out: { x: 1, y: 0 }, tan: { x: 0, y: 1 } },
  N: { out: { x: 0, y: -1 }, tan: { x: 1, y: 0 } },
  S: { out: { x: 0, y: 1 }, tan: { x: 1, y: 0 } },
};
export const edgePoint = (c: Chip, s: Side): Pt => (s === "W" ? { x: c.cx - c.w / 2, y: c.cy } : s === "E" ? { x: c.cx + c.w / 2, y: c.cy } : s === "N" ? { x: c.cx, y: c.cy - c.h / 2 } : { x: c.cx, y: c.cy + c.h / 2 });

export const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const len = (a: Pt) => Math.hypot(a.x, a.y);
const unit = (a: Pt): Pt => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });

/** Centre line of a bus: out of `S` along `sd`, a 45° jog in the middle, in to `E` against `ed` (outward direction of the target). */
function centreline(S: Pt, sd: Pt, E: Pt, ed: Pt, lead: number, leadE = lead): Pt[] {
  const P1 = add(S, sd, lead), P2 = add(E, ed, leadE);
  const dx = P2.x - P1.x, dy = P2.y - P1.y, ax = Math.abs(dx), ay = Math.abs(dy), sx = Math.sign(dx), sy = Math.sign(dy);
  const pts: Pt[] = [S, P1];
  if (ax >= ay) {
    const run = (ax - ay) / 2;
    pts.push({ x: P1.x + sx * run, y: P1.y }, { x: P1.x + sx * (run + ay), y: P2.y });
  } else {
    const run = (ay - ax) / 2;
    pts.push({ x: P1.x, y: P1.y + sy * run }, { x: P2.x, y: P1.y + sy * (run + ax) });
  }
  pts.push(P2, E);
  return clean(pts);
}
function clean(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) if (!out.length || len(sub(p, out[out.length - 1])) > 1e-4) out.push(p);
  // drop collinear middles
  const res: Pt[] = [out[0]];
  for (let i = 1; i < out.length - 1; i++) {
    const a = unit(sub(out[i], out[i - 1])), b = unit(sub(out[i + 1], out[i]));
    if (Math.abs(a.x * b.y - a.y * b.x) > 1e-3 || a.x * b.x + a.y * b.y < 0) res.push(out[i]);
  }
  res.push(out[out.length - 1]);
  return res;
}
/** One lane of a bus: the centre line pushed sideways by `d` (to the left of travel) with mitred corners, then every corner cut by a chamfer that grows on the outside of the turn so the lanes stay parallel. */
function lane(c: Pt[], d: number, cut: number): Pt[] {
  const n = c.length;
  const dirs: Pt[] = [];
  for (let i = 0; i < n - 1; i++) dirs.push(unit(sub(c[i + 1], c[i])));
  const left = (u: Pt): Pt => ({ x: u.y, y: -u.x });
  const pts: Pt[] = [];
  const turn: number[] = [0];
  for (let i = 0; i < n; i++) {
    if (i === 0) pts.push(add(c[0], left(dirs[0]), d));
    else if (i === n - 1) pts.push(add(c[n - 1], left(dirs[n - 2]), d));
    else {
      const a = left(dirs[i - 1]), b = left(dirs[i]);
      const m = unit({ x: a.x + b.x, y: a.y + b.y });
      const cosHalf = Math.max(0.3, m.x * a.x + m.y * a.y);
      pts.push(add(c[i], m, d / cosHalf));
    }
  }
  for (let i = 1; i < n - 1; i++) turn.push(dirs[i - 1].x * dirs[i].y - dirs[i - 1].y * dirs[i].x);
  turn.push(0);
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < n - 1; i++) {
    const a = unit(sub(pts[i], pts[i - 1])), b = unit(sub(pts[i + 1], pts[i]));
    // in this frame (v down) a positive cross is a right turn on screen: the left side is the outside of it
    const outward = turn[i] > 0 ? d : -d;
    const cd = Math.max(0.004, cut + outward * 0.586);
    const l1 = len(sub(pts[i], pts[i - 1])) * 0.5, l2 = len(sub(pts[i + 1], pts[i])) * 0.5;
    const k = Math.min(cd, l1, l2);
    out.push(add(pts[i], a, -k), add(pts[i], b, k));
  }
  out.push(pts[n - 1]);
  return out;
}

type Bus = { a: [number, Side, number]; b: [number, Side, number] | { port: Side; at: number }; n: number; net: Net; lead?: number };

export function layoutCircuit(A: number): Layout {
  const R = rng(1213);
  const px = (f: number) => f * A;
  const mkChip = (fx: number, cy: number, w: number, h: number, net: Net, main = false): Chip => ({ cx: px(fx), cy, w, h, net, main });
  let chips: Chip[];
  let buses: Bus[];
  if (A >= 1.9) {
    // wide tray: two bands of wiring above and below the dice, a hub in the middle, clusters at both ends
    chips = [
      mkChip(0.56, 0.5, 0.44, 0.38, 0, true), mkChip(0.14, 0.25, 0.26, 0.21, 1), mkChip(0.15, 0.76, 0.28, 0.2, 0), mkChip(0.9, 0.22, 0.22, 0.19, 1),
      mkChip(0.9, 0.78, 0.24, 0.18, 0), mkChip(0.35, 0.115, 0.24, 0.11, 0), mkChip(0.37, 0.89, 0.26, 0.11, 1),
    ];
    buses = [
      { a: [1, "E", -2], b: [5, "W", 0], n: 3, net: 0 },
      { a: [1, "E", 2], b: [0, "W", -4], n: 3, net: 1 },
      { a: [2, "E", -2], b: [0, "W", 4], n: 3, net: 0 },
      { a: [2, "E", 2], b: [6, "W", 0], n: 3, net: 1 },
      { a: [5, "E", 0], b: [0, "N", -4], n: 4, net: 1 },
      { a: [6, "E", 0], b: [0, "S", -4], n: 4, net: 0 },
      { a: [0, "E", -4], b: [3, "W", 0], n: 4, net: 0 },
      { a: [0, "E", 4], b: [4, "W", 0], n: 4, net: 1 },
      { a: [0, "N", 4], b: { port: "N", at: 0.7 }, n: 3, net: 2 },
      { a: [0, "S", 4], b: { port: "S", at: 0.74 }, n: 3, net: 2 },
      { a: [1, "W", 0], b: { port: "W", at: 0.2 }, n: 4, net: 1 },
      { a: [2, "W", 0], b: { port: "W", at: 0.8 }, n: 4, net: 0 },
      { a: [3, "E", 0], b: { port: "E", at: 0.2 }, n: 4, net: 0 },
      { a: [4, "E", 0], b: { port: "E", at: 0.8 }, n: 4, net: 1 },
      { a: [1, "N", 0], b: { port: "N", at: 0.1 }, n: 3, net: 0 },
      { a: [2, "S", 0], b: { port: "S", at: 0.1 }, n: 3, net: 1 },
      { a: [3, "N", 0], b: { port: "N", at: 0.93 }, n: 3, net: 1 },
      { a: [4, "S", 0], b: { port: "S", at: 0.93 }, n: 3, net: 0 },
      { a: [1, "S", 0], b: [2, "N", 0], n: 3, net: 2 },
      { a: [3, "S", 0], b: [4, "N", 0], n: 3, net: 2 },
    ];
  } else {
    // near-square trays (phones, portrait): the same cast, bigger, so the chips still read
    const u = A < 1.3 ? 1.28 : 1;
    const w = (v: number) => v * (0.55 + 0.45 * Math.min(1, A / 1.55)) * u;
    chips = [
      mkChip(A < 1.3 ? 0.55 : 0.62, A < 1.3 ? 0.5 : 0.47, w(0.34), 0.3 * u, 0, true), mkChip(A < 1.3 ? 0.2 : 0.21, A < 1.3 ? 0.2 : 0.25, w(0.2), 0.15 * u, 1),
      mkChip(A < 1.3 ? 0.21 : 0.24, A < 1.3 ? 0.8 : 0.75, w(0.22), 0.16 * u, 0), mkChip(A < 1.3 ? 0.8 : 0.88, A < 1.3 ? 0.17 : 0.2, w(0.17), 0.15 * u, 1),
      mkChip(A < 1.3 ? 0.8 : 0.88, A < 1.3 ? 0.83 : 0.79, w(0.19), 0.14 * u, 0),
    ];
    buses = [
      { a: [0, "W", -2], b: [1, "E", 0], n: 5, net: 0 },
      { a: [0, "W", 3], b: [2, "E", 0], n: 4, net: 1 },
      { a: [0, "E", 0], b: [3, "S", 0], n: 4, net: 1 },
      { a: [0, "S", 0], b: [4, "W", 0], n: 3, net: 0 },
      { a: [0, "N", 0], b: { port: "N", at: 0.62 }, n: 3, net: 2 },
      { a: [1, "W", 0], b: { port: "W", at: 0.22 }, n: 3, net: 1 },
      { a: [1, "N", 0], b: { port: "N", at: 0.2 }, n: 3, net: 0 },
      { a: [1, "S", 0], b: [2, "N", 0], n: 3, net: 2 },
      { a: [2, "W", 0], b: { port: "W", at: 0.78 }, n: 3, net: 0 },
      { a: [2, "S", 0], b: { port: "S", at: 0.26 }, n: 3, net: 1 },
      { a: [3, "E", 0], b: { port: "E", at: 0.2 }, n: 3, net: 0 },
      { a: [3, "N", 0], b: { port: "N", at: 0.9 }, n: 3, net: 1 },
      { a: [4, "E", 0], b: { port: "E", at: 0.8 }, n: 3, net: 1 },
      { a: [4, "S", 0], b: { port: "S", at: 0.86 }, n: 3, net: 0 },
      { a: [3, "W", 0], b: [4, "N", 0], n: 2, net: 2 },
    ];
  }

  const wires: Wire[] = [], pads: Rect[] = [], vias: Layout["vias"] = [], caps: Rect[] = [], sources: Pt[] = [];
  for (const bus of buses) {
    const ca = chips[bus.a[0]], sa = bus.a[1];
    const S = add(edgePoint(ca, sa), SIDE[sa].tan, bus.a[2] * PITCH);
    let E: Pt, ed: Pt;
    let cb: Chip | null = null, sb: Side | null = null;
    if (Array.isArray(bus.b)) {
      cb = chips[bus.b[0]]; sb = bus.b[1];
      E = add(edgePoint(cb, sb), SIDE[sb].tan, bus.b[2] * PITCH);
      ed = SIDE[sb].out;
    } else {
      const p = bus.b;
      E = p.port === "W" ? { x: 0.012, y: p.at } : p.port === "E" ? { x: A - 0.012, y: p.at } : p.port === "N" ? { x: p.at * A, y: 0.012 } : { x: p.at * A, y: 1 - 0.012 };
      ed = SIDE[p.port].out;
    }
    // a bus that runs to a tray edge may not swing out past it: its leads shrink to the room there is
    const so = SIDE[sa].out;
    const room = so.x > 0 ? A - S.x : so.x < 0 ? S.x : so.y > 0 ? 1 - S.y : S.y;
    const lead = cb ? bus.lead ?? 0.05 : Math.max(0.012, Math.min(0.05, room - 0.03));
    const c = centreline(S, so, E, ed, lead, cb ? lead : 0.02);
    for (let j = 0; j < bus.n; j++) {
      const d = (j - (bus.n - 1) / 2) * PITCH;
      const pts = lane(c, d, 0.034);
      wires.push({ pts, net: bus.net, w: WIRE });
      // pads where the lane meets a chip: the metal lead runs out from the body edge
      pads.push(padAt(pts[0], SIDE[sa].out, -PAD_LEN / 2 + 0.002));
      if (cb && sb) pads.push(padAt(pts[pts.length - 1], SIDE[sb].out, -PAD_LEN / 2 + 0.002));
      else {
        const pe = pts[pts.length - 1];
        pads.push({ x: pe.x, y: pe.y, hw: Math.abs(ed.x) > 0 ? 0.017 : PAD_W / 2, hh: Math.abs(ed.y) > 0 ? 0.017 : PAD_W / 2 });
        sources.push({ x: pe.x - ed.x * 0.004, y: 1 - (pe.y - ed.y * 0.004) });
      }
    }
  }

  // ── perimeter pads of every chip (the unconnected ones too), on the same pitch as the lanes ──
  for (let ci = 0; ci < chips.length; ci++) {
    const c = chips[ci];
    for (const s of ["W", "E", "N", "S"] as Side[]) {
      const eP = edgePoint(c, s), { out, tan } = SIDE[s];
      const span = (s === "W" || s === "E" ? c.h : c.w) / 2 - 0.028;
      for (let j = -Math.floor(span / PITCH); j * PITCH <= span; j++) {
        const at = add(eP, tan, j * PITCH);
        const q = add(at, out, 0.002 + 0.006);
        const hit = pads.some((p) => Math.abs(p.x - q.x) < p.hw + PAD_W / 2 + 0.002 && Math.abs(p.y - q.y) < p.hh + PAD_W / 2 + 0.002);
        if (hit) continue;
        const shortLen = 0.012;
        pads.push(padAt(at, out, -0.001 + shortLen / 2, shortLen));
      }
    }
  }

  // ── capacitors beside the chips, test pads, vias along the buses, dead-end stubs ──
  const nearChip = (x: number, y: number, m: number) => chips.some((c) => Math.abs(x - c.cx) < c.w / 2 + m && Math.abs(y - c.cy) < c.h / 2 + m);
  const nearWire = (x: number, y: number, m: number) => wires.some((w) => w.pts.some((p, i) => i > 0 && distSeg({ x, y }, w.pts[i - 1], p) < m));
  const capSpots: [number, number, boolean][] = [[0.28, 0.62, true], [0.3, 0.31, false], [0.65, 0.07, true], [0.33, 0.9, true], [0.07, 0.5, false], [0.75, 0.63, false], [0.22, 0.07, true], [0.94, 0.5, true]];
  for (const [fx, fy, hor] of capSpots) {
    const cx = fx * A;
    if (nearChip(cx, fy, 0.05) || nearWire(cx, fy, 0.03)) continue;
    const r: Rect = hor ? { x: cx, y: fy, hw: 0.018, hh: 0.009 } : { x: cx, y: fy, hw: 0.009, hh: 0.018 };
    caps.push(r);
    pads.push(hor ? { x: cx - 0.019, y: fy, hw: 0.005, hh: 0.0085 } : { x: cx, y: fy - 0.019, hw: 0.0085, hh: 0.005 });
    pads.push(hor ? { x: cx + 0.019, y: fy, hw: 0.005, hh: 0.0085 } : { x: cx, y: fy + 0.019, hw: 0.0085, hh: 0.005 });
  }
  // vias on the long straight runs of the outer lanes
  for (const w of wires) {
    for (let i = 1; i < w.pts.length; i++) {
      const a = w.pts[i - 1], b = w.pts[i], l = len(sub(b, a));
      if (l < 0.13 || R() < 0.55) continue;
      const t = 0.3 + R() * 0.4;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (!vias.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < 0.07)) vias.push({ x: p.x, y: p.y, r: 0.0085 });
    }
  }
  // dead-end stubs: a short branch off a lane that ends in a via
  const branchable = wires.filter((w) => w.pts.length >= 3);
  for (let tries = 0, made = 0; tries < 40 && made < 9; tries++) {
    const w = branchable[Math.floor(R() * branchable.length)];
    const i = 1 + Math.floor(R() * (w.pts.length - 1));
    const a = w.pts[i - 1], b = w.pts[i];
    const l = len(sub(b, a));
    if (l < 0.1) continue;
    const u = unit(sub(b, a));
    const t = 0.25 + R() * 0.5;
    const p = { x: a.x + u.x * l * t, y: a.y + u.y * l * t };
    const side = R() < 0.5 ? 1 : -1;
    const nrm = { x: u.y * side, y: -u.x * side };
    const diag = unit({ x: u.x + nrm.x, y: u.y + nrm.y });
    const m1 = add(p, diag, 0.03 + R() * 0.02);
    const e = add(m1, nrm, 0.035 + R() * 0.05);
    if (e.x < 0.03 || e.x > A - 0.03 || e.y < 0.03 || e.y > 0.97 || nearChip(e.x, e.y, 0.03) || nearChip(m1.x, m1.y, 0.02) || nearWire(e.x, e.y, 0.03) || nearWire(m1.x, m1.y, 0.02)) continue;
    wires.push({ pts: [p, m1, e], net: w.net, w: WIRE * 0.9 });
    vias.push({ x: e.x, y: e.y, r: 0.0075 });
    made++;
  }

  // ── the glass frame: an inset groove with an LED strip, corners cut ──
  const f = 0.022, ch = 0.05;
  const frame: Pt[] = [
    { x: f + ch, y: f }, { x: A - f - ch, y: f }, { x: A - f, y: f + ch }, { x: A - f, y: 1 - f - ch }, { x: A - f - ch, y: 1 - f }, { x: f + ch, y: 1 - f }, { x: f, y: 1 - f - ch }, { x: f, y: f + ch }, { x: f + ch, y: f },
  ];
  const sc = f + 0.034;
  const screws: Pt[] = [{ x: sc, y: sc }, { x: A - sc, y: sc }, { x: sc, y: 1 - sc }, { x: A - sc, y: 1 - sc }];
  return { A, wires, chips, pads, vias, caps, frame, screws, sources };
}

function padAt(at: Pt, out: Pt, shift: number, length = PAD_LEN): Rect {
  const c = add(at, out, shift);
  const horizontal = Math.abs(out.x) > 0.5;
  return horizontal ? { x: c.x, y: c.y, hw: length / 2, hh: PAD_W / 2 } : { x: c.x, y: c.y, hw: PAD_W / 2, hh: length / 2 };
}
function distSeg(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a), l2 = ab.x * ab.x + ab.y * ab.y || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2));
  return Math.hypot(p.x - (a.x + ab.x * t), p.y - (a.y + ab.y * t));
}
