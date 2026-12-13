import { mk, rng, TAU, clamp } from "./kit";

/**
 * 수묵 산수 v2 (INK-LANDSCAPE-2): the baked pictures of the ink-wash board, painted per pixel the way a wash is built up
 * (pale far range → the tall main massif with a waterfall → dark near cliff with a pine), not stamped from shapes.
 *  - `ink2Floor`   the landscape (Lv.1 still world), 5:4, hanji paper, wet-edge washes, dry-brush slope strokes (cun-fa), mist left as paper.
 *  - `ink2Masks`   what moves, one channel each, same framing: R waterfall, G valley mist, B stream / pool.
 *  - `ink2Cranes`  8 wing frames of a red-crowned crane in flight (4×2 atlas, each cell 128×96, faces right).
 * The shader (src/play/nextgfx/scenes/ink.ts) animates the masks and flies the cranes; nothing here moves.
 */
export const INK2_W = 1024, INK2_H = 512;
const W = INK2_W, H = INK2_H;
/** The composition lives in a 640-wide core centred in the 2:1 picture (a phone tray crops to it); the sides carry more range and the cliffs. */
const CORE = 640, OX = (W - CORE) / 2;
const X = (f: number) => OX + f * CORE;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Seeded value noise on a 256² lattice (fast; the lattice repeats every 256 cells, far beyond anything drawn here). */
function noise(seed: number) {
  const r = rng(seed), T = new Float32Array(256 * 256);
  for (let i = 0; i < T.length; i++) T[i] = r();
  const vn = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) << 8, y1 = ((yi + 1) & 255) << 8;
    const a = T[y0 + x0], b = T[y0 + x1], c = T[y1 + x0], d = T[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x: number, y: number, oct = 4) => {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * vn(x * f + i * 13.7, y * f + i * 7.3); n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  };
  return { vn, fbm };
}
const nk = noise(11);

/* ---------- geometry shared by the picture and the masks ---------- */
type Peak = readonly [number, number, number, number?];
/**
 * A ridgeline: a base height plus peaks (x and width in core units, height in H). Each peak is lopsided (its two flanks have different widths),
 * the distance to it is warped by noise so no flank is a straight cone, and crag noise rides on top.
 */
function ridgeFn(base: number, peaks: Peak[], jag: number, seed: number) {
  return (x: number) => {
    let h = 0;
    const warp = (nk.fbm(x * 0.011 + seed * 5, seed * 2.3, 3) - 0.5) * 70;
    let k = 0;
    for (const [px, ph, pw, pp] of peaks) {
      const asym = 0.62 + 0.8 * nk.vn(px * 9 + seed, seed * 1.7), dx = x - X(px) + warp * (0.5 + 0.5 * Math.sin(k * 2.1 + seed));
      h += ph * H * Math.exp(-Math.pow(Math.abs(dx) / (pw * 1.55 * CORE * (dx < 0 ? asym : 1.55 - asym)), pp ?? 1.75)); k++;
    }
    const j = (nk.fbm(x * 0.028 + seed * 7, seed * 3.1, 5) - 0.5) * jag * (0.3 + Math.min(1, h / (H * 0.14)));
    const step = (nk.fbm(x * 0.045 + seed * 3, seed, 2) - 0.5) * jag * 0.9 * Math.min(1, h / (H * 0.1));
    return base * H - h - j - step;
  };
}
const FAR = ridgeFn(0.56, [[-0.3, 0.22, 0.12], [-0.07, 0.15, 0.08], [0.12, 0.17, 0.09], [0.27, 0.2, 0.06], [0.4, 0.09, 0.06], [0.8, 0.2, 0.09], [0.94, 0.11, 0.05], [1.12, 0.22, 0.1], [1.32, 0.17, 0.09]], 12, 1);
const MID = ridgeFn(0.73, [[0.52, 0.52, 0.11, 1.5], [0.405, 0.27, 0.055], [0.67, 0.31, 0.075], [0.25, 0.23, 0.085], [0.1, 0.13, 0.06], [0.91, 0.2, 0.08], [-0.14, 0.28, 0.1], [-0.33, 0.2, 0.08], [1.1, 0.3, 0.09], [1.3, 0.21, 0.07]], 17, 2);
const NEAR_L = ridgeFn(0.93, [[0.255, 0.3, 0.055, 1.6], [0.2, 0.3, 0.1, 1.1], [0.05, 0.38, 0.12, 1.1], [0.33, 0.13, 0.04], [-0.2, 0.32, 0.12]], 10, 3);
const NEAR_R = ridgeFn(0.97, [[0.88, 0.27, 0.1, 1.1], [0.74, 0.1, 0.04], [1.12, 0.32, 0.11]], 9, 4);
const FALL_X = X(0.595), FALL_Y0 = MID(FALL_X) + 9, FALL_Y1 = 0.735 * H;
const fallCx = (y: number) => FALL_X + Math.sin(y * 0.045) * 1.6 + (y - FALL_Y0) * 0.016;
const fallHw = (y: number) => lerp(2.9, 7.6, smooth(FALL_Y0, FALL_Y1, y)) * (0.9 + 0.2 * nk.vn(y * 0.07, 3));
/** The stream: where it leaves the pool under the fall, wandering to the lower edge, widening toward the viewer. */
const STREAM: [number, number, number][] = [  // x as a fraction of the core
  [0.598, 0.738, 7], [0.625, 0.775, 12], [0.57, 0.815, 20], [0.47, 0.855, 28], [0.5, 0.905, 38], [0.57, 0.955, 48], [0.5, 1.04, 60]];
const streamAt = (x: number, y: number) => {
  let best = 1e9, bw = 6;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const [ax, ay, aw] = STREAM[i], [bx, by, bwid] = STREAM[i + 1];
    const A = [X(ax), ay * H], B = [X(bx), by * H], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
    const t = clamp(((x - A[0]) * dx + (y - A[1]) * dy) / L2, 0, 1), d = Math.hypot(x - (A[0] + dx * t), y - (A[1] + dy * t));
    if (d < best) { best = d; bw = lerp(aw, bwid, t); }
  }
  const wob = (nk.vn(x * 0.05 + 4, y * 0.05) - 0.5) * 4;
  return { d: best + wob, w: bw / 2 };
};

/* ---------- brush helpers ---------- */
/** A dry stroke: overlapping stamps whose density breaks up along the stroke. */
function dry(g: CanvasRenderingContext2D, r: () => number, x0: number, y0: number, x1: number, y1: number, w: number, rgb: string, alpha: number, gap = 0.2, taper = 0.6) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(4, Math.ceil(len / 1.1)), nx = -(y1 - y0) / (len || 1), ny = (x1 - x0) / (len || 1);
  g.fillStyle = rgb;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    if (r() < gap * (0.3 + f)) continue;
    const bend = Math.sin(f * Math.PI) * w * 0.4, ww = w * (1 - f * taper) * (0.7 + r() * 0.5);
    g.globalAlpha = alpha * (0.4 + r() * 0.6);
    g.beginPath(); g.ellipse(lerp(x0, x1, f) + nx * bend + (r() - 0.5) * w * 0.3, lerp(y0, y1, f) + ny * bend + (r() - 0.5) * w * 0.3, ww * (0.6 + r() * 0.3), ww * 0.5, Math.atan2(y1 - y0, x1 - x0), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}
function soft(g: CanvasRenderingContext2D, x: number, y: number, rad: number, rgb: [number, number, number], a: number) {
  const gr = g.createRadialGradient(x, y, 0, x, y, rad);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.5, `rgba(${rgb},${a * 0.45})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
}

const PAPER: [number, number, number] = [243, 238, 223];

async function paperCanvas(cw: number, ch: number, s: number, r: () => number) {
  const c = mk(cw, ch), g = c.getContext("2d")!, img = g.createImageData(cw, ch), d = img.data;
  let o = 0;
  for (let py = 0; py < ch; py++) {
    for (let px = 0; px < cw; px++) {
      const x = px / s, y = py / s;
      const m = nk.fbm(x * 0.005 + 20, y * 0.005, 3) - 0.5, f1 = nk.vn(x * 0.55 + 40, y * 0.06) - 0.5, f2 = nk.vn(x * 0.07 + 80, y * 0.5) - 0.5, sp = nk.vn(x * 1.7, y * 1.7) - 0.5;
      const t = m * 15 + (f1 + f2) * 9 + sp * 4;
      d[o++] = PAPER[0] + t; d[o++] = PAPER[1] + t; d[o++] = PAPER[2] + t * 1.25; d[o++] = 255;
    }
    if ((py & 63) === 63) await tick();
  }
  g.putImageData(img, 0, 0);
  g.save(); g.scale(s, s);
  // long hanji fibres, pale and dark
  g.lineCap = "round";
  for (let i = 0; i < 380; i++) {
    const x = r() * W, y = r() * H, a = r() * TAU, l = 8 + r() * 30;
    g.strokeStyle = r() < 0.55 ? "rgba(165,140,100,0.10)" : "rgba(255,252,240,0.30)"; g.lineWidth = 0.4 + r() * 0.5;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.restore();
  return c;
}

type Layer = { relief?: number; top: (x: number) => number; ink: [number, number, number]; dens: number; ridge: number; crack: number; facet: number; fogFrom: number; fogTo: number; fog: number; lean: number; seed: number; clip?: (x: number) => number };
/** One range of mountains as pixels: tone from the lit/shaded flank, broad wash patches, ridged cracks, a darker wet edge on the ridgeline, dissolving into mist at the foot. */
async function mountainLayer(cw: number, ch: number, s: number, L: Layer) {
  const c = mk(cw, ch), g = c.getContext("2d")!, img = g.createImageData(cw, ch), d = img.data;
  const topPx = new Float32Array(cw), slope = new Float32Array(cw);
  for (let px = 0; px < cw; px++) { const x = px / s; topPx[px] = L.top(x); slope[px] = (L.top(x + 12) - L.top(x - 12)) / 24; }
  for (let py = 0; py < ch; py++) {
    const y = py / s;
    for (let px = 0; px < cw; px++) {
      const t = topPx[px], depth = y - t;
      if (depth < -1) continue;
      const x = px / s, cov = clamp(depth + 1, 0, 1.6) / 1.6;
      const sd = L.seed;
      const n1 = nk.fbm(x * 0.017 + sd * 5 + y * 0.004 * L.lean, y * 0.0065 + sd, 4);
      // the flank light is read a little to the side, by the noise, so the line where light turns to shade wanders instead of standing on the apex
      const sl = slope[clamp(Math.round(px + (n1 - 0.5) * 70 * s), 0, cw - 1)], lit = clamp(0.55 - sl * 0.4, 0.15, 0.95);
      const n2 = nk.fbm(x * 0.055 + y * 0.02 * L.lean + sd * 3, y * 0.016 + sd * 2, 3);
      const cr = 1 - Math.abs(2 * nk.fbm(x * 0.03 + y * 0.012 * L.lean + sd * 9, y * 0.026 + sd * 4, 3) - 1);
      let ink = L.dens * (0.28 + 0.72 * (1 - lit)) * (0.45 + 1.05 * n1) * (0.8 + 0.4 * n2);
      ink += L.crack * Math.pow(cr, 3.2) * (0.35 + 0.65 * (1 - lit));
      if (L.relief) {
        const rk = (xx: number, yy: number) => nk.fbm(xx * 0.022 + sd * 2 + yy * 0.01 * L.lean, yy * 0.034 + sd * 4, 3);
        const h0 = rk(x, y), h1 = rk(x + 2.6, y + 2.6);
        ink *= 1 - L.relief * clamp((h1 - h0) * 16, -0.8, 0.8);   // light from the upper left: a face that rises toward the lower right is lit
      }
      if (L.facet > 0) { const f = nk.fbm(x * 0.021 + sd * 11, y * 0.034 + sd, 3), q = f * 0.5 + (Math.floor(f * 6) / 6) * 0.5; ink *= 1 + L.facet * (q - 0.45); }
      ink += L.ridge * smooth(7, 0, depth) * (0.5 + 0.7 * n2);
      const fog = smooth(L.fogFrom * H, L.fogTo * H, y) * L.fog;
      ink *= 1 - fog;
      if (ink < 0) ink = 0;
      const T = Math.exp(-ink * 2.1), o = (py * cw + px) * 4;
      // mix the ink colour with the paper by how much ink there is; the fog is paper too
      d[o] = L.ink[0] * (1 - T) + PAPER[0] * T; d[o + 1] = L.ink[1] * (1 - T) + PAPER[1] * T; d[o + 2] = L.ink[2] * (1 - T) + PAPER[2] * T;
      d[o + 3] = 255 * cov * (1 - fog * 0.55);
    }
    if ((py & 31) === 31) await tick();
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** A band of mist at one height: soft clumps, broken with noise, painted as paper-coloured haze over what lies behind. */
function mistBand(cw: number, ch: number, s: number, cy: number, thick: number, strength: number, seed: number) {
  const w = Math.round(cw / 2), h = Math.round(ch / 2), c = mk(w, h), g = c.getContext("2d")!, img = g.createImageData(w, h), d = img.data;
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const x = px * 2 / s, y = py * 2 / s;
    const yy = y - (nk.fbm(x * 0.008 + seed * 4, seed * 8, 3) - 0.5) * H * 0.16, band = Math.exp(-Math.pow((yy - cy * H) / (thick * H * (0.7 + 0.8 * nk.vn(x * 0.006 + seed, 2))), 2));
    const n = smooth(0.32, 0.75, nk.fbm(x * 0.006 + seed * 9, y * 0.022 + seed, 4)), n2 = smooth(0.4, 0.8, nk.fbm(x * 0.013 + seed * 3, y * 0.04 + 7, 3));
    const a = band * (0.35 * n + 0.65 * n * n2) * strength, o = (py * w + px) * 4;
    d[o] = 246; d[o + 1] = 242; d[o + 2] = 230; d[o + 3] = clamp(a, 0, 1) * 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function tinyPine(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, sz: number, a: number) {
  g.strokeStyle = `rgba(30,30,32,${a})`; g.lineWidth = Math.max(0.5, sz * 0.12);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * sz * 0.4, y - sz); g.stroke();
  for (let i = 0; i < 4; i++) { const yy = y - sz * (0.35 + i * 0.2), ww = sz * (0.55 - i * 0.08); g.fillStyle = `rgba(30,32,34,${a * 0.75})`; g.beginPath(); g.ellipse(x + (r() - 0.5) * sz * 0.2, yy, ww, sz * 0.09, (r() - 0.5) * 0.3, 0, TAU); g.fill(); }
}

async function strokesOn(g: CanvasRenderingContext2D, r: () => number, top: (x: number) => number, n: number, depthMax: number, ink: string, a: number, len: [number, number], w: number, lean: number) {
  g.globalCompositeOperation = "source-atop";
  for (let i = 0; i < n; i++) {
    if (i % 250 === 249) await tick();
    const x = r() * W, ty = top(x), y = ty + 4 + Math.pow(r(), 1.5) * depthMax, l = lerp(len[0], len[1], r());
    const sl = (top(x + 3) - top(x - 3)) / 6, dx = (lean + sl * 0.5 + (r() - 0.5) * 0.5) * l;
    const dark = 1 - clamp((y - ty) / depthMax, 0, 1);
    dry(g, r, x, y, x + dx, y + l, w, ink, a * (0.35 + 0.65 * dark), 0.3);
  }
  g.globalCompositeOperation = "source-over";
}


/** A weathered rock: a jagged silhouette filled from a pale lit top to a dark foot, a wet highlight, moss dots; sits in the picture, never outlined. */
function rock(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, w: number, h: number) {
  const n = 11, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = 0.78 + r() * 0.4; pts.push([x + Math.cos(a) * w * k, y + Math.sin(a) * h * k * (Math.sin(a) > 0 ? 0.55 : 1)]); }
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
  const gr = g.createLinearGradient(x - w * 0.4, y - h, x + w * 0.5, y + h * 0.6);
  gr.addColorStop(0, "rgba(128,134,140,0.96)"); gr.addColorStop(0.5, "rgba(52,56,62,0.97)"); gr.addColorStop(1, "rgba(22,24,28,0.98)");
  g.fillStyle = gr; g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 14; i++) dry(g, r, x + (r() - 0.5) * w * 1.5, y - h * 0.6 + r() * h, x + (r() - 0.5) * w * 1.5, y + r() * h, 0.9, "rgb(16,17,20)", 0.4, 0.3, 0.4);
  g.restore();
  dry(g, r, x - w * 0.7, y - h * 0.35, x + w * 0.2, y - h * 0.8, 1.1, "rgb(250,248,240)", 0.55, 0.3, 0.5);
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(16,18,18,${0.3 + r() * 0.4})`; g.beginPath(); g.arc(x + (r() - 0.5) * w * 1.1, y - h * 0.55 + r() * 2, 0.6 + r() * 1.1, 0, TAU); g.fill(); }
}

/** A pine on a cliff top: trunk and bark, boughs, tufts. `dir` mirrors it (-1 reaches left); `sc` scales it about its foot. */
function drawPine(g: CanvasRenderingContext2D, tx: number, baseY: number, sc: number, dir: number, seed: number) {
  g.save();
  g.translate(tx, baseY); g.scale(sc * dir, sc); g.translate(-tx, -baseY);
  const pr = rng(seed), ink = "rgb(20,20,22)";
  const trunk: [number, number][] = [[tx, baseY + 8], [tx + 5, baseY - 40], [tx - 4, baseY - 86], [tx + 14, baseY - 126], [tx + 36, baseY - 150]];
  for (let k = 0; k < trunk.length - 1; k++) {
    const [x0, y0] = trunk[k], [x1, y1] = trunk[k + 1];
    for (let m = 0; m < 4; m++) dry(g, pr, x0 + (m - 1.5) * 2.6, y0, x1 + (m - 1.5) * 2.2, y1, 4.6 - k * 0.7, ink, 0.55, 0.25, 0.25);
  }
  // bark: scaly plates, short crossing strokes along the trunk
  for (let i = 0; i < 150; i++) { const k = Math.floor(pr() * (trunk.length - 1)), t = pr(), x = lerp(trunk[k][0], trunk[k + 1][0], t) + (pr() - 0.5) * 10, y = lerp(trunk[k][1], trunk[k + 1][1], t); dry(g, pr, x - 2, y, x + 2.5, y - 2 - pr() * 4, 0.7, pr() < 0.3 ? "rgb(150,150,150)" : "rgb(8,8,10)", 0.5, 0.15, 0.2); }
  const tuft = (cx: number, cy: number, rad: number, a: number) => {
    soft(g, cx, cy, rad * 1.5, [26, 28, 30], 0.3 * a);
    // a tuft is layered: a pale wash cloud first, then needles in two weights so the mass has an inside and an edge
    for (let i = 0; i < 70; i++) { const ang = -Math.PI * (0.02 + 0.96 * pr()), l = rad * (0.2 + 0.55 * pr()); g.fillStyle = `rgba(40,44,46,${0.07 * a})`; g.beginPath(); g.ellipse(cx + Math.cos(ang) * l, cy + Math.sin(ang) * l * 0.55, rad * 0.22, rad * 0.12, ang, 0, TAU); g.fill(); }
    for (let i = 0; i < 190; i++) {
      const ang = -Math.PI * (0.02 + 0.96 * pr()), l = rad * (0.35 + 0.8 * Math.pow(pr(), 0.65)), x0 = cx + (pr() - 0.5) * rad * 0.45, y0 = cy + 2 + pr() * 3;
      g.strokeStyle = `rgba(18,20,20,${(0.22 + pr() * 0.55) * a})`; g.lineWidth = 0.45 + pr() * 0.5; g.lineCap = "round";
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + Math.cos(ang) * l * 0.5, y0 + Math.sin(ang) * l * 0.5 + 3, x0 + Math.cos(ang) * l, y0 + Math.sin(ang) * l * 0.62); g.stroke();
    }
  };
  const boughs: [number, number, number, number, number][] = [[trunk[1][0] + 2, trunk[1][1] + 4, 1, 64, 21], [trunk[2][0], trunk[2][1] + 6, 1, 76, 24], [trunk[2][0] - 2, trunk[2][1] - 14, -1, 46, 18], [trunk[3][0], trunk[3][1] + 2, 1, 58, 22], [trunk[4][0] - 2, trunk[4][1] + 2, 1, 40, 19]];
  for (const [bx, by, d, len, rad] of boughs) {
    dry(g, pr, bx, by, bx + d * len * 0.55, by - 11, 3.1, ink, 0.9, 0.12, 0.7);
    dry(g, pr, bx + d * len * 0.55, by - 11, bx + d * len, by - 4, 2.1, ink, 0.9, 0.12, 0.8);
    tuft(bx + d * len, by - 6, rad, 1); tuft(bx + d * len * 0.58, by - 16, rad * 0.72, 0.9);
  }
  tuft(trunk[4][0] + 12, trunk[4][1] - 10, 24, 1);
  g.restore();
}

export async function ink2Floor(scale = 1.6): Promise<HTMLCanvasElement> {
  const cw = Math.round(W * scale), ch = Math.round(H * scale), s = scale;
  const r = rng(61);
  const c = await paperCanvas(cw, ch, s, r), g = c.getContext("2d")!;
  const draw = (l: HTMLCanvasElement) => g.drawImage(l, 0, 0);
  const virt = () => { g.save(); g.scale(s, s); };

  // the sun: a pale wash disc with a bled edge, no outline
  virt();
  soft(g, X(0.325), H * 0.2, 90, [236, 205, 180], 0.4);
  g.fillStyle = "rgba(206,84,60,0.5)"; g.beginPath(); g.arc(X(0.325), H * 0.2, 21, 0, TAU); g.fill();
  soft(g, X(0.325), H * 0.2, 30, [206, 84, 60], 0.28);
  g.restore();

  // far range: pale, blue-grey, mostly mist
  const far = await mountainLayer(cw, ch, s, { top: FAR, ink: [120, 128, 136], dens: 0.34, ridge: 0.18, crack: 0.1, facet: 0, fogFrom: 0.52, fogTo: 0.62, fog: 0.97, lean: 0.6, seed: 1 });
  { const fg = far.getContext("2d")!; fg.save(); fg.scale(s, s); const rr = rng(5); await strokesOn(fg, rr, FAR, 420, 120, "rgb(110,118,126)", 0.17, [8, 20], 1.6, 0.3); fg.restore(); }
  draw(far); await tick();
  virt(); { const rr = rng(8); for (let i = 0; i < 42; i++) { const x = rr() * W; tinyPine(g, rr, x, FAR(x) + 3, 4 + rr() * 3, 0.28); } } g.restore();
  await tick(); g.drawImage(mistBand(cw, ch, s, 0.58, 0.07, 0.8, 1), 0, 0, cw, ch); await tick();
  await tick();

  // the massif: tall, steep, dark on the shaded side, torn into planes by cracks; the base is lost in mist
  const mid = await mountainLayer(cw, ch, s, { top: MID, ink: [38, 40, 44], dens: 0.66, ridge: 0.6, crack: 0.7, facet: 0.5, fogFrom: 0.6, fogTo: 0.76, fog: 0.96, lean: 0.9, seed: 2, relief: 0.6 });
  {
    const mg = mid.getContext("2d")!; mg.save(); mg.scale(s, s); const rr = rng(21);
    await strokesOn(mg, rr, MID, 2400, 210, "rgb(28,30,34)", 0.3, [10, 34], 1.7, 0.42);
    await strokesOn(mg, rr, MID, 800, 150, "rgb(60,64,70)", 0.2, [16, 44], 2.6, 0.3);
    // moss dots along the ridges, the way a painter marks vegetation
    mg.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 820; i++) { const x = rr() * W, y = MID(x) + 2 + Math.pow(rr(), 2.2) * 70; mg.fillStyle = `rgba(22,24,26,${0.35 + rr() * 0.45})`; mg.beginPath(); mg.ellipse(x, y, 0.8 + rr() * 1.6, 0.6 + rr() * 0.9, rr() * 3, 0, TAU); mg.fill(); }
    mg.restore();
  }
  draw(mid); await tick();
  virt(); { const rr = rng(33); for (let i = 0; i < 74; i++) { const x = rr() * W; if (x > FALL_X - 14 && x < FALL_X + 14) continue; tinyPine(g, rr, x, MID(x) + 4, 5 + rr() * 6, 0.55); } } g.restore();

  // the waterfall: paper left bare in a ragged ribbon, dark cliff either side, a pool of spray at the foot
  virt();
  {
    const fr = rng(77);
    for (let y = FALL_Y0 - 6; y < FALL_Y1 + 3; y += 1) {
      const cx = fallCx(y), hw = fallHw(y), up = smooth(FALL_Y0 - 6, FALL_Y0 + 16, y);
      g.fillStyle = `rgba(20,22,26,${0.55 * up})`; g.fillRect(cx - hw - 3.5, y, 4.5, 1.4); g.fillRect(cx + hw - 1, y, 4.5, 1.4);
      g.fillStyle = `rgba(250,248,240,${0.96 * up})`; g.fillRect(cx - hw, y, hw * 2, 1.4);
    }
    for (let i = 0; i < 38; i++) { const y = lerp(FALL_Y0 + 6, FALL_Y1 - 6, fr()), cx = fallCx(y), hw = fallHw(y), x = cx + (fr() - 0.5) * hw * 1.6; dry(g, fr, x, y, x + (fr() - 0.5) * 1.4, y + 10 + fr() * 22, 0.7, "rgb(140,150,160)", 0.35, 0.1, 0.2); }
    // a ledge where the water breaks
    const ly = lerp(FALL_Y0, FALL_Y1, 0.45); g.strokeStyle = "rgba(24,26,30,0.5)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(fallCx(ly) - fallHw(ly) - 5, ly + 1); g.quadraticCurveTo(fallCx(ly), ly + 4, fallCx(ly) + fallHw(ly) + 4, ly - 1); g.stroke();
    soft(g, fallCx(FALL_Y1), FALL_Y1 + 2, 52, [247, 244, 234], 0.95);
    soft(g, fallCx(FALL_Y1) - 22, FALL_Y1 + 8, 30, [247, 244, 234], 0.7);
    soft(g, fallCx(FALL_Y1) + 20, FALL_Y1 + 6, 28, [247, 244, 234], 0.7);
  }
  g.restore();
  await tick(); g.drawImage(mistBand(cw, ch, s, 0.72, 0.065, 0.85, 2), 0, 0, cw, ch); await tick();
  await tick();

  // ground and stream: a pale wash on the banks, the water left white with a few flow lines, dark rocks with moss
  virt();
  {
    const gr = rng(91), gw = g.createImageData(1, 1); void gw;
    g.save();
    const bank = g.createLinearGradient(0, H * 0.72, 0, H);
    bank.addColorStop(0, "rgba(120,124,126,0)"); bank.addColorStop(0.4, "rgba(110,114,116,0.2)"); bank.addColorStop(1, "rgba(70,74,78,0.36)");
    g.fillStyle = bank; g.fillRect(0, H * 0.72, W, H * 0.28);
    g.restore();
    // clear the water back to paper
    g.save(); g.globalCompositeOperation = "source-over";
    for (let y = H * 0.73; y <= H + 2; y += 1.2) for (let x = 0; x < W; x += 1.6) {
      const q = streamAt(x, y), a = 1 - smooth(q.w - 1.4, q.w + 2.6, q.d);
      if (a > 0.02) { g.fillStyle = `rgba(248,245,235,${a * 0.97})`; g.fillRect(x, y, 1.8, 1.4); }
    }
    g.restore();
    // banks: dark dry strokes along both edges, flow lines inside
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < STREAM.length - 1; k++) {
        const [ax, ay, aw] = STREAM[k], [bx, by, bw] = STREAM[k + 1];
        const x0 = X(ax) + side * (aw / 2 + 1), y0 = ay * H, x1 = X(bx) + side * (bw / 2 + 1), y1 = by * H;
        dry(g, gr, x0, y0, x1, y1, 1.7, "rgb(32,34,38)", 0.4, 0.4, 0.3);
      }
    }
    for (let i = 0; i < 70; i++) {
      const k = Math.floor(gr() * (STREAM.length - 1)), t = gr(), [ax, ay, aw] = STREAM[k], [bx, by, bw] = STREAM[k + 1];
      const cx = X(lerp(ax, bx, t)), cy = lerp(ay, by, t) * H, hw = lerp(aw, bw, t) * 0.38, dx = (gr() - 0.5) * hw * 1.4;
      dry(g, gr, cx + dx - 5, cy, cx + dx + 5, cy + 1.5, 0.7, "rgb(110,120,130)", 0.38, 0.1, 0.4);
    }
  }
  g.restore();
  await tick();

  // near ground left and right: dark cliffs with torn faces
  const nl = await mountainLayer(cw, ch, s, { top: NEAR_L, ink: [24, 25, 28], dens: 1.05, ridge: 0.9, crack: 1.1, facet: 0.8, fogFrom: 1.2, fogTo: 1.3, fog: 0, lean: 0.55, seed: 3, relief: 0.7 });
  { const lg = nl.getContext("2d")!; lg.save(); lg.scale(s, s); const rr = rng(41); await strokesOn(lg, rr, NEAR_L, 1400, 170, "rgb(14,15,18)", 0.34, [10, 30], 2.2, 0.35); await strokesOn(lg, rr, NEAR_L, 420, 120, "rgb(90,96,102)", 0.22, [8, 24], 1.4, 0.2); lg.restore(); }
  draw(nl);
  const nr = await mountainLayer(cw, ch, s, { top: NEAR_R, ink: [24, 25, 28], dens: 0.95, ridge: 0.8, crack: 1.0, facet: 0.8, fogFrom: 1.2, fogTo: 1.3, fog: 0, lean: -0.5, seed: 4, relief: 0.7 });
  { const lg = nr.getContext("2d")!; lg.save(); lg.scale(s, s); const rr = rng(43); await strokesOn(lg, rr, NEAR_R, 800, 120, "rgb(14,15,18)", 0.34, [10, 28], 2.1, -0.3); lg.restore(); }
  draw(nr);
  await tick();

  // the pines: a gnarled leaning trunk, boughs reaching over the valley, needles in dark rounded tufts. The left one is the hero, a smaller one answers from the right cliff.
  virt();
  drawPine(g, X(0.255), NEAR_L(X(0.255)) + 4, 1.2, 1, 5); await tick();
  { const rx = X(0.875); drawPine(g, rx, NEAR_R(rx) + 4, 0.7, -1, 9); }
  g.restore();
  // rocks where the water meets the land: at the foot of the fall and along the banks
  virt();
  { const rr = rng(57); for (const [fx, fy, w, h] of [[0.575, 0.742, 14, 9], [0.625, 0.745, 11, 7], [0.655, 0.79, 16, 10], [0.54, 0.83, 20, 12], [0.44, 0.87, 24, 14], [0.575, 0.9, 26, 15], [0.64, 0.95, 30, 17], [0.45, 0.965, 28, 15]] as const) rock(g, rr, X(fx), fy * H, w, h); }
  g.restore();

  // grasses at the foot of the cliffs and a few bamboo-like reeds by the water
  virt();
  { const rr = rng(13); for (let i = 0; i < 90; i++) { const x = rr() * W * 0.5, y = NEAR_L(x) + 2; if (y > H - 4 || y < H * 0.6) continue; const l = 4 + rr() * 9, a = -Math.PI / 2 + (rr() - 0.5) * 1.1; g.strokeStyle = `rgba(20,22,24,${0.35 + rr() * 0.4})`; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.6, x + Math.cos(a + 0.4) * l, y + Math.sin(a) * l); g.stroke(); } }
  g.restore();

  // final: the spray bleeds soft white over the foot of the fall once more, then an aged warm edge, the seal
  virt();
  soft(g, fallCx(FALL_Y1), FALL_Y1 - 4, 34, [248, 246, 238], 0.6);
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.38, W / 2, H / 2, W * 0.72); vg.addColorStop(0, "rgba(120,92,48,0)"); vg.addColorStop(1, "rgba(120,92,48,0.2)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(188,46,36,0.9)"; g.fillRect(X(0.76), H * 0.9, 20, 20);
  g.strokeStyle = "rgba(246,226,214,0.92)"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(X(0.76) + 4, H * 0.9 + 6); g.lineTo(X(0.76) + 16, H * 0.9 + 6); g.moveTo(X(0.76) + 10, H * 0.9 + 3.5); g.lineTo(X(0.76) + 10, H * 0.9 + 16); g.moveTo(X(0.76) + 4, H * 0.9 + 12); g.lineTo(X(0.76) + 16, H * 0.9 + 12); g.stroke();
  g.restore();
  return c;
}

/** R: waterfall (1 in the stream of water), G: mist that may drift (the valleys), B: stream and pool surface. 5:4 like the picture. Opaque. */
export async function ink2Masks(scale = 0.6): Promise<HTMLCanvasElement> {
  const cw = Math.round(W * scale), ch = Math.round(H * scale), c = mk(cw, ch), g = c.getContext("2d")!, img = g.createImageData(cw, ch), d = img.data;
  for (let py = 0; py < ch; py++) {
    const y = py / scale;
    for (let px = 0; px < cw; px++) {
      const x = px / scale, o = (py * cw + px) * 4;
      let R = 0;
      if (y > FALL_Y0 - 4 && y < FALL_Y1 + 2) { const hw = fallHw(y), dx = Math.abs(x - fallCx(y)); R = (1 - smooth(hw * 0.55, hw + 0.8, dx)) * smooth(FALL_Y0 - 4, FALL_Y0 + 14, y); }
      // mist: two valley bands and the cloud at the foot of the fall
      const yy = y - (nk.fbm(x * 0.008 + 3, 5, 3) - 0.5) * H * 0.16, b1 = Math.exp(-Math.pow((yy - H * 0.59) / (H * 0.075), 2)), b2 = Math.exp(-Math.pow((yy - H * 0.725) / (H * 0.07 * (0.7 + 0.8 * nk.vn(x * 0.006 + 1, 2))), 2));
      const foot = Math.exp(-(Math.pow((x - fallCx(FALL_Y1)) / 62, 2) + Math.pow((y - (FALL_Y1 - 2)) / 30, 2)));
      const nearCover = Math.max(smooth(-6, 10, y - NEAR_L(x)), smooth(-6, 10, y - NEAR_R(x)));
      const G = clamp(b1 * 0.9 + b2 * 1.0 + foot, 0, 1) * (1 - nearCover);
      let B = 0;
      if (y > H * 0.73) { const q = streamAt(x, y); B = 1 - smooth(q.w - 1.2, q.w + 1.4, q.d); }
      d[o] = R * 255; d[o + 1] = G * 255; d[o + 2] = B * 255; d[o + 3] = 255;
    }
    if ((py & 63) === 63) await tick();
  }
  g.putImageData(img, 0, 0);
  return c;
}

/* ---------- the crane ---------- */
export const CRANE_FRAMES = 8, CRANE_CELL_W = 192, CRANE_CELL_H = 144, CRANE_SCALE = 1.5;
/** A tapering feather: a quick curved blade from `(x0,y0)` to `(x1,y1)`, `w` wide at the root. */
function feather(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, bend: number, fill: string) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, mx = (x0 + x1) / 2 + nx * bend, my = (y0 + y1) / 2 + ny * bend;
  g.beginPath(); g.moveTo(x0 + nx * w, y0 + ny * w); g.quadraticCurveTo(mx + nx * w * 0.7, my + ny * w * 0.7, x1, y1); g.quadraticCurveTo(mx - nx * w * 0.7, my - ny * w * 0.7, x0 - nx * w, y0 - ny * w); g.closePath();
  g.fillStyle = fill; g.fill();
}
/**
 * One wing: a white covert panel along the spine (shoulder → tip, which lags the root by `lag` while the wing beats), a comb of grey-black secondaries
 * along the trailing edge, and fingered black primaries at the tip that curl up on the downstroke.
 */
function wing(g: CanvasRenderingContext2D, sx: number, sy: number, ang: number, lag: number, len: number, far: boolean) {
  const a0 = ang, a2 = ang - lag, pts: [number, number][] = [];
  let x = sx, y = sy;
  for (let i = 0; i <= 8; i++) { const a = a0 + (a2 - a0) * (i / 8) * (i / 8 * 0.5 + 0.5), step = len / 8; pts.push([x, y]); x += Math.cos(a) * step; y -= Math.sin(a) * step; }
  const nrm = (i: number) => { const p = pts[Math.min(8, i + 1)], q = pts[Math.max(0, i - 1)], dx = p[0] - q[0], dy = p[1] - q[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l] as const; };
  const wid = (i: number) => (1 - Math.pow(i / 8, 1.6)) * 7.5 * (i < 1 ? 0.6 : 1) + 1.4;
  const dark = far ? "rgba(58,58,64,0.88)" : "rgba(26,26,30,0.94)", mid = far ? "rgba(120,120,126,0.9)" : "rgba(86,86,92,0.92)";
  // secondaries first (behind the coverts): fan of blades leaving the trailing edge
  for (let i = 1; i <= 6; i++) { const n = nrm(i), w = wid(i), base = [pts[i][0] - n[0] * w * 0.6, pts[i][1] - n[1] * w * 0.6], l = 10 + (6 - i) * 0.9; feather(g, base[0], base[1], base[0] - n[0] * l + (pts[i][0] - pts[i - 1][0]) * 0.8, base[1] - n[1] * l + (pts[i][1] - pts[i - 1][1]) * 0.8, 1.7, 0.8, i % 2 ? dark : mid); }
  // coverts: the white panel
  g.beginPath();
  for (let i = 0; i <= 7; i++) { const n = nrm(i), w = wid(i); const px = pts[i][0] + n[0] * w * 0.35, py = pts[i][1] + n[1] * w * 0.35; i ? g.lineTo(px, py) : g.moveTo(px, py); }
  for (let i = 7; i >= 0; i--) { const n = nrm(i), w = wid(i); g.lineTo(pts[i][0] - n[0] * w * 0.75, pts[i][1] - n[1] * w * 0.75); }
  g.closePath(); g.fillStyle = far ? "rgba(214,212,204,0.97)" : "rgba(250,249,243,0.99)"; g.fill();
  g.strokeStyle = "rgba(36,36,40,0.72)"; g.lineWidth = 0.8; g.stroke();
  // primaries: five fingers fanned beyond the tip, curling up
  const tip = pts[8], pa = a2, curl = Math.max(0, Math.sin(Math.asin(clamp(lag / 0.62, -1, 1)))) * 0.35;
  for (let k = 0; k < 6; k++) {
    const aa = pa + (k - 2.5) * 0.16 + curl * (k / 5), l = 17 - Math.abs(k - 2) * 1.5;
    feather(g, tip[0] - Math.cos(pa) * 7, tip[1] + Math.sin(pa) * 7, tip[0] + Math.cos(aa) * l, tip[1] - Math.sin(aa) * l - k * 0.2, 1.5, -1.2 - curl * 4, far ? "rgba(26,26,30,0.85)" : "rgba(10,10,14,0.96)");
  }
}

function craneFrame(g: CanvasRenderingContext2D, t: number) {
  const bx = 58, by = 52, ph = t * TAU, up = (1 + Math.cos(ph)) / 2, ang = lerp(-0.85, 1.7, up), lag = Math.sin(ph) * 0.62;
  g.lineCap = "round"; g.lineJoin = "round";
  wing(g, bx + 5, by - 3, ang * 0.92 + 0.08, lag, 44, true);
  // legs: long, thin, trailing, the feet folded
  g.strokeStyle = "rgba(34,34,38,0.9)"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(bx - 14, by + 2); g.quadraticCurveTo(bx - 28, by + 4, bx - 42, by + 5); g.stroke();
  g.beginPath(); g.moveTo(bx - 14, by + 3); g.quadraticCurveTo(bx - 27, by + 7, bx - 39, by + 9); g.stroke();
  // tail: black fan
  for (let i = -2; i <= 2; i++) feather(g, bx - 15, by + i * 0.8, bx - 29, by + i * 2.2 + 1, 1.2, 0.6, "rgba(22,22,26,0.92)");
  // body: slim, tapering to the tail, white with a grey belly wash; neck an S curve
  g.beginPath(); g.moveTo(bx - 16, by + 1); g.bezierCurveTo(bx - 8, by - 6.5, bx + 10, by - 6.5, bx + 17, by - 2); g.bezierCurveTo(bx + 11, by + 5.5, bx - 8, by + 6, bx - 16, by + 1); g.closePath();
  g.fillStyle = "rgba(249,248,242,1)"; g.fill(); g.strokeStyle = "rgba(36,36,40,0.78)"; g.lineWidth = 0.85; g.stroke();
  g.fillStyle = "rgba(120,124,130,0.2)"; g.beginPath(); g.ellipse(bx - 1, by + 3.2, 13, 2.2, -0.05, 0, TAU); g.fill();
  g.strokeStyle = "rgba(249,248,242,1)"; g.lineWidth = 3.4;
  g.beginPath(); g.moveTo(bx + 13, by - 3); g.bezierCurveTo(bx + 21, by - 4, bx + 24, by - 9, bx + 31, by - 8); g.bezierCurveTo(bx + 34, by - 8, bx + 35, by - 10, bx + 37, by - 11); g.stroke();
  g.strokeStyle = "rgba(36,36,40,0.74)"; g.lineWidth = 0.75;
  g.beginPath(); g.moveTo(bx + 13, by - 5); g.bezierCurveTo(bx + 21, by - 6, bx + 24, by - 11, bx + 31, by - 10); g.moveTo(bx + 13, by - 1.2); g.bezierCurveTo(bx + 21, by - 2.2, bx + 24, by - 7, bx + 31, by - 6.4); g.stroke();
  // head: dark throat and cheek, red crown, long pale bill
  g.fillStyle = "rgba(250,249,243,1)"; g.beginPath(); g.ellipse(bx + 39, by - 11.5, 3.5, 2.4, -0.3, 0, TAU); g.fill(); g.strokeStyle = "rgba(36,36,40,0.78)"; g.lineWidth = 0.65; g.stroke();
  g.fillStyle = "rgba(22,22,26,0.9)"; g.beginPath(); g.ellipse(bx + 39.4, by - 10.6, 2.2, 1.2, -0.3, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(bx + 33, by - 9.4); g.quadraticCurveTo(bx + 36.5, by - 8.2, bx + 38, by - 10.2); g.quadraticCurveTo(bx + 36, by - 9.2, bx + 33.5, by - 8.2); g.fill();
  g.fillStyle = "rgba(206,36,30,0.97)"; g.beginPath(); g.ellipse(bx + 38.2, by - 13.6, 1.8, 1, -0.3, 0, TAU); g.fill();
  g.strokeStyle = "rgba(92,88,74,0.95)"; g.lineWidth = 1; g.beginPath(); g.moveTo(bx + 42, by - 12.2); g.lineTo(bx + 52, by - 14.6); g.stroke();
  wing(g, bx + 3, by - 2, ang, lag, 52, false);
}

export function ink2Cranes(): HTMLCanvasElement {
  const c = mk(CRANE_CELL_W * 4, CRANE_CELL_H * 2), g = c.getContext("2d")!;
  for (let i = 0; i < CRANE_FRAMES; i++) {
    g.save();
    g.translate((i % 4) * CRANE_CELL_W, Math.floor(i / 4) * CRANE_CELL_H);
    g.beginPath(); g.rect(0, 0, CRANE_CELL_W, CRANE_CELL_H); g.clip();
    g.scale(CRANE_SCALE, CRANE_SCALE);
    craneFrame(g, i / CRANE_FRAMES);
    g.restore();
  }
  return c;
}
