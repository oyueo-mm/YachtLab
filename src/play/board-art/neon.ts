import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng, rrect } from "./kit";

/**
 * 네온 (board.neon), BOARD-ART-1: a circuit board.
 *  Lv.1  a dark substrate with metal traces, solder pads and chip silhouettes — one baked bitmap (`--art-neon`, bake.ts);
 *        the canvas paints nothing that moves.
 *  Lv.2  signal pulses run along the traces and the pads light up one after another.
 *  Lv.3  a hit lights the nearest contact and the signal travels to the neighbouring circuits; a combo lights the whole
 *        board (a straight sweeps the traces, a yacht fires every chip).
 * The baked floor and the scene share one layout (`neonNet`) in a 960×600 virtual space centred on the tray centre — the CSS
 * scales the bitmap with the scene's scale (`--art-k`), so a pad drawn here sits exactly on the baked pad.
 */
export const NEON_W = 960, NEON_H = 600;
type Pad = { x: number; y: number; hot: number; nb: number[] };
type Edge = { a: number; b: number; pts: number[]; cum: number[]; len: number; col: number };
type Chip = { x: number; y: number; w: number; h: number; hot: number };
export type NeonNet = { pads: Pad[]; edges: Edge[]; chips: Chip[] };
const COLORS = ["#57dcff", "#ff70d4", "#b58cff"];
const RGBA = ["rgba(87,220,255,0.9)", "rgba(255,112,212,0.9)", "rgba(181,140,255,0.9)"];

export function neonNet(): NeonNet {
  const r = rng(83), step = 24, pads: Pad[] = [], edges: Edge[] = [];
  const chips: Chip[] = [
    { x: 120, y: 90, w: 120, h: 84, hot: 0 }, { x: 650, y: 60, w: 96, h: 96, hot: 0 },
    { x: 380, y: 250, w: 132, h: 80, hot: 0 }, { x: 150, y: 400, w: 84, h: 110, hot: 0 }, { x: 720, y: 380, w: 130, h: 90, hot: 0 },
  ];
  const inChip = (x: number, y: number) => chips.some((c) => x > c.x - 14 && x < c.x + c.w + 14 && y > c.y - 14 && y < c.y + c.h + 14);
  for (let i = 0, guard = 0; i < 40 && guard < 400; guard++) {
    const x = (2 + Math.floor(r() * (NEON_W / step - 4))) * step, y = (2 + Math.floor(r() * (NEON_H / step - 4))) * step;
    if (inChip(x, y) || pads.some((p) => Math.hypot(p.x - x, p.y - y) < 70)) continue;
    pads.push({ x, y, hot: 0, nb: [] });
    i++;
  }
  const link = (a: number, b: number) => {
    if (pads[a].nb.includes(b)) return;
    const A = pads[a], B = pads[b], hFirst = r() < 0.5;
    const pts = hFirst ? [A.x, A.y, B.x, A.y, B.x, B.y] : [A.x, A.y, A.x, B.y, B.x, B.y];
    const cum = [0];
    for (let i = 1; i < pts.length / 2; i++) cum.push(cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]));
    edges.push({ a, b, pts, cum, len: cum[cum.length - 1], col: Math.floor(r() * 3) });
    A.nb.push(edges.length - 1); B.nb.push(edges.length - 1);
  };
  pads.forEach((p, i) => {
    const order = pads.map((q, j) => ({ j, d: Math.hypot(q.x - p.x, q.y - p.y) })).filter((o) => o.j !== i).sort((u, v) => u.d - v.d);
    for (let k = 0; k < 2; k++) link(i, order[k].j);
  });
  return { pads, edges, chips };
}

/** The substrate, drawn once (bake.ts turns it into the CSS floor). */
export function neonFloor(W = NEON_W, H = NEON_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const net = neonNet(), r = rng(9);
  const bg = g.createRadialGradient(W * 0.62, H * 0.6, 30, W * 0.5, H * 0.5, W * 0.8);
  bg.addColorStop(0, "#2a1c3f"); bg.addColorStop(0.55, "#161431"); bg.addColorStop(1, "#0a0b17");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // faint board grid and a few ground-plane hatches
  g.strokeStyle = "rgba(120,200,255,0.05)"; g.lineWidth = 1; g.beginPath();
  for (let x = 0; x <= W; x += 24) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
  for (let y = 0; y <= H; y += 24) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
  g.stroke();
  // traces: a dark groove, then the metal line
  g.lineJoin = "round"; g.lineCap = "round";
  for (const e of net.edges) {
    const path = () => { g.beginPath(); g.moveTo(e.pts[0], e.pts[1]); for (let i = 1; i < e.pts.length / 2; i++) g.lineTo(e.pts[i * 2], e.pts[i * 2 + 1]); g.stroke(); };
    g.strokeStyle = "rgba(4,4,12,0.85)"; g.lineWidth = 6; path();
    g.strokeStyle = COLORS[e.col]; g.globalAlpha = 0.42; g.lineWidth = 2; path();
    g.globalAlpha = 0.16; g.lineWidth = 5; path();
    g.globalAlpha = 1;
  }
  // chips: dark body, metal rim, pin rows, a notch and a silk line
  for (const ch of net.chips) {
    for (let i = 0; i < 7; i++) { g.fillStyle = "#8d96b8"; g.fillRect(ch.x + 8 + (i * (ch.w - 16)) / 6 - 2, ch.y - 7, 4, 8); g.fillRect(ch.x + 8 + (i * (ch.w - 16)) / 6 - 2, ch.y + ch.h - 1, 4, 8); }
    for (let i = 0; i < 5; i++) { g.fillStyle = "#8d96b8"; g.fillRect(ch.x - 7, ch.y + 8 + (i * (ch.h - 16)) / 4 - 2, 8, 4); g.fillRect(ch.x + ch.w - 1, ch.y + 8 + (i * (ch.h - 16)) / 4 - 2, 8, 4); }
    const bd = g.createLinearGradient(ch.x, ch.y, ch.x + ch.w, ch.y + ch.h); bd.addColorStop(0, "#24253f"); bd.addColorStop(1, "#0d0e1f");
    g.fillStyle = bd; rrect(g, ch.x, ch.y, ch.w, ch.h, 6); g.fill();
    g.strokeStyle = "rgba(160,190,255,0.35)"; g.lineWidth = 1.5; rrect(g, ch.x + 0.5, ch.y + 0.5, ch.w - 1, ch.h - 1, 6); g.stroke();
    g.strokeStyle = "rgba(255,112,212,0.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(ch.x + 14, ch.y + ch.h * 0.5); g.lineTo(ch.x + ch.w - 14, ch.y + ch.h * 0.5); g.moveTo(ch.x + 14, ch.y + ch.h * 0.5 + 8); g.lineTo(ch.x + ch.w * 0.6, ch.y + ch.h * 0.5 + 8); g.stroke();
    g.fillStyle = "rgba(160,190,255,0.5)"; g.beginPath(); g.arc(ch.x + 11, ch.y + 11, 3, 0, TAU); g.fill();
  }
  // solder pads and vias
  for (const p of net.pads) {
    g.fillStyle = "#0b0c1a"; g.beginPath(); g.arc(p.x, p.y, 8, 0, TAU); g.fill();
    g.strokeStyle = "rgba(190,215,255,0.7)"; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 6, 0, TAU); g.stroke();
    g.fillStyle = "rgba(255,196,240,0.8)"; g.beginPath(); g.arc(p.x, p.y, 2, 0, TAU); g.fill();
  }
  for (let i = 0; i < 60; i++) { g.fillStyle = "rgba(190,215,255,0.22)"; g.beginPath(); g.arc(r() * W, r() * H, 1.4, 0, TAU); g.fill(); }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, "rgba(4,4,12,0)"); vg.addColorStop(1, "rgba(4,4,12,0.6)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

type Pulse = { e: number; s: number; dir: 1 | -1; v: number };
type Wave = { e: number; from: number; t0: number; dur: number };
const pointOn = (e: Edge, s: number): [number, number] => {
  let i = 1;
  while (i < e.cum.length - 1 && e.cum[i] < s) i++;
  const f = clamp((s - e.cum[i - 1]) / Math.max(0.001, e.cum[i] - e.cum[i - 1]), 0, 1);
  return [e.pts[i * 2 - 2] + (e.pts[i * 2] - e.pts[i * 2 - 2]) * f, e.pts[i * 2 - 1] + (e.pts[i * 2 + 1] - e.pts[i * 2 - 1]) * f];
};

export class NeonScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = false;
  private w = 640; private h = 400; private k = 1;
  private r = rng(31);
  private net = neonNet();
  private pulses: Pulse[] = [];
  private waves: Wave[] = [];
  private lit: { pad: number; t0: number; life: number; s: number }[] = [];
  private sweep = { t0: 0, kind: "" as "" | "straight" | "yacht" };
  private beat = 0;
  constructor(private budget: number) {
    this.reset();
  }
  private reset() {
    const n = Math.round(8 * Math.min(1, 0.5 + this.budget / 2));
    this.pulses = Array.from({ length: n }, (_, i) => ({ e: (i * 5) % this.net.edges.length, s: this.r() * 200, dir: this.r() < 0.5 ? 1 : -1, v: 90 + this.r() * 60 }));
  }
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h);
  }
  private moving() { return this.level >= 2; }
  roll() {}
  private nearestPad(x: number, y: number) {
    let best = 0, bd = 1e9;
    this.net.pads.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  /** A signal leaves `pad` and spreads over the circuits next to it, hop by hop. */
  private spread(pad: number, s: number, hops: number) {
    const t = now(), seen = new Set<number>([pad]);
    let front = [pad];
    this.lit.push({ pad, t0: t, life: 1.2 + s * 0.6, s });
    for (let h = 0; h < hops; h++) {
      const next: number[] = [];
      for (const p of front) for (const ei of this.net.pads[p].nb) {
        const e = this.net.edges[ei], o = e.a === p ? e.b : e.a;
        this.waves.push({ e: ei, from: p, t0: t + h * 0.16, dur: 0.16 + e.len / 700 });
        if (!seen.has(o)) { seen.add(o); next.push(o); this.lit.push({ pad: o, t0: t + (h + 1) * 0.16, life: 0.9 + s * 0.4, s }); }
      }
      front = next;
    }
    if (this.waves.length > 70) this.waves.splice(0, this.waves.length - 70);
    if (this.lit.length > 60) this.lit.splice(0, this.lit.length - 60);
  }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3) return;
    const pad = this.nearestPad(x / this.k - (this.w / this.k - NEON_W) / 2, y / this.k - (this.h / this.k - NEON_H) / 2);
    this.spread(pad, clamp(s, 0.3, 1.2), kind === "land" ? 3 : 2);
  }
  big(kind: "straight" | "full" | "small" | "bonus" | "yacht" | "win") {
    if (this.level < 3) return;
    const t = now();
    if (kind === "straight" || kind === "win") this.sweep = { t0: t, kind: "straight" };
    if (kind === "yacht" || kind === "win") { this.sweep = { t0: t, kind: "yacht" }; this.net.chips.forEach((c, i) => (c.hot = 1 + i * 0.12)); }
    if (kind === "full" || kind === "bonus") for (let i = 0; i < 3; i++) this.spread(Math.floor(this.r() * this.net.pads.length), 0.8, 2);
  }
  busy() {
    return this.waves.length > 0 || this.lit.length > 0 || this.sweep.kind !== "" || this.net.chips.some((c) => c.hot > 0);
  }
  ambient(g: CanvasRenderingContext2D, t0: number, dt: number) {
    const t = now(), m = this.moving(), slow = Math.min(dt, 0.05), net = this.net;
    g.save();
    g.scale(this.k, this.k);
    g.translate((this.w / this.k - NEON_W) / 2, (this.h / this.k - NEON_H) / 2); // the bitmap is centred on the tray
    // Lv.2: pulses along the traces, pads lit one after another
    if (m) {
      for (const p of this.pulses) {
        const e = net.edges[p.e];
        p.s += p.dir * p.v * slow;
        if (p.s > e.len || p.s < 0) {
          const pad = p.s > e.len ? e.b : e.a, opts = net.pads[pad].nb, ni = opts[Math.floor(this.r() * opts.length)], ne = net.edges[ni];
          p.e = ni; if (ne.a === pad) { p.dir = 1; p.s = 0; } else { p.dir = -1; p.s = ne.len; }
        }
        const [x, y] = pointOn(net.edges[p.e], p.s), col = RGBA[net.edges[p.e].col];
        blob(g, x, y, 10, col, 0.85);
        const [tx, ty] = pointOn(net.edges[p.e], clamp(p.s - p.dir * 14, 0, net.edges[p.e].len));
        blob(g, tx, ty, 6, col, 0.45);
      }
      const hot = Math.floor(t * 2.6) % net.pads.length;
      if (hot !== this.beat) { this.beat = hot; net.pads[hot].hot = 1; }
    }
    for (const p of net.pads) {
      if (p.hot > 0) { blob(g, p.x, p.y, 8 + 14 * p.hot, "rgba(255,196,240,0.9)", 0.15 + 0.7 * p.hot); p.hot = Math.max(0, p.hot - slow * 1.4); }
    }
    // Lv.3: lit contacts, the signal on its way, a sweep over the whole board
    this.lit = this.lit.filter((l) => t - l.t0 < l.life);
    for (const l of this.lit) { const a = t - l.t0; if (a < 0) continue; const k = 1 - a / l.life, p = net.pads[l.pad]; blob(g, p.x, p.y, 12 + 20 * l.s * k, "rgba(255,196,240,0.9)", 0.8 * k); }
    this.waves = this.waves.filter((w) => t - w.t0 < w.dur + 0.5);
    g.lineCap = "round"; g.lineWidth = 3;
    for (const w of this.waves) {
      const a = t - w.t0; if (a < 0) continue;
      const e = net.edges[w.e], f = clamp(a / w.dur, 0, 1), fwd = e.a === w.from, head = (fwd ? f : 1 - f) * e.len, tail = fwd ? Math.max(0, head - 60) : Math.min(e.len, head + 60);
      g.strokeStyle = COLORS[e.col]; g.globalAlpha = 0.9 * (1 - clamp((a - w.dur) / 0.5, 0, 1));
      const [hx, hy] = pointOn(e, head), [tx, ty] = pointOn(e, tail);
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx, hy); g.stroke();
      blob(g, hx, hy, 9, RGBA[e.col], 0.9 * g.globalAlpha);
    }
    g.globalAlpha = 1;
    if (this.sweep.kind) {
      const a = t - this.sweep.t0, dur = this.sweep.kind === "yacht" ? 1.6 : 1.1;
      if (a > dur) this.sweep.kind = "";
      else {
        const x = (a / dur) * (NEON_W + 160) - 80, fade = 1 - a / dur;
        g.fillStyle = "rgba(255,112,212,0.35)"; g.globalAlpha = fade; g.fillRect(x - 6, 0, 12, NEON_H);
        g.fillStyle = "rgba(87,220,255,0.3)"; g.fillRect(x - 40, 0, 34, NEON_H); g.globalAlpha = 1;
        for (const p of net.pads) if (Math.abs(p.x - x) < 24) p.hot = 1;
      }
    }
    for (const c of net.chips) {
      if (c.hot > 0) { const k = clamp(c.hot, 0, 1); c.hot = Math.max(0, c.hot - slow * 0.8); g.globalAlpha = 0.55 * k; g.strokeStyle = "#ff70d4"; g.lineWidth = 3; rrect(g, c.x, c.y, c.w, c.h, 6); g.stroke(); blob(g, c.x + c.w / 2, c.y + c.h / 2, c.w * 0.8, "rgba(255,112,212,0.9)", 0.35 * k); g.globalAlpha = 1; }
    }
    g.restore();
    void t0;
  }
}
