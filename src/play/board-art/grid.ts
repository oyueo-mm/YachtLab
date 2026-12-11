import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { clamp, fit, mk, now, rng } from "./kit";

/**
 * 네온 시티 (board.neon_grid), COSMETIC-COLLECTION-4: a night city seen from above, roads of pink and cyan light between dark blocks with lit windows.
 *  Lv.1  the still city, one baked bitmap (`--art-grid`): 8×6 blocks, neon edges, windows, a crossroads in the middle.
 *  Lv.2  the same city moving: cars of light run along the roads, signs flicker on some blocks, a scan line sweeps across.
 *  Lv.3  the same city reacting: a landing sends a ring of light along the roads (a diamond, because light follows the streets) and lights the blocks it passes; a combo floods the city with light.
 * Same 960×600 virtual space as the baked floor (centred on the tray, scaled by `--art-k`).
 */
export const GRID_W = 960, GRID_H = 600;
const CW = 120, CH = 100, INSET = 11;           // roads every 120 / 100 px; a block is the cell minus the inset
const COLS = GRID_W / CW, ROWS = GRID_H / CH;   // 8 × 6 blocks
const PINK = "#ff4fcf", CYAN = "#27d7ff";
type Block = { x: number; y: number; w: number; h: number; c: string; sign: boolean };
const BLOCKS: Block[] = (() => {
  const r = rng(404), out: Block[] = [];
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) out.push({ x: i * CW + INSET, y: j * CH + INSET, w: CW - INSET * 2, h: CH - INSET * 2, c: r() > 0.5 ? PINK : CYAN, sign: r() > 0.72 });
  return out;
})();

export function gridFloor(W = GRID_W, H = GRID_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(808);
  const bg = g.createRadialGradient(W * 0.6, H * 0.4, 40, W / 2, H / 2, W * 0.7);
  bg.addColorStop(0, "#1b1040"); bg.addColorStop(1, "#07040f"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // roads: a dark band with a faint dashed centre line
  g.strokeStyle = "rgba(120,200,255,0.18)"; g.lineWidth = 1; g.setLineDash([10, 12]);
  for (let i = 0; i <= COLS; i++) { g.beginPath(); g.moveTo(i * CW, 0); g.lineTo(i * CW, H); g.stroke(); }
  for (let j = 0; j <= ROWS; j++) { g.beginPath(); g.moveTo(0, j * CH); g.lineTo(W, j * CH); g.stroke(); }
  g.setLineDash([]);
  for (const b of BLOCKS) {
    g.fillStyle = "rgba(10,6,24,0.92)"; g.fillRect(b.x, b.y, b.w, b.h);
    g.shadowColor = b.c; g.shadowBlur = 10; g.strokeStyle = b.c; g.globalAlpha = 0.85; g.lineWidth = 1.6; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    g.shadowBlur = 0; g.globalAlpha = 1;
    // windows
    for (let wy = b.y + 10; wy < b.y + b.h - 8; wy += 11) for (let wx = b.x + 10; wx < b.x + b.w - 8; wx += 12) {
      if (r() > 0.46) continue;
      g.fillStyle = r() > 0.5 ? "rgba(255,226,150,0.85)" : r() > 0.5 ? "rgba(120,230,255,0.85)" : "rgba(255,130,220,0.85)"; g.fillRect(wx, wy, 5, 4);
    }
  }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(3,0,10,0.55)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Ring = { x: number; y: number; t0: number; s: number };
type Car = { road: number; horizontal: boolean; speed: number; off: number; c: string };
const CARS: Car[] = (() => { const r = rng(21), out: Car[] = []; for (let i = 0; i < 12; i++) { const horizontal = i % 2 === 0; out.push({ horizontal, road: horizontal ? 1 + Math.floor(r() * (ROWS - 1)) : 1 + Math.floor(r() * (COLS - 1)), speed: (60 + r() * 90) * (r() > 0.5 ? 1 : -1), off: r() * 2000, c: r() > 0.5 ? PINK : CYAN }); } return out; })();

export class GridScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 33;
  private w = 640; private h = 400; private k = 1;
  private rings: Ring[] = [];
  private flood = { t0: 0, s: 0 };
  constructor(private budget: number) {}
  layout(w: number, h: number) { this.w = w; this.h = h; this.k = fit(w, h); }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    this.rings.push({ x: x / this.k - (this.w / this.k / 2 - GRID_W / 2), y: y / this.k - (this.h / this.k / 2 - GRID_H / 2), t0: now(), s: clamp(s, 0.4, 1.3) * (kind === "land" ? 1 : 0.7) });
    if (this.rings.length > 8) this.rings.shift();
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    this.flood = { t0: now(), s: kind === "yacht" || kind === "win" ? 1.2 : kind === "straight" ? 0.9 : 0.6 };
  }
  busy() { const t = now(); return this.rings.length > 0 || (this.flood.s > 0 && t - this.flood.t0 < 2); }
  ambient(g: CanvasRenderingContext2D, _t: number, _dt: number) {
    const t = now(), VW = this.w / this.k, VH = this.h / this.k;
    g.save();
    g.scale(this.k, this.k);
    g.translate(VW / 2 - GRID_W / 2, VH / 2 - GRID_H / 2);
    g.globalCompositeOperation = "lighter";
    if (this.level >= 2) {
      // cars of light on the roads, with a short tail
      g.lineCap = "round";
      const n = Math.max(4, Math.round(CARS.length * Math.min(1, this.budget || 1)));
      for (let i = 0; i < n; i++) {
        const c = CARS[i], span = (c.horizontal ? GRID_W : GRID_H) + 120, pos = (((c.off + t * c.speed) % span) + span) % span - 60, dir = Math.sign(c.speed);
        const x0 = c.horizontal ? pos : c.road * CW, y0 = c.horizontal ? c.road * CH : pos, x1 = c.horizontal ? pos - dir * 26 : x0, y1 = c.horizontal ? y0 : pos - dir * 26;
        g.strokeStyle = c.c; g.lineWidth = 2.4; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x0, y0); g.stroke();
        g.lineWidth = 6; g.globalAlpha = 0.18; g.stroke();
      }
      // signs flicker on some blocks
      for (let i = 0; i < BLOCKS.length; i++) {
        const b = BLOCKS[i];
        if (!b.sign) continue;
        const f = 0.4 + 0.6 * Math.max(0, Math.sin(t * 2.2 + i * 1.9)) * (Math.sin(t * 17 + i) > -0.6 ? 1 : 0.2);
        g.strokeStyle = b.c; g.lineWidth = 2.2; g.globalAlpha = 0.55 * f; g.strokeRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6);
      }
      // a scan line sweeping across
      const sx = ((t * 70) % (GRID_W + 200)) - 100;
      const gr = g.createLinearGradient(sx - 40, 0, sx + 40, 0); gr.addColorStop(0, "rgba(39,215,255,0)"); gr.addColorStop(0.5, "rgba(39,215,255,0.16)"); gr.addColorStop(1, "rgba(39,215,255,0)");
      g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(sx - 40, 0, 80, GRID_H);
    }
    // Lv.3: light runs along the streets from where a die landed (a diamond: |dx| + |dy| = radius) and lights the blocks it passes
    this.rings = this.rings.filter((r) => t - r.t0 < 1.3);
    for (const r of this.rings) {
      const a = t - r.t0, k = a / 1.3, rad = 10 + a * 330 * (0.6 + 0.5 * r.s);
      for (const b of BLOCKS) {
        const d = Math.abs(b.x + b.w / 2 - r.x) + Math.abs(b.y + b.h / 2 - r.y), near = Math.exp(-Math.pow((d - rad) / 55, 2));
        if (near > 0.08) { g.strokeStyle = b.c; g.lineWidth = 2.4; g.globalAlpha = Math.min(1, near) * (1 - k); g.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); }
      }
      g.strokeStyle = PINK; g.lineWidth = 2; g.globalAlpha = 0.85 * (1 - k);
      g.beginPath(); g.moveTo(r.x, r.y - rad); g.lineTo(r.x + rad, r.y); g.lineTo(r.x, r.y + rad); g.lineTo(r.x - rad, r.y); g.closePath(); g.stroke();
      g.strokeStyle = CYAN; g.globalAlpha = 0.5 * (1 - k); const q = rad * 0.82;
      g.beginPath(); g.moveTo(r.x, r.y - q); g.lineTo(r.x + q, r.y); g.lineTo(r.x, r.y + q); g.lineTo(r.x - q, r.y); g.closePath(); g.stroke();
    }
    const fa = t - this.flood.t0;
    if (this.flood.s > 0 && fa < 2) {
      const k = fa / 2, rad = fa * 700;
      for (let i = 0; i < BLOCKS.length; i++) {
        const b = BLOCKS[i], d = Math.abs(b.x + b.w / 2 - GRID_W / 2) + Math.abs(b.y + b.h / 2 - GRID_H / 2), on = clamp((rad - d) / 120, 0, 1);
        if (on > 0) { g.strokeStyle = i % 2 ? PINK : CYAN; g.lineWidth = 3; g.globalAlpha = on * (1 - k) * (0.7 + 0.3 * Math.sin(t * 30 + i)) * this.flood.s; g.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); }
      }
    } else this.flood.s = 0;
    g.globalAlpha = 1;
    g.restore();
  }
}
