import { forceOf } from "../courts/force";
import { onFx, type FxEvent } from "../../../../fx-bus";
import { rectCache } from "../../../rect-cache";
import { affinity } from "./affinity";
import { FLOOR_TOP, HEAVEN, HEAVEN_ISLES, HELL, HELL_CHAINS, HELL_SPIRES, HORIZON, halfWidth } from "./layout";

/**
 * Canvas2D twin of the heaven and hell prototypes (CELESTIAL-INFERNAL-1): what a device without WebGL2 (or a software renderer, a shader error, a lost
 * context) shows. It paints the SAME composition from the same layout numbers and palette (layout.ts): one still picture baked once per size, plus a few
 * cheap moving parts (doves, feathers, embers, a breathing crack glow) and one reaction per landing. Only the effects are simplified; the world is the same.
 * In the game (CELESTIAL-INFERNAL-3, `overlay`) the floor is the build-time still of the WebGL2 scene (D-1430) and this layer draws only the moving parts and the
 * landing reactions over it; in the lab it also paints its own floor (the ".v1" drafts) or lays a run-time still (the product boards).
 * Presentation only: reads the cosmetic event bus, never dice values. No random numbers from the platform: a seeded generator keeps every frame reproducible.
 */
const TAU = Math.PI * 2;
const rng = (seed: number) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return c; };

type Frame = { g: CanvasRenderingContext2D; w: number; h: number; hw: number };
/** layout (x fraction of the half width, y up) → canvas pixels. */
const X = (f: Frame, x: number) => f.w / 2 + x * f.hw * f.h;
const Y = (f: Frame, y: number) => (1 - y) * f.h;

function puffs(f: Frame, yr: number, sr: number, seed: number, haze: number, lit: string, shade: string, hazeCol: string, sun: [number, number]) {
  const { g } = f;
  const r = rng(seed * 977);
  const w = sr * 2.1 * f.h;
  for (let x = -w; x < f.w + w; x += w * (0.55 + r() * 0.5)) {
    const sc = sr * f.h * (0.65 + r() * 0.75);
    const cx = x, cy = Y(f, yr);
    for (let k = 0; k < 4; k++) {
      const mid = k === 1 || k === 2;
      const px = cx + (k - 1.5) * 0.5 * sc + (r() - 0.5) * 0.25 * sc;
      const py = cy - (mid ? 0.34 + 0.2 * r() : 0.02 + 0.08 * r()) * sc;
      const rr = sc * (mid ? 0.62 + 0.2 * r() : 0.46 + 0.14 * r());
      const lx = clamp((sun[0] - px) / f.w, -1, 1) * rr * 0.5, ly = -rr * 0.4;
      const gr = g.createRadialGradient(px + lx, py + ly, rr * 0.1, px, py, rr);
      gr.addColorStop(0, lit); gr.addColorStop(0.7, lit); gr.addColorStop(1, shade);
      g.globalAlpha = 1 - haze * 0.4;
      g.fillStyle = gr;
      g.beginPath(); g.arc(px, py, rr, 0, TAU); g.fill();
      if (haze > 0.01) { g.globalAlpha = haze; g.fillStyle = hazeCol; g.beginPath(); g.arc(px, py, rr, 0, TAU); g.fill(); }
    }
    g.fillStyle = shade; g.globalAlpha = 1 - haze * 0.4; g.fillRect(cx - sc * 0.9, cy - sc * 0.05, sc * 1.8, sc * 0.22);
  }
  g.globalAlpha = 1;
}

/* ── heaven ─────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
function paintHeaven(f: Frame, v: number) {
  const { g, w, h } = f;
  const P = HEAVEN.sky[v];
  const sun: [number, number] = [X(f, HEAVEN.sun[v][0]), Y(f, HEAVEN.sun[v][1])];
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, P.top); sky.addColorStop(1 - HORIZON - 0.22, P.mid); sky.addColorStop(1 - HORIZON + 0.04, P.low); sky.addColorStop(1, P.mid);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], h * 0.6);
  glow.addColorStop(0, "rgba(255,246,214,.95)"); glow.addColorStop(0.1, P.gold + "cc"); glow.addColorStop(1, "rgba(255,200,90,0)");
  g.fillStyle = glow; g.fillRect(0, 0, w, h);
  g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(sun[0], sun[1], h * 0.05, 0, TAU); g.fill();
  const r = rng(11);
  g.globalAlpha = 0.16; g.fillStyle = P.gold;
  for (let i = 0; i < 14; i++) { const a = -0.1 + (r() - 0.5) * 2.6 + Math.PI * 0.5, l = h * 1.6, wd = 0.02 + r() * 0.03; g.beginPath(); g.moveTo(sun[0], sun[1]); g.lineTo(sun[0] + Math.cos(a - wd) * l, sun[1] + Math.sin(a - wd) * l); g.lineTo(sun[0] + Math.cos(a + wd) * l, sun[1] + Math.sin(a + wd) * l); g.fill(); }
  g.globalAlpha = 1;
  // islands
  for (const I of HEAVEN_ISLES) {
    const cx = X(f, I.x), cy = Y(f, I.y), s = I.s * h;
    const rr = rng(Math.round(I.seed * 100));
    g.fillStyle = P.shade;
    g.beginPath(); g.moveTo(cx - s * 1.05, cy);
    for (let k = 0; k <= 6; k++) g.lineTo(cx - s * (1.04 - k * 0.15) * (0.9 + rr() * 0.3), cy + s * (k / 6) * 1.3);
    g.lineTo(cx, cy + s * 1.4);
    for (let k = 6; k >= 0; k--) g.lineTo(cx + s * (1.04 - k * 0.15) * (0.9 + rr() * 0.3), cy + s * (k / 6) * 1.3);
    g.closePath(); g.fill();
    const rk = g.createLinearGradient(cx - s, cy, cx + s, cy + s);
    rk.addColorStop(0, P.shade); rk.addColorStop(1, P.gold + "99"); g.fillStyle = rk; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
    g.fillStyle = P.grass; g.beginPath(); g.ellipse(cx, cy, s * 1.06, s * 0.2, 0, Math.PI, TAU); g.fill();
    g.fillRect(cx - s * 1.0, cy - 1, s * 2, s * 0.13);
    if (I.tree !== undefined) { g.fillStyle = "#6b4636"; g.fillRect(cx + I.tree * s - s * 0.02, cy - s * 0.35, s * 0.04, s * 0.35); g.fillStyle = P.grass; g.beginPath(); g.ellipse(cx + I.tree * s, cy - s * 0.5, s * 0.24, s * 0.2, 0, 0, TAU); g.fill(); }
    if (I.shrine !== undefined) { g.fillStyle = P.stone; for (let k = 0; k < 3; k++) g.fillRect(cx + I.shrine * s + (k - 1) * s * 0.2 - s * 0.03, cy - s * 0.34, s * 0.06, s * 0.28); g.beginPath(); g.moveTo(cx + I.shrine * s - s * 0.3, cy - s * 0.34); g.lineTo(cx + I.shrine * s, cy - s * 0.52); g.lineTo(cx + I.shrine * s + s * 0.3, cy - s * 0.34); g.fill(); }
    if (I.fall) { const x0 = cx - s * 0.86; const gr = g.createLinearGradient(0, cy, 0, Y(f, HORIZON)); gr.addColorStop(0, "rgba(240,250,255,.9)"); gr.addColorStop(1, "rgba(240,250,255,0)"); g.fillStyle = gr; g.fillRect(x0 - s * 0.05, cy, s * 0.1, Y(f, HORIZON) - cy); }
  }
  // the sea of clouds, far to near
  const lit = P.cloudLit, sh = P.cloudShade, hz = P.low;
  const rows: [number, number, number, number][] = [[HORIZON - 0.01, 0.016, 11.3, 0.62], [HORIZON - 0.024, 0.022, 3.7, 0.5], [HORIZON - 0.045, 0.03, 8.1, 0.36]];
  g.fillStyle = hz; g.fillRect(0, Y(f, HORIZON), w, h * 0.04);
  for (const [yr, sr, seed, hz2] of rows) puffs(f, yr, sr, seed, hz2, lit, sh, hz, sun);
  // the hero
  const [hx, hy, hs] = HEAVEN.hero; const cx = X(f, hx), by = Y(f, hy), S = hs * h;
  if (v === 0) {
    g.fillStyle = P.shade; g.fillRect(cx - S * 1.7, by - S * 0.1, S * 3.4, S * 0.1); g.fillRect(cx - S * 1.55, by - S * 0.2, S * 3.1, S * 0.1); g.fillRect(cx - S * 1.4, by - S * 0.3, S * 2.8, S * 0.1);
    g.fillStyle = P.gold + "aa"; g.fillRect(cx - S * 0.98, by - S * 1.15, S * 1.96, S * 0.85);
    g.fillStyle = "#fff4cf"; g.fillRect(cx - S * 0.2, by - S * 0.76, S * 0.4, S * 0.46);
    for (let k = 0; k < 6; k++) { const x = cx + (-1.1 + 0.44 * k) * S; const gr = g.createLinearGradient(x - S * 0.07, 0, x + S * 0.07, 0); gr.addColorStop(0, P.shade); gr.addColorStop(1, P.stone); g.fillStyle = gr; g.fillRect(x - S * 0.07, by - S * 1.22, S * 0.14, S * 0.92); g.fillStyle = P.stone; g.fillRect(x - S * 0.1, by - S * 1.25, S * 0.2, S * 0.07); }
    g.fillStyle = P.stone; g.fillRect(cx - S * 1.32, by - S * 1.39, S * 2.64, S * 0.18);
    g.beginPath(); g.moveTo(cx - S * 1.38, by - S * 1.39); g.lineTo(cx, by - S * 1.8); g.lineTo(cx + S * 1.38, by - S * 1.39); g.fill();
    g.fillStyle = P.gold; g.beginPath(); g.arc(cx, by - S * 1.52, S * 0.11, 0, TAU); g.fill();
  } else {
    const G = S * 0.56;
    g.strokeStyle = P.gold; g.lineWidth = 2; g.globalAlpha = 0.8; g.beginPath(); g.arc(cx, by - G * 1.6, G * 1.55, 0, TAU); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = P.stone; g.fillRect(cx - G * 1.26, by - G * 1.9, G * 0.26, G * 1.9); g.fillRect(cx + G * 1.0, by - G * 1.9, G * 0.26, G * 1.9);
    g.beginPath(); g.arc(cx, by - G * 1.6, G * 1.13, Math.PI, 0); g.arc(cx, by - G * 1.6, G * 0.87, 0, Math.PI, true); g.fill();
    const og = g.createRadialGradient(cx, by - G * 1.1, 0, cx, by - G * 1.1, G * 1.0); og.addColorStop(0, "#fffbe8"); og.addColorStop(1, P.gold); g.fillStyle = og;
    g.beginPath(); g.ellipse(cx, by - G * 1.6, G * 0.87, G * 1.0, 0, 0, TAU); g.fill();
  }
  puffs(f, HORIZON - 0.068, 0.04, 2.9, 0.22, lit, sh, hz, sun);
  puffs(f, HORIZON - 0.093, 0.05, 6.2, 0.1, lit, sh, hz, sun);
  puffs(f, FLOOR_TOP + 0.012, 0.058, 13.4, 0.04, lit, sh, hz, sun);
  // the terrace: polished tiles with gold seams, veins, a gold ring, the balustrade
  const fy = Y(f, FLOOR_TOP);
  const fl = g.createLinearGradient(0, fy, 0, h); fl.addColorStop(0, P.stone); fl.addColorStop(1, P.shade); g.fillStyle = fl; g.fillRect(0, fy, w, h - fy);
  g.fillStyle = "rgba(60,60,90,.16)"; g.fillRect(0, fy, w, h - fy);
  const tile = 0.21 * h;
  g.strokeStyle = P.gold; g.globalAlpha = 0.75; g.lineWidth = Math.max(1, h * 0.004);
  for (let x = w / 2 % tile; x < w; x += tile) { g.beginPath(); g.moveTo(x, fy); g.lineTo(x, h); g.stroke(); }
  for (let y = h - ((h) % tile); y > fy; y -= tile) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.globalAlpha = 0.5; g.strokeStyle = P.shade; g.lineWidth = 1.2;
  const rv = rng(5); for (let i = 0; i < 9; i++) { let x = rv() * w, y = fy + rv() * (h - fy); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (rv() - 0.3) * tile * 0.3; y += (rv() - 0.4) * tile * 0.25; g.lineTo(x, y); } g.stroke(); }
  g.globalAlpha = 0.45; g.strokeStyle = P.gold; g.lineWidth = Math.max(1.5, h * 0.005);
  const mcy = Y(f, FLOOR_TOP * 0.5); for (const R of [0.15, 0.125, 0.05]) { g.beginPath(); g.arc(w / 2, mcy, R * h, 0, TAU); g.stroke(); }
  g.globalAlpha = 1;
  g.fillStyle = P.stone;
  const post = 0.075 * h; for (let x = (w / 2) % post; x < w; x += post) g.fillRect(x - post * 0.14, fy - h * 0.04, post * 0.28, h * 0.04);
  g.fillRect(0, fy - h * 0.052, w, h * 0.013); g.fillStyle = P.shade; g.fillRect(0, fy - h * 0.006, w, h * 0.006);
}

/* ── hell ───────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
type Seg = [number, number, number, number];
function paintHell(f: Frame, v: number): Seg[] {
  const { g, w, h } = f;
  const P = HELL.sky[v];
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, P.top); sky.addColorStop(1 - HORIZON - 0.3, P.mid); sky.addColorStop(1 - HORIZON + 0.01, P.low); sky.addColorStop(1, P.obsidian);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const hg = g.createRadialGradient(w / 2, Y(f, HORIZON), 0, w / 2, Y(f, HORIZON), w * 0.6);
  hg.addColorStop(0, P.ember + "88"); hg.addColorStop(1, P.ember + "00"); g.fillStyle = hg; g.fillRect(0, Y(f, HORIZON + 0.25), w, h * 0.3);
  if (v === 0) {
    const ex = X(f, HELL.sun[0]), ey = Y(f, HELL.sun[1]), er = HELL.sun[2] * h;
    const cg = g.createRadialGradient(ex, ey, er, ex, ey, er * 3); cg.addColorStop(0, P.ember + "ee"); cg.addColorStop(1, P.ember + "00"); g.fillStyle = cg; g.fillRect(ex - er * 3, ey - er * 3, er * 6, er * 6);
    g.fillStyle = "#030106"; g.beginPath(); g.arc(ex, ey, er, 0, TAU); g.fill();
  } else {
    const sx = X(f, 0.22), sy = Y(f, 0.7), R = 0.27 * h;
    g.fillStyle = "rgba(10,4,20,.5)"; g.beginPath(); g.arc(sx, sy, R * 1.05, 0, TAU); g.fill();
    g.strokeStyle = P.seal; g.globalAlpha = 0.75; g.lineWidth = Math.max(1.5, h * 0.004);
    for (let k = 0; k < 4; k++) { const rr = R * (1 - 0.17 * k); g.beginPath(); g.arc(sx, sy, rr, 0, TAU); g.stroke(); const n = 8 + 4 * k; g.lineWidth = Math.max(1, h * 0.012); g.setLineDash([h * 0.01, TAU * (rr - R * 0.085) / n - h * 0.01]); g.beginPath(); g.arc(sx, sy, rr - R * 0.085, 0, TAU); g.stroke(); g.setLineDash([]); g.lineWidth = Math.max(1.5, h * 0.004); }
    g.globalAlpha = 1;
  }
  // the fortress on the cliffs
  const base = Y(f, HORIZON - 0.004);
  g.fillStyle = P.obsidian;
  g.beginPath(); g.moveTo(0, base + h * 0.04); for (let x = 0; x <= w; x += w / 40) g.lineTo(x, base - h * (0.012 + 0.014 * Math.sin(x * 0.01) + 0.008 * Math.sin(x * 0.043))); g.lineTo(w, base + h * 0.04); g.fill();
  HELL_SPIRES.forEach((S, i) => {
    if (v === 1 && i % 2 === 1) return;
    const x0 = X(f, S[0]), hh = S[1] * 0.78 * h, hw = S[2] * h;
    g.fillStyle = "#0a0610";
    if (S[3] === 0) {
      const bh = hh * 0.52; g.fillRect(x0 - hw * 0.56, base - bh, hw * 1.12, bh);
      g.beginPath(); g.moveTo(x0 - hw * 0.5, base - bh); g.lineTo(x0, base - hh); g.lineTo(x0 + hw * 0.5, base - bh); g.fill();
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x0 + s * hw * 0.99, base - bh); g.lineTo(x0 + s * hw * 0.82, base - bh * 1.2); g.lineTo(x0 + s * hw * 0.65, base - bh); g.fill(); }
      g.fillStyle = P.ember; g.fillRect(x0 - hw * 0.25 - 2, base - bh * 0.5, 4, bh * 0.18); g.fillRect(x0 + hw * 0.25 - 2, base - bh * 0.85, 4, bh * 0.18);
    } else if (S[3] === 1) {
      g.fillRect(x0 - hw, base - hh * 0.68, hw * 2, hh * 0.68);
      g.beginPath(); g.moveTo(x0 - hw * 1.15, base - hh * 0.68); g.lineTo(x0, base - hh); g.lineTo(x0 + hw * 1.15, base - hh * 0.68); g.fill();
      g.strokeStyle = P.ember; g.lineWidth = Math.max(2, hw * 0.12); g.beginPath(); g.arc(x0, base - hh * 0.44, hw * 0.46, 0, TAU); g.stroke();
    } else {
      g.fillRect(x0 - hw * 1.4, base - hh * 0.6, hw * 2.8, hh * 0.6);
      for (let k = 0; k < 8; k++) g.fillRect(x0 - hw * 1.4 + k * hw * 0.36, base - hh * 0.6 - h * 0.012, hw * 0.18, h * 0.012);
      g.fillStyle = P.ember; for (let k = -1; k <= 1; k++) g.fillRect(x0 + k * hw * 0.8 - 2.5, base - hh * 0.4, 5, hh * 0.2);
    }
  });
  // the chasm between the cliffs and the terrace
  const fy = Y(f, FLOOR_TOP);
  const ab = g.createLinearGradient(0, base + h * 0.04, 0, fy); ab.addColorStop(0, "#0a060e"); ab.addColorStop(1, P.crack + "77"); g.fillStyle = ab; g.fillRect(0, base + h * 0.04, w, fy - base - h * 0.04);
  // the chains
  for (const C of HELL_CHAINS) {
    const x0 = X(f, C[0]), y0 = Y(f, C[1]), x1 = X(f, C[2]), y1 = Y(f, C[3]), sag = C[4] * h, ls = C[5] * h;
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / (ls * 1.15));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, cx = lerp(x0, x1, t), cy = lerp(y0, y1, t) + sag * 4 * t * (1 - t);
      const sl = (y1 - y0) / (x1 - x0) + sag * 4 * (1 - 2 * t) / (x1 - x0);
      g.save(); g.translate(cx, cy); g.rotate(Math.atan(sl));
      g.strokeStyle = "#3a3452"; g.lineWidth = ls * 0.2;
      if (i % 2 === 0) { g.beginPath(); g.ellipse(0, 0, ls * 0.5, ls * 0.32, 0, 0, TAU); g.stroke(); } else { g.fillStyle = "#3a3452"; g.fillRect(-ls * 0.5, -ls * 0.15, ls, ls * 0.3); }
      g.restore();
    }
  }
  // the floor: black plates on a jittered lattice, cracks along their edges, the seal
  const fl = g.createLinearGradient(0, fy, 0, h); fl.addColorStop(0, "#1a1424"); fl.addColorStop(1, "#0a0710"); g.fillStyle = fl; g.fillRect(0, fy, w, h - fy);
  const cell = 0.19 * h, r2 = rng(31); const cols = Math.ceil(w / cell) + 2, rows = Math.ceil((h - fy) / cell) + 2;
  const pts: [number, number][][] = [];
  for (let j = 0; j < rows; j++) { pts[j] = []; for (let i = 0; i < cols; i++) pts[j][i] = [(i - 0.5 + (r2() - 0.5) * 0.7) * cell, fy + (j - 0.5 + (r2() - 0.5) * 0.7) * cell]; }
  const segs: Seg[] = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i]; if (r2() > 0.35) segs.push([a[0], a[1], b[0], b[1]]); if (r2() > 0.35) segs.push([a[0], a[1], c[0], c[1]]); }
  g.save(); g.beginPath(); g.rect(0, fy, w, h - fy); g.clip();
  g.strokeStyle = P.crack; g.lineWidth = Math.max(1.4, h * 0.004); g.globalAlpha = 0.6;
  for (const s of segs) { g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke(); }
  g.restore(); g.globalAlpha = 1;
  const sx = X(f, HELL.seal[0]), sy = Y(f, HELL.seal[1]), SR = HELL.seal[2] * h;
  g.strokeStyle = P.seal; g.globalAlpha = 0.45; g.lineWidth = Math.max(1.4, h * 0.004);
  for (const k of [1, 0.93, 0.64, 0.31]) { g.beginPath(); g.arc(sx, sy, SR * k, 0, TAU); g.stroke(); }
  g.lineWidth = Math.max(1, h * 0.012); g.setLineDash([h * 0.009, h * 0.01]); g.beginPath(); g.arc(sx, sy, SR * 0.785, 0, TAU); g.stroke(); g.setLineDash([]);
  g.lineWidth = 1.2; for (let k = 0; k < 8; k++) { const a = k * TAU / 8; g.beginPath(); g.moveTo(sx + Math.cos(a) * SR * 0.31, sy + Math.sin(a) * SR * 0.31); g.lineTo(sx + Math.cos(a) * SR * 0.64, sy + Math.sin(a) * SR * 0.64); g.stroke(); }
  g.globalAlpha = 1;
  // the vignette
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, w * 0.7); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.4)"); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  return segs;
}

/** D-1695: the big hands over the game's floor, the Canvas2D cousins of courts/moments.ts: beams of the gate in heaven, fire along the ring in hell. */
function drawHand(g: CanvasRenderingContext2D, heaven: boolean, kind: string, age: number, w: number, h: number) {
  const wide = w / h > 2.1, cx = w / 2, cy = h * (heaven ? (wide ? 0.45 : -0.05) : wide ? 0.38 : 0.06), on = clamp(age / 0.25, 0, 1) * clamp((2.8 - age) / 0.9, 0, 1) * forceOf(heaven ? "heaven" : "hell", kind);
  g.save();
  if (heaven) {
    const R = Math.hypot(w, h) * 0.62, light = g.createRadialGradient(cx, cy, 0, cx, cy, R); light.addColorStop(0, "rgba(255,246,214,.95)"); light.addColorStop(0.5, "rgba(255,222,140,.5)"); light.addColorStop(1, "rgba(255,210,110,0)");
    const beam = (a: number, half: number, k: number) => { if (k <= 0) return; g.globalAlpha = on * k; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a - half, a + half); g.closePath(); g.fill(); };
    g.fillStyle = "rgb(40,30,70)"; g.globalAlpha = on * 0.32; g.fillRect(0, 0, w, h); g.fillStyle = light;
    if (kind === "small") for (let i = 0; i < 4; i++) beam(Math.PI / 2 + 0.72 - 0.48 * i, 0.09, clamp((age - 0.2 * i) / 0.16, 0, 1));
    else if (kind === "straight") for (let i = 0; i < 16; i++) beam(-Math.PI / 2 + (i * TAU) / 16, 0.075, clamp((age / 1.15) * 16 - i, 0, 1));
    else if (kind === "bonus") beam(0, Math.PI, clamp(age / 0.9, 0, 1) * 0.8);
    else if (kind === "full") { beam(Math.PI, Math.PI / 2, clamp(age / 0.25, 0, 1) * 0.8); beam(0, Math.PI / 2, clamp((age - 0.65) / 0.25, 0, 1) * 0.8); }
    else { const n = kind === "yacht" ? 5 : 12; for (let i = 0; i < n; i++) beam(Math.PI / 2 + (i * TAU) / n + (age - 0.5) * 0.1, n === 5 ? 0.17 : 0.085, clamp(age / 0.6, 0, 1)); }
  } else {
    const R = h * (wide ? 0.34 : 0.3), arc = (r: number, part: number, k: number) => {
      if (part <= 0 || k <= 0) return;
      for (const [lw, c, a] of [[0.17, "255,60,14", 0.32], [0.09, "255,120,24", 0.55], [0.035, "255,226,130", 0.95]] as const) { g.globalAlpha = on * k * a; g.strokeStyle = `rgb(${c})`; g.lineWidth = lw * h * (0.92 + 0.08 * Math.sin(age * 23 + r)); g.beginPath(); g.ellipse(cx, cy, r, r * 0.95, 0, -Math.PI / 2, -Math.PI / 2 - TAU * Math.min(1, part), true); g.stroke(); }
    };
    if (kind !== "small" && kind !== "straight") { const l = g.createRadialGradient(cx, cy, 0, cx, cy, h * 1.3); l.addColorStop(0, "rgba(255,70,20,.55)"); l.addColorStop(1, "rgba(255,40,10,0)"); g.globalAlpha = on * (kind === "full" ? 0.5 : 1) * clamp(age, 0, 1); g.fillStyle = l; g.fillRect(0, 0, w, h); }
    arc(R, kind === "small" ? Math.min(0.67, age / 0.9) : kind === "straight" ? age : 1, 1);
    if (kind === "full" || kind === "win") arc(R * 1.62, 1, clamp((age - 0.45) / 0.35, 0, 1));
    if (kind === "yacht" || kind === "win") arc(R * 1.2, 1, 0.6);
  }
  g.restore();
}

/* ── the live part: a baked still, a few moving parts and one reaction per landing ────────────────────────────────────── */
type Spark = { x: number; y: number; vx: number; vy: number; born: number; life: number; kind: number };
export class CelestialCanvas {
  readonly canvas = document.createElement("canvas");
  private g: CanvasRenderingContext2D;
  private bake: HTMLCanvasElement | null = null;
  private segs: Seg[] = [];
  private w = 1; private h = 1; private ratio = 1;
  private raf = 0; private t0 = performance.now(); private last = 0;
  private sparks: Spark[] = [];
  private rings: { x: number; y: number; born: number; s: number }[] = [];
  private big = { kind: "", born: -9 };
  private rect: ReturnType<typeof rectCache>;
  private off: () => void;
  private ro: ResizeObserver;
  private r = rng(7);
  private dirty = true;
  private disposed = false;
  constructor(private tray: HTMLElement, private id: string, private level: number, private variant: number, private overlay = false) {
    this.canvas.className = "board-fx-canvas celestial-fb";
    this.canvas.setAttribute("aria-hidden", "true");
    this.g = this.canvas.getContext("2d")!;
    tray.prepend(this.canvas);
    this.rect = rectCache(tray);
    this.off = onFx((e) => this.on(e));
    this.ro = new ResizeObserver(() => this.size());
    this.ro.observe(tray);
    this.size();
  }
  /** The picture the living layer is drawn over: a still of the real WebGL2 scene (CELESTIAL-INFERNAL-2, see celestial2/still.ts). Until it arrives, the painted floor shows. */
  setStill(c: HTMLCanvasElement | null) { this.still = c; if (c) this.segs = []; this.dirty = true; this.wake(); }
  private still: HTMLCanvasElement | null = null;
  private get heaven() { return this.id.startsWith("board.heaven"); }
  setLevel(l: number) { this.level = l; this.dirty = true; this.wake(); }
  setVariant(v: number) { if (v === this.variant) return; this.variant = v; this.bake = null; this.dirty = true; this.wake(); }
  private size() {
    const b = this.tray.getBoundingClientRect();
    this.w = Math.max(2, b.width); this.h = Math.max(2, b.height);
    this.ratio = Math.min(window.devicePixelRatio || 1, 2) * 0.9;
    this.canvas.style.width = this.w + "px"; this.canvas.style.height = this.h + "px";
    this.canvas.width = Math.round(this.w * this.ratio); this.canvas.height = Math.round(this.h * this.ratio);
    this.bake = null; this.dirty = true; this.rect?.reset(); this.wake();
  }
  private frame(): Frame { return { g: this.g, w: this.w, h: this.h, hw: halfWidth(this.w / this.h) }; }
  private baked() {
    if (this.still) return this.still;
    // game (overlay): the floor is the build-time still of the real scene laid by the tray (D-1430); this layer draws only the moving parts and reactions
    if (this.overlay) return null;
    if (this.bake) return this.bake;
    const c = mk(this.w * this.ratio, this.h * this.ratio), g = c.getContext("2d")!;
    g.scale(this.ratio, this.ratio);
    const f: Frame = { g, w: this.w, h: this.h, hw: halfWidth(this.w / this.h) };
    if (this.heaven) paintHeaven(f, this.variant); else this.segs = paintHell(f, this.variant);
    return (this.bake = c);
  }
  private on(e: FxEvent) {
    if (this.level < 3 || this.disposed) return;
    if (e.type === "land" || e.type === "impact") {
      if (e.x === undefined || e.y === undefined) return;
      const b = this.rect.get();
      const s = clamp((e.strength ?? 8) / 14, 0.3, 1.2), now = performance.now();
      const x = e.x - b.left, y = e.y - b.top;
      this.rings.push({ x, y, born: now, s });
      const n = Math.round(6 + 8 * s);
      for (let i = 0; i < n; i++) { const a = this.r() * TAU, v = 30 + this.r() * 90 * s; this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (this.heaven ? -10 : 40), born: now, life: 900 + this.r() * 900, kind: i % 2 }); }
    } else if (["straight", "full", "small", "bonus", "yacht", "win"].includes(e.type)) this.big = { kind: e.type, born: performance.now() };
    this.wake();
  }
  private wake() { if (!this.raf && !this.disposed) this.raf = requestAnimationFrame((n) => this.tick(n)); }
  private tick(now: number) {
    this.raf = 0;
    if (this.disposed) return;
    const moving = this.level >= 2;
    if (!moving && !this.dirty) return;
    // a light touch: the Canvas2D twin runs at ~30 fps and stops when nothing moves
    if (moving && this.last && now - this.last < 30) { this.raf = requestAnimationFrame((n) => this.tick(n)); return; }
    this.last = now; this.dirty = false;
    const t = moving ? (performance.now() - this.t0) / 1000 : 3.2;
    this.draw(t);
    if (moving) this.raf = requestAnimationFrame((n) => this.tick(n));
  }
  private draw(t: number) {
    const { g, w, h } = this;
    const f = this.frame();
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    const floor = this.baked();
    if (floor) g.drawImage(floor, 0, 0, w, h); else g.clearRect(0, 0, w, h);
    const now = performance.now();
    const heaven = this.heaven;
    const aff = affinity.get();
    if (this.level >= 2) {
      if (heaven) {
        const P = HEAVEN.sky[this.variant];
        // doves and feathers (over the game's floor, a gate seen from above, only the feathers)
        g.fillStyle = "#fff";
        for (let i = 0; i < (this.overlay ? 0 : 7); i++) {
          const a = t * (0.22 + 0.05 * i) + i * 1.9, cx = X(f, (-0.3 + (i < 4 ? 0 : 0.5))) + Math.cos(a) * (0.26 + 0.03 * i) * h, cy = Y(f, HORIZON + 0.13 + 0.06 * (i % 3)) - Math.sin(a * 1.3) * 0.09 * h;
          const s = h * 0.021, fl = Math.sin(t * 9.5 + i * 5.7), dir = Math.sin(a) > 0 ? -1 : 1;
          g.save(); g.translate(cx, cy); g.scale(dir, 1);
          g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.25, 0, 0, TAU); g.fill();
          g.beginPath(); g.arc(s * 0.5, -s * 0.12, s * 0.17, 0, TAU); g.fill();
          g.beginPath(); g.moveTo(-s * 0.1, 0); g.lineTo(-s * 0.1 - s * 0.2, -s * (0.6 + 0.4 * fl)); g.lineTo(s * 0.25, -s * 0.05); g.fill();
          g.restore();
        }
        for (let i = 0; i < 10; i++) {
          const spd = 0.016 + 0.006 * ((i * 7.3) % 1), yy = 1.08 - ((t * spd + ((i * 3.17) % 1)) % 1) * 1.2, xx = ((((i * 7.7) % 1) - 0.5) * 1.1) * w + w / 2 + Math.sin(t * 0.5 + i * 2.1) * 0.06 * h;
          g.save(); g.translate(xx, (1 - yy) * h); g.rotate(Math.sin(t * 0.7 + i) * 0.9 + i); g.fillStyle = "rgba(255,255,250,.85)"; g.beginPath(); g.ellipse(0, 0, h * 0.026, h * 0.007, 0, 0, TAU); g.fill(); g.restore();
        }
        g.globalAlpha = 0.07 + 0.04 * Math.sin(t * 0.9); g.fillStyle = P.gold;
        const sx = X(f, HEAVEN.sun[this.variant][0]), sy = Y(f, HEAVEN.sun[this.variant][1]);
        if (!this.overlay) { g.beginPath(); g.arc(sx, sy, h * 0.5, 0, TAU); g.fill(); }
        g.globalAlpha = 1;
      } else {
        const P = HELL.sky[this.variant];
        // breathing glow along the cracks
        g.save(); g.beginPath(); g.rect(0, Y(f, FLOOR_TOP), w, h); g.clip();
        g.strokeStyle = P.crack; g.lineWidth = Math.max(1.6, h * 0.005);
        for (let i = 0; i < this.segs.length; i++) { const s = this.segs[i]; g.globalAlpha = 0.25 + 0.2 * Math.sin(t * 0.8 + i * 0.9); g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke(); }
        g.restore(); g.globalAlpha = 1;
        // embers
        for (let i = 0; i < 46; i++) {
          const k = (i * 0.61803) % 1, x = ((k * 997) % 1) * w + Math.sin(t * 0.8 + i) * 6, y = h - (((t * (0.02 + 0.012 * (i % 3)) + k * 5) % 1.2) * h);
          g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + i * 5); g.fillStyle = P.ember; g.fillRect(x, y, 2, 2);
        }
        g.globalAlpha = 1;
        // winged shapes
        g.fillStyle = "#06030a";
        for (let i = 0; i < (this.overlay ? 0 : 4); i++) {
          const a = t * (0.16 + 0.03 * i) + i * 1.7, cx = X(f, -0.2 + 0.38 * (i % 2)) + Math.cos(a) * (0.3 + 0.05 * i) * f.hw * h * 0.5, cy = Y(f, HORIZON + 0.2 + 0.08 * i) - Math.sin(a * 1.4) * 0.06 * h;
          const s = h * (0.085 - 0.01 * i), fl = Math.sin(t * (3.2 + 0.4 * i) + i), dir = -Math.sin(a) < 0 ? -1 : 1;
          g.save(); g.translate(cx, cy); g.scale(dir, 1);
          g.beginPath(); g.ellipse(0, 0, s * 0.34, s * 0.1, 0, 0, TAU); g.fill();
          g.beginPath(); g.moveTo(0, -s * 0.05); g.lineTo(s * 0.4, -s * (0.95 + 0.25 * fl)); g.lineTo(s * 0.1, -s * 0.5); g.lineTo(-s * 0.2, -s * 0.8); g.lineTo(-s * 0.7, -s * 0.5); g.closePath(); g.fill();
          g.beginPath(); g.moveTo(-s * 0.3, 0); g.lineTo(-s * 0.95, s * 0.12); g.lineTo(-s * 0.3, s * 0.03); g.fill();
          g.fillStyle = "#ff4a2a"; g.fillRect(s * 0.42, -s * 0.1, 2, 2); g.fillStyle = "#06030a";
          g.restore();
        }
      }
    }
    if (this.level >= 3) {
      // a landing: one ring and a few sparks (heaven: gold, or ember under hell dice; hell: ember, or gold under heaven dice)
      const holy = heaven ? aff !== 2 : aff === 1;
      const col = holy ? "255,214,120" : "255,90,40";
      g.lineWidth = Math.max(1.5, h * 0.004);
      this.rings = this.rings.filter((r) => now - r.born < 1500);
      for (const r of this.rings) {
        const k = (now - r.born) / 1500;
        if (this.overlay) {   // D-1695: over the game's floor light stays where the die came down; nothing runs over the stone
          const R = 0.24 * h, lg = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, R); lg.addColorStop(0, `rgba(${col},${(1 - k) * (1 - k) * 0.6 * r.s})`); lg.addColorStop(1, `rgba(${col},0)`);
          g.fillStyle = lg; g.fillRect(r.x - R, r.y - R, R * 2, R * 2); continue;
        }
        g.strokeStyle = `rgba(${col},${(1 - k) * 0.85})`; g.beginPath(); g.arc(r.x, r.y, (0.04 + k * 0.28 * r.s) * h, 0, TAU); g.stroke();
      }
      this.sparks = this.sparks.filter((s) => now - s.born < s.life);
      for (const s of this.sparks) { const k = (now - s.born) / s.life, d = (now - s.born) / 1000; g.globalAlpha = 1 - k; g.fillStyle = heaven ? (s.kind ? "#fffbe8" : "#ffd878") : (s.kind ? "#ff7a2e" : "#ffd27a"); g.fillRect(s.x + s.vx * d, s.y + s.vy * d + (heaven ? 30 * d * d : -30 * d), 2.4, 2.4); }
      g.globalAlpha = 1;
      const bk = (now - this.big.born) / 2800;
      if (bk >= 0 && bk < 1 && this.overlay) drawHand(g, heaven, this.big.kind, bk * 2.8, w, h);
      else if (bk >= 0 && bk < 1) { g.globalAlpha = (1 - bk) * 0.4; g.fillStyle = heaven ? "#fff2c0" : "#ff3a1c"; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
    }
    if (this.level >= 3 && (this.rings.length || this.sparks.length || now - this.big.born < 2800)) this.dirty = true;
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.off(); this.ro.disconnect(); this.rect.dispose();
    this.canvas.remove();
  }
}
export const mountCelestialFallback = (tray: HTMLElement, id: string, level: number, variant: number, overlay = false) =>
  /^board\.(heaven|hell)(\.v[12])?$/.test(id) ? new CelestialCanvas(tray, id, level, variant, overlay) : null;
