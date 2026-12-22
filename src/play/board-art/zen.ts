import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, ease, fbmFn, fit, lerp, mk, now, rng, smooth } from "./kit";

/**
 * 가산수 정원 (board.zen_garden), BOARD-FEEDBACK-1: raked white sand with three weathered stones and moss.
 *  Lv.1  one baked bitmap (`--art-zen`, 960×600 centred on the tray): the rake lines are a flow field — they run straight
 *        and slightly wandering far from the stones and close into rings around them, meeting in natural seams — over
 *        grainy sand, with irregular stones lit from the top-left, moss and a soft contact shadow.
 *  Lv.2  the garden is alive but quiet: dappled light from leaves above drifts over the sand and a few petals fall
 *        (they fade in while falling, rest, and fade away slowly — nothing pops in or out).
 *  Lv.3  + a hit presses a few soft rings into the sand and nudges the petals near it.
 */
export const ZEN_W = 1440, ZEN_H = 600;
/**
 * BOARD-ART-REBUILD-3 §3: the same garden as the WebGL2 board (src/play/nextgfx/scenes/zen.ts, D-1410), baked for the Canvas2D fallback:
 * the same five stones, rings that follow the stones' outline and close into a smooth hull, straight tines beyond it that die out softly before the
 * last ring, moss at the stone feet, fallen leaves. The baked picture is 960×600 *virtual* px with the tray window (640×400) in its middle, so it is
 * the shader's narrow-tray composition (floor px = 1.5 × virtual px). Only the moving parts are simplified (Lv.2/3 below).
 */
const FLOOR_K = 1.5;
const FA = 1.6; // aspect of the tray window the composition is laid out for
const FS = clamp(FA / 2.4, 0.62, 1);
const FT = 1 - smooth(1.5, 2.2, FA);
const FW = FA * 600;
const FXL = Math.max(0.165 * FW, 230 * FS), FXR = FW - Math.max(0.15 * FW, 230 * FS);
/** The five stones in floor px (y up, as in the shader): centre, half axes, tilt, height (tray = 1). */
export const STONES = [
  { x: FXL, y: 332 + 170 * FT, rx: 120 * FS, ry: 84 * FS, rot: -0.34, h: 0.15 },
  { x: FXL + 152 * FS, y: 236 + 170 * FT, rx: 66 * FS, ry: 48 * FS, rot: 0.52, h: 0.1 },
  { x: FXL - 112 * FS, y: 452 + 80 * FT, rx: 40 * FS, ry: 30 * FS, rot: 0.2, h: 0.062 },
  { x: FXR, y: 290 - 170 * FT, rx: 94 * FS, ry: 66 * FS, rot: 0.26, h: 0.125 },
  { x: FXR + 104 * FS, y: 392 - 190 * FT, rx: 36 * FS, ry: 27 * FS, rot: -0.42, h: 0.058 },
];
const LAMBDA = 15, ZONE = 124;
const nz = fbmFn(21), nw = fbmFn(33), nl = fbmFn(5), nb = fbmFn(8), nm = fbmFn(14);
const vn = (x: number, y: number) => nz(x, y, 1);
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
function local(i: number, x: number, y: number): [number, number] {
  const s = STONES[i], dx = x - s.x, dy = y - s.y, c = Math.cos(-s.rot), sn = Math.sin(-s.rot);
  return [(dx * c - dy * sn) / s.rx, (dx * sn + dy * c) / s.ry];
}
const irregular = (lx: number, ly: number, i: number) => { const sd = i * 7.3 + 1.7; return 1 + (vn(lx * 1.7 + sd, ly * 1.7 + sd) - 0.5) * 0.46 + (vn(lx * 4.6 + sd * 1.9, ly * 4.6 + sd * 1.9) - 0.5) * 0.13; };
/** Distance (floor px) from the smooth outline of the stones: the rings follow it and relax to ovals a few rings out. */
function stoneDist(x: number, y: number) {
  let best = 1e5;
  for (let i = 0; i < 5; i++) {
    const s = STONES[i], dx = x - s.x, dy = y - s.y, c = Math.cos(-s.rot), sn = Math.sin(-s.rot);
    const ux = (dx * c - dy * sn) / (s.rx * 0.84), uy = (dx * sn + dy * c) / (s.ry * 0.84);
    const k = Math.max(Math.hypot(ux, uy), 1e-3);
    const dE = ((k - 1) * k) / Math.max(Math.hypot(ux / (s.rx * 0.84), uy / (s.ry * 0.84)), 1e-4);
    const w = vn((ux / k) * 1.6 + i * 7.3 + 1.7, (uy / k) * 1.6 + i * 7.3 + 1.7) - 0.5;
    best = smin(best, dE - w * 0.34 * Math.min(s.rx, s.ry) * Math.exp(-Math.max(dE, 0) / 38), 60);
  }
  return best;
}
const zoneR = (x: number, y: number) => ZONE + (nw(x * 0.0065 + 9, y * 0.0065 + 9, 3) - 0.5) * 16;
function stoneTop(x: number, y: number) {
  let best = 0, id = 0;
  for (let i = 0; i < 5; i++) {
    const [lx, ly] = local(i, x, y), rr = Math.hypot(lx, ly) * irregular(lx, ly, i);
    if (rr < 1) {
      const hh = STONES[i].h * Math.pow(Math.max(0, 1 - Math.pow(rr, 2.3)), 0.46) * (1 + (vn(lx * 3.1 + i * 7.3, ly * 3.1 + i * 7.3) - 0.5) * 0.16);
      if (hh > best) { best = hh; id = i; }
    }
  }
  return [best, id] as const;
}
const LDX = -0.615, LDY = 0.492, LDZ = 0.615; // the sun: up-left, low
const LEAVES: readonly (readonly [number, number, number, number, number])[] = [ // floor x (of FW), floor y (up), tilt, length, tint
  [0.335 * FW, 128, 0.6, 15, 0], [0.372 * FW, 504, 2.1, 13, 1], [0.585 * FW, 152, 4.0, 16, 2], [0.66 * FW, 520, 1.1, 14, 3],
  [0.705 * FW, 232, 3.1, 12, 0], [0.09 * FW + 20, 522, 5.2, 15, 1], [0.915 * FW, 470, 0.3, 13, 2], [0.5 * FW + 60, 62, 2.6, 12, 3],
];
const LEAF_TINT = ["#c77a24", "#9d3319", "#85592b", "#a99533"];
function leaf(g: CanvasRenderingContext2D, x: number, y: number, rot: number, len: number, color: string, alpha = 1, flut = 1, shadow = 0) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, flut);
  g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(-len * 0.1, -len * 0.74, len, 0); g.quadraticCurveTo(-len * 0.1, len * 0.74, -len, 0); g.closePath();
  if (shadow) { g.globalAlpha = alpha * shadow; g.fillStyle = "#2c2210"; g.fill(); g.restore(); return; }
  g.globalAlpha = alpha; g.fillStyle = color; g.fill();
  g.strokeStyle = "rgba(40,20,5,0.35)"; g.lineWidth = Math.max(0.6, len * 0.05);
  g.beginPath(); g.moveTo(-len * 1.2, 0); g.lineTo(len * 0.8, 0); g.stroke();
  g.restore();
}

/**
 * The two per-pixel passes below take 1.5 s on a desktop and several times that on a phone: one long task froze taps, the shop's tab
 * changes and the page's own frames for that long (a click waited for it; the CI shop tests hit their time limit on it). They now hand
 * the thread back every ~12 ms of work, so the picture is the same and only arrives in slices between frames and input.
 */
export async function zenFloor(W = ZEN_W, H = ZEN_H, scale = 1): Promise<HTMLCanvasElement> {
  let slice = performance.now();
  const breathe = async () => {
    if (performance.now() - slice < 12) return;
    await new Promise<void>((done) => setTimeout(done, 0));
    slice = performance.now();
  };
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  const cw = W * scale, ch = H * scale, img = g.createImageData(cw, ch), d = img.data;
  const n = cw * ch, hs = new Float32Array(n), sdA = new Float32Array(n), tp = new Float32Array(n), tid = new Uint8Array(n), tap = new Float32Array(n);
  // virtual px -> floor px (y up): the 640×400 tray window in the middle of the 960×600 picture is the shader's 960×600 floor
  const fx = (px: number) => (px / scale - (W - 640) / 2) * FLOOR_K, fy = (py: number) => (400 - (py / scale - (H - 400) / 2)) * FLOOR_K;
  const pxF = FLOOR_K / scale;
  for (let py = 0, o = 0; py < ch; py++) {
    const y = fy(py);
    for (let px = 0; px < cw; px++, o++) {
      const x = fx(px);
      const sd = stoneDist(x, y);
      const zone = zoneR(x, y);
      const line = (y + (nl(x * 0.0042, y * 0.0042, 3) - 0.5) * 24 + Math.sin(x * 0.0031 + 1.3) * 9) / LAMBDA;
      const ring = (Math.max(sd, 0) + (nb(x * 0.006 + 3, y * 0.006 + 3, 3) - 0.5) * 2.4) / LAMBDA + 0.55;
      const ph = line + (ring - line) * (1 - smooth(zone - 1.5, zone + 1.5, sd));
      const c0 = 0.5 + 0.5 * Math.cos(ph * TAU), taper = smooth(1, 11, Math.abs(sd - zone));
      // the tine's width in px decides whether it still reads: finer than ~3 px it fades to flat sand
      const rake = -Math.pow(c0, 3.4) * 0.003 * smooth(-2, 8, sd) * taper;
      const bank = Math.exp(-Math.pow((sd - zone) / 4.2, 2)) * 0.001 * smooth(-2, 8, sd);
      const collar = Math.exp(-Math.pow(Math.max(sd, 0) / 9, 2)) * 0.0012;
      hs[o] = rake + bank + collar; sdA[o] = sd; tp[o] = taper;
      const [th, id] = stoneTop(x, y); tap[o] = th; tid[o] = id;
    }
    await breathe();
  }
  const sunR = 1, sunG = 0.94, sunB = 0.84, skyR = 0.37, skyG = 0.41, skyB = 0.5;
  const tanE = LDZ / Math.hypot(LDX, LDY), ldx = LDX / Math.hypot(LDX, LDY), ldy = LDY / Math.hypot(LDX, LDY);
  const at = (arr: Float32Array, x: number, y: number) => arr[clamp(y | 0, 0, ch - 1) * cw + clamp(x | 0, 0, cw - 1)];
  let o = 0;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++, o++) {
    if (px === 0 && py > 0) await breathe();
    const x = fx(px), y = fy(py), sd = sdA[o];
    const l = o - 1 < 0 ? o : o - 1, r = o + 1 >= n ? o : o + 1, u = o - cw < 0 ? o : o - cw, dn = o + cw >= n ? o : o + cw;
    const gx = (hs[r] - hs[l]) / ((2 * pxF) / 600), gy = (hs[u] - hs[dn]) / ((2 * pxF) / 600);
    const nxn = -gx * 0.95, nyn = -gy * 0.95, nl2 = Math.hypot(nxn, nyn, 1);
    const diff = Math.max(0, (nxn * LDX + nyn * LDY + LDZ) / nl2) / LDZ;
    const gr = hash(px, py) - 0.5, gr2 = hash(px * 2 + 5, py * 2 + 9) - 0.5;
    const blotch = nm(x * 0.0065, y * 0.0065, 5) - 0.5;
    const sg = 1 + blotch * 0.1 + gr * 0.08 + gr2 * 0.05;
    let sh = 0;
    if (sd < 175) {
      for (let k = 1; k <= 7; k++) {
        const t = k * k * 2.6 + 4, sx = px + (ldx * t) / pxF, sy = py - (ldy * t) / pxF;
        sh = Math.max(sh, smooth(-6, 10, at(tap, sx, sy) * 600 - t * tanE));
      }
      sh *= smooth(-2, 4, sd);
    }
    const ao = 0.62 + 0.38 * smooth(-2, 34, sd);
    const lit = diff * (1 - sh * 0.86);
    let R = 0.8 * sg * (skyR * ao * (0.85 - 0.25 * sh) + 1.02 * sunR * lit * 0.95), G = 0.78 * sg * (skyG * ao * (0.85 - 0.25 * sh) + 1.02 * sunG * lit * 0.95), B = 0.71 * sg * (skyB * ao * (0.85 - 0.25 * sh) + 1.02 * sunB * lit * 0.95);
    // grooves hold a little shade; moss creeping on the sand at the stone feet
    const ms = smooth(0.52, 0.7, nm(x * 0.03 + 4, y * 0.03 + 4, 5) * 0.8 + Math.exp(-Math.max(sd, 0) / 20) * 0.5) * smooth(34, 5, sd) * smooth(-1, 3, sd);
    if (ms > 0.001) { const mk2 = (0.55 + 0.6 * lit) * (0.85 + 0.3 * hash(px + 3, py)); R += (0.34 * mk2 - R) * ms * 0.8; G += (0.4 * mk2 - G) * ms * 0.8; B += (0.2 * mk2 - B) * ms * 0.8; }
    // stones: strata, grit, moss on the shoulders, a rounded outline
    const th = tap[o];
    if (th > 0) {
      const id = tid[o], tx = fx(px + 1), ty = fy(py);
      const hxs = stoneTop(tx, ty)[0], hys = stoneTop(x, fy(py + 1))[0];
      const gxs = (hxs - th) / (pxF / 600), gys = (hys - th) / (pxF / 600);
      const [lx, ly] = local(id, x, y);
      const rough = nm(x * 0.06 + id * 5, y * 0.06 + id * 5, 5) - 0.5, rough2 = nm(x * 0.06 + id * 5 + 20, y * 0.06 + id * 5 + 20, 5) - 0.5;
      const sx = -gxs * 1.35 - rough * 0.35, sy = gys * 1.35 - rough2 * 0.35, sl = Math.hypot(sx, sy, 1);
      const dS = clamp((sx * LDX + sy * LDY + LDZ) / sl / LDZ, 0, 1.5), up = 1 / sl;
      const edge = smooth(0.4, 1, Math.hypot(lx, ly));
      const strata = 0.5 + 0.5 * Math.sin((ly * 6.5 + rough * 3.2 + id * 2) * 2.2), speck = hash(px + id * 13, py);
      const mixk = (id * 0.37 + 0.15) % 1;
      const br = (0.36 + (0.58 - 0.36) * mixk) * (0.8 + 0.34 * strata + rough * 0.5) * (0.88 + 0.22 * speck);
      let rr = br, rg = (0.37 + (0.54 - 0.37) * mixk) * (0.8 + 0.34 * strata + rough * 0.5) * (0.88 + 0.22 * speck), rb = (0.38 + (0.47 - 0.38) * mixk) * (0.8 + 0.34 * strata + rough * 0.5) * (0.88 + 0.22 * speck);
      const mk3 = smooth(0.46, 0.66, nm(x * 0.028 + id * 3.1, y * 0.028 + id * 3.1, 5) * 0.7 + up * 0.35 - edge * 0.12) * smooth(0.78, 0.98, up) * 0.85;
      const mm = (0.7 + 0.5 * speck) * (0.55 + 0.5 * dS);
      rr += (0.25 * mm - rr) * mk3; rg += (0.31 * mm - rg) * mk3; rb += (0.13 * mm - rb) * mk3;
      const lr = skyR * (0.55 + 0.45 * up) + 1.02 * sunR * dS * 0.9, lg = skyG * (0.55 + 0.45 * up) + 1.02 * sunG * dS * 0.9, lb = skyB * (0.55 + 0.45 * up) + 1.02 * sunB * dS * 0.9;
      const k = (1 - edge * 0.22), m = smooth(0, 3.5, th * 600);
      R += (rr * lr * k - R) * m; G += (rg * lg * k - G) * m; B += (rb * lb * k - B) * m;
    }
    // soft vignette
    const vx = (px / cw - 0.5) * 1.05, vy = py / ch - 0.5, vg = 1 - smooth(0.45, 1, Math.hypot(vx, vy)) * 0.3;
    const j = o * 4;
    d[j] = clamp(R * vg * 255, 0, 255); d[j + 1] = clamp(G * vg * 255, 0, 255); d[j + 2] = clamp(B * vg * 255, 0, 255); d[j + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // fallen leaves on the sand (never on a stone)
  g.save(); g.scale(scale, scale);
  for (const [lx, lyU, ang, len, tint] of LEAVES) {
    if (stoneDist(lx, lyU) < 14) continue;
    const vx = (W - 640) / 2 + lx / FLOOR_K, cy = (H - 400) / 2 + 400 - lyU / FLOOR_K, L = len / FLOOR_K;
    leaf(g, vx + 1.6, cy + 2.2, -ang, L, "", 1, 1, 0.3);
    leaf(g, vx, cy, -ang, L, LEAF_TINT[tint]);
  }
  g.restore();
  return c;
}
const hash = (x: number, y: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

type Petal = { c: number; x: number; y: number; ph: number; t0: number; rest: number; rot: number; s: number; vx: number; vy: number; landed: boolean; ty: number };
type Press = { x: number; y: number; t0: number; s: number };

let dapple: HTMLCanvasElement | null = null;
/** Tileable dappled light (soft bright patches), scrolled very slowly over the sand. */
function dappleSpr() {
  if (dapple) return dapple;
  const S = 256, c = mk(S, S), g = c.getContext("2d")!, r = rng(31);
  for (let i = 0; i < 16; i++) {
    const x = r() * S, y = r() * S, rad = 22 + r() * 34;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) blob(g, x + ox, y + oy, rad, "rgba(255,246,214,1)", 0.5 + r() * 0.4);
  }
  return (dapple = c);
}

export class ZenScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = true;
  envMs = 50;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(12);
  private petals: Petal[] = [];
  private press: Press[] = [];
  private spawn = 2;
  constructor(private budget: number) {}
  layout(w: number, h: number) { this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k; }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3 || (kind === "impact" && s < 0.35)) return;
    x /= this.k; y /= this.k;
    this.press.push({ x, y, t0: now(), s: clamp(s, 0.35, 1.3) });
    if (this.press.length > 6) this.press.shift();
    for (const p of this.petals) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) + 1; if (d < 110 + 60 * s) { const f = (1 - d / (110 + 60 * s)) * 70 * s; p.vx += (dx / d) * f; p.vy += (dy / d) * f * 0.6; } }
  }
  big() {
    if (this.level < 3) return;
    for (let i = 0; i < 3; i++) this.press.push({ x: this.VW * (0.25 + 0.25 * i), y: this.VH * (0.4 + 0.2 * this.r()), t0: now() + i * 0.2, s: 1 });
  }
  busy() { return this.press.length > 0; }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    if (!this.moving()) return;
    const t = now(), slow = Math.min(dt, 0.05), VW = this.VW, VH = this.VH, ox = (VW - ZEN_W) / 2, oy = (VH - ZEN_H) / 2;
    g.save();
    g.scale(this.k, this.k);
    // dappled light drifting: two layers moving at slightly different slow speeds, so it never repeats visibly
    const sp = dappleSpr();
    g.globalCompositeOperation = "lighter";
    for (const [vx, vy, al, sc] of [[3.2, 1.4, 0.1, 1.5], [-2, 2.2, 0.07, 2.1]] as const) {
      g.globalAlpha = al * (0.8 + 0.2 * Math.sin(t * 0.17 + vx));
      const S = 256 * sc, x0 = ((t * vx) % S + S) % S - S, y0 = ((t * vy) % S + S) % S - S;
      for (let x = x0; x < VW; x += S) for (let y = y0; y < VH; y += S) g.drawImage(sp, x, y, S, S);
    }
    g.globalCompositeOperation = "source-over";
    // petals: fade in while falling, drift on a lazy sway, rest, fade out over many seconds
    this.spawn -= slow * Math.min(1, this.budget * this.quality.particles);
    if (this.spawn <= 0 && this.petals.length < 9) {
      this.spawn = 3.5 + this.r() * 4;
      const x = VW * (0.45 + this.r() * 0.55);
      this.petals.push({ c: Math.floor(this.r() * 4), x, y: -10, ph: this.r() * 6, t0: t, rest: 0, rot: this.r() * TAU, s: 3.6 + this.r() * 1.4, vx: 0, vy: 0, landed: false, ty: VH * (0.2 + this.r() * 0.7) });
    }
    this.petals = this.petals.filter((p) => {
      const age = t - p.t0;
      if (!p.landed) {
        p.ph += slow * 1.4;
        p.x += (-9 + Math.sin(p.ph) * 14 + p.vx) * slow; p.y += (15 + p.vy + Math.abs(Math.sin(p.ph * 0.8)) * 8) * slow; p.rot += Math.sin(p.ph) * slow * 1.2;
        if (p.y >= p.ty) { p.landed = true; p.rest = t; p.vx = p.vy = 0; }
      } else { p.x += p.vx * slow; p.y += p.vy * slow; p.vx *= Math.exp(-slow * 3); p.vy *= Math.exp(-slow * 3); }
      p.vx *= Math.exp(-slow * 0.8); p.vy *= Math.exp(-slow * 0.8);
      const fadeIn = smooth(0, 1.2, age), fadeOut = p.landed ? 1 - smooth(14, 24, t - p.rest) : 1;
      if (fadeOut <= 0.01 || p.x < -20) return false;
      const a = 0.85 * fadeIn * fadeOut;
      // an autumn leaf: tumbles while it falls (the width follows the flutter), lies flat once down, a soft shadow under it
      const flut = p.landed ? 1 : 0.25 + 0.75 * Math.abs(Math.cos(p.ph * 1.7)), len = p.s * 2.5;
      leaf(g, p.x + 1.4, p.y + 2, p.rot, len, "", a, flut, 0.3);
      leaf(g, p.x, p.y, p.rot, len, LEAF_TINT[p.c], a, flut);
      return true;
    });
    // Lv.3: a hit presses soft rings into the sand (a light flank and a shaded flank, like a groove), widening slowly
    this.press = this.press.filter((p) => t - p.t0 < 2.6);
    for (const p of this.press) {
      const a = t - p.t0;
      if (a < 0) continue;
      const k = a / 2.6, grow = ease(Math.min(1, a / 1.2)), fade = (1 - k) * Math.min(1, a / 0.15);
      // the bowl the die dug: a shaded hollow with a raised, sunlit rim on the far side, then the rake settles back (it fades as the sand slumps)
      const br = (30 + 20 * p.s) * (0.55 + 0.45 * grow), bg = g.createRadialGradient(p.x, p.y, br * 0.1, p.x, p.y, br);
      bg.addColorStop(0, "rgba(70,52,24,0.34)"); bg.addColorStop(0.7, "rgba(70,52,24,0.12)"); bg.addColorStop(1, "rgba(70,52,24,0)");
      g.globalAlpha = fade; g.fillStyle = bg; g.beginPath(); g.ellipse(p.x, p.y, br, br * 0.8, 0, 0, TAU); g.fill();
      for (let i = 0; i < 4; i++) {
        const R = (14 + i * 11) * (0.7 + p.s * 0.5) * (0.3 + 0.7 * grow);
        g.lineWidth = 2.2; g.strokeStyle = "rgba(60,42,16,1)"; g.globalAlpha = 0.3 * fade * (1 - i * 0.2);
        g.beginPath(); g.ellipse(p.x + 0.8, p.y + 1, R, R * 0.75, 0, 0, TAU); g.stroke();
        g.lineWidth = 1.6; g.strokeStyle = "rgba(255,248,222,1)"; g.globalAlpha = 0.34 * fade * (1 - i * 0.2);
        g.beginPath(); g.ellipse(p.x - 0.8, p.y - 1, R, R * 0.75, 0, 0, TAU); g.stroke();
      }
    }
    g.restore();
    g.globalAlpha = 1;
    void ox; void oy;
  }
}
