import { boxBlur, grayOf, makeSeamless } from "./pixels";
import type { AssetSpec, Rgba } from "./types";

/**
 * ART-PIPELINE-1 (12-22, after the first design review of all 33 candidates): the model draws an "overlay" as a whole picture, pale and full of rocks, shells and
 * creatures, and the engine lays it over the board with an additive, multiply or normal blend. That bleached every board at Lv.2/Lv.3, showed the picture's
 * own edges and repeated ghost objects. A layer must only carry light, shade or wisps: this turns whatever the model drew into exactly that.
 *
 *  - "add":      light on black (caustics, beams, sheen, glow). Black adds nothing.
 *  - "multiply": shade on white (leaf and curtain shadows, scanlines). White changes nothing.
 *  - "alpha":    a flat tint whose opacity is the pattern (foam, smoke, mist), so the board shows through everywhere else.
 *
 * The pattern is the picture's own fine structure (and, for non-tiling beams and glows, some of its broad shape) above a soft floor; flat tone and large
 * bodies fall below the floor and vanish. Non-tiling layers fade to nothing at the edges (no visible rectangle), tiling layers are made to wrap.
 */
export type LayerMode = "add" | "multiply" | "alpha";
export type LayerOptions = { mode: LayerMode; polarity: "light" | "dark"; tile: boolean; /** the picture already wraps (an earlier run made it seamless): do not blend it with itself again */ sealed?: boolean };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };

function percentile(values: ArrayLike<number>, p: number): number {
  const step = Math.max(1, Math.floor(values.length / 20000));
  const s: number[] = [];
  for (let i = 0; i < values.length; i += step) s.push(values[i]);
  s.sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
}

/** Which kind of layer a theme asset is, from how the engine blends it and what it shows. */
export function layerOptionsFor(spec: Pick<AssetSpec, "subject" | "tile" | "use">): LayerOptions {
  const blend = String(spec.use?.blend ?? "normal");
  const mode: LayerMode = blend === "add" || blend === "screen" ? "add" : blend === "multiply" ? "multiply" : "alpha";
  const dark = mode === "multiply" || (mode === "alpha" && /smoke|soot|dark|shadow/i.test(spec.subject));
  return { mode, polarity: dark ? "dark" : "light", tile: !!spec.tile };
}

/** A tiling layer is made to wrap first, then conditioned on a 3x3 tiling so the blur and the percentiles see no border, and the middle tile is kept. */
export function conditionLayer(src: Rgba, o: LayerOptions): Rgba {
  if (!o.tile) return conditionFlat(src, o);
  const s = o.sealed ? src : makeSeamless(src), { w, h } = s;
  const big: Rgba = { w: w * 3, h: h * 3, data: new Uint8Array(w * h * 36) };
  for (let ty = 0; ty < 3; ty++) for (let y = 0; y < h; y++) for (let tx = 0; tx < 3; tx++) {
    big.data.set(s.data.subarray(y * w * 4, (y + 1) * w * 4), ((ty * h + y) * w * 3 + tx * w) * 4);
  }
  const m = conditionFlat(big, o), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(m.data.subarray(((h + y) * w * 3 + w) * 4, ((h + y) * w * 3 + 2 * w) * 4), y * w * 4);
  return { w, h, data: out };
}

function conditionFlat(src: Rgba, o: LayerOptions): Rgba {
  const { w, h } = src;
  const g = grayOf(src);
  const L = new Uint8Array(w * h);
  for (let i = 0; i < L.length; i++) L[i] = o.polarity === "dark" ? 255 - g.data[i] : g.data[i];
  const r = Math.max(2, Math.round((o.tile ? Math.max(w, h) / 3 / 16 : Math.max(w, h) / 12)));
  const broad = boxBlur(boxBlur({ w, h, data: L }, r), r);
  const keepBroad = o.tile ? 0 : 0.8;
  const medBroad = percentile(broad.data, 0.5);
  const v = new Float32Array(w * h);
  for (let i = 0; i < v.length; i++) v[i] = Math.max(0, L[i] - broad.data[i] + keepBroad * (broad.data[i] - medBroad));
  const lo = percentile(v, 0.6), hi = percentile(v, 0.995), span = Math.max(8, hi - lo);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let t = Math.pow(clamp01((v[i] - lo) / span), o.tile ? 1.8 : 1.4);
    if (!o.tile) t *= smooth(Math.min(x, w - 1 - x) / (w * 0.14)) * smooth(Math.min(y, h - 1 - y) / (h * 0.14));
    v[i] = t;
  }

  // the tint: the hue of the picture's own highlights, pulled towards white; shade layers are neutral dark
  let tint: [number, number, number] = [28, 30, 34];
  if (o.polarity === "light") {
    const cut = percentile(g.data, 0.9);
    let n = 0; const m = [0, 0, 0];
    for (let i = 0; i < g.data.length; i++) if (g.data[i] >= cut) { n++; for (let c = 0; c < 3; c++) m[c] += src.data[i * 4 + c]; }
    const base = n ? m.map((s) => s / n) : [255, 255, 255];
    const peak = Math.max(1, ...base);
    tint = base.map((s) => Math.round((s / peak) * 255 * 0.65 + 255 * 0.35)) as [number, number, number];
  }

  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < v.length; i++) {
    const t = v[i];
    if (o.mode === "add") for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(tint[c] * t);
    else if (o.mode === "multiply") for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(255 - (255 - tint[c]) * t * 0.9);
    else for (let c = 0; c < 3; c++) out[i * 4 + c] = tint[c];
    out[i * 4 + 3] = o.mode === "alpha" ? Math.round(255 * t) : 255;
  }
  return { w, h, data: out };
}
