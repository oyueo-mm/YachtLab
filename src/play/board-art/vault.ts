import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng } from "./kit";

/**
 * 황금 보물창고 (board.gold_vault), COSMETIC-COLLECTION-4: a hoard of gold coins seen from above, with a few gems among them.
 *  Lv.1  the still hoard, one baked bitmap (`--art-vault`): hex-packed coins with rims and stamped faces, ruby and emerald here and there, warm light from the middle.
 *  Lv.2  the same hoard moving: a slanted band of lamp light crosses it, coins catch glints in turn, gold dust drifts through the light.
 *  Lv.3  the same hoard reacting: a landing knocks coins loose (they flip up and fall back with a glint) and sends a ring through the pile; a combo rains coins over the board.
 * Same 960×600 virtual space as the baked floor (centred on the tray, scaled by `--art-k`).
 */
export const VAULT_W = 960, VAULT_H = 600;
const R = 27, DX = R * 1.92, DY = R * 1.62;

function coin(g: CanvasRenderingContext2D, x: number, y: number, r: number, light: number, spin: number) {
  const ry = r * (0.86 + 0.14 * Math.cos(spin));
  const gr = g.createRadialGradient(x - r * 0.35, y - ry * 0.4, r * 0.1, x, y, r);
  const c0 = `hsl(${40 + light * 6},${70 + light * 14}%,${52 + light * 20}%)`, c1 = `hsl(${34 + light * 4},${72}%,${28 + light * 14}%)`;
  gr.addColorStop(0, c0); gr.addColorStop(1, c1);
  g.fillStyle = "#2a1802"; g.beginPath(); g.ellipse(x + 1.5, y + 2, r, ry, 0, 0, TAU); g.fill();
  g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill();
  g.lineWidth = 1.4; g.strokeStyle = "rgba(255,236,170,0.75)"; g.beginPath(); g.ellipse(x, y, r - 1, ry - 1, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  g.strokeStyle = "rgba(70,40,4,0.7)"; g.beginPath(); g.ellipse(x, y, r - 1, ry - 1, 0, Math.PI * 0.05, Math.PI * 0.95); g.stroke();
  g.strokeStyle = "rgba(255,230,150,0.35)"; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, r * 0.62, ry * 0.62, 0, 0, TAU); g.stroke();
  g.fillStyle = "rgba(90,52,6,0.55)";
  g.beginPath();
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * TAU) / 5 * 2, px = x + Math.cos(a) * r * 0.3, py = y + Math.sin(a) * ry * 0.3; i ? g.lineTo(px, py) : g.moveTo(px, py); }
  g.closePath(); g.fill();
}
function gem(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, hi: string) {
  g.fillStyle = "rgba(20,8,0,0.5)"; g.beginPath(); g.ellipse(x + 2, y + 3, r, r * 0.8, 0.3, 0, TAU); g.fill();
  const gr = g.createLinearGradient(x - r, y - r, x + r, y + r); gr.addColorStop(0, hi); gr.addColorStop(0.5, c); gr.addColorStop(1, "rgba(0,0,0,0.6)");
  g.fillStyle = gr; g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85); } g.closePath(); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 1; g.stroke();
  g.fillStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.3, r * 0.22, r * 0.12, -0.6, 0, TAU); g.fill();
}
/** Coin glint spots of the floor (fixed, chosen by the seed so the scene and the floor agree). */
const GLINTS: [number, number][] = (() => { const r = rng(311), out: [number, number][] = []; for (let i = 0; i < 16; i++) out.push([60 + r() * (VAULT_W - 120), 40 + r() * (VAULT_H - 80)]); return out; })();

export function vaultFloor(W = VAULT_W, H = VAULT_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const r = rng(77);
  g.fillStyle = "#2a1a05"; g.fillRect(0, 0, W, H);
  for (let row = -1; row * DY < H + R; row++) for (let col = -1; col * DX < W + R; col++) {
    const x = col * DX + (row & 1 ? DX / 2 : 0) + (r() - 0.5) * 7, y = row * DY + (r() - 0.5) * 6;
    const dist = Math.hypot(x - W / 2, y - H / 2) / (W * 0.6);
    coin(g, x, y, R + (r() - 0.5) * 3, clamp(1.1 - dist + (r() - 0.5) * 0.9, -0.4, 1.3), r() * TAU);
  }
  const gems: [number, string, string][] = [[0, "#c1122e", "#ff8a9c"], [1, "#0f9a5c", "#8fffc8"], [2, "#2a56d6", "#a9c4ff"]];
  for (let i = 0; i < 12; i++) { const [, c1, c2] = gems[i % 3]; gem(g, 70 + r() * (W - 140), 50 + r() * (H - 100), 9 + r() * 5, c1, c2); }
  const warm = g.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H / 2, W * 0.62);
  warm.addColorStop(0, "rgba(255,226,140,0.22)"); warm.addColorStop(0.5, "rgba(255,200,90,0)"); warm.addColorStop(1, "rgba(18,8,0,0.62)");
  g.fillStyle = warm; g.fillRect(0, 0, W, H);
  return c;
}

type Jolt = { x: number; y: number; t0: number; s: number };
type Flip = { x: number; y: number; vx: number; vy: number; t0: number; spin: number; life: number };
let starSpr: HTMLCanvasElement | null = null;
const star = () => {
  if (starSpr) return starSpr;
  const c = mk(40, 40), g = c.getContext("2d")!;
  g.translate(20, 20);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 20); gr.addColorStop(0, "rgba(255,250,220,1)"); gr.addColorStop(0.25, "rgba(255,226,150,0.5)"); gr.addColorStop(1, "rgba(255,226,150,0)");
  g.fillStyle = gr; g.fillRect(-20, -20, 40, 40);
  g.strokeStyle = "rgba(255,250,224,0.95)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-18, 0); g.lineTo(18, 0); g.moveTo(0, -18); g.lineTo(0, 18); g.stroke();
  return (starSpr = c);
};

export class VaultScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  envMs = 48;
  private w = 640; private h = 400; private k = 1;
  private jolts: Jolt[] = [];
  private flips: Flip[] = [];
  private glintAt: number[] = GLINTS.map(() => 0);
  private shower = { t0: 0, s: 0 };
  constructor(private budget: number) {}
  layout(w: number, h: number) { this.w = w; this.h = h; this.k = fit(w, h); }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    const fx = x / this.k - (this.w / this.k / 2 - VAULT_W / 2), fy = y / this.k - (this.h / this.k / 2 - VAULT_H / 2), t = now();
    this.jolts.push({ x: fx, y: fy, t0: t, s: clamp(s, 0.4, 1.3) * (kind === "land" ? 1 : 0.7) });
    if (this.jolts.length > 10) this.jolts.shift();
    const n = Math.round((kind === "land" ? 5 : 3) * clamp(s, 0.5, 1.2));
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU; this.flips.push({ x: fx, y: fy, vx: Math.cos(a) * (50 + Math.random() * 70) * s, vy: -90 - Math.random() * 90 * s, t0: t, spin: Math.random() * TAU, life: 0.9 }); }
    if (this.flips.length > 40) this.flips.splice(0, this.flips.length - 40);
    GLINTS.forEach((p, i) => { if (Math.hypot(p[0] - fx, p[1] - fy) < 160) this.glintAt[i] = t + 0.04 * i; });
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3 || kind === "small") return;
    const t = now();
    this.shower = { t0: t, s: kind === "yacht" || kind === "win" ? 1.2 : kind === "straight" ? 0.9 : 0.6 };
    const n = Math.round(22 * this.shower.s);
    for (let i = 0; i < n; i++) this.flips.push({ x: 60 + Math.random() * (VAULT_W - 120), y: -20 - Math.random() * 60, vx: (Math.random() - 0.5) * 40, vy: 60 + Math.random() * 120, t0: t + Math.random() * 0.7, spin: Math.random() * TAU, life: 1.5 });
    GLINTS.forEach((_, i) => (this.glintAt[i] = t + 0.05 * i));
  }
  busy() { const t = now(); return this.jolts.length > 0 || this.flips.length > 0 || (this.shower.s > 0 && t - this.shower.t0 < 2.2); }
  ambient(g: CanvasRenderingContext2D, _t: number, _dt: number) {
    const t = now(), VW = this.w / this.k, VH = this.h / this.k;
    g.save();
    g.scale(this.k, this.k);
    g.translate(VW / 2 - VAULT_W / 2, VH / 2 - VAULT_H / 2);
    const spr = star();
    if (this.level >= 2) {
      // a slanted band of lamp light crosses the hoard
      const p = (t % 8) / 8, x = -240 + p * (VAULT_W + 480);
      g.globalAlpha = 0.12; g.fillStyle = "#fff0c0";
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 90, 0); g.lineTo(x + 90 - VAULT_H * 0.5, VAULT_H); g.lineTo(x - VAULT_H * 0.5, VAULT_H); g.closePath(); g.fill();
      g.globalAlpha = 1;
      for (let i = 0; i < GLINTS.length; i++) {
        const [gx, gy] = GLINTS[i], near = Math.exp(-Math.pow((gx - gy * 0.5 - x) / 55, 2)), tw = Math.pow(Math.max(0, Math.sin(t * 1.1 + i * 2.7)), 30), a = Math.max(near, tw * 0.7, this.glintAt[i] <= t ? clamp(1 - (t - this.glintAt[i]) / 0.7, 0, 1) : 0);
        if (a > 0.06) { const s = 7 + 15 * a; g.globalAlpha = Math.min(1, a); g.drawImage(spr, gx - s, gy - s, s * 2, s * 2); }
      }
      // gold dust drifting up through the light
      const n = Math.round(14 * (this.budget || 1));
      g.fillStyle = "#ffe9a8";
      for (let i = 0; i < n; i++) {
        const sp = 10 + (i % 5) * 4, px = (i * 137 + t * sp * 0.6) % VAULT_W, py = VAULT_H - ((i * 89 + t * sp) % (VAULT_H + 40)) + 20;
        g.globalAlpha = 0.25 + 0.35 * Math.sin(t * 1.5 + i); g.fillRect(px, py, 1.8, 1.8);
      }
      g.globalAlpha = 1;
    }
    // Lv.3: a ring runs through the pile where a die landed
    this.jolts = this.jolts.filter((j) => t - j.t0 < 1.2);
    for (const j of this.jolts) {
      const a = t - j.t0, k = a / 1.2, rad = 14 + a * 140 * (0.6 + 0.5 * j.s);
      g.strokeStyle = "#fff0b3"; g.lineWidth = 2; g.globalAlpha = 0.6 * (1 - k); g.beginPath(); g.ellipse(j.x, j.y, rad, rad * 0.8, 0, 0, TAU); g.stroke();
      g.strokeStyle = "#7a5410"; g.lineWidth = 3; g.globalAlpha = 0.35 * (1 - k); g.beginPath(); g.ellipse(j.x, j.y, rad * 0.8, rad * 0.64, 0, 0, TAU); g.stroke();
      if (a < 0.3) { const s = 10 + 14 * j.s; g.globalAlpha = 1 - a / 0.3; g.drawImage(spr, j.x - s, j.y - s, s * 2, s * 2); }
    }
    g.globalAlpha = 1;
    // coins knocked loose flip up and fall back (or rain in a combo)
    this.flips = this.flips.filter((f) => t - f.t0 < f.life);
    for (const f of this.flips) {
      const a = t - f.t0;
      if (a < 0) continue;
      const x = f.x + f.vx * a, y = f.y + f.vy * a + 260 * a * a, k = a / f.life;
      g.globalAlpha = 1 - k * k;
      coin(g, x, y, 9, 0.9, f.spin + a * 14);
    }
    g.globalAlpha = 1;
    const oa = t - this.shower.t0;
    if (this.shower.s > 0 && oa < 2.2) blob(g, VAULT_W / 2, VAULT_H / 2, 200 + 260 * (oa / 2.2) * this.shower.s, "rgba(255,214,120,0.9)", 0.45 * (1 - oa / 2.2));
    else this.shower.s = 0;
    g.restore();
  }
}
