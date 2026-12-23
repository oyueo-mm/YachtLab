/**
 * NATURE-CREATURES-3: bodies as real geometry. A creature is modelled along +x (nose at +0.5, tail at -0.5), y to its left, z up, one body length = 1 unit.
 * Vertex: position 3, normal 3, uv 2 (u nose→tail or root→tip, v around the body or across the fin), k 4 (part, side, span, along).
 */
export type Mesh = { v: number[]; i: number[] };
export const STRIDE = 12;
/** Parts tell the vertex shader how a vertex moves and the fragment shader what it is made of. */
export const PART = { body: 0, fin: 1, pectoral: 2, tail: 3, eye: 4, wing: 5, leg: 6, shell: 7, tent: 8, hind: 9, head: 10 } as const;

type P3 = [number, number, number];
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const mesh = (): Mesh => ({ v: [], i: [] });

/** A surface over (a, b) in 0..1² as a grid; smooth normals from the surface's own derivatives, so a coarse grid still shades round. `out` turns them: by hand, or away from a centre line. */
export function surface(m: Mesh, na: number, nb: number, f: (a: number, b: number) => P3, uv: (a: number, b: number) => [number, number], k: (a: number, b: number) => [number, number, number, number], out: boolean | ((a: number, b: number) => P3) = false) {
  const base = m.v.length / STRIDE, e = 1e-3;
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
    const a = i / na, b = j / nb, p = f(a, b);
    const a1 = Math.min(1 - 1e-4, a + e), a0 = Math.max(1e-4, a - e), b1 = Math.min(1, b + e), b0 = Math.max(0, b - e);
    const am = Math.min(1 - 2e-3, Math.max(2e-3, a));
    let n = cross(sub(f(a1, b), f(a0, b)), sub(f(am, b1), f(am, b0)));
    const l = Math.hypot(...n) || 1;
    let s = out === true ? -1 : 1;
    if (typeof out === "function") { const q = f(am, b), o = out(am, b); s = n[0] * (q[0] - o[0]) + n[1] * (q[1] - o[1]) + n[2] * (q[2] - o[2]) < 0 ? -1 : 1; }
    n = [(n[0] / l) * s, (n[1] / l) * s, (n[2] / l) * s];
    m.v.push(...p, ...n, ...uv(a, b), ...k(a, b));
  }
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    const q = base + i * (nb + 1) + j;
    m.i.push(q, q + nb + 1, q + 1, q + 1, q + nb + 1, q + nb + 2);
  }
}

/** Smooth interpolation through rows of numbers keyed by their first column (which may run either way). */
export function profile(rows: number[][]): (x: number) => number[] {
  const n = rows.length;
  return (x) => {
    const asc = rows[n - 1][0] > rows[0][0];
    let i = 0;
    while (i < n - 2 && (asc ? x > rows[i + 1][0] : x < rows[i + 1][0])) i++;
    const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(n - 1, i + 2)];
    const t = Math.max(0, Math.min(1, (x - b[0]) / (c[0] - b[0]))), t2 = t * t, t3 = t2 * t;
    return b.map((_, k) => {
      if (k === 0) return x;
      const h = c[0] - b[0], m0 = i === 0 ? c[k] - b[k] : ((c[k] - a[k]) / (c[0] - a[0])) * h, m1 = i === n - 2 ? c[k] - b[k] : ((d[k] - b[k]) / (d[0] - b[0])) * h;
      return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * m1;
    });
  };
}

/**
 * A lofted body: rows of [x, top, bottom, halfWidth], nose to tail. `sq` > 1 makes the section fuller. v is 0 along the back and ±1 along the belly.
 */
export function loft(m: Mesh, rows: number[][], rings: number, segs: number, o: { part?: number; sq?: number; at?: P3; side?: number; span?: (u: number) => number } = {}) {
  const pf = profile(rows), x0 = rows[0][0], x1 = rows[rows.length - 1][0], part = o.part ?? PART.body, sq = o.sq ?? 1, at = o.at ?? [0, 0, 0];
  const pow = (v: number) => Math.sign(v) * Math.abs(v) ** (1 / sq);
  surface(m, rings, segs, (a, b) => {
    // rings gather at the nose, where the shape turns fastest
    const u = a * a * 0.35 + a * 0.65, x = x0 + (x1 - x0) * u, [, top, bot, w] = pf(x), th = (b * 2 - 1) * Math.PI;
    const c = pow(Math.cos(th)), s = pow(Math.sin(th));
    return [x + at[0], s * Math.max(0, w) + at[1], (c > 0 ? c * top : c * -bot) + at[2]];
  }, (a, b) => [a * a * 0.35 + a * 0.65, b * 2 - 1], (a) => [part, o.side ?? 0, o.span ? o.span(a) : 0, a], (a) => { const x = x0 + (x1 - x0) * (a * a * 0.35 + a * 0.65), [, top, bot] = pf(x); return [x + at[0], at[1], (top + bot) / 2 + at[2]]; });
}

/** A thin sheet (fin, wing, fluke): root line to tip line, `f(span, chord)`. */
export function sheet(m: Mesh, ns: number, nc: number, f: (s: number, c: number) => P3, part: number, side = 0) {
  surface(m, ns, nc, f, (s, c) => [s, c], (s, c) => [part, side, s, c]);
}

export function ball(m: Mesh, c: P3, r: P3, seg: number, part: number, side = 0) {
  surface(m, seg, seg, (a, b) => {
    const ph = a * Math.PI, th = b * 2 * Math.PI;
    return [c[0] + r[0] * Math.cos(ph), c[1] + r[1] * Math.sin(ph) * Math.cos(th), c[2] + r[2] * Math.sin(ph) * Math.sin(th)];
  }, (a, b) => [a, b], () => [part, side, 0, 0], () => c);
}

/** A tube along a poly-line with a radius per point (legs, antennae, tentacles). */
export function tube(m: Mesh, pts: P3[], rad: number[], segs: number, part: number, side: number, along: number) {
  const n = pts.length - 1;
  surface(m, n, segs, (a, b) => {
    const f = Math.min(n - 1e-6, Math.max(0, a * n)), i = Math.floor(f), t = f - i, p = pts[i], q = pts[i + 1], r = rad[i] + (rad[i + 1] - rad[i]) * t;
    const d = sub(q, p), l = Math.hypot(...d) || 1, dir: P3 = [d[0] / l, d[1] / l, d[2] / l];
    const ref: P3 = Math.abs(dir[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let e1 = cross(dir, ref); const l1 = Math.hypot(...e1) || 1; e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
    const e2 = cross(dir, e1), th = b * 2 * Math.PI, c = Math.cos(th) * r, s = Math.sin(th) * r;
    return [p[0] + d[0] * t + e1[0] * c + e2[0] * s, p[1] + d[1] * t + e1[1] * c + e2[1] * s, p[2] + d[2] * t + e1[2] * c + e2[2] * s];
  }, (a, b) => [a, b], (a) => [part, side, a, along], (a) => { const f = Math.min(n - 1e-6, a * n), i = Math.floor(f), t = f - i, p = pts[i], q = pts[i + 1]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; });
}
