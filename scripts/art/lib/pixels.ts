import type { Gray, Rgba } from "./types";

/** ART-PIPELINE-1: pure pixel operations on RGBA8 buffers (no image library). */

export const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};
const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth = (t: number) => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); };
export const blankRgba = (w: number, h: number, fill: [number, number, number, number] = [0, 0, 0, 0]): Rgba => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = fill[0]; data[i * 4 + 1] = fill[1]; data[i * 4 + 2] = fill[2]; data[i * 4 + 3] = fill[3]; }
  return { w, h, data };
};

// ---------- colour ----------
const SRGB = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export function toLab(r: number, g: number, b: number): [number, number, number] {
  const R = SRGB[r], G = SRGB[g], B = SRGB[b];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function fromLab(L: number, a: number, bb: number): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - bb / 200;
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const x = inv(fx) * 0.95047, y = inv(fy), z = inv(fz) * 1.08883;
  const R = 3.2406 * x - 1.5372 * y - 0.4986 * z, G = -0.9689 * x + 1.8758 * y + 0.0415 * z, B = 0.0557 * x - 0.204 * y + 1.057 * z;
  const gam = (c: number) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055; return clamp8(v * 255); };
  return [gam(R), gam(G), gam(B)];
}
export const deltaE = (p: [number, number, number], q: [number, number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

// ---------- background removal ----------
const ycc = (r: number, g: number, b: number): [number, number] => [128 - 0.168736 * r - 0.331264 * g + 0.5 * b, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b];

export type KeyOptions = {
  /** Chroma distance (0..~180) below which a pixel is fully background. */
  tolerance?: number;
  /** Width of the soft edge above the tolerance. */
  softness?: number;
  /** Colour spill removal strength at edges (0..1). */
  despill?: number;
  /** Isolated specks smaller than this many pixels are removed (fraction of the picture). */
  minIsland?: number;
};

/**
 * Removes a flat key colour: alpha from the chroma distance to the key (luma is ignored, so shaded key colour is still removed), edge pixels are
 * un-mixed from the key so no coloured halo stays, and small leftover specks are dropped.
 */
export function chromaKey(src: Rgba, keyHex: string, o: KeyOptions = {}): Rgba {
  const tol = o.tolerance ?? 38, soft = o.softness ?? 34, despill = o.despill ?? 0.85, minIsland = o.minIsland ?? 0.0004;
  const [kr, kg, kb] = hexToRgb(keyHex);
  const [kcb, kcr] = ycc(kr, kg, kb);
  const kn = Math.hypot(kcb - 128, kcr - 128) || 1;
  const kdx = (kcb - 128) / kn, kdy = (kcr - 128) / kn;
  const out = new Uint8Array(src.data);
  const n = src.w * src.h;
  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = out[i * 4], g = out[i * 4 + 1], b = out[i * 4 + 2];
    const [cb, cr] = ycc(r, g, b);
    const d = Math.hypot(cb - kcb, cr - kcr);
    alpha[i] = smooth((d - tol) / soft);
  }
  // pixels beside background: remove the key's share of the colour
  const edge = new Uint8Array(n);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const i = y * src.w + x;
    if (alpha[i] <= 0) continue;
    if (alpha[i] < 0.999) { edge[i] = 1; continue; }
    for (let dy = -2; dy <= 2 && !edge[i]; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= src.w || yy >= src.h) continue;
      if (alpha[yy * src.w + xx] < 0.5) { edge[i] = 1; break; }
    }
  }
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    if (a <= 0) { out[i * 4 + 3] = 0; continue; }
    let r = out[i * 4], g = out[i * 4 + 1], b = out[i * 4 + 2];
    if (a < 1) { r = (r - (1 - a) * kr) / a; g = (g - (1 - a) * kg) / a; b = (b - (1 - a) * kb) / a; }
    if (edge[i] && despill > 0) {
      const [cb, cr] = ycc(clamp8(r), clamp8(g), clamp8(b));
      const s = Math.max(0, (cb - 128) * kdx + (cr - 128) * kdy) * despill;
      if (s > 0) { // move the pixel's chroma away from the key direction and convert back
        const ncb = cb - s * kdx, ncr = cr - s * kdy;
        const Y = 0.299 * r + 0.587 * g + 0.114 * b;
        r = Y + 1.402 * (ncr - 128); g = Y - 0.344136 * (ncb - 128) - 0.714136 * (ncr - 128); b = Y + 1.772 * (ncb - 128);
      }
    }
    out[i * 4] = clamp8(r); out[i * 4 + 1] = clamp8(g); out[i * 4 + 2] = clamp8(b); out[i * 4 + 3] = clamp8(a * 255);
  }
  const res = { w: src.w, h: src.h, data: out };
  return dropIslands(res, Math.max(4, Math.round(n * minIsland)));
}

/** Keeps connected opaque regions of at least `minArea` pixels (4-connectivity on alpha > 24). */
export function dropIslands(img: Rgba, minArea: number): Rgba {
  const { w, h, data } = img;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const keep = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || data[s * 4 + 3] <= 24) continue;
    const comp: number[] = [];
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      comp.push(p);
      const x = p % w, y = (p / w) | 0;
      if (x > 0 && !seen[p - 1] && data[(p - 1) * 4 + 3] > 24) { seen[p - 1] = 1; stack.push(p - 1); }
      if (x < w - 1 && !seen[p + 1] && data[(p + 1) * 4 + 3] > 24) { seen[p + 1] = 1; stack.push(p + 1); }
      if (y > 0 && !seen[p - w] && data[(p - w) * 4 + 3] > 24) { seen[p - w] = 1; stack.push(p - w); }
      if (y < h - 1 && !seen[p + w] && data[(p + w) * 4 + 3] > 24) { seen[p + w] = 1; stack.push(p + w); }
    }
    if (comp.length >= minArea) for (const p of comp) keep[p] = 1;
  }
  const out = new Uint8Array(data);
  for (let i = 0; i < w * h; i++) if (!keep[i]) out[i * 4 + 3] = 0;
  return { w, h, data: out };
}

export function alphaBounds(img: Rgba, threshold = 8): [number, number, number, number] | null {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.data[(y * img.w + x) * 4 + 3] > threshold) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

export function crop(img: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const out = blankRgba(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = x + i, sy = y + j;
    if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) continue;
    const s = (sy * img.w + sx) * 4, d = (j * w + i) * 4;
    out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
  }
  return out;
}

/** Crops to the union of the visible areas of several pictures plus a transparent margin, so animation frames stay registered. */
export function unionTrim(frames: Rgba[], margin: number): Rgba[] {
  let box: [number, number, number, number] | null = null;
  for (const f of frames) {
    const b = alphaBounds(f);
    if (!b) continue;
    box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[0] + box[2], b[0] + b[2]) - Math.min(box[0], b[0]), Math.max(box[1] + box[3], b[1] + b[3]) - Math.min(box[1], b[1])] : b;
  }
  if (!box) return frames;
  const [x, y, w, h] = box;
  return frames.map((f) => crop(f, x - margin, y - margin, w + margin * 2, h + margin * 2));
}

/** Largest size that fits `w`x`h` into the box without enlarging past it, keeping the aspect ratio. */
export function fitBox(w: number, h: number, bw: number, bh: number): [number, number] {
  const k = Math.min(bw / w, bh / h);
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
/** The centred crop of a `w`x`h` picture with the aspect ratio of `tw`x`th`. */
export function coverCrop(w: number, h: number, tw: number, th: number): [number, number, number, number] {
  const ar = tw / th;
  if (w / h > ar) { const cw = Math.round(h * ar); return [Math.round((w - cw) / 2), 0, cw, h]; }
  const ch = Math.round(w / ar);
  return [0, Math.round((h - ch) / 2), w, ch];
}

// ---------- colour harmony ----------
/** Moves the picture's Lab mean/deviation towards the reference's (Reinhard transfer). `strength` 0..1; transparent pixels are left alone and ignored. */
export function colorTransfer(src: Rgba, ref: Rgba, strength: number): Rgba {
  const stats = (img: Rgba) => {
    let n = 0; const m = [0, 0, 0], s = [0, 0, 0];
    const step = Math.max(1, Math.floor((img.w * img.h) / 60000));
    for (let i = 0; i < img.w * img.h; i += step) {
      if (img.data[i * 4 + 3] < 200) continue;
      const l = toLab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
      for (let c = 0; c < 3; c++) { m[c] += l[c]; s[c] += l[c] * l[c]; }
      n++;
    }
    if (!n) return null;
    return { m: m.map((v) => v / n), s: s.map((v, c) => Math.sqrt(Math.max(1e-6, v / n - (m[c] / n) ** 2))) };
  };
  const a = stats(src), b = stats(ref);
  if (!a || !b || strength <= 0) return src;
  const out = new Uint8Array(src.data);
  for (let i = 0; i < src.w * src.h; i++) {
    if (out[i * 4 + 3] === 0) continue;
    const l = toLab(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]);
    const t = [0, 1, 2].map((c) => { const target = ((l[c] - a.m[c]) * Math.min(2, b.s[c] / a.s[c])) + b.m[c]; return l[c] + (target - l[c]) * strength; });
    const [r, g, bl] = fromLab(t[0], t[1], t[2]);
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = bl;
  }
  return { w: src.w, h: src.h, data: out };
}

export type PaletteEntry = { rgb: [number, number, number]; weight: number };
/** Dominant colours: 4 bits per channel histogram, greedy pick with a minimum Lab distance between picks. Only opaque pixels count. */
export function dominantPalette(img: Rgba, k = 6, minDelta = 14): PaletteEntry[] {
  const bins = new Map<number, number>();
  const step = Math.max(1, Math.floor((img.w * img.h) / 80000));
  let total = 0;
  for (let i = 0; i < img.w * img.h; i += step) {
    if (img.data[i * 4 + 3] < 200) continue;
    const key = ((img.data[i * 4] >> 4) << 8) | ((img.data[i * 4 + 1] >> 4) << 4) | (img.data[i * 4 + 2] >> 4);
    bins.set(key, (bins.get(key) ?? 0) + 1);
    total++;
  }
  const sorted = [...bins.entries()].sort((a, b) => b[1] - a[1]);
  const out: (PaletteEntry & { lab: [number, number, number] })[] = [];
  for (const [key, c] of sorted) {
    const rgb: [number, number, number] = [((key >> 8) & 15) * 17, ((key >> 4) & 15) * 17, (key & 15) * 17];
    const lab = toLab(...rgb);
    const near = out.find((p) => deltaE(p.lab, lab) < minDelta);
    if (near) near.weight += c / total;
    else if (out.length < k) out.push({ rgb, lab, weight: c / total });
    else { const nn = out.reduce((best, p) => (deltaE(p.lab, lab) < deltaE(best.lab, lab) ? p : best), out[0]); nn.weight += c / total; }
  }
  return out.map(({ rgb, weight }) => ({ rgb, weight })).sort((a, b) => b.weight - a.weight);
}

/** Mean distance (Lab) from each target colour to the picture's closest dominant colour, weighted equally; lower is closer. */
export function paletteDistance(palette: PaletteEntry[], targetHex: string[]): number {
  if (!palette.length || !targetHex.length) return 100;
  const labs = palette.map((p) => toLab(...p.rgb));
  let s = 0;
  for (const h of targetHex) { const t = toLab(...hexToRgb(h)); s += Math.min(...labs.map((l) => deltaE(l, t))); }
  return s / targetHex.length;
}
/** Symmetric closeness of two pictures' palettes (weighted nearest-colour distance, both ways). */
export function paletteGap(a: PaletteEntry[], b: PaletteEntry[]): number {
  if (!a.length || !b.length) return 100;
  const la = a.map((p) => toLab(...p.rgb)), lb = b.map((p) => toLab(...p.rgb));
  const one = (x: typeof la, wx: PaletteEntry[], y: typeof la) => x.reduce((s, c, i) => s + wx[i].weight * Math.min(...y.map((d) => deltaE(c, d))), 0) / (wx.reduce((s, p) => s + p.weight, 0) || 1);
  return (one(la, a, lb) + one(lb, b, la)) / 2;
}

// ---------- gray maps ----------
export const grayOf = (img: Rgba): Gray => { const d = new Uint8Array(img.w * img.h); for (let i = 0; i < d.length; i++) d[i] = clamp8(luma(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2])); return { w: img.w, h: img.h, data: d }; };

export function boxBlur(g: Gray, radius: number): Gray {
  if (radius < 1) return g;
  const { w, h } = g;
  const tmp = new Float32Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -radius; x <= radius; x++) acc += g.data[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * radius + 1);
      acc += g.data[y * w + Math.min(w - 1, x + radius + 1)] - g.data[y * w + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -radius; y <= radius; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = clamp8(acc / (2 * radius + 1));
      acc += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
    }
  }
  return { w, h, data: out };
}

export type DerivedMaps = { depth: Gray; roughness: Gray; emissive: Gray; interact: Gray };
/**
 * Support maps made from the picture itself (heuristics, not a model): depth = softly blurred brightness (brighter = higher), roughness = flat value
 * with highlights slightly smoother, emissive = saturated bright spots well above the local average, interact = the whole board / nothing / bright parts.
 * The lab shows them as "derived": the OWNER can replace any of them with a hand-made map.
 */
export function deriveMaps(img: Rgba, rule: { interact: "all" | "none" | "bright"; interactThreshold?: number; emissiveThreshold: number; roughness: number }): DerivedMaps {
  const gray = grayOf(img);
  const depth = boxBlur(boxBlur(gray, Math.max(2, Math.round(img.w / 200))), Math.max(2, Math.round(img.w / 200)));
  const local = boxBlur(gray, Math.max(6, Math.round(img.w / 40)));
  const n = img.w * img.h;
  const rough = new Uint8Array(n), emis = new Uint8Array(n), inter = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    rough[i] = clamp8(rule.roughness * 255 - (gray.data[i] > 200 ? 30 : 0));
    const lift = gray.data[i] - local.data[i];
    emis[i] = clamp8(smooth((lift - rule.emissiveThreshold * 0.5) / (rule.emissiveThreshold * 0.7)) * smooth((sat - 0.25) / 0.3) * 255);
    inter[i] = rule.interact === "all" ? 255 : rule.interact === "none" ? 0 : gray.data[i] >= (rule.interactThreshold ?? 120) ? 255 : 0;
  }
  return { depth, roughness: { w: img.w, h: img.h, data: rough }, emissive: { w: img.w, h: img.h, data: emis }, interact: { w: img.w, h: img.h, data: inter } };
}

// ---------- metrics ----------
/** Variance of the Laplacian on a grey copy (sharpness; low = blurry). */
export function sharpness(img: Rgba): number {
  const g = grayOf(img), { w, h } = g;
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const v = 4 * g.data[y * w + x] - g.data[y * w + x - 1] - g.data[y * w + x + 1] - g.data[(y - 1) * w + x] - g.data[(y + 1) * w + x];
    s += v; s2 += v * v; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

export function lumaStats(img: Rgba): { mean: number; std: number; clippedLow: number; clippedHigh: number } {
  let s = 0, s2 = 0, n = 0, lo = 0, hi = 0;
  for (let i = 0; i < img.w * img.h; i += 3) {
    if (img.data[i * 4 + 3] < 200) continue;
    const l = luma(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    s += l; s2 += l * l; n++; if (l < 4) lo++; if (l > 251) hi++;
  }
  if (!n) return { mean: 0, std: 0, clippedLow: 0, clippedHigh: 0 };
  return { mean: s / n, std: Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)), clippedLow: lo / n, clippedHigh: hi / n };
}

/** Detail energy (local gradient) inside the central ellipse divided by the energy outside it. Below 1 means the middle is quieter than the edges. */
export function centreCalm(img: Rgba): number {
  const g = grayOf(img), { w, h } = g;
  let inE = 0, inN = 0, outE = 0, outN = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const gx = g.data[y * w + x + 1] - g.data[y * w + x - 1], gy = g.data[(y + 1) * w + x] - g.data[(y - 1) * w + x];
    const e = Math.abs(gx) + Math.abs(gy);
    const nx = (x / w - 0.5) / 0.32, ny = (y / h - 0.5) / 0.32;
    if (nx * nx + ny * ny < 1) { inE += e; inN++; } else { outE += e; outN++; }
  }
  return inN && outN && outE > 0 ? inE / inN / (outE / outN) : 1;
}

export type AlphaStats = { coverage: number; semi: number; margin: number; islands: number; keyResidue: number };
/** Coverage (opaque share of the box), soft-edge share, transparent margin in px, number of separate parts, and key-coloured opaque pixels. */
export function alphaStats(img: Rgba, keyHex?: string): AlphaStats {
  const n = img.w * img.h;
  let opaque = 0, semi = 0, resid = 0;
  const [kr, kg, kb] = keyHex ? hexToRgb(keyHex) : [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = img.data[i * 4 + 3];
    if (a > 200) {
      opaque++;
      if (keyHex && Math.hypot(img.data[i * 4] - kr, img.data[i * 4 + 1] - kg, img.data[i * 4 + 2] - kb) < 60) resid++;
    } else if (a > 8) semi++;
  }
  const b = alphaBounds(img);
  const margin = b ? Math.min(b[0], b[1], img.w - (b[0] + b[2]), img.h - (b[1] + b[3])) : 0;
  // components
  const seen = new Uint8Array(n); let islands = 0; const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || img.data[s * 4 + 3] <= 24) continue;
    islands++; stack.push(s); seen[s] = 1; let size = 0;
    while (stack.length) {
      const p = stack.pop()!; size++;
      const x = p % img.w, y = (p / img.w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < img.w - 1 ? p + 1 : -1, y > 0 ? p - img.w : -1, y < img.h - 1 ? p + img.w : -1]) if (q >= 0 && !seen[q] && img.data[q * 4 + 3] > 24) { seen[q] = 1; stack.push(q); }
    }
    if (size < n * 0.0005) islands--;
  }
  return { coverage: opaque / n, semi: semi / n, margin, islands, keyResidue: opaque ? resid / opaque : 0 };
}

/** Mean difference across the wrap seam (left-right and top-bottom) divided by the mean difference of neighbouring columns/rows inside the picture. About 1 = seamless. */
export function seamRatio(img: Rgba): number {
  const g = grayOf(img), { w, h } = g;
  let seam = 0, inner = 0, ns = 0, ni = 0;
  for (let y = 0; y < h; y++) { seam += Math.abs(g.data[y * w] - g.data[y * w + w - 1]); ns++; const x = (w >> 1); inner += Math.abs(g.data[y * w + x] - g.data[y * w + x - 1]); ni++; }
  for (let x = 0; x < w; x++) { seam += Math.abs(g.data[x] - g.data[(h - 1) * w + x]); ns++; const y = (h >> 1); inner += Math.abs(g.data[y * w + x] - g.data[(y - 1) * w + x]); ni++; }
  const i = inner / ni || 0.5;
  return (seam / ns) / Math.max(0.5, i);
}

// ---------- resize / seamless ----------
/** Bilinear resize (area-averaged first when shrinking by more than 2x). Used by tests and as the fallback when the codec has no resizer. */
export function resize(src: Rgba, w: number, h: number): Rgba {
  let cur = src;
  while (cur.w > w * 2 || cur.h > h * 2) cur = halve(cur, Math.max(w, Math.ceil(cur.w / 2)), Math.max(h, Math.ceil(cur.h / 2)));
  if (cur.w === w && cur.h === h) return cur;
  const out = blankRgba(w, h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(cur.h - 1, Math.max(0, ((y + 0.5) * cur.h) / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(cur.h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(cur.w - 1, Math.max(0, ((x + 0.5) * cur.w) / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(cur.w - 1, x0 + 1), tx = fx - x0;
      const i00 = (y0 * cur.w + x0) * 4, i10 = (y0 * cur.w + x1) * 4, i01 = (y1 * cur.w + x0) * 4, i11 = (y1 * cur.w + x1) * 4;
      // premultiplied mix so transparent pixels do not bleed their colour
      const wts = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty], idx = [i00, i10, i01, i11];
      let a = 0, r = 0, g = 0, b = 0;
      for (let k = 0; k < 4; k++) { const al = cur.data[idx[k] + 3] * wts[k]; a += al; r += cur.data[idx[k]] * al; g += cur.data[idx[k] + 1] * al; b += cur.data[idx[k] + 2] * al; }
      const o = (y * w + x) * 4;
      if (a > 0) { out.data[o] = clamp8(r / a); out.data[o + 1] = clamp8(g / a); out.data[o + 2] = clamp8(b / a); }
      out.data[o + 3] = clamp8(a);
    }
  }
  return out;
}
function halve(src: Rgba, w: number, h: number): Rgba {
  const out = blankRgba(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx0 = Math.floor((x * src.w) / w), sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * src.w) / w)), sy0 = Math.floor((y * src.h) / h), sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * src.h) / h));
    let a = 0, r = 0, g = 0, b = 0, n = 0;
    for (let sy = sy0; sy < Math.min(src.h, sy1); sy++) for (let sx = sx0; sx < Math.min(src.w, sx1); sx++) { const i = (sy * src.w + sx) * 4, al = src.data[i + 3]; a += al; r += src.data[i] * al; g += src.data[i + 1] * al; b += src.data[i + 2] * al; n++; }
    const o = (y * w + x) * 4;
    if (a > 0) { out.data[o] = clamp8(r / a); out.data[o + 1] = clamp8(g / a); out.data[o + 2] = clamp8(b / a); }
    out.data[o + 3] = n ? clamp8(a / n) : 0;
  }
  return out;
}

/** Makes a picture wrap without a visible seam: near the edges it shows the picture rolled by half its size (whose edges meet), in the middle itself. */
export function makeSeamless(src: Rgba): Rgba {
  const { w, h } = src;
  const out = new Uint8Array(src.data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const mx = smooth(Math.min(x, w - 1 - x) / (w * 0.5)), my = smooth(Math.min(y, h - 1 - y) / (h * 0.5));
    const m = Math.sqrt(mx * my);
    const i = (y * w + x) * 4, j = (((y + (h >> 1)) % h) * w + ((x + (w >> 1)) % w)) * 4;
    for (let c = 0; c < 4; c++) out[i + c] = clamp8(src.data[i + c] * m + src.data[j + c] * (1 - m));
  }
  return { w, h, data: out };
}

/** Pastes `tile` into `dst` at (x, y), plain copy of all four channels (for sheets and atlases). */
export function paste(dst: Rgba, tile: Rgba, x: number, y: number) {
  for (let j = 0; j < tile.h; j++) for (let i = 0; i < tile.w; i++) {
    const dx = x + i, dy = y + j;
    if (dx < 0 || dy < 0 || dx >= dst.w || dy >= dst.h) continue;
    const s = (j * tile.w + i) * 4, d = (dy * dst.w + dx) * 4;
    dst.data[d] = tile.data[s]; dst.data[d + 1] = tile.data[s + 1]; dst.data[d + 2] = tile.data[s + 2]; dst.data[d + 3] = tile.data[s + 3];
  }
}

/** Grey copy of one channel group resized to the packed-map side (the lab packs the maps into one texture of at most 1024 px). */
export const MAP_SIDE = 1024;
