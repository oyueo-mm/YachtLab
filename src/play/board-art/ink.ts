import type { Scene, HitKind } from "../board-scene";
import { FX_TIERS, type FxTierParams } from "../../fx-quality";
import { TAU, blob, clamp, ease, fbmFn, fit, lerp, mk, now, rng, smooth } from "./kit";

/**
 * 수묵 산수 (board.ink_landscape), BOARD-FEEDBACK-1: an ink-wash landscape on rice paper.
 *  Lv.1  one baked bitmap (`--art-ink`, 960×600 centred on the tray): paper fibres, three layers of mountains (pale and
 *        far → dark and near) made of wash with dry-brush texture strokes along the slopes, mist between the layers,
 *        a pine and a red seal. Ink density does the depth — no outlines of simple shapes.
 *  Lv.2  mist drifts slowly between the ridges (two bands at different speeds, soft edges, never popping).
 *  Lv.3  + a few cranes cross, wings beating (the wing bends, it is never squashed), and a hit bleeds ink into the paper
 *        with a ragged, spreading edge; the cranes bend away from a hit.
 */
export const INK_W = 960, INK_H = 600;

/** A brush stroke: a run of overlapping soft stamps whose width follows `wf` and whose density breaks up (dry brush). */
function brush(g: CanvasRenderingContext2D, r: () => number, pts: number[][], wf: (t: number) => number, rgb: string, alpha: number, dry = 0) {
  const n = pts.length - 1;
  let len = 0;
  for (let i = 0; i < n; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  const steps = Math.max(8, Math.ceil(len / 1.4));
  g.fillStyle = rgb;
  for (let i = 0; i < steps; i++) {
    const f = i / steps, seg = Math.min(n - 1, Math.floor(f * n)), t = f * n - seg;
    const x = lerp(pts[seg][0], pts[seg + 1][0], t), y = lerp(pts[seg][1], pts[seg + 1][1], t), w = wf(f);
    if (dry && r() < dry * (0.3 + f * 0.7)) continue;
    g.globalAlpha = alpha * (0.35 + r() * 0.35);
    g.beginPath(); g.ellipse(x + (r() - 0.5) * w * 0.35, y + (r() - 0.5) * w * 0.35, w * (0.55 + r() * 0.3), w * (0.4 + r() * 0.2), r() * 0.6, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}

export function inkFloor(W = INK_W, H = INK_H, scale = 1) {
  const cw = W * scale, ch = H * scale, c = mk(cw, ch), g = c.getContext("2d")!;
  const img = g.createImageData(cw, ch), d = img.data, tone = fbmFn(5), fib = fbmFn(9);
  let o = 0;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = px / scale, y = py / scale;
    const n = (tone(x * 0.004, y * 0.004, 4) - 0.5) * 16, f = (fib(x * 0.6, y * 0.6, 2) - 0.5) * 9, f2 = (fib(x * 0.04, y * 1.4 + 3, 1) - 0.5) * 10;
    d[o++] = 241 + n + f + f2; d[o++] = 235 + n + f + f2; d[o++] = 218 + n * 1.3 + f + f2 * 0.8; d[o++] = 255;
  }
  g.putImageData(img, 0, 0);
  g.scale(scale, scale);
  const r = rng(61), ridge = fbmFn(33);
  // fibres
  g.strokeStyle = "rgba(150,130,90,0.09)"; g.lineWidth = 0.7;
  for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * H, a = r() * TAU, l = 6 + r() * 18; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 4, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  // sun / moon: a pale wash disc with a bleeding edge, no outline
  blob(g, W * 0.7, H * 0.22, 105, "rgba(230,190,160,1)", 0.28);
  g.fillStyle = "rgba(196,55,42,0.82)"; g.beginPath(); g.arc(W * 0.7, H * 0.22, 36, 0, TAU); g.fill();
  blob(g, W * 0.7, H * 0.22, 46, "rgba(196,55,42,1)", 0.25);
  // three mountain layers, far → near. Each is filled with a vertical wash, then textured with short slope strokes (cun-fa).
  const layers = [
    { base: 0.5, amp: 150, fq: 0.0042, seed: 1, col: [138, 138, 132], top: 0.24, bot: 0.04, ink: 0.18, strokes: 120 },
    { base: 0.66, amp: 150, fq: 0.0055, seed: 2, col: [86, 86, 82], top: 0.5, bot: 0.1, ink: 0.3, strokes: 240 },
    { base: 0.86, amp: 130, fq: 0.0075, seed: 3, col: [28, 27, 25], top: 0.82, bot: 0.3, ink: 0.55, strokes: 420 },
  ];
  for (const L of layers) {
    const topAt = (x: number) => H * L.base - Math.pow(Math.max(0, ridge(x * L.fq + L.seed * 9, L.seed, 4) - 0.28), 1.1) * L.amp * 2.3;
    const pts: number[][] = [];
    for (let x = -10; x <= W + 10; x += 5) pts.push([x, topAt(x)]);
    g.beginPath(); g.moveTo(-10, H + 10); for (const p of pts) g.lineTo(p[0], p[1]); g.lineTo(W + 10, H + 10); g.closePath();
    const gr = g.createLinearGradient(0, H * (L.base - 0.3), 0, H);
    gr.addColorStop(0, `rgba(${L.col},${L.top})`); gr.addColorStop(1, `rgba(${L.col},${L.bot})`);
    g.fillStyle = gr; g.fill();
    // wet edge: the ink gathers along the ridgeline
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.strokeStyle = `rgba(${L.col},${L.ink * 0.9})`; g.lineWidth = 2.2; g.lineJoin = "round"; g.stroke();
    // slope strokes: short, mostly vertical-leaning strokes below the ridge, darker toward the ridge, with dry breaks
    for (let i = 0; i < L.strokes; i++) {
      const x = r() * W, ty = topAt(x), y = ty + 6 + Math.pow(r(), 1.7) * (H - ty) * 0.55, len = 14 + r() * 32, lean = 0.25 + (ridge(x * 0.01, y * 0.01, 2) - 0.5) * 0.9;
      const dark = 1 - (y - ty) / ((H - ty) * 0.55 + 1);
      brush(g, r, [[x, y], [x + lean * len * 0.5, y + len * 0.5], [x + lean * len, y + len]], (t) => 2.2 * (1 - t * 0.7), `rgb(${L.col})`, L.ink * (0.3 + 0.55 * dark), 0.25);
    }
    // mist pooled between this layer and the next
    const my = H * (L.base + 0.07);
    const mg = g.createLinearGradient(0, my - 60, 0, my + 70);
    mg.addColorStop(0, "rgba(243,237,222,0)"); mg.addColorStop(0.5, "rgba(243,237,222,0.78)"); mg.addColorStop(1, "rgba(243,237,222,0)");
    g.fillStyle = mg; g.fillRect(0, my - 60, W, 130);
    // the mist is broken up so it reads as cloud, not a stripe
    for (let i = 0; i < 40; i++) blob(g, r() * W, my + (r() - 0.5) * 60, 40 + r() * 80, "rgba(243,237,222,1)", 0.12 + r() * 0.18);
  }
  // a pine at the lower left: a heavy leaning trunk, boughs, and needle tufts (soft dark mass with a fan of fine strokes)
  const tx = W * 0.07;
  brush(g, r, [[tx, H + 6], [tx + 16, H * 0.82], [tx + 4, H * 0.66], [tx + 30, H * 0.5], [tx + 52, H * 0.4]], (t) => 14 * (1 - t * 0.8), "rgb(24,22,20)", 1.1, 0.12);
  const tuft = (cx: number, cy: number, rad: number) => {
    blob(g, cx, cy, rad * 1.1, "rgba(24,22,20,1)", 0.28);
    for (let i = 0; i < 46; i++) { const a = -Math.PI * (0.05 + 0.9 * r()), l = rad * (0.5 + r() * 0.6); g.strokeStyle = `rgba(24,22,20,${0.35 + r() * 0.35})`; g.lineWidth = 0.8 + r() * 0.6; g.beginPath(); g.moveTo(cx, cy + 3); g.quadraticCurveTo(cx + Math.cos(a) * l * 0.5, cy + Math.sin(a) * l * 0.5 + 6, cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.75); g.stroke(); }
  };
  for (const [bx, by, dir, len, rad] of [[tx + 12, H * 0.74, 1, 120, 30], [tx + 6, H * 0.62, -1, 70, 24], [tx + 28, H * 0.52, 1, 105, 28], [tx + 50, H * 0.42, 1, 60, 22]] as const) {
    brush(g, r, [[bx, by], [bx + dir * len * 0.5, by - 14], [bx + dir * len, by - 6]], (t) => 4.5 * (1 - t * 0.8), "rgb(24,22,20)", 1, 0.12);
    tuft(bx + dir * len, by - 6, rad); tuft(bx + dir * len * 0.62, by - 12, rad * 0.75);
  }
  // a seal in the lower right corner
  g.fillStyle = "rgba(190,48,36,0.9)"; g.fillRect(W - 82, H - 78, 24, 24);
  g.strokeStyle = "rgba(246,226,214,0.9)"; g.lineWidth = 2; g.beginPath(); g.moveTo(W - 76, H - 72); g.lineTo(W - 64, H - 72); g.moveTo(W - 70, H - 74); g.lineTo(W - 70, H - 60); g.moveTo(W - 77, H - 64); g.lineTo(W - 63, H - 64); g.stroke();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.66); vg.addColorStop(0, "rgba(120,90,40,0)"); vg.addColorStop(1, "rgba(120,90,40,0.18)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return c;
}

let mistSpr: HTMLCanvasElement | null = null;
/** A mist band: soft clumps along a strip, faded to nothing at both ends (so a drifting band never shows an edge). */
function mistSprite() {
  if (mistSpr) return mistSpr;
  const W = 640, H = 110, c = mk(W, H), g = c.getContext("2d")!, r = rng(19);
  for (let i = 0; i < 26; i++) blob(g, 60 + r() * (W - 120), H / 2 + (r() - 0.5) * 26, 34 + r() * 46, "rgba(244,239,226,1)", 0.35 + r() * 0.35);
  g.globalCompositeOperation = "destination-in";
  const m = g.createLinearGradient(0, 0, W, 0); m.addColorStop(0, "rgba(0,0,0,0)"); m.addColorStop(0.25, "rgba(0,0,0,1)"); m.addColorStop(0.75, "rgba(0,0,0,1)"); m.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = m; g.fillRect(0, 0, W, H);
  return (mistSpr = c);
}

/** Ragged ink blot, baked once per size class: a few overlapping soft discs plus fingers reaching along the paper fibres. */
function blotSprite(seed: number) {
  const S = 128, c = mk(S, S), g = c.getContext("2d")!, r = rng(seed), f = fbmFn(seed);
  blob(g, S / 2, S / 2, 52, "rgba(18,16,14,1)", 0.35);
  // ink wicks outward unevenly along the paper fibres: stacked ragged polygons, each a little larger and paler
  for (let layer = 0; layer < 6; layer++) {
    const R = 10 + layer * 4.4, wob = 0.35 + layer * 0.05;
    g.beginPath();
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU, n = f(Math.cos(a) * 1.7 + layer * 0.9 + 4, Math.sin(a) * 1.7 + 4, 3), rr = R * (1 - wob * 0.5 + wob * n * 1.5); const x = S / 2 + Math.cos(a) * rr, y = S / 2 + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.fillStyle = `rgba(18,16,14,${0.2 - layer * 0.02})`; g.fill();
  }
  for (let i = 0; i < 10; i++) { const a = r() * TAU, d = 28 + r() * 22; blob(g, S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 2 + r() * 4, "rgba(18,16,14,1)", 0.4); }
  return c;
}
const blots: HTMLCanvasElement[] = [];

type Bird = { u: number; v: number; y: number; ph: number; sp: number; sz: number; dx: number; dy: number };
type Blot = { x: number; y: number; t0: number; s: number; k: number };

/** A crane in flight: body stroke, long neck and legs trailing, and two wings that bend as they beat (a polyline whose tip swings). */
function drawBird(g: CanvasRenderingContext2D, sz: number, flap: number, glide: number) {
  g.fillStyle = "rgba(24,22,20,0.9)"; g.strokeStyle = "rgba(24,22,20,0.9)"; g.lineCap = "round"; g.lineJoin = "round";
  // body and neck (a tapered stroke leaning forward), legs trailing behind
  g.beginPath(); g.ellipse(0, 0, 6.2 * sz, 2.2 * sz, 0, 0, TAU); g.fill();
  g.lineWidth = 1.5 * sz; g.beginPath(); g.moveTo(5 * sz, -0.4 * sz); g.quadraticCurveTo(10 * sz, -2 * sz, 13.5 * sz, -1.2 * sz); g.stroke();
  g.fillStyle = "rgba(190,48,36,0.9)"; g.beginPath(); g.arc(13.8 * sz, -1.3 * sz, 1.1 * sz, 0, TAU); g.fill();
  g.strokeStyle = "rgba(24,22,20,0.7)"; g.lineWidth = 0.8 * sz; g.beginPath(); g.moveTo(-5 * sz, 0.6 * sz); g.lineTo(-16 * sz, 1.6 * sz); g.stroke();
  // wings: shoulder → elbow → tip. The beat swings the elbow and tip up/down on a lag, so the wing flexes like a bird's
  g.fillStyle = "rgba(24,22,20,0.82)";
  for (const side of [-1, 1]) {
    const lift = flap * (1 - glide * 0.85), ex = 5 * sz, ey = (-7 * lift - 1) * sz * side * 0 - 6.5 * lift * sz, tx = 3 * sz, ty = (-15 * Math.sin(Math.asin(clamp(flap, -1, 1)) - 0.7) * (1 - glide * 0.85) - 1) * sz;
    const zs = side; // the near wing (side 1) is drawn toward the viewer (down the board), the far wing mirrors it
    g.beginPath();
    g.moveTo(-1 * sz, 0);
    g.quadraticCurveTo(ex * 0.6, zs * (ey - 1) , ex + 3 * sz, zs * ey * 1.0);
    g.quadraticCurveTo(tx + 6 * sz, zs * (ty - 3 * sz), tx - 4 * sz, zs * ty);
    g.quadraticCurveTo(ex - 6 * sz, zs * (ey * 0.55), -4 * sz, zs * 1.2 * sz);
    g.closePath(); g.fill();
  }
}

export class InkScene implements Scene {
  quality: FxTierParams = FX_TIERS[0];
  clock = 0;
  level = 3;
  lv2Hits = false;
  calmReactions = true;
  envMs = 50;
  private w = 640; private h = 400; private k = 1; private VW = 640; private VH = 400;
  private r = rng(23);
  private blots: Blot[] = [];
  private birds: Bird[] = [];
  private flock = { t0: -99 };
  private push: { x: number; y: number; t0: number; s: number }[] = [];
  constructor(private budget: number) {}
  layout(w: number, h: number) {
    this.w = w; this.h = h; this.k = fit(w, h); this.VW = w / this.k; this.VH = h / this.k;
    const r = rng(4);
    this.birds = Array.from({ length: 4 }, (_, i) => ({ u: -i * 0.035, v: 0, y: 0.12 + 0.05 * i + r() * 0.03, ph: r() * 6, sp: 0.03, sz: 0.9 + r() * 0.3, dx: 0, dy: 0 }));
  }
  private moving() { return this.level >= 2; }
  hit(x: number, y: number, s: number, kind: HitKind) {
    if (this.level < 3 || (kind === "impact" && s < 0.35)) return;
    x /= this.k; y /= this.k;
    this.blots.push({ x, y, t0: now(), s: clamp(s, 0.35, 1.3), k: Math.floor(this.r() * 3) });
    if (this.blots.length > 7) this.blots.shift();
    this.push.push({ x, y, t0: now(), s });
    if (this.push.length > 4) this.push.shift();
  }
  big() { if (this.level >= 3) this.flock.t0 = now(); }
  busy() { return this.blots.length > 0; }
  ambient(g: CanvasRenderingContext2D, _t: number, dt: number) {
    if (!this.moving()) return;
    const t = now(), slow = Math.min(dt, 0.05), VW = this.VW, VH = this.VH;
    g.save();
    g.scale(this.k, this.k);
    // mist bands: two at different heights and speeds; they enter and leave through their own soft ends
    const m = mistSprite(), oy = (VH - INK_H) / 2;
    for (const [yy, sp, al, sc, off] of [[0.58, 7, 0.55, 1.5, 0], [0.76, -5, 0.42, 1.9, 0.4]] as const) {
      const bw = 640 * sc, span = VW + bw, x = ((t * sp + off * span) % span + span) % span - bw;
      g.globalAlpha = al * (0.85 + 0.15 * Math.sin(t * 0.21 + off * 5));
      g.drawImage(m, x, oy + INK_H * yy - 55 * sc, bw, 110 * sc);
      const x2 = x + span; // the band's wrap is unseen: it is outside the tray
      if (x2 < VW) g.drawImage(m, x2, oy + INK_H * yy - 55 * sc, bw, 110 * sc);
    }
    g.globalAlpha = 1;
    // cranes (Lv.3): a loose line crossing slowly on a gentle arc; each with its own wing phase
    if (this.level >= 3) {
      const mult = Math.min(1, this.budget * this.quality.particles + 0.4);
      const boost = clamp(1 - (t - this.flock.t0) / 6, 0, 1);
      for (const b of this.birds.slice(0, Math.max(2, Math.round(this.birds.length * mult)))) {
        b.u += slow * (b.sp + boost * 0.05);
        if (b.u > 1.15) b.u = -0.2 - this.r() * 0.25;
        const x = b.u * (VW + 100) - 50, base = VH * b.y + Math.sin(b.u * 4 + b.ph) * 10 + Math.sin(b.u * 1.5) * 16;
        for (const p of this.push) { const a = t - p.t0; if (a < 1.6) { const dx = x - p.x, dy = base - p.y, d = Math.hypot(dx, dy) + 1; if (d < 150) { b.dx += (dx / d) * 30 * p.s * slow * (1 - a / 1.6); b.dy += (dy / d) * 40 * p.s * slow * (1 - a / 1.6); } } }
        b.dx *= Math.exp(-slow * 0.9); b.dy *= Math.exp(-slow * 0.9);
        const flapT = t * (3.2 + boost) + b.ph, flap = Math.sin(flapT), glide = 0.5 + 0.5 * Math.sin(t * 0.35 + b.ph * 2) > 0.8 ? 0.7 : 0;
        const edge = smooth(-0.05, 0.08, b.u) * (1 - smooth(1.02, 1.12, b.u));
        if (edge <= 0.01) continue;
        g.save(); g.translate(x + b.dx, base + b.dy); g.rotate(0.06 * Math.cos(b.u * 4 + b.ph) + b.dy * 0.001); g.globalAlpha = 0.9 * edge;
        drawBird(g, 1.15 * b.sz, flap, glide);
        g.restore();
      }
    }
    // ink bleeding into the paper: the baked ragged blot grows quickly then slows, the edge softens as it fades into a faint stain
    this.blots = this.blots.filter((b) => t - b.t0 < 4.2);
    for (const b of this.blots) {
      const a = t - b.t0;
      if (a < 0) continue;
      const grow = 1 - Math.pow(1 - Math.min(1, a / 1.6), 3), R = (18 + 40 * b.s) * (0.35 + 0.65 * grow);
      const stain = 0.22 * (1 - smooth(1.2, 4.2, a)), dark = (1 - smooth(0.1, 1.8, a)) * 0.6 + stain;
      g.globalAlpha = clamp(dark * Math.min(1, a / 0.05), 0, 1);
      if (!blots.length) for (let i = 0; i < 3; i++) blots.push(blotSprite(100 + i * 17));
      g.drawImage(blots[b.k], b.x - R * 1.5, b.y - R * 1.5, R * 3, R * 3);
    }
    g.restore();
    g.globalAlpha = 1;
    void ease;
  }
}
