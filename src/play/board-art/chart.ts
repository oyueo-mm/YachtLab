import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, ease, fbmFn, fit, mk, now, rng, smooth } from "./kit";

/**
 * 고지도 해도 (board.sea_chart), Canvas2D fallback of the redesigned chart (BOARD-ART-REBUILD-3): the same composition and engraving identity as the
 * WebGL2 scene (`nextgfx/scenes/chart.ts`) — parchment with stains and folds, the same land layout with hatched water lines and soundings, engraved hills, domes and
 * woods, coloured rhumb lines, a 32-point compass rose in a chequered ring, a cartouche with a scale bar, a graduated border, the sea serpent, a galleon and the route —
 * baked once into one bitmap (`--art-chart`, 960×600 centred on the tray). Effects are simplified; the artwork is not.
 *  Lv.1  the baked still.
 *  Lv.2  wave marks ink in and out, the needle trembles, a galleon sails the route and the route is inked behind it, fading at both ends.
 *  Lv.3  + a hit rings the water in ink contours; the ship heels and bears away from it.
 */
export const CHART_W = 960, CHART_H = 600;
export const ROSE = { x: 826, y: 384, r: 114 };
const INK = "49,28,15";
const RED = "143,38,26";
/** The route as fractions of the sheet (x right, y up), the same eight waypoints as the WebGL2 chart. */
const WPS: [number, number][] = [[.16, .42], [.27, .30], [.38, .40], [.50, .30], [.61, .38], [.70, .56], [.80, .60], [.93, .55]];
const COURSE: [number, number][] = WPS.map(([x, y]) => [x * CHART_W, (1 - y) * CHART_H]);
export function courseAt(u: number): [number, number, number] {
  const n = COURSE.length - 1, f = clamp(u, 0, 0.9999) * n, i = Math.floor(f), t = f - i;
  const P = (k: number) => COURSE[clamp(k, 0, n)];
  const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const dr = (a: number, b: number, c: number, d: number) => 0.5 * ((-a + c) + (4 * a - 10 * b + 8 * c - 2 * d) * t + (-3 * a + 9 * b - 9 * c + 3 * d) * t * t);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), Math.atan2(dr(p0[1], p1[1], p2[1], p3[1]), dr(p0[0], p1[0], p2[0], p3[0]))];
}

// ── the land field: the same blobs as the shader, a coarse grid with bilinear reads (the coast is soft anyway) ──────────────────────────────
const TL = 0.5, GS = 4, GW = CHART_W / GS + 2, GH = CHART_H / GS + 2;
const BLOBS: [number, number, number, number, number][] = [
  [1.05, .03, .86, .17, .40], [.95, .17, 1.02, .10, .22], [.95, -.01, .46, .07, .26], [.95, .98, 1.00, .11, .20], [.90, .60, 1.08, .07, .20], [.92, .70, .00, .09, .16],
  [.95, .53, .06, .05, .10], [.90, .43, .60, .026, .06], [.88, .56, .47, .018, .045], [.90, .86, .72, .02, .06], [.85, .34, .30, .02, .05],
];
let fieldCache: Float32Array | null = null;
function field() {
  if (fieldCache) return fieldCache;
  const n1 = fbmFn(17), n2 = fbmFn(31), n3 = fbmFn(5), grid = new Float32Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    let vx = (gx * GS) / CHART_H, vy = 1 - (gy * GS) / CHART_H;   // virtual frame: aspect 1.6, y up
    vx += (n1(vx * 2.3 + 1.3, vy * 2.3 + 4.1, 5) - 0.5) * 0.2; vy += (n1(vx * 2.3 + 7.7, vy * 2.3 + 0.6, 5) - 0.5) * 0.2;
    let F = 0;
    for (const [w, fx, fy, rx, ry] of BLOBS) { const qx = (vx / 1.6 - fx) / rx, qy = (vy - fy) / ry; F += w * Math.exp(-(qx * qx + qy * qy)); }
    F += (n2(vx * 2.6 + 3.1, vy * 2.6 + 1.7, 5) - 0.5) * 0.62 + (n3(vx * 8.5 + 7, vy * 8.5 + 2, 3) - 0.5) * 0.2;
    grid[gy * GW + gx] = F;
  }
  return (fieldCache = grid);
}
/** The land value at a point of the 960×600 sheet (> 0.5 is land). */
export function landAt(x: number, y: number) {
  const g = field(), fx = clamp(x / GS, 0, GW - 1.001), fy = clamp(y / GS, 0, GH - 1.001), ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
  const a = g[iy * GW + ix], b = g[iy * GW + ix + 1], c = g[(iy + 1) * GW + ix], d = g[(iy + 1) * GW + ix + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

const line = (g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
/** A line of pseudo-cursive script: a wandering baseline with some ascenders, like the shader's. */
function scribble(g: CanvasRenderingContext2D, x: number, y: number, len: number, h: number, seed: number) {
  const r = rng(seed);
  g.beginPath();
  for (let i = 0; i <= len; i += 1.5) { const py = y - h * (0.36 * Math.sin(i * 0.2 + seed) + 0.16 * Math.sin(i * 0.36 + seed * 1.7)); if (i) g.lineTo(x + i, py); else g.moveTo(x + i, py); }
  g.stroke();
  for (let i = 8; i < len - 4; i += 9 + r() * 7) { const up = r() < 0.5; g.beginPath(); g.moveTo(x + i, y); g.lineTo(x + i + (r() - 0.5) * 2, y + (up ? -h * 1.3 : h * 0.9)); g.stroke(); }
}
function mountain(g: CanvasRenderingContext2D, x: number, y: number, s: number, r: () => number) {
  const hw = s * (0.7 + r() * 0.15), ht = s * (1.1 + r() * 0.3);
  g.beginPath(); g.moveTo(x - hw, y); g.lineTo(x - hw * 0.1 + (r() - 0.5) * 2, y - ht); g.lineTo(x + hw, y); g.closePath();
  g.fillStyle = "rgba(238,222,178,0.5)"; g.fill(); g.strokeStyle = `rgba(${INK},0.85)`; g.lineWidth = 1; g.stroke();
  g.lineWidth = 0.7; g.strokeStyle = `rgba(${INK},0.8)`;
  for (let k = 1; k < 7; k++) { const t = k / 7, x0 = x - hw * 0.1 + hw * 1.1 * t * 0.9, y0 = y - ht * (1 - t); g.beginPath(); g.moveTo(x - hw * 0.05 + hw * 0.1 * t, y - ht + ht * t * 0.9); g.lineTo(x + hw * 0.9 * t + hw * 0.1, y - 1); g.stroke(); void x0; void y0; }
  g.strokeStyle = `rgba(${INK},0.35)`; for (let k = 1; k < 3; k++) line(g, x - hw * 0.5 + k * 1.5, y - ht * 0.45 + k * 4, x - hw * 0.05, y - ht * 0.8 + k * 4);
}
function dome(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.strokeStyle = `rgba(${INK},0.85)`; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, s, s * 0.75, 0, Math.PI, TAU); g.stroke();
  g.lineWidth = 0.7; for (let k = 1; k < 5; k++) line(g, x + s * 0.15 * k, y - s * 0.7 + k, x + s * 0.2 * k + 1, y - 1);
}
function tree(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath(); g.arc(x, y - s * 1.3, s, 0, TAU); g.fillStyle = "rgba(238,222,178,0.6)"; g.fill();
  g.strokeStyle = `rgba(${INK},0.85)`; g.lineWidth = 0.9; g.stroke(); line(g, x, y - s * 0.3, x, y + s * 0.4);
  g.lineWidth = 0.6; for (let k = 0; k < 3; k++) line(g, x + s * (0.1 + 0.25 * k), y - s * 2 + k, x + s * (0.45 + 0.1 * k), y - s * 1.1 + k);
}

function rose(g: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
  g.save(); g.translate(cx, cy);
  // thirty-two fine points under eight broad ones, dark / light halves, the half winds in red
  const point = (a: number, L: number, w: number, dark: string, light: string) => {
    for (const side of [1, -1]) {
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a + side * w) * L * 0.2, Math.sin(a + side * w) * L * 0.2); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.closePath();
      g.fillStyle = side > 0 ? dark : light; g.fill(); g.lineWidth = 0.7; g.strokeStyle = `rgba(${INK},0.9)`; g.stroke();
    }
  };
  const paper = "rgba(240,226,184,0.96)";
  g.fillStyle = "rgba(244,232,196,0.5)"; g.beginPath(); g.arc(0, 0, R * 0.93, 0, TAU); g.fill();
  for (let i = 0; i < 32; i++) if (i % 4 !== 0) point((i / 32) * TAU - Math.PI / 2, R * (i % 4 === 2 ? 0.5 : 0.36), 0.07, `rgba(${INK},0.9)`, paper);
  for (let i = 0; i < 8; i++) point((i / 8) * TAU - Math.PI / 2, R * (i % 2 === 0 ? 0.9 : 0.66), 0.17, i % 2 === 0 ? `rgba(${INK},0.95)` : `rgba(${RED},0.95)`, paper);
  g.strokeStyle = `rgba(${INK},0.9)`; g.lineWidth = 1.3; for (const k of [1, 0.93, 0.86]) { g.beginPath(); g.arc(0, 0, R * k, 0, TAU); g.stroke(); }
  g.lineWidth = 1; g.beginPath(); g.arc(0, 0, R * 0.17, 0, TAU); g.stroke();
  for (let i = 0; i < 72; i += 2) { const a0 = (i / 72) * TAU, a1 = ((i + 1) / 72) * TAU; g.beginPath(); g.arc(0, 0, R * 0.965, a0, a1); g.lineWidth = R * 0.07; g.strokeStyle = `rgba(${INK},0.85)`; g.stroke(); }
  // a kite for north
  g.beginPath(); g.moveTo(0, -R * 1.36); g.lineTo(R * 0.09, -R * 1.2); g.lineTo(0, -R * 1.1); g.lineTo(-R * 0.09, -R * 1.2); g.closePath();
  g.fillStyle = "rgba(240,226,184,1)"; g.fill(); g.lineWidth = 1; g.strokeStyle = `rgba(${INK},0.9)`; g.stroke();
  g.beginPath(); g.moveTo(0, -R * 1.36); g.lineTo(-R * 0.09, -R * 1.2); g.lineTo(0, -R * 1.1); g.closePath(); g.fillStyle = `rgba(${INK},0.9)`; g.fill();
  g.restore();
}

/** A galleon drawn like an engraving, facing right: hull with gun ports, three masts, six sails with a red cross on the main course, pennants. */
function drawGalleon(g: CanvasRenderingContext2D, bill: number) {
  const ink = `rgb(${INK})`;
  g.lineJoin = "round"; g.lineCap = "round";
  const sail = (mx: number, y0: number, y1: number, w0: number, w1: number, cross = false) => {
    // units: 1 = hull half length 1.12; y up in ship units, so flip
    g.beginPath();
    g.moveTo(mx - w0 / 2, -y0); g.quadraticCurveTo(mx, -y0 - 0.06 * bill * 2, mx + w0 / 2, -y0);
    g.lineTo(mx + w1 / 2, -y1); g.lineTo(mx - w1 / 2, -y1); g.closePath();
    g.fillStyle = "rgba(244,234,204,0.98)"; g.fill(); g.lineWidth = 0.035; g.strokeStyle = ink; g.stroke();
    g.lineWidth = 0.014; g.strokeStyle = `rgba(${INK},0.3)`;
    for (let k = -3; k <= 3; k += 1.5) line(g, mx + (k * w0) / 8, -y0 - 0.02, mx + (k * w1) / 8, -y1 + 0.01);
    if (cross) { g.fillStyle = `rgba(${RED},0.95)`; g.fillRect(mx - 0.06, -y0 - (y1 - y0) * 0.78, 0.12, (y1 - y0) * 0.6); g.fillRect(mx - 0.22, -y0 - (y1 - y0) * 0.68, 0.44, 0.08); }
    g.lineWidth = 0.04; g.strokeStyle = ink; line(g, mx - w1 * 0.6, -y1, mx + w1 * 0.6, -y1);
  };
  g.strokeStyle = ink; g.lineWidth = 0.05;
  for (const [x, top] of [[-0.62, 1.08], [0, 1.82], [0.62, 1.42]]) line(g, x, 0, x, -top);
  g.lineWidth = 0.02; g.strokeStyle = `rgba(${INK},0.6)`; line(g, 0, -1.82, 1.75, -0.34); line(g, 0, -1.82, -1.1, -0.3); line(g, 0.62, -1.42, 1.75, -0.34);
  sail(0, 0.3, 0.9, 1.0, 0.9, true); sail(0, 0.95, 1.38, 0.78, 0.6); sail(0, 1.43, 1.72, 0.48, 0.36);
  sail(0.62, 0.28, 0.8, 0.72, 0.64); sail(0.62, 0.85, 1.18, 0.54, 0.42); sail(-0.62, 0.36, 0.76, 0.5, 0.44);
  // hull
  g.beginPath(); g.moveTo(-1.12, -0.32); g.quadraticCurveTo(-1.05, 0.02, -0.55, 0.3); g.quadraticCurveTo(0, 0.36, 0.7, 0.28); g.quadraticCurveTo(1.0, 0.18, 1.12, -0.08);
  g.lineTo(0.7, -0.02); g.lineTo(-0.5, -0.02); g.lineTo(-0.5, -0.06); g.lineTo(-0.98, -0.2); g.closePath();
  g.fillStyle = "rgb(70,42,20)"; g.fill(); g.lineWidth = 0.04; g.strokeStyle = ink; g.stroke();
  g.fillStyle = "rgba(210,170,80,0.9)"; g.fillRect(-0.5, -0.04, 1.2, 0.05);
  g.fillStyle = "rgba(20,12,6,0.85)"; for (let k = 0; k < 5; k++) g.fillRect(-0.3 + k * 0.2, 0.1, 0.07, 0.07);
  line(g, 1.05, -0.06, 1.78, -0.34);
  // pennants
  for (const [x, top, len] of [[-0.62, 1.12, 0.5], [0, 1.9, 0.9], [0.62, 1.46, 0.62]]) {
    g.beginPath(); g.moveTo(x, -top - 0.02); g.quadraticCurveTo(x + len * 0.5, -top - 0.12, x + len, -top - 0.03); g.lineTo(x, -top + 0.12); g.closePath(); g.fillStyle = x === 0 ? `rgba(${RED},0.95)` : "rgba(170,120,40,0.95)"; g.fill();
  }
}
function shipSprite() {
  const S = 36, w = 5.4, h = 2.7, c = mk(w * S, h * S), g = c.getContext("2d")!;
  g.scale(S, S); g.translate(2.2, 2.3); drawGalleon(g, 0.55);
  return c;
}
let shipCv: HTMLCanvasElement | null = null;

export function chartFloor(W = CHART_W, H = CHART_H, scale = 1) {
  const cw = W * scale, ch = H * scale, c = mk(cw, ch), g = c.getContext("2d")!;
  const img = g.createImageData(cw, ch), d = img.data;
  const stain = fbmFn(2), fib = fbmFn(6), washN = fbmFn(29), hillN = fbmFn(47), grn = fbmFn(91);
  const frame = (x: number, y: number) => Math.min(x, W - x, y, H - y);
  const fieldPx = (x: number, y: number) => landAt(x, y);
  let o = 0;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = px / scale, y = py / scale;
    const s = stain(x * 0.006, y * 0.006, 5), fi = fib(x * 0.8, y * 0.05, 2) - 0.5, gr = fib(x * 2.2 + 9, y * 2.2, 1) - 0.5;
    let r = 233, gg = 214, b = 168;
    const age = (s - 0.5) * 66 + fi * 14 + gr * 10;
    r += age * 0.5; gg += age * 0.55; b += age * 0.7;
    const F = fieldPx(x, y), e = TL - F;
    const gxv = fieldPx(x + 2, y) - fieldPx(x - 2, y), gyv = fieldPx(x, y + 2) - fieldPx(x, y - 2), fw = Math.max(Math.hypot(gxv, gyv) / 4, 1e-4);
    const land = smooth(-fw * 1.2, fw * 1.2, -e);
    // sea: a touch greyer, shallow water verdigris; land: ochre or sage wash, darker toward the coast
    if (e > 0) { r -= 14 * 0.26; gg -= 2; b += 6; const sh = smooth(0.3, 0, e) * 0.3; r -= 44 * sh; gg -= 8 * sh; b -= 4 * sh; }
    else {
      const reg = smooth(0.4, 0.62, washN(x * 0.0017, y * 0.0017, 4) ), inland = smooth(0, 0.16, -e);
      const wr = 221 + (162 - 221) * reg, wg = 168 + (174 - 168) * reg, wb = 92 + (107 - 92) * reg, k = land * (0.66 - 0.14 * inland);
      r += (wr - r) * k; gg += (wg - gg) * k; b += (wb - b) * k;
      const dk = (1 - inland) * 0.24; r += (107 - r) * dk; gg += (66 - gg) * dk; b += (30 - b) * dk;
    }
    // ink lines: the coast, a few water lines that thin out to sea, a dotted shelf
    const dpx = Math.abs(e) / fw;
    let inkA = (1 - smooth(0.4, 1.4, dpx)) * 0.92;
    if (e > 0) {
      const gk = e / 0.033, k = Math.round(gk);
      if (gk > 0.5 && k <= 5) { const dd = (Math.abs(gk - k) * 0.033) / fw; inkA = Math.max(inkA, (1 - smooth(0.4, 1.3, dd)) * 0.6 * (1 - k / 6.5) * (hillN(x * 0.07 + k * 5, y * 0.07, 2) > 0.2 ? 1 : 0)); }
      const ds = Math.abs(e - 0.3) / fw; if (ds < 1.1 && ((x * 0.7 + y * 0.31) % 1) > 0.5) inkA = Math.max(inkA, 0.4);
    }
    const gnoise = 0.75 + 0.4 * grn(x * 0.9, y * 0.9, 1);
    inkA = clamp(inkA * gnoise, 0, 1);
    r += (60 - r) * inkA; gg += (38 - gg) * inkA; b += (20 - b) * inkA;
    const ed = frame(x, y), edge = 1 - smooth(0, 90, ed + (s - 0.5) * 100);
    r -= edge * 62; gg -= edge * 80; b -= edge * 80;
    d[o++] = r; d[o++] = gg; d[o++] = b; d[o++] = 255;
  }
  g.putImageData(img, 0, 0);
  g.scale(scale, scale);
  g.lineCap = "round"; g.lineJoin = "round";
  const rr = rng(77);
  // folds
  for (const [x0, y0, x1, y1] of [[W * 0.5, 0, W * 0.5 + 6, H], [0, H * 0.5, W, H * 0.5 - 8]]) {
    g.strokeStyle = "rgba(60,36,10,0.13)"; g.lineWidth = 2; line(g, x0, y0, x1, y1);
    g.strokeStyle = "rgba(255,248,226,0.2)"; line(g, x0 + 2, y0 + 1, x1 + 2, y1 + 1);
  }
  // rhumb lines: ink, red and green, from the rose and a second hub
  g.save(); g.beginPath(); g.rect(40, 40, W - 80, H - 80); g.clip();
  for (const [hx, hy] of [[ROSE.x, ROSE.y], [W * 0.3, H * 0.38]]) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU, k = i % 4;
    g.strokeStyle = k === 0 ? `rgba(${INK},0.38)` : k === 2 ? `rgba(${RED},0.32)` : "rgba(40,86,68,0.3)"; g.lineWidth = 0.8;
    line(g, hx + Math.cos(a) * 40, hy + Math.sin(a) * 40, hx + Math.cos(a) * 1500, hy + Math.sin(a) * 1500);
  }
  g.restore();
  // engraved hills, domes and woods on a staggered grid; soundings and reef crosses in the water
  const cell = 31;
  for (let gy = 1; gy * cell < H - 40; gy++) for (let gx = 1; gx * cell < W - 40; gx++) {
    const x = gx * cell + (gy % 2) * cell * 0.5 + (rr() - 0.5) * 16, y = gy * cell + (rr() - 0.5) * 12;
    if (x < 52 || x > W - 52 || y < 52 || y > H - 52) continue;
    const F = landAt(x, y), clus = hillN(x * 0.006, y * 0.006, 3);
    if (F > TL + 0.08) {
      if (rr() > 0.3 + 1.2 * clus) continue;
      if (x < 380 && y > H - 190) continue;       // the cartouche
      const mt = hillN(x * 0.004 + 3, y * 0.004, 3), s = 7 + rr() * 6;
      if (mt > 0.56) { mountain(g, x, y, s, rr); if (rr() < 0.5) mountain(g, x + s * 1.1, y + 2, s * 0.6, rr); }
      else if (mt > 0.47) dome(g, x, y, s);
      else for (let k = 0; k < 4; k++) tree(g, x + (rr() - 0.5) * 22, y + (rr() - 0.5) * 14, 2.6 + rr() * 1.8);
    } else if (TL - F > 0.1 && Math.hypot(x - ROSE.x, y - ROSE.y) > ROSE.r * 1.35 && !(x < 400 && y > H - 190)) {
      if (rr() < 0.3) {
        const dep = Math.round(clamp(3 + (TL - F) * 52 + rr() * 4, 4, 98));
        g.fillStyle = `rgba(${INK},${0.5 + rr() * 0.12})`; g.font = "bold 10px 'Courier New', monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(dep), x, y);
      } else if (rr() < 0.12 && TL - F < 0.26) { g.strokeStyle = `rgba(${INK},0.6)`; g.lineWidth = 1; line(g, x - 3, y, x + 3, y); line(g, x, y - 3, x, y + 3); }
    }
  }
  // script: names on the land, over the sea, and by the north-east shore
  g.strokeStyle = `rgba(${INK},0.75)`; g.lineWidth = 1.1;
  scribble(g, 80, 140, 120, 9, 3); scribble(g, 270, 470, 160, 12, 7); scribble(g, 600, 84, 90, 8, 11);
  // the cartouche with its scale bar
  g.save();
  g.beginPath(); g.roundRect(46, H - 168, 330, 118, 8); g.fillStyle = "rgba(236,214,160,0.97)"; g.fill(); g.lineWidth = 2; g.strokeStyle = `rgba(${INK},0.9)`; g.stroke();
  g.beginPath(); g.roundRect(52, H - 162, 318, 106, 5); g.lineWidth = 1; g.stroke();
  g.lineWidth = 1.4; scribble(g, 66, H - 118, 285, 14, 21); g.lineWidth = 1; scribble(g, 70, H - 90, 270, 8, 22);
  g.fillStyle = `rgba(${INK},0.9)`; for (let k = 0; k < 8; k += 2) g.fillRect(70 + k * 33, H - 74, 33, 6);
  g.lineWidth = 1; g.strokeRect(70, H - 74, 264, 6); line(g, 70, H - 80, 70, H - 66); line(g, 334, H - 80, 334, H - 66); line(g, 202, H - 80, 202, H - 66);
  g.restore();
  // the sea serpent: four hatched humps and a raised head
  {
    const sx = 575, sy = 188, u = 38;
    g.save(); g.translate(sx, sy); g.scale(u, u);
    const humps: [number, number, number][] = [[0, 1, 1.15], [2.15, 0.95, 1.0], [4.15, 0.8, 0.82], [5.8, 0.5, 0.5]];
    for (const [hx, rx, ry] of humps) {
      g.beginPath(); g.ellipse(hx, 0, rx, ry, 0, Math.PI, TAU); g.closePath(); g.fillStyle = "rgba(208,184,128,0.97)"; g.fill();
      g.lineWidth = 0.035; g.strokeStyle = `rgb(${INK})`; g.stroke();
      g.lineWidth = 0.02; g.strokeStyle = `rgba(${INK},0.55)`;
      for (let k = 1; k < 5; k++) { g.beginPath(); g.ellipse(hx, 0, rx * (k / 5), ry * (k / 5), 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); }
      g.beginPath(); g.moveTo(hx - 0.1, -ry); g.lineTo(hx, -ry - 0.35); g.lineTo(hx + 0.1, -ry); g.fillStyle = `rgba(${INK},0.9)`; g.fill();
    }
    g.lineCap = "round"; g.lineWidth = 0.55; g.strokeStyle = `rgb(${INK})`; g.beginPath(); g.moveTo(-0.55, -0.1); g.quadraticCurveTo(-1.0, -0.8, -1.6, -1.55); g.stroke();
    g.lineWidth = 0.46; g.strokeStyle = "rgb(208,184,128)"; g.stroke();
    g.beginPath(); g.ellipse(-2.05, -1.8, 0.62, 0.3, -0.3, 0, TAU); g.fillStyle = "rgb(208,184,128)"; g.fill(); g.lineWidth = 0.035; g.strokeStyle = `rgb(${INK})`; g.stroke();
    g.beginPath(); g.arc(-2.0, -1.95, 0.07, 0, TAU); g.fillStyle = `rgb(${INK})`; g.fill();
    line(g, -1.55, -1.98, -1.4, -2.38); line(g, -1.72, -2.02, -1.68, -2.45);
    g.lineWidth = 0.03; g.strokeStyle = `rgba(${INK},0.75)`; for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(-1.5 + k * 2, 0.08); g.quadraticCurveTo(-1 + k * 2, 0.0, -0.5 + k * 2, 0.08); g.stroke(); }
    g.restore();
  }
  // a second galleon at anchor
  g.save(); g.translate(W * 0.68, H * (1 - 0.21)); g.scale(25, 25); drawGalleon(g, 0.5); g.restore();
  // the planned route, faint (the moving layer inks it over at Lv.2/3)
  g.setLineDash([2, 6]); g.strokeStyle = `rgba(${RED},0.5)`; g.lineWidth = 1.5;
  g.beginPath(); for (let i = 0; i <= 80; i++) { const [x, y] = courseAt(i / 80); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); g.setLineDash([]);
  rose(g, ROSE.x, ROSE.y, ROSE.r);
  // graduated border
  g.strokeStyle = `rgba(${INK},0.9)`; g.lineWidth = 2.6; g.strokeRect(36, 36, W - 72, H - 72); g.lineWidth = 1; g.strokeRect(24, 24, W - 48, H - 48);
  g.fillStyle = `rgba(${INK},0.85)`;
  for (let x = 24, k = 0; x < W - 24; x += 12, k++) if (k % 2) { g.fillRect(x, 24, 12, 12); g.fillRect(x, H - 36, 12, 12); }
  for (let y = 24, k = 0; y < H - 24; y += 12, k++) if (k % 2) { g.fillRect(24, y, 12, 12); g.fillRect(W - 36, y, 12, 12); }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.66); vg.addColorStop(0, "rgba(60,36,10,0)"); vg.addColorStop(1, "rgba(60,36,10,0.3)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Ring = { x: number; y: number; t0: number; s: number; seed: number };
type Tick = { x: number; y: number; s: number; ph: number };

export class ChartScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = true;
  envMs = 50;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(8);
  private rings: Ring[] = [];
  private ticks: Tick[] = [];
  private needle = 0;
  private needleV = 0;
  private heel = 0;
  private bear = 0;
  private lastT = 0;
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    const r = rng(41), n = Math.round(46 * Math.min(1, 0.5 + this.budget / 2));
    this.ticks = [];
    while (this.ticks.length < n) { const x = 60 + r() * (CHART_W - 120), y = 60 + r() * (CHART_H - 120); if (TL - landAt(x, y) > 0.14 && Math.hypot(x - ROSE.x, y - ROSE.y) > ROSE.r * 1.3 && !(x < 400 && y > CHART_H - 190)) this.ticks.push({ x, y, s: 7 + r() * 5, ph: r() * TAU }); }
  }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3 || (kind === "impact" && s < 0.35)) return;
    this.rings.push({ x: x / this.k - (this.VW - CHART_W) / 2, y: y / this.k - (this.VH - CHART_H) / 2, t0: now(), s: clamp(s, 0.35, 1.3), seed: Math.floor(this.r() * 1e6) });
    if (this.rings.length > 6) this.rings.shift();
  }
  big() {
    if (this.level < 3) return;
    for (let i = 0; i < 3; i++) this.rings.push({ x: CHART_W * (0.3 + 0.2 * i), y: CHART_H * (0.45 + 0.1 * Math.sin(i * 2)), t0: now() + i * 0.2, s: 1, seed: i * 99 });
  }
  busy() { return this.rings.length > 0 || Math.abs(this.heel) > 0.01; }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    if (!this.moving()) return;
    const t = now(), slow = Math.min(dt, 0.05), VW = this.VW, VH = this.VH;
    g.save();
    g.scale(this.k, this.k);
    g.translate((VW - CHART_W) / 2, (VH - CHART_H) / 2);
    g.lineCap = "round";
    // wave ticks breathe: each one is inked in and out on its own slow cycle, so the sea shimmers without anything moving across it
    g.strokeStyle = `rgb(${INK})`; g.lineWidth = 1.2;
    for (const k of this.ticks) {
      const a = Math.pow(0.5 + 0.5 * Math.sin(t * 0.45 + k.ph), 2) * 0.55;
      if (a < 0.03) continue;
      g.globalAlpha = a;
      g.beginPath(); g.moveTo(k.x - k.s, k.y); g.quadraticCurveTo(k.x - k.s / 2, k.y - 3.4, k.x, k.y); g.quadraticCurveTo(k.x + k.s / 2, k.y + 3.4, k.x + k.s, k.y); g.stroke();
    }
    g.globalAlpha = 1;
    // the compass needle: a spring settling around north, nudged by the ship's passing and by hits
    this.needleV += (-this.needle * 14 - this.needleV * 2.4) * slow; this.needle += this.needleV * slow;
    g.save(); g.translate(ROSE.x, ROSE.y); g.rotate(this.needle + Math.sin(t * 0.6) * 0.04);
    g.fillStyle = `rgba(${RED},0.97)`; g.beginPath(); g.moveTo(0, -ROSE.r * 0.58); g.lineTo(4, 0); g.lineTo(-4, 0); g.closePath(); g.fill();
    g.fillStyle = "rgba(236,222,180,0.95)"; g.strokeStyle = `rgba(${INK},0.9)`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, ROSE.r * 0.58); g.lineTo(4, 0); g.lineTo(-4, 0); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // the ship: eases along the course; the part of the course already sailed is inked behind it and fades after, no teleport
    const cyc = 70, ph = (t % cyc) / cyc, u = ph, fadeA = smooth(0, 0.05, ph) * (1 - smooth(0.93, 1, ph));
    const [sx, sy, ang] = courseAt(u);
    if (this.level >= 2) {
      g.strokeStyle = `rgba(${RED},1)`; g.lineWidth = 1.8; g.setLineDash([2, 6]);
      g.globalAlpha = 0.7 * fadeA; g.beginPath();
      const from = Math.max(0, u - 0.18);
      for (let i = 0; i <= 28; i++) { const [x, y] = courseAt(from + ((u - from) * i) / 28); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke(); g.setLineDash([]);
    }
    this.heel += (this.bear - this.heel) * Math.min(1, slow * 3); this.bear *= Math.exp(-slow * 1.6);
    for (const rg of this.rings) { const dx = sx - rg.x, dy = sy - rg.y, d = Math.hypot(dx, dy), a = t - rg.t0; if (a > 0 && a < 0.1 && d < 260) this.bear = Math.max(this.bear, rg.s * 0.2 * (1 - d / 260) * Math.sign(dx || 1)); }
    if (!shipCv) shipCv = shipSprite();
    const flip = Math.cos(ang) < 0 ? -1 : 1, bob = Math.sin(t * 1.3) * 1.3, roll = Math.sin(t * 0.9) * 0.035 + this.heel, sw = 5.4 * 28, sh = 2.7 * 28;
    g.save(); g.translate(sx, sy + bob); g.rotate(roll + Math.atan2(Math.sin(ang), Math.abs(Math.cos(ang))) * 0.18 * flip); g.scale(flip, 1);
    g.globalAlpha = 0.18 * fadeA; g.fillStyle = "rgb(30,60,70)"; g.beginPath(); g.ellipse(0, 4, 34, 4, 0, 0, TAU); g.fill();
    g.globalAlpha = fadeA; g.drawImage(shipCv, -2.2 * 28, -2.3 * 28, sw, sh);
    // an inked wake: two short strokes trailing the stern
    g.strokeStyle = `rgba(${INK},0.6)`; g.lineWidth = 1.2; g.globalAlpha = 0.6 * fadeA;
    for (let i = 0; i < 3; i++) { const o = (t * 0.7 + i / 3) % 1; g.beginPath(); g.moveTo(-32 - o * 26, 3 + i * 3); g.quadraticCurveTo(-38 - o * 26, 1 + i * 3, -44 - o * 26, 3 + i * 3); g.globalAlpha = 0.55 * (1 - o) * fadeA; g.stroke(); }
    g.restore();
    // Lv.3: a hit rings the water in inked contours (each ring slightly hand-wobbled), widening and fading
    this.rings = this.rings.filter((r) => t - r.t0 < 2.4);
    for (const r of this.rings) {
      const a = t - r.t0;
      if (a < 0) continue;
      const k = a / 2.4, grow = 1 - Math.pow(1 - Math.min(1, a / 1.6), 2), fade = (1 - k) * Math.min(1, a / 0.12), rr = rng(r.seed);
      g.strokeStyle = `rgb(${INK})`;
      for (let i = 0; i < 3; i++) {
        const R = (12 + i * 12) * (0.7 + r.s * 0.6) * (0.25 + 0.75 * grow) * (1 + 0.02 * i), ph0 = rr() * TAU;
        g.lineWidth = 1.5 - i * 0.25; g.globalAlpha = 0.6 * fade * (1 - i * 0.22);
        g.beginPath();
        for (let j = 0; j <= 28; j++) { const an = (j / 28) * TAU, w = 1 + Math.sin(an * 3 + ph0) * 0.05; const px = r.x + Math.cos(an) * R * w, py = r.y + Math.sin(an) * R * w * 0.72; if (j) g.lineTo(px, py); else g.moveTo(px, py); }
        g.stroke();
      }
      blob(g, r.x, r.y, 20 + 20 * r.s, "rgba(70,40,18,1)", 0.12 * fade);
      if (a < 0.1) this.needleV += r.s * 1.2 * (rr() < 0.5 ? 1 : -1);
    }
    g.restore();
    g.globalAlpha = 1;
    this.lastT = t;
    void ease;
  }
}
