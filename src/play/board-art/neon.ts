import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, fit, mk, now, rng, rrect } from "./kit";
import { layoutCircuit } from "./neon-layout";

/**
 * 네온 (board.neon), BOARD-ART-1, redrawn in NEON-REBUILD-1 (D-1400): the Canvas2D fallback of the black-glass circuit board (the WebGL2 board is nextgfx/scenes/neon.ts; both read the same
 * layout, board-art/neon-layout.ts). Same design, simpler lighting: glow comes from shadow blur in the baked floor, and the signals are drawn as moving blobs on the buses.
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
const COLORS = ["#ff4fcf", "#27d7ff", "#6dff8a"];
const RGBA = ["rgba(255,79,207,0.9)", "rgba(39,215,255,0.9)", "rgba(109,255,138,0.9)"];
/** The circuit of the WebGL2 board (NEON-REBUILD-1, D-1400) at the fallback's 960×600 space: same chips, buses and connectors, so both renderers are one design. */
const layout = () => layoutCircuit(NEON_W / NEON_H);

/** The wiring as a graph for the signals: chips and edge connectors are the nodes, every bus lane an edge. */
export function neonNet(): NeonNet {
  const L = layout(), S = NEON_H;
  const chips: Chip[] = L.chips.map((c) => ({ x: (c.cx - c.w / 2) * S, y: (c.cy - c.h / 2) * S, w: c.w * S, h: c.h * S, hot: 0 }));
  const pads: Pad[] = chips.map((c) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2, hot: 0, nb: [] }));
  const edges: Edge[] = [];
  const nodeAt = (x: number, y: number) => {
    const ci = chips.findIndex((c) => x > c.x - 16 && x < c.x + c.w + 16 && y > c.y - 16 && y < c.y + c.h + 16);
    if (ci >= 0) return ci;
    const ni = pads.findIndex((p, i) => i >= chips.length && Math.hypot(p.x - x, p.y - y) < 8);
    if (ni >= 0) return ni;
    pads.push({ x, y, hot: 0, nb: [] });
    return pads.length - 1;
  };
  for (const w of L.wires) {
    if (w.pts.length < 4) continue; // dead-end stubs are only drawn
    const pts: number[] = [];
    for (const p of w.pts) pts.push(p.x * S, p.y * S);
    const a = nodeAt(pts[0], pts[1]), b = nodeAt(pts[pts.length - 2], pts[pts.length - 1]);
    if (a === b) continue;
    const cum = [0];
    for (let i = 1; i < pts.length / 2; i++) cum.push(cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]));
    edges.push({ a, b, pts, cum, len: cum[cum.length - 1], col: w.net });
    pads[a].nb.push(edges.length - 1); pads[b].nb.push(edges.length - 1);
  }
  return { pads, edges, chips };
}

const rgb = (i: number) => COLORS[i];
/** The black-glass board, drawn once (bake.ts turns it into the CSS floor): lit traces over a glass groove, ceramic chips with die wiring, metal leads, vias, screws and the LED frame. */
export function neonFloor(W = NEON_W, H = NEON_H, scale = 1) {
  const c = mk(W * scale, H * scale), g = c.getContext("2d")!;
  g.scale(scale, scale);
  const L = layout(), S = H;
  const bg = g.createRadialGradient(W * 0.58, H * 0.46, 30, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, "#1c1236"); bg.addColorStop(0.5, "#0d0a20"); bg.addColorStop(1, "#07060f");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // a pane reflection: one crisp edge with a faint lighter side
  g.save(); g.globalAlpha = 0.5;
  const pane = g.createLinearGradient(W * 0.55, 0, W * 0.8, H); pane.addColorStop(0, "rgba(120,130,220,0.0)"); pane.addColorStop(0.5, "rgba(120,130,220,0.07)"); pane.addColorStop(1, "rgba(120,130,220,0.0)");
  g.fillStyle = pane; g.beginPath(); g.moveTo(W * 0.6, 0); g.lineTo(W * 0.78, 0); g.lineTo(W * 0.42, H); g.lineTo(W * 0.24, H); g.closePath(); g.fill(); g.restore();
  g.lineJoin = "round"; g.lineCap = "round";
  const poly = (pts: { x: number; y: number }[]) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x * S, p.y * S) : g.moveTo(p.x * S, p.y * S))); g.stroke(); };
  // the LED frame: a groove, then a strip that runs from cyan to pink around the pane
  g.strokeStyle = "rgba(0,0,8,0.85)"; g.lineWidth = 5; poly(L.frame);
  const fg = g.createLinearGradient(0, 0, W, H); fg.addColorStop(0, "#27d7ff"); fg.addColorStop(0.5, "#6a5cff"); fg.addColorStop(1, "#ff4fcf");
  g.save(); g.strokeStyle = fg; g.globalAlpha = 0.85; g.lineWidth = 1.6; g.shadowColor = "#7a8cff"; g.shadowBlur = 10; poly(L.frame); g.restore();
  // traces: an etched groove, a wide soft glow, the coloured line and a hot core
  for (const w of L.wires) {
    g.strokeStyle = "rgba(2,2,10,0.7)"; g.lineWidth = w.w * S * 2.1; poly(w.pts);
  }
  for (const w of L.wires) {
    g.save();
    g.strokeStyle = rgb(w.net); g.shadowColor = rgb(w.net); g.shadowBlur = 12; g.globalAlpha = 0.55; g.lineWidth = w.w * S * 1.05; poly(w.pts);
    g.restore();
    g.strokeStyle = rgb(w.net); g.lineWidth = w.w * S * 0.8; poly(w.pts);
    g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = w.w * S * 0.28; poly(w.pts);
  }
  // chips: ceramic with a bevel, the die and its wiring glowing in the chip's colour
  for (const ch of L.chips) {
    const x = (ch.cx - ch.w / 2) * S, y = (ch.cy - ch.h / 2) * S, w = ch.w * S, h = ch.h * S;
    g.fillStyle = "rgba(0,0,0,0.5)"; rrect(g, x - 5, y - 4, w + 10, h + 10, 9); g.fill();
    const bd = g.createLinearGradient(x, y, x + w, y + h); bd.addColorStop(0, "#34364f"); bd.addColorStop(0.5, "#191a2c"); bd.addColorStop(1, "#0d0e1b");
    g.fillStyle = bd; rrect(g, x, y, w, h, 7); g.fill();
    g.strokeStyle = "rgba(190,205,255,0.35)"; g.lineWidth = 1.2; rrect(g, x + 0.6, y + 0.6, w - 1.2, h - 1.2, 7); g.stroke();
    const di = (ch.main ? 0.075 : 0.05) * S;
    g.fillStyle = "rgba(8,8,18,0.8)"; rrect(g, x + di, y + di, w - 2 * di, h - 2 * di, 4); g.fill();
    g.save(); g.strokeStyle = rgb(ch.net); g.shadowColor = rgb(ch.net); g.shadowBlur = 8; g.lineWidth = 1.8;
    rrect(g, x + 0.017 * S, y + 0.017 * S, w - 0.034 * S, h - 0.034 * S, 5); g.stroke();
    rrect(g, x + di + 4, y + di + 4, w - 2 * di - 8, h - 2 * di - 8, 3); g.stroke();
    const iw = w - 2 * di - 20, ih = h - 2 * di - 20;
    if (ch.main) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { rrect(g, x + di + 10 + (iw / 3) * i + 2, y + di + 10 + (ih / 3) * j + 2, iw / 3 - 4, ih / 3 - 4, 2); g.stroke(); }
    else { const v = ch.w >= ch.h; rrect(g, x + di + 10, y + di + 10, v ? iw * 0.46 : iw, v ? ih : ih * 0.46, 2); g.stroke(); rrect(g, v ? x + di + 10 + iw * 0.54 : x + di + 10, v ? y + di + 10 : y + di + 10 + ih * 0.54, v ? iw * 0.46 : iw, v ? ih : ih * 0.46, 2); g.stroke(); }
    g.restore();
  }
  // metal leads, vias, capacitors, screws
  for (const p of L.pads) { const m = g.createLinearGradient(0, (p.y - p.hh) * S, 0, (p.y + p.hh) * S); m.addColorStop(0, "#c9d1f0"); m.addColorStop(1, "#6d7699"); g.fillStyle = m; rrect(g, (p.x - p.hw) * S, (p.y - p.hh) * S, p.hw * 2 * S, p.hh * 2 * S, 1.5); g.fill(); }
  for (const v of L.vias) { g.strokeStyle = "rgba(190,210,255,0.75)"; g.lineWidth = 1.8; g.beginPath(); g.arc(v.x * S, v.y * S, v.r * S, 0, TAU); g.stroke(); g.fillStyle = "rgba(255,196,240,0.8)"; g.beginPath(); g.arc(v.x * S, v.y * S, v.r * S * 0.35, 0, TAU); g.fill(); }
  for (const cp of L.caps) { g.fillStyle = "#2a2b40"; rrect(g, (cp.x - cp.hw) * S, (cp.y - cp.hh) * S, cp.hw * 2 * S, cp.hh * 2 * S, 2); g.fill(); }
  for (const sc of L.screws) { g.strokeStyle = "rgba(200,210,240,0.7)"; g.lineWidth = 2.4; g.beginPath(); g.arc(sc.x * S, sc.y * S, 7, 0, TAU); g.stroke(); g.fillStyle = "rgba(120,130,170,0.9)"; g.beginPath(); g.arc(sc.x * S, sc.y * S, 4.5, 0, TAU); g.fill(); }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, "rgba(4,4,12,0)"); vg.addColorStop(1, "rgba(4,4,12,0.55)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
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
    const nc = this.net.chips.length;
    this.net.pads.forEach((p, i) => {
      const c = i < nc ? this.net.chips[i] : null;
      const d = c ? Math.hypot(Math.max(c.x - x, 0, x - c.x - c.w), Math.max(c.y - y, 0, y - c.y - c.h)) : Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = i; }
    });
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
