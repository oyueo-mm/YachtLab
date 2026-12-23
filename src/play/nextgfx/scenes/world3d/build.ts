/**
 * NATURE-WORLD-1: plants as real geometry, made in code when the board opens (nothing is downloaded). One unit is about 10 cm.
 * A plant stands on the origin, z up. What sits on top of a stem (a flower head) is modelled round its own centre with +z as its axis; the vertex shader
 * carries it to the end of the bent stem, turns it to the light and opens or closes its petals.
 */
export type V3 = [number, number, number];
export type Rgb = [number, number, number];
export type Rand = () => number;
/** What a vertex belongs to: the plant itself, a petal that opens, or the rest of a head. */
export const PART = { plant: 0, petal: 0.5, head: 1 } as const;
export type Paint = (u: number, v: number, seed: number) => Rgb;
/** Bytes per vertex: position 3×f32 · normal + part 4×i8 · colour (square root) + light let through 4×u8 · u, v, height along the plant, gloss 4×u8. */
export const VERTEX_BYTES = 24;

export function rand(seed: number): Rand {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Colour along the length: stops of (position, colour). */
export const along = (...stops: [number, Rgb][]): Paint => (u) => {
  for (let i = 1; i < stops.length; i++) if (u <= stops[i][0]) return mixRgb(stops[i - 1][1], stops[i][1], (u - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return stops[stops.length - 1][1];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export type Skin = { paint: Paint; /** light through the leaf */ thin?: number; gloss?: number; part?: number };

export class PlantMesh {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; aux: number[] = []; idx: number[] = [];
  /** `tall` is the plant's height: how far up a vertex sits decides how much wind and dice move it. */
  constructor(readonly tall: number, readonly r: Rand) {}
  get tris() { return this.idx.length / 3; }

  /** A surface given as rows of points; normals come from its neighbours. */
  grid(P: V3[][], s: Skin, uv?: (i: number, j: number) => [number, number], tone = 0.85 + 0.3 * this.r(), tip = false) {
    const na = P.length, nb = P[0].length, base = this.pos.length / 3, seed = this.r();
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
      const a = P[Math.max(0, i - 1)][j], b = P[Math.min(na - 1, i + 1)][j], c = P[i][Math.max(0, j - 1)], d = P[i][Math.min(nb - 1, j + 1)];
      const n = norm(cross(add(b, a, -1), add(d, c, -1))), p = P[i][j], [u, v] = uv ? uv(i, j) : [i / (na - 1), j / (nb - 1)];
      this.vert(p, n, s, u, v, seed, tone);
    }
    for (let i = 0; i < na - 1; i++) for (let j = 0; j < nb - 1; j++) { const q = base + i * nb + j; this.idx.push(q, q + nb, q + 1); if (!tip || i < na - 2) this.idx.push(q + 1, q + nb, q + nb + 1); }
  }
  vert(p: V3, n: V3, s: Skin, u: number, v: number, seed: number, tone = 1) {
    const c = s.paint(u, v, seed), part = s.part ?? PART.plant, b = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
    this.pos.push(...p);
    this.nrm.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), Math.round(part * 127));
    this.col.push(b(Math.sqrt(c[0] * tone)), b(Math.sqrt(c[1] * tone)), b(Math.sqrt(c[2] * tone)), b(s.thin ?? 0));
    this.aux.push(b(u), b(v), b(part ? 1 : Math.min(1, Math.max(0, p[2] / this.tall))), b(s.gloss ?? 0.3));
  }
  /** A blade of grass or a strap leaf: leans, curls, tapers and folds along its midrib. */
  blade(at: V3, len: number, wide: number, az: number, lean: number, curl: number, s: Skin, segs = 4, fold = 0.35, cols = 2) {
    const ca = Math.cos(az), sa = Math.sin(az), P: V3[][] = [];
    let x = 0, z = 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, a = lean + curl * Math.pow(t, 1.3), w = wide * ((0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.12))) * (1 - Math.pow(t, 3.2)) + 0.04), row: V3[] = [];
      for (let j = 0; j < cols; j++) { const q = (j / (cols - 1)) * 2 - 1, y = q * w, zz = z + Math.abs(q) * fold * w * (cols > 2 ? 1 : 0); row.push([at[0] + x * ca - y * sa, at[1] + x * sa + y * ca, at[2] + zz]); }
      P.push(row);
      const am = lean + curl * Math.pow((i + 0.5) / segs, 1.3);
      x += (Math.sin(am) * len) / segs; z += (Math.cos(am) * len) / segs;
    }
    this.grid(P, s, undefined, undefined, cols === 2);
  }
  tube(pts: V3[], rad: (t: number) => number, s: Skin, sides = 5, u0 = 0, u1 = 1) {
    const n = pts.length, P: V3[][] = [];
    for (let i = 0; i < n; i++) {
      const T = norm(add(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)], -1)), e = norm(cross(T, [0.02, 1, 0.01])), f = cross(T, e), R = rad(i / (n - 1)), row: V3[] = [];
      for (let j = 0; j <= sides; j++) { const a = (-j / sides) * Math.PI * 2, c = Math.cos(a) * R, d = Math.sin(a) * R; row.push([pts[i][0] + e[0] * c + f[0] * d, pts[i][1] + e[1] * c + f[1] * d, pts[i][2] + e[2] * c + f[2] * d]); }
      P.push(row);
    }
    this.grid(P, s, (i, j) => [u0 + ((u1 - u0) * i) / (n - 1), j / sides]);
  }
  ball(at: V3, R: number, s: Skin, n = 3, sq: V3 = [1, 1, 1], u?: number) {
    const P: V3[][] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI, row: V3[] = []; for (let j = 0; j <= n + 2; j++) { const b = (j / (n + 2)) * Math.PI * 2; row.push([at[0] + Math.sin(a) * Math.cos(b) * R * sq[0], at[1] + Math.sin(a) * Math.sin(b) * R * sq[1], at[2] + Math.cos(a) * R * sq[2]]); } P.push(row); }
    this.grid(P, s, (i, j) => [u ?? i / n, j / (n + 2)]);
  }
  /** A small pointed grain (three faces): stamens, florets and other dots that are only a few pixels on the board. */
  stud(at: V3, R: number, tall: number, s: Skin, turn = this.r() * 6) {
    const base = this.pos.length / 3, tone = 0.85 + 0.3 * this.r(), seed = this.r();
    this.vert([at[0], at[1], at[2] + tall], [0, 0, 1], s, 0, 0, seed, tone * 1.1);
    for (let k = 0; k < 3; k++) { const a = turn + k * 2.0944, c = Math.cos(a), d = Math.sin(a); this.vert([at[0] + c * R, at[1] + d * R, at[2]], norm([c, d, 0.5]), s, 1, 0, seed, tone * 0.8); this.idx.push(base, base + 1 + k, base + 1 + ((k + 1) % 3)); }
  }
  /** Something turned on a lathe: `prof` gives (radius, height) from one end to the other, round `axis` at `at`. */
  lathe(at: V3, axis: V3, prof: [number, number][], s: Skin, sides = 20, wave: (a: number, i: number) => number = () => 1) {
    const T = norm(axis), e = norm(cross(T, [0.02, 1, 0.01])), f = cross(T, e), P: V3[][] = prof.map(([R, z], i) => Array.from({ length: sides + 1 }, (_, j) => { const a = ((j % sides) / sides) * Math.PI * 2, k = R * wave(a, i), c = Math.cos(a) * k, d = Math.sin(a) * k; return [at[0] + e[0] * c + f[0] * d + T[0] * z, at[1] + e[1] * c + f[1] * d + T[1] * z, at[2] + e[2] * c + f[2] * d + T[2] * z] as V3; }));
    this.grid(P, s, (i, j) => [i / (prof.length - 1), j / sides], 1);
  }
  /** A flat facet with hard edges: three or four corners. */
  facet(q: V3[], s: Skin, tone = 0.9 + 0.2 * this.r()) { this.grid([[q[0], q[1]], [q[3] ?? q[2], q[2]]], s, undefined, tone); }
  /** A lump of stone or coral: a closed ball pushed in and out by `bump` (called with the unit direction). */
  lump(R: V3, bump: (d: V3) => number, s: Skin, n = 12, at: V3 = [0, 0, 0]) {
    const P: V3[][] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI, row: V3[] = []; for (let j = 0; j <= n * 2; j++) { const b = ((j % (n * 2)) / (n * 2)) * Math.PI * 2, d: V3 = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)], k = bump(d); row.push([at[0] + d[0] * R[0] * k, at[1] + d[1] * R[1] * k, at[2] + d[2] * R[2] * k]); } P.push(row); }
    this.grid(P, s, undefined, 1);
  }
  /** One petal round the z axis at azimuth `az`: rises, droops over its length, cups across, and ruffles at the edge. */
  petal(o: { at?: V3; up?: V3; az: number; len: number; wide: number; shape: (u: number) => number; rise: number; droop: number; cup: number; ruffle?: number; root?: number; notch?: number; nu?: number; nv?: number }, s: Skin) {
    const nu = o.nu ?? 5, nv = o.nv ?? 4, r = this.r, f = r() * 6, rise = o.rise + (r() - 0.5) * 0.16, L = o.len, root = o.root ?? 0.06, ruf = o.ruffle ?? 0, P: V3[][] = [], ca = Math.cos(o.az), sa = Math.sin(o.az);
    const up = o.up, X = up ? norm(cross([0.01, 1, 0.02], up)) : null, Y = up && X ? cross(up, X) : null;
    let x = root * L, z = 0;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, w = o.wide * o.shape(u), row: V3[] = [];
      for (let j = 0; j <= nv; j++) {
        const v = (j / nv) * 2 - 1;
        const px = x - (o.notch ?? 0) * L * Math.max(0, 1 - Math.abs(v) * 2.2) * Math.pow(u, 6) - 0.1 * L * v * v * u * u, py = w * v;
        const pz = z + o.cup * w * v * v + ruf * L * u * u * Math.sin(v * 5.5 + f) * 0.5;
        const q: V3 = [px * ca - py * sa, px * sa + py * ca, pz], a = o.at ?? [0, 0, 0];
        row.push(up && X && Y ? [a[0] + X[0] * q[0] + Y[0] * q[1] + up[0] * q[2], a[1] + X[1] * q[0] + Y[1] * q[1] + up[1] * q[2], a[2] + X[2] * q[0] + Y[2] * q[1] + up[2] * q[2]] : [a[0] + q[0], a[1] + q[1], a[2] + q[2]]);
      }
      P.push(row);
      const a = rise - o.droop * Math.pow((i + 0.5) / nu, 1.4);
      x += (Math.cos(a) * L) / nu; z += (Math.sin(a) * L) / nu;
    }
    this.grid(P, s);
  }
  /** Interleaved bytes for one vertex buffer. */
  pack(): { data: ArrayBuffer; idx: Uint16Array } {
    const n = this.pos.length / 3, data = new ArrayBuffer(n * VERTEX_BYTES), f = new Float32Array(data), i8 = new Int8Array(data), u8 = new Uint8Array(data);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) f[i * 6 + k] = this.pos[i * 3 + k];
      for (let k = 0; k < 4; k++) { i8[i * 24 + 12 + k] = this.nrm[i * 4 + k]; u8[i * 24 + 16 + k] = this.col[i * 4 + k]; u8[i * 24 + 20 + k] = this.aux[i * 4 + k]; }
    }
    return { data, idx: new Uint16Array(this.idx) };
  }
}
