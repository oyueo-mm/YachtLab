import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, clamp, fbmFn, lerp, mk, now, rng, smooth, fit } from "./kit";

/**
 * 대리석 (board.marble), BOARD-FEEDBACK-1: one polished slab of stone.
 *  Lv.1  grey-violet stone with real veining (warped bands, a second finer family, mineral clouds) and a polished sheen —
 *        one baked bitmap (`--art-marble`, 960×600 centred on the tray). The veins stay at every level.
 *  Lv.2  the polish catches a slow band of light that travels over the slab, lighting the veins it crosses.
 *  Lv.3  + a hit lights the veins around it in a travelling ring (the same baked veins, not a second network).
 */
export const MARBLE_W = 960, MARBLE_H = 600;

/** Stone body and vein mask sampled from the same warped-band field, so the scene lights exactly the baked veins. */
function field(W: number, H: number, scale: number, veinsOnly: boolean) {
  const cw = Math.round(W * scale), ch = Math.round(H * scale);
  const c = mk(cw, ch), g = c.getContext("2d")!, img = g.createImageData(cw, ch), d = img.data;
  const cloud = fbmFn(11), warp = fbmFn(23), grain = fbmFn(37);
  let o = 0;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = px / scale, y = py / scale;
    const wx = warp(x * 0.0042, y * 0.0042, 4), wy = warp(x * 0.0042 + 9.1, y * 0.0042 + 4.7, 4);
    // main veins: bands of a warped diagonal ramp; the warp is strong so they wander and fork like real veining
    const t1 = (x * 0.0036 + y * 0.0030) + (wx - 0.5) * 1.9 + (wy - 0.5) * 0.7;
    const b1 = 1 - Math.abs(Math.sin(t1 * Math.PI));
    const t2 = (x * 0.0021 + y * 0.0048) + (wy - 0.5) * 2.4 + (wx - 0.5) * 0.8;
    const b2 = 1 - Math.abs(Math.sin(t2 * Math.PI));
    const fine = 1 - Math.abs(Math.sin((x * 0.021 - y * 0.013 + (wx - 0.5) * 7) * Math.PI));
    const wander = 0.55 + 0.45 * smooth(0.3, 0.7, cloud(x * 0.006 + 3, y * 0.006, 3)); // veins thin out and thicken along their length
    const v1 = (Math.pow(b1, 40) * 0.8 + Math.pow(b1, 9) * 0.22) * wander, v2 = Math.pow(b2, 55) * (1.1 - wander * 0.5) * 0.35 + Math.pow(b2, 10) * 0.1, v3 = Math.pow(fine, 90) * 0.18 * smooth(0.5, 0.8, cloud(x * 0.01 + 7, y * 0.01, 3));
    const soft = Math.pow(b1, 3) * 0.22 * wander + Math.pow(b2, 4) * 0.1;
    const vein = clamp(v1 + v2 * 0.8 + v3, 0, 1);
    if (veinsOnly) { d[o++] = 235; d[o++] = 228; d[o++] = 252; d[o++] = Math.round(255 * clamp(vein * 1.15, 0, 1)); continue; }
    const n = cloud(x * 0.011, y * 0.011, 5), gr = grain(x * 0.5, y * 0.5, 1) - 0.5;
    const tone = 0.5 + (n - 0.5) * 1.5 + gr * 0.06;
    let r = lerp(40, 82, tone), gg = lerp(41, 80, tone), b = lerp(55, 98, tone);
    r += soft * 70; gg += soft * 66; b += soft * 84;
    r = lerp(r, 214, vein * 0.78); gg = lerp(gg, 208, vein * 0.78); b = lerp(b, 236, vein * 0.78);
    d[o++] = r; d[o++] = gg; d[o++] = b; d[o++] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function marbleFloor(W = MARBLE_W, H = MARBLE_H, scale = 1) {
  const body = field(W, H, 1, false);
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.imageSmoothingEnabled = true;
  g.drawImage(body, 0, 0, W * scale, H * scale);
  g.scale(scale, scale);
  // polished sheen: a broad diagonal reflection and a darker rim — what makes it a slab, not a texture
  const sh = g.createLinearGradient(0, 0, W, H);
  sh.addColorStop(0, "rgba(255,255,255,0)"); sh.addColorStop(0.3, "rgba(255,255,255,0.0)"); sh.addColorStop(0.42, "rgba(240,236,255,0.11)"); sh.addColorStop(0.5, "rgba(240,236,255,0.03)"); sh.addColorStop(0.58, "rgba(240,236,255,0.08)"); sh.addColorStop(0.75, "rgba(255,255,255,0)");
  g.fillStyle = sh; g.fillRect(0, 0, W, H);
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.66); vg.addColorStop(0, "rgba(8,6,16,0)"); vg.addColorStop(1, "rgba(8,6,16,0.5)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Ring = { x: number; y: number; t0: number; s: number };

export class MarbleScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = true;
  envMs = 66;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private veins: HTMLCanvasElement | null = null;
  private scratch: HTMLCanvasElement | null = null;
  private rings: Ring[] = [];
  private r = rng(5);
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    if (!this.veins && this.level >= 2) setTimeout(() => this.ensure(), 0); // the vein mask is built once, off the first paint
  }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    if (kind === "impact" && s < 0.4) return;
    this.rings.push({ x: x / this.k, y: y / this.k, t0: now(), s: clamp(s, 0.35, 1.3) });
    if (this.rings.length > 6) this.rings.shift();
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3) return;
    const n = kind === "small" ? 1 : kind === "win" || kind === "yacht" ? 3 : 2;
    for (let i = 0; i < n; i++) this.rings.push({ x: this.VW * (0.3 + 0.4 * ((i + 0.5) / n)), y: this.VH * (0.35 + 0.3 * this.r()), t0: now() + i * 0.25, s: 1.2 });
  }
  busy() { return this.rings.length > 0; }
  private ensure() {
    if (!this.veins && typeof document !== "undefined") {
      this.veins = field(MARBLE_W, MARBLE_H, 0.4, true);
      this.scratch = mk(this.veins.width, this.veins.height);
    }
  }
  ambient(g: CanvasRenderingContext2D) {
    if (!this.moving() || !this.veins) return;
    const t = now(), VW = this.VW, VH = this.VH, veins = this.veins!, sc = this.scratch!, sg = sc.getContext("2d")!;
    g.save();
    g.scale(this.k, this.k);
    g.translate((VW - MARBLE_W) / 2, (VH - MARBLE_H) / 2);
    g.imageSmoothingEnabled = true;
    // Lv.2: a slow band of light crosses the slab; where it passes, the veins catch it
    const sw = sc.width, c = ((t * 26 * sw) / MARBLE_W % (sw * 1.9)) - sw * 0.27; // centre of the band in scratch px (the lean adds sh/2)
    sg.globalCompositeOperation = "source-over";
    sg.clearRect(0, 0, sc.width, sc.height);
    sg.drawImage(veins, 0, 0);
    sg.globalCompositeOperation = "destination-in";
    const gr = sg.createLinearGradient(c - sw * 0.25, 0, c + sw * 0.25, 0);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.5, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    sg.save();
    sg.setTransform(1, 0, -0.5, 1, 0, 0); // the band leans like the sheen
    sg.fillStyle = gr; sg.fillRect(c - sw * 0.27, 0, sw * 0.54, sc.height);
    sg.restore();
    sg.globalCompositeOperation = "source-over";
    g.globalAlpha = 0.3; g.drawImage(sc, 0, 0, MARBLE_W, MARBLE_H);
    // Lv.3: from a hit, light travels along the veins in a ring that widens and fades
    this.rings = this.rings.filter((r) => now() - r.t0 < 2.2);
    for (const r of this.rings) {
      const a = now() - r.t0;
      if (a < 0) continue;
      const cx = r.x - (VW - MARBLE_W) / 2, cy = r.y - (VH - MARBLE_H) / 2;
      const R = 30 + a * (130 + 70 * r.s), band = 34 + 20 * r.s, fade = 1 - a / 2.2;
      g.save();
      g.beginPath();
      g.arc(cx, cy, R + band, 0, TAU);
      g.arc(cx, cy, Math.max(0, R - band), 0, TAU, true);
      g.clip("evenodd");
      g.globalAlpha = 0.5 * fade * Math.min(1, a / 0.15);
      g.globalCompositeOperation = "lighter";
      g.drawImage(veins, 0, 0, MARBLE_W, MARBLE_H);
      g.restore();
    }
    g.restore();
    g.globalAlpha = 1;
  }
}
