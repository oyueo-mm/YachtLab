/**
 * NATURE-CREATURES-1: the painted creatures of the nature boards (deep sea, sea, forest, meadow, flower field). Each painter draws ONE frame of a swim or flight
 * cycle into a cell of a sprite sheet, facing right (+x), with Canvas2D gradients and bezier outlines instead of the old shader ellipses: a body that undulates along
 * a spine, fins and wings that move with the cycle, an eye, a lit side and a shaded side, and a soft outline. The art stays procedural (no image files, no cost),
 * but it reads as an animal. Frames loop: `ph` in [0, 1) is the position in the cycle, so frame 0 and frame N meet.
 *
 * Seen from the side: fish, jellyfish. Seen from above (the board is a table seen from above): whales, sharks, dolphins, rays, turtles, birds, butterflies, bees,
 * ladybirds. A grasshopper/cricket is drawn from the side.
 */
export type Painter = (c: CanvasRenderingContext2D, w: number, h: number, ph: number) => void;
export type Species = { id: string; w: number; h: number; frames: number; paint: Painter };

const TAU = Math.PI * 2;
type Pt = { x: number; y: number; nx: number; ny: number };

/** A flexing spine from the nose (+x) to the tail: the lateral wave grows toward the tail, which is what makes a body look like it swims. */
function spineOf(L: number, amp: number, ph: number, n = 18, wl = 1.1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    out.push({ x: L / 2 - u * L, y: amp * Math.pow(u, 1.5) * Math.sin(TAU * (ph - u * wl)), nx: 0, ny: 0 });
  }
  for (let i = 0; i <= n; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(n, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    out[i].nx = -dy / l; out[i].ny = dx / l;
  }
  return out;
}
/** Thickness along the body (0 nose .. 1 tail): fat toward the head, a slim tail stalk. */
const fishTh = (T: number) => (u: number) => T * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.62) * 0.93), 0.75) * (1 - 0.35 * u) + T * 0.03;
const whaleTh = (T: number) => (u: number) => T * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78) * 0.97), 0.62) * (1 - 0.1 * u) + T * 0.02;

function smoothPath(c: CanvasRenderingContext2D, pts: { x: number; y: number }[], close = false) {
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
  c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  if (close) c.closePath();
}
function outlineOf(sp: Pt[], th: (u: number) => number, side: 1 | -1 | 0 = 0) {
  const n = sp.length - 1;
  const top = sp.map((p, i) => ({ x: p.x + p.nx * th(i / n) * 0.5 * (side === -1 ? 0 : 1), y: p.y + p.ny * th(i / n) * 0.5 * (side === -1 ? 0 : 1) }));
  const bot = sp.map((p, i) => ({ x: p.x - p.nx * th(i / n) * 0.5, y: p.y - p.ny * th(i / n) * 0.5 })).reverse();
  return [...top, ...bot];
}
const rad = (c: CanvasRenderingContext2D, x: number, y: number, r0: number, r1: number, stops: [number, string][]) => {
  const g = c.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
};
const lin = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
};

// ───────────────────────────────────────── fish (side view)
export type FishPal = { top: string; mid: string; belly: string; fin: string; stripe?: string; stripeAt?: number[]; spot?: string; glow?: string; len: number; thick: number; dorsal: number; fork: number };
function fish(c: CanvasRenderingContext2D, w: number, h: number, ph: number, p: FishPal) {
  c.save();
  c.translate(w / 2 - p.len * 0.06, h / 2);
  const L = p.len, T = p.thick, th = fishTh(T), amp = T * 0.2;
  const sp = spineOf(L, amp, ph);
  const n = sp.length - 1;
  // tail fin first (it sits behind the body)
  {
    const e = sp[n], b = sp[n - 2];
    const ang = Math.atan2(e.y - b.y, e.x - b.x) + Math.sin(TAU * (ph - 1.15)) * 0.28;
    const tl = L * 0.3, tw = T * (0.55 + p.fork * 0.15);
    c.save(); c.translate(e.x, e.y); c.rotate(ang);
    c.beginPath();
    c.moveTo(0, -T * 0.07);
    c.bezierCurveTo(tl * 0.35, -tw * 0.5, tl * 0.9, -tw, tl, -tw * 0.95);
    c.quadraticCurveTo(tl * (1 - p.fork * 0.42), 0, tl, tw * 0.95);
    c.bezierCurveTo(tl * 0.9, tw, tl * 0.35, tw * 0.5, 0, T * 0.07);
    c.closePath();
    c.fillStyle = lin(c, 0, 0, tl, 0, [[0, p.mid], [1, p.fin]]);
    c.globalAlpha = 0.93; c.fill(); c.globalAlpha = 1;
    c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 1; c.stroke();
    c.lineWidth = 0.7; c.strokeStyle = "rgba(255,255,255,.25)";
    for (let k = -3; k <= 3; k++) { c.beginPath(); c.moveTo(tl * 0.08, k * T * 0.03); c.lineTo(tl * 0.95, k * tw * 0.3); c.stroke(); }
    c.restore();
  }
  // dorsal fin
  if (p.dorsal > 0) {
    const a = sp[Math.round(n * 0.26)], b = sp[Math.round(n * 0.62)], m = sp[Math.round(n * 0.38)];
    const ta = th(0.26) * 0.5, tb = th(0.62) * 0.5, tm = th(0.38) * 0.5;
    c.beginPath();
    c.moveTo(a.x + a.nx * ta * 0.9, a.y + a.ny * ta * 0.9);
    c.quadraticCurveTo(m.x + m.nx * (tm + T * p.dorsal * 0.9), m.y + m.ny * (tm + T * p.dorsal * 0.9), (m.x + b.x) / 2 + m.nx * (tm + T * p.dorsal * 0.55), (m.y + b.y) / 2 + m.ny * (tm + T * p.dorsal * 0.55));
    c.quadraticCurveTo(b.x + b.nx * (tb + T * p.dorsal * 0.1), b.y + b.ny * (tb + T * p.dorsal * 0.1), b.x + b.nx * tb * 0.8, b.y + b.ny * tb * 0.8);
    c.closePath();
    c.fillStyle = p.fin; c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1;
    c.strokeStyle = "rgba(0,0,0,.2)"; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 0.8;
    for (let k = 0; k <= 7; k++) { const q = sp[Math.round(n * (0.27 + k * 0.05))], tt = th(0.27 + k * 0.05) * 0.5; c.beginPath(); c.moveTo(q.x + q.nx * tt * 0.95, q.y + q.ny * tt * 0.95); c.lineTo(q.x + q.nx * (tt + T * p.dorsal * (0.9 - Math.abs(k - 3) * 0.12)), q.y + q.ny * (tt + T * p.dorsal * (0.9 - Math.abs(k - 3) * 0.12))); c.stroke(); }
  }
  // body
  const pts = outlineOf(sp, th);
  c.beginPath(); smoothPath(c, pts, true);
  c.fillStyle = lin(c, 0, -T * 0.5, 0, T * 0.5, [[0, p.top], [0.5, p.mid], [1, p.belly]]);
  c.fill();
  c.save(); c.clip();
  if (p.stripe) {
    c.fillStyle = p.stripe;
    for (const at of p.stripeAt ?? []) {
      const q = sp[Math.round(at * n)];
      c.beginPath(); c.ellipse(q.x, q.y, T * 0.1, T * 0.8, 0, 0, TAU); c.fill();
    }
  }
  if (p.spot) {
    c.fillStyle = p.spot;
    for (let i = 0; i < 9; i++) { const q = sp[Math.round((0.2 + (i % 5) * 0.14) * n)]; c.beginPath(); c.arc(q.x, q.y + (i % 2 ? 1 : -1) * T * 0.14, T * 0.045, 0, TAU); c.fill(); }
  }
  // scale sheen and a lit back
  // scales: staggered rows of overlapping scallops, a pale edge on top and a dark one below, so the body has a skin and not a flat fill
  const sr = Math.max(3.2, T * 0.085);
  for (let row = -5; row <= 5; row++) for (let i = 3; i < n - 1; i++) {
    const q = sp[i], x = q.x + ((row & 1) ? sr * 0.5 : 0), y = q.y + row * sr * 0.86;
    if (Math.abs(row * sr * 0.86) > th(i / n) * 0.52) continue;
    c.beginPath(); c.arc(x, y, sr * 0.62, -1.25, 1.25);
    c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 1; c.stroke();
    c.beginPath(); c.arc(x - 1, y + 0.8, sr * 0.62, -1.0, 1.0); c.strokeStyle = "rgba(0,0,0,.1)"; c.stroke();
  }
  // lateral line
  c.strokeStyle = "rgba(255,255,255,.28)"; c.lineWidth = 1.1; c.beginPath(); smoothPath(c, sp.slice(3, n - 1).map((q) => ({ x: q.x, y: q.y - q.ny * T * 0.04 })), false); c.stroke();
  c.fillStyle = lin(c, 0, -T * 0.5, 0, T * 0.1, [[0, "rgba(255,255,255,.34)"], [1, "rgba(255,255,255,0)"]]);
  c.fillRect(-L, -T, L * 2, T * 1.2);
  c.fillStyle = lin(c, 0, T * 0.05, 0, T * 0.55, [[0, "rgba(0,0,30,0)"], [1, "rgba(0,0,30,.22)"]]);
  c.fillRect(-L, 0, L * 2, T);
  // gill arc
  const g = sp[Math.round(n * 0.2)];
  c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 1.2; c.beginPath(); c.arc(g.x, g.y, T * 0.34, 1.9, 4.4); c.stroke();
  c.restore();
  c.beginPath(); smoothPath(c, pts, true); c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1.1; c.stroke();
  // pectoral fin, beating
  {
    const q = sp[Math.round(n * 0.24)];
    c.save(); c.translate(q.x, q.y + T * 0.08); c.rotate(0.5 + Math.sin(TAU * ph * 2) * 0.22);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-T * 0.35, T * 0.2, -T * 0.7, T * 0.34); c.quadraticCurveTo(-T * 0.35, T * 0.05, 0, -T * 0.05); c.closePath();
    c.fillStyle = p.fin; c.globalAlpha = 0.85; c.fill(); c.restore(); c.globalAlpha = 1;
  }
  // eye
  {
    const q = sp[Math.round(n * 0.1)], er = T * 0.105;
    const ex = q.x - L * 0.012, ey = q.y + q.ny * T * 0.1;
    const m0 = sp[0];
    c.strokeStyle = "rgba(60,20,10,.55)"; c.lineWidth = 1.4; c.beginPath(); c.moveTo(m0.x + 1, m0.y + T * 0.03); c.quadraticCurveTo(m0.x - T * 0.1, m0.y + T * 0.09, m0.x - T * 0.2, m0.y + T * 0.05); c.stroke();
    c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.arc(ex, ey, er * 1.32, 0, TAU); c.fill();
    c.fillStyle = rad(c, ex, ey, 0, er, [[0, "#fff8d8"], [1, "#e6d9a8"]]); c.beginPath(); c.arc(ex, ey, er, 0, TAU); c.fill();
    c.fillStyle = "#06101a"; c.beginPath(); c.arc(ex + er * 0.12, ey, er * 0.62, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.arc(ex - er * 0.12, ey - er * 0.28, er * 0.2, 0, TAU); c.fill();
  }
  if (p.glow) {
    for (let i = 0; i < 4; i++) { const q = sp[Math.round((0.3 + i * 0.12) * n)]; c.fillStyle = rad(c, q.x, q.y + T * 0.24, 0, T * 0.14, [[0, p.glow], [1, "rgba(0,0,0,0)"]]); c.beginPath(); c.arc(q.x, q.y + T * 0.24, T * 0.14, 0, TAU); c.fill(); }
  }
  c.restore();
}
const pal = (o: Partial<FishPal> & Pick<FishPal, "top" | "mid" | "belly" | "fin">): FishPal => ({ len: 112, thick: 46, dorsal: 0.34, fork: 0.7, ...o });
export const FISH_PALS: Record<string, FishPal> = {
  clown: pal({ top: "#f27a1a", mid: "#ff9a2c", belly: "#ffd08a", fin: "#e8661a", stripe: "#fff6ea", stripeAt: [0.2, 0.52, 0.82], fork: 0.2, thick: 50 }),
  tang: pal({ top: "#0b3f9a", mid: "#2a78e0", belly: "#7fb8f2", fin: "#ffd21e", thick: 54, dorsal: 0.42, fork: 0.5 }),
  butterfly: pal({ top: "#f6d73a", mid: "#ffe45a", belly: "#fff3b2", fin: "#f1b81e", stripe: "#1a1a1a", stripeAt: [0.1, 0.45], thick: 60, dorsal: 0.3, fork: 0.1 }),
  parrot: pal({ top: "#16a39a", mid: "#44cfa6", belly: "#e8b2d8", fin: "#e57fb6", spot: "rgba(255,255,255,.35)", thick: 52, fork: 0.15 }),
  angel: pal({ top: "#6a4bd0", mid: "#9a78f0", belly: "#e7d9ff", fin: "#ffb24a", stripe: "#241a52", stripeAt: [0.35, 0.65], thick: 62, dorsal: 0.55, fork: 0.3 }),
  sardine: pal({ top: "#41546b", mid: "#b7c8d9", belly: "#f2f7fb", fin: "#8fa3b8", len: 100, thick: 28, dorsal: 0.2, fork: 0.85 }),
  deep: pal({ top: "#1b2a4a", mid: "#2f4b7c", belly: "#6fa1c4", fin: "#27406a", glow: "rgba(150,255,235,.95)", len: 108, thick: 40, dorsal: 0.28, fork: 0.55 }),
  tuna: pal({ top: "#10264a", mid: "#4a7fb0", belly: "#e8f1f8", fin: "#e4c53a", len: 126, thick: 46, dorsal: 0.3, fork: 0.95 }),
};
const fishPainter = (k: string): Painter => (c, w, h, ph) => fish(c, w, h, ph, FISH_PALS[k]);

// ───────────────────────────────────────── jellyfish (side view, bell toward +x)
function jelly(c: CanvasRenderingContext2D, w: number, h: number, ph: number, hue: [number, number, number]) {
  const [r, g, b] = hue;
  c.save();
  c.translate(w / 2, h / 2);
  c.rotate(Math.PI / 2);
  const pulse = Math.sin(TAU * ph), bw = 46 * (1 - 0.1 * pulse), bh = 38 * (1 + 0.14 * pulse);
  const y0 = -h * 0.1;
  const col = (a: number) => `rgba(${r},${g},${b},${a})`;
  // oral arms and tentacles trail behind the bell, delayed against the pulse
  for (let i = 0; i < 9; i++) {
    const x0 = (i - 4) * (bw * 0.19), len = 105 + (i % 3) * 22, arm = i % 4 === 2;
    c.beginPath();
    c.moveTo(x0, y0 + bh * 0.1);
    for (let s = 1; s <= 14; s++) {
      const v = s / 14;
      c.lineTo(x0 * (1 - v * 0.3) + Math.sin(TAU * (ph * 1 - v * 0.8) + i * 1.4) * 7 * v + pulse * -3 * v, y0 + bh * 0.1 + v * len);
    }
    c.strokeStyle = col(arm ? 0.5 : 0.34); c.lineWidth = arm ? 5.5 : 1.7; c.lineCap = "round"; c.stroke();
    if (arm) { c.strokeStyle = col(0.2); c.lineWidth = 9; c.stroke(); }
  }
  // bell
  c.beginPath();
  c.moveTo(-bw, y0);
  c.bezierCurveTo(-bw, y0 - bh * 1.28, bw, y0 - bh * 1.28, bw, y0);
  const sc = 8;
  for (let i = sc; i >= 0; i--) { const x = -bw + (i / sc) * bw * 2; c.quadraticCurveTo(x + bw / sc, y0 + 8 + 2 * Math.sin(i * 2 + ph * TAU), x, y0 + (i % 2 ? 2 : 0)); }
  c.closePath();
  c.fillStyle = lin(c, 0, y0 - bh, 0, y0 + 8, [[0, col(0.78)], [0.6, col(0.4)], [1, col(0.18)]]);
  c.fill();
  c.save(); c.clip();
  c.fillStyle = rad(c, 0, y0 - bh * 0.2, 2, bh * 0.9, [[0, "rgba(255,255,255,.45)"], [1, "rgba(255,255,255,0)"]]); c.fillRect(-bw, y0 - bh * 1.4, bw * 2, bh * 1.6);
  c.strokeStyle = "rgba(255,255,255,.16)"; c.lineWidth = 1;
  for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 3, y0 - bh * 1.15); c.quadraticCurveTo(i * bw * 0.34, y0 - bh * 0.5, i * bw * 0.4, y0 + 4); c.stroke(); }
  c.strokeStyle = "rgba(255,255,255,.4)"; c.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; c.beginPath(); c.ellipse(Math.cos(a) * bw * 0.28, y0 - bh * 0.4 + Math.sin(a) * bh * 0.16, bw * 0.16, bh * 0.11, a, 0.5, TAU - 0.5); c.stroke(); }
  c.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 40; i++) { const a = (i * 2.4) % TAU, r = ((i * 37) % 10) / 10 * 0.9; c.beginPath(); c.arc(Math.cos(a) * bw * r, y0 - bh * 0.55 + Math.sin(a) * bh * r * 0.5, 0.9, 0, TAU); c.fill(); }
  c.fillStyle = col(0.5); c.beginPath(); c.ellipse(0, y0 - bh * 0.35, bw * 0.3, bh * 0.2, 0, 0, TAU); c.fill();
  c.restore();
  c.beginPath(); c.moveTo(-bw, y0); c.bezierCurveTo(-bw, y0 - bh * 1.28, bw, y0 - bh * 1.28, bw, y0);
  c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 1.6; c.stroke();
  c.restore();
}
const jellyPainter = (hue: [number, number, number]): Painter => (c, w, h, ph) => jelly(c, w, h, ph, hue);

// ───────────────────────────────────────── large swimmers from above (whale, shark, dolphin)
type Big = { len: number; thick: number; amp: number; col: [string, string, string]; pec: number; pecW: number; fluke: number; belly?: string; flukeKind?: "horizontal" | "shark"; snout?: number; spots?: boolean; groove?: boolean };
function bigSwimmer(c: CanvasRenderingContext2D, w: number, h: number, ph: number, o: Big) {
  c.save();
  c.translate(w / 2, h / 2);
  const L = o.len, T = o.thick, th = whaleTh(T);
  const sp = spineOf(L, o.amp, ph, 22, 0.9);
  const n = sp.length - 1;
  const shade = lin(c, 0, -T / 2, 0, T / 2, [[0, o.col[2]], [0.28, o.col[1]], [0.62, o.col[0]], [1, o.col[1]]]);
  // pectoral flippers, swept back, beating gently
  for (const side of [-1, 1]) {
    const q = sp[Math.round(n * 0.3)];
    c.save(); c.translate(q.x + q.nx * side * th(0.3) * 0.42, q.y + q.ny * side * th(0.3) * 0.42);
    c.rotate(side * (0.95 + Math.sin(TAU * (ph - 0.1)) * 0.22));
    c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-o.pec * 0.3, o.pecW * 0.2, -o.pec * 0.8, o.pecW * 0.45, -o.pec, o.pecW * 0.12); c.bezierCurveTo(-o.pec * 0.75, -o.pecW * 0.15, -o.pec * 0.3, -o.pecW * 0.32, 0, -o.pecW * 0.06); c.closePath();
    c.scale(1, side);
    c.fillStyle = lin(c, 0, 0, -o.pec, 0, [[0, o.col[1]], [1, o.belly ?? o.col[2]]]); c.fill();
    c.strokeStyle = "rgba(0,0,0,.22)"; c.lineWidth = 1; c.stroke();
    c.restore();
  }
  // tail fluke at the end of the spine
  {
    const e = sp[n], b = sp[n - 2];
    const ang = Math.atan2(e.y - b.y, e.x - b.x);
    c.save(); c.translate(e.x, e.y); c.rotate(ang + Math.sin(TAU * (ph - 1.0)) * 0.15);
    c.fillStyle = lin(c, 0, 0, o.fluke, 0, [[0, o.col[1]], [1, o.col[2]]]);
    c.beginPath();
    if ((o.flukeKind ?? "horizontal") === "horizontal") {
      c.moveTo(0, -T * 0.05);
      c.bezierCurveTo(o.fluke * 0.25, -o.fluke * 0.3, o.fluke * 0.5, -o.fluke * 0.62, o.fluke * 0.9, -o.fluke * 0.74);
      c.quadraticCurveTo(o.fluke * 0.7, -o.fluke * 0.25, o.fluke * 0.3, 0);
      c.quadraticCurveTo(o.fluke * 0.7, o.fluke * 0.25, o.fluke * 0.9, o.fluke * 0.74);
      c.bezierCurveTo(o.fluke * 0.5, o.fluke * 0.62, o.fluke * 0.25, o.fluke * 0.3, 0, T * 0.05);
    } else {
      // a shark's caudal fin seen from above: a long upper lobe and a short lower one, both narrow
      c.moveTo(0, -T * 0.06);
      c.bezierCurveTo(o.fluke * 0.3, -o.fluke * 0.08, o.fluke * 0.7, -o.fluke * 0.26, o.fluke, -o.fluke * 0.34);
      c.quadraticCurveTo(o.fluke * 0.62, -o.fluke * 0.02, o.fluke * 0.34, 0);
      c.quadraticCurveTo(o.fluke * 0.55, o.fluke * 0.18, o.fluke * 0.68, o.fluke * 0.3);
      c.bezierCurveTo(o.fluke * 0.4, o.fluke * 0.2, o.fluke * 0.2, o.fluke * 0.08, 0, T * 0.06);
    }
    c.closePath(); c.fill(); c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 1; c.stroke();
    c.restore();
  }
  // body
  const pts = outlineOf(sp, th);
  c.beginPath(); smoothPath(c, pts, true);
  c.fillStyle = shade; c.fill();
  c.save(); c.clip();
  if (o.groove) { c.strokeStyle = "rgba(255,255,255,.1)"; c.lineWidth = 1.2; for (let i = 3; i < n - 3; i += 1) { const q = sp[i]; c.beginPath(); c.moveTo(q.x, q.y - th(i / n) * 0.5); c.lineTo(q.x - 3, q.y + th(i / n) * 0.5); c.stroke(); } }
  if (o.spots) {
    // barnacle clusters on the head and mottled pale scars along the back
    for (let i = 0; i < 46; i++) { const q = sp[1 + (i * 5) % Math.max(2, Math.round(n * 0.5))], yy = q.y + ((i * 37) % 13 - 6) * T * 0.045; c.fillStyle = i % 4 ? "rgba(235,235,225,.5)" : "rgba(60,70,60,.45)"; c.beginPath(); c.arc(q.x - (i % 3), yy, 0.9 + (i % 3) * 0.6, 0, TAU); c.fill(); }
    for (let i = 0; i < 18; i++) { const q = sp[3 + (i * 7) % (n - 5)]; c.fillStyle = "rgba(210,225,235,.13)"; c.beginPath(); c.ellipse(q.x, q.y + ((i * 29) % 9 - 4) * T * 0.05, 6 + (i % 4) * 3, 1.5, 0.2, 0, TAU); c.fill(); }
  }
  // dorsal ridge and blowhole
  { const q = sp[Math.round(n * 0.62)]; c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(q.x, q.y, T * 0.2, T * 0.045, 0, 0, TAU); c.fill(); const b = sp[Math.round(n * 0.2)]; c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 1.4; c.beginPath(); c.arc(b.x, b.y, 2.2, 0.4, 2.7); c.stroke(); }
  // the lit back: a lighter ridge off-centre toward the sun
  c.strokeStyle = "rgba(255,255,255,.16)"; c.lineWidth = T * 0.22; c.lineCap = "round";
  c.beginPath(); smoothPath(c, sp.slice(2, n - 4).map((p) => ({ x: p.x, y: p.y - T * 0.12 })), false); c.stroke();
  c.restore();
  c.beginPath(); smoothPath(c, pts, true); c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1.2; c.stroke();
  // eyes and a blowhole/gill hint
  for (const side of [-1, 1]) { const q = sp[Math.round(n * 0.16)]; c.fillStyle = "rgba(0,0,0,.6)"; c.beginPath(); c.arc(q.x - 2, q.y + q.ny * side * th(0.16) * 0.43, 2, 0, TAU); c.fill(); }
  c.restore();
}
const whale: Painter = (c, w, h, ph) => bigSwimmer(c, w, h, ph, { len: 250, thick: 96, amp: 14, col: ["#5d7f98", "#31506b", "#1b3248"], pec: 88, pecW: 30, fluke: 84, belly: "#cfe0ea", groove: true, spots: true });
const shark: Painter = (c, w, h, ph) => bigSwimmer(c, w, h, ph, { len: 192, thick: 40, amp: 9, col: ["#8794a0", "#54626f", "#2f3b47"], pec: 52, pecW: 22, fluke: 54, belly: "#d9e0e5", flukeKind: "shark" });
const dolphin: Painter = (c, w, h, ph) => bigSwimmer(c, w, h, ph, { len: 138, thick: 34, amp: 8, col: ["#9fb8c8", "#6a8aa0", "#425f75"], pec: 34, pecW: 14, fluke: 34, belly: "#e8f1f6" });

// ───────────────────────────────────────── manta ray and sea turtle from above
const manta: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2, h / 2);
  const f = Math.sin(TAU * ph), span = 78, bodyL = 70;
  for (const side of [-1, 1]) {
    c.save(); c.scale(1, side);
    c.beginPath();
    c.moveTo(bodyL * 0.42, -4);
    c.bezierCurveTo(bodyL * 0.2, -span * 0.4, -bodyL * 0.1, -span * (0.75 + 0.2 * f), -bodyL * 0.45, -span * (0.98 + 0.18 * f));
    c.bezierCurveTo(-bodyL * 0.38, -span * (0.5 + 0.1 * f), -bodyL * 0.5, -span * 0.2, -bodyL * 0.52, -3);
    c.lineTo(bodyL * 0.42, -4); c.closePath();
    c.fillStyle = lin(c, 0, 0, -bodyL * 0.3, -span, [[0, "#223a52"], [0.7, "#2f5675"], [1, "#4b7d9e"]]); c.fill();
    c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 1.1; c.stroke();
    c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.ellipse(bodyL * 0.02, -span * 0.3, 4.5, 3, 0.4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-bodyL * 0.14, -span * 0.42, 3, 2.2, 0.4, 0, TAU); c.fill();
    // cephalic lobe
    c.fillStyle = "#1c2f43"; c.beginPath(); c.moveTo(bodyL * 0.42, -3); c.quadraticCurveTo(bodyL * 0.66, -9, bodyL * 0.78, -8); c.quadraticCurveTo(bodyL * 0.62, -2, bodyL * 0.44, 0); c.fill();
    c.restore();
  }
  c.beginPath(); c.moveTo(bodyL * 0.45, 0); c.bezierCurveTo(bodyL * 0.3, -16, -bodyL * 0.3, -14, -bodyL * 0.5, 0); c.bezierCurveTo(-bodyL * 0.3, 14, bodyL * 0.3, 16, bodyL * 0.45, 0); c.closePath();
  c.fillStyle = lin(c, 0, -14, 0, 14, [[0, "#3a6485"], [0.5, "#1c3248"], [1, "#3a6485"]]); c.fill();
  c.strokeStyle = "#1c2f43"; c.lineWidth = 2.2; c.lineCap = "round"; c.beginPath(); c.moveTo(-bodyL * 0.5, 0); c.quadraticCurveTo(-bodyL * 0.9, Math.sin(TAU * (ph - 0.3)) * 6, -bodyL * 1.3, Math.sin(TAU * (ph - 0.5)) * 10); c.stroke();
  c.restore();
};

const turtle: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2, h / 2);
  const s = Math.sin(TAU * ph), s2 = Math.sin(TAU * (ph + 0.5));
  const flip = (x: number, y: number, side: number, a: number, len: number, wd: number) => {
    c.save(); c.translate(x, y); c.rotate(side * (1.0 + a));
    c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-len * 0.3, wd * 0.5, -len * 0.8, wd * 0.5, -len, 0); c.bezierCurveTo(-len * 0.8, -wd * 0.25, -len * 0.3, -wd * 0.4, 0, -wd * 0.1); c.closePath();
    c.scale(1, side); c.fillStyle = lin(c, 0, 0, -len, 0, [[0, "#6d7f4a"], [1, "#a1ab74"]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 1; c.stroke(); c.restore();
  };
  flip(14, -17, -1, s * 0.35, 40, 18); flip(14, 17, 1, s2 * 0.35, 40, 18);
  flip(-26, -11, -1, s * 0.2, 20, 12); flip(-26, 11, 1, s2 * 0.2, 20, 12);
  // head
  c.fillStyle = lin(c, 0, -7, 0, 7, [[0, "#8f9a62"], [1, "#6d7f4a"]]);
  c.beginPath(); c.ellipse(37 + s * 1.5, 0, 12, 8.5, 0, 0, TAU); c.fill(); c.strokeStyle = "rgba(0,0,0,.3)"; c.stroke();
  c.fillStyle = "#101810"; c.beginPath(); c.arc(41, -4.5, 1.7, 0, TAU); c.arc(41, 4.5, 1.7, 0, TAU); c.fill();
  // shell with scutes
  c.beginPath(); c.moveTo(30, 0); c.bezierCurveTo(26, -27, -14, -34, -38, -12); c.quadraticCurveTo(-46, 0, -38, 12); c.bezierCurveTo(-14, 34, 26, 27, 30, 0); c.closePath();
  c.fillStyle = rad(c, 4, -8, 3, 48, [[0, "#9a8346"], [0.6, "#6b5a30"], [1, "#3f3519"]]); c.fill();
  c.strokeStyle = "rgba(20,14,4,.55)"; c.lineWidth = 1.5; c.stroke();
  c.save(); c.clip();
  c.strokeStyle = "rgba(25,18,6,.6)"; c.lineWidth = 1.4;
  const hex = (x: number, y: number, r: number) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.5; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9); } c.closePath(); c.stroke(); };
  hex(-2, 0, 11); hex(-17, -9, 8); hex(-17, 9, 8); hex(13, -9, 8); hex(13, 9, 8); hex(-30, 0, 7);
  c.strokeStyle = "rgba(25,18,6,.32)"; c.lineWidth = 0.8;
  for (const [x, y, r] of [[-2, 0, 11], [-17, -9, 8], [-17, 9, 8], [13, -9, 8], [13, 9, 8]]) for (const k of [0.66, 0.34]) { c.beginPath(); c.ellipse(x, y, r * k, r * k * 0.9, 0, 0, TAU); c.stroke(); }
  c.strokeStyle = "rgba(25,18,6,.45)"; c.lineWidth = 1;
  for (let i = 0; i < 13; i++) { const a = Math.PI * 0.5 + (i / 12) * Math.PI * 2; const ex = Math.cos(a) * 36 - 6, ey = Math.sin(a) * 27; c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex * 0.82 - 1, ey * 0.82); c.stroke(); }
  c.fillStyle = "rgba(255,235,170,.1)"; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(-34 + ((i * 53) % 64), -26 + ((i * 37) % 52), 1.1, 0, TAU); c.fill(); }
  c.fillStyle = "rgba(255,240,190,.13)"; c.beginPath(); c.ellipse(-2, -12, 24, 8, 0.1, 0, TAU); c.fill();
  c.restore();
  c.restore();
};

// ───────────────────────────────────────── birds, butterflies, bees, ladybirds (from above)
function bird(c: CanvasRenderingContext2D, w: number, h: number, ph: number, col: { body: string; wing: string; tip: string; belly: string }, sz = 1) {
  c.save(); c.translate(w / 2, h / 2); c.scale(sz, sz);
  const a = Math.sin(TAU * ph), proj = 0.35 + 0.65 * Math.abs(a), up = a > 0 ? 1 : 0.7;
  const span = 62 * proj * up;
  for (const side of [-1, 1]) {
    c.save(); c.scale(1, side);
    c.beginPath();
    c.moveTo(10, -6);
    c.quadraticCurveTo(6, -span * 0.65, -2 - 8 * a, -span);          // leading edge to the tip
    for (let i = 0; i < 6; i++) {                                    // feathered trailing edge
      const v = i / 6, x = -2 - 8 * a - v * 28 - 10 * (1 - proj), y = -span + v * (span - 6) + 2;
      c.lineTo(x - 5, y - 1); c.lineTo(x, y + 4);
    }
    c.lineTo(-16, -6); c.closePath();
    c.fillStyle = lin(c, 0, -6, -6, -span, [[0, col.wing], [0.7, col.wing], [1, col.tip]]); c.fill();
    c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(0,0,0,.16)"; c.lineWidth = 1;
    for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(6 - i * 4, -8); c.lineTo(-6 - i * 5 - 8 * a, -span * (0.5 + 0.1 * i)); c.stroke(); }
    // fine barbs on every primary and a lighter band of coverts along the arm
    c.strokeStyle = "rgba(255,255,255,.13)"; c.lineWidth = 0.7;
    for (let i = 0; i < 26; i++) { const v = i / 26; const x0 = 8 - v * 26, y0 = -8 - v * 10, x1 = -4 - 8 * a - v * 22, y1 = -span * (0.45 + 0.5 * v); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
    c.fillStyle = "rgba(255,255,255,.14)"; c.beginPath(); c.moveTo(9, -7); c.quadraticCurveTo(2, -span * 0.4, -6 - 4 * a, -span * 0.52); c.lineTo(-10, -9); c.closePath(); c.fill();
    c.restore();
  }
  // tail fan, body, head, beak
  c.fillStyle = col.wing; c.beginPath(); c.moveTo(-18, -4); c.lineTo(-44, -9 - 3 * a); c.lineTo(-47, 0); c.lineTo(-44, 9 + 3 * a); c.lineTo(-18, 4); c.closePath(); c.fill(); c.strokeStyle = "rgba(0,0,0,.28)"; c.stroke();
  c.beginPath(); c.ellipse(-2, 0, 22, 9.5, 0, 0, TAU); c.fillStyle = lin(c, 0, -9, 0, 9, [[0, col.body], [1, col.belly]]); c.fill(); c.stroke();
  c.beginPath(); c.arc(22, 0, 7, 0, TAU); c.fillStyle = col.body; c.fill(); c.stroke();
  c.fillStyle = "#d89a2c"; c.beginPath(); c.moveTo(28, -2.2); c.lineTo(36, 0); c.lineTo(28, 2.2); c.closePath(); c.fill();
  c.fillStyle = "#101010"; c.beginPath(); c.arc(24, -4.4, 1.3, 0, TAU); c.arc(24, 4.4, 1.3, 0, TAU); c.fill();
  c.strokeStyle = "rgba(255,255,255,.6)"; c.lineWidth = 0.6; c.beginPath(); c.arc(24, -4.4, 2.1, 0, TAU); c.arc(24, 4.4, 2.1, 0, TAU); c.stroke();
  c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 0.8; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(-4 + i * 2.4 - 8, 0, 9.4 - Math.abs(i - 4) * 0.5, -1.2, 1.2); c.stroke(); }
  c.strokeStyle = "#8a5a2a"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-12, -3); c.lineTo(-20, -5); c.moveTo(-12, 3); c.lineTo(-20, 5); c.stroke();
  c.restore();
}
const birdPainter = (col: Parameters<typeof bird>[4], sz = 1): Painter => (c, w, h, ph) => bird(c, w, h, ph, col, sz);

function butterfly(c: CanvasRenderingContext2D, w: number, h: number, ph: number, col: { a: string; b: string; edge: string; dot: string }, sz = 1) {
  c.save(); c.translate(w / 2, h / 2); c.scale(sz, sz);
  const f = 0.2 + 0.8 * Math.abs(Math.cos(Math.PI * ph));   // 1 -> 0.2 -> 1: the wings open, close and open again over the cycle
  for (const side of [-1, 1]) {
    c.save(); c.scale(1, side * f);
    const wing = (path: () => void, hind: boolean) => {
      c.beginPath(); path();
      c.fillStyle = lin(c, 0, 0, hind ? -14 : 6, -44, [[0, col.b], [0.55, col.a], [1, col.a]]); c.fill();
      c.save(); c.clip();
      c.strokeStyle = col.edge; c.lineWidth = 6; c.stroke();
      c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 1;
      for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(1, -2); c.lineTo(hind ? -8 - i * 3.4 : 6 - i * 4, hind ? -16 - i * 4 : -46 + i * 3); c.stroke(); }
      c.fillStyle = "rgba(255,255,255,.16)"; for (let i = 0; i < 38; i++) { c.beginPath(); c.arc(((i * 29) % 36) - (hind ? 28 : 12), -4 - ((i * 47) % 44), 1.1, 0, TAU); c.fill(); }
      c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 0.6; for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(1, -2); c.lineTo(hind ? -4 - i * 2.6 : 8 - i * 2.3, hind ? -10 - i * 2 : -48 + i * 1.5); c.stroke(); }
      c.fillStyle = col.dot; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(hind ? -10 - i * 2 : 6 - i * 4, hind ? -24 - i * 3 : -34 + i * 2, 2 + (i % 2), 0, TAU); c.fill(); }
      c.restore();
      c.strokeStyle = "rgba(0,0,0,.4)"; c.lineWidth = 1; c.stroke();
    };
    wing(() => { c.moveTo(3, -2); c.bezierCurveTo(12, -22, 8, -46, -10, -50); c.bezierCurveTo(-18, -36, -12, -14, -2, -4); c.closePath(); }, false);
    wing(() => { c.moveTo(-1, -2); c.bezierCurveTo(-8, -10, -26, -22, -32, -30); c.bezierCurveTo(-36, -14, -22, -2, -4, 0); c.closePath(); }, true);
    c.restore();
  }
  c.fillStyle = "#2a1c10"; c.beginPath(); c.ellipse(-3, 0, 17, 2.6, 0, 0, TAU); c.fill(); c.beginPath(); c.arc(15, 0, 3.4, 0, TAU); c.fill();
  c.strokeStyle = "#2a1c10"; c.lineWidth = 1; c.beginPath(); c.moveTo(17, -1); c.quadraticCurveTo(26, -8, 29, -11); c.moveTo(17, 1); c.quadraticCurveTo(26, 8, 29, 11); c.stroke();
  c.restore();
}
const butterflyPainter = (col: Parameters<typeof butterfly>[4], sz = 1): Painter => (c, w, h, ph) => butterfly(c, w, h, ph, col, sz);

const bee: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2, h / 2);
  const f = 0.45 + 0.55 * Math.abs(Math.sin(TAU * ph * 2));
  for (const side of [-1, 1]) {
    c.save(); c.scale(1, side);
    c.rotate(-0.2 * f);
    c.fillStyle = "rgba(235,245,255,.55)"; c.strokeStyle = "rgba(120,140,160,.6)"; c.lineWidth = 0.8;
    c.beginPath(); c.ellipse(-1, -10 * f - 3, 6, 14 * f, -0.4, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = "rgba(235,245,255,.4)"; c.beginPath(); c.ellipse(-8, -6 * f - 2, 4, 9 * f, 0.3, 0, TAU); c.fill(); c.stroke();
    c.restore();
  }
  c.beginPath(); c.ellipse(-10, 0, 13, 7.5, 0, 0, TAU); c.fillStyle = "#f0b81a"; c.fill();
  c.save(); c.clip(); c.fillStyle = "#1b1408"; for (const x of [-16, -9, -2]) c.fillRect(x, -9, 3.2, 18); c.restore();
  c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 1; c.beginPath(); c.ellipse(-10, 0, 13, 7.5, 0, 0, TAU); c.stroke();
  c.fillStyle = rad(c, 5, -2, 1, 8, [[0, "#d9a63a"], [1, "#8a6a1e"]]); c.beginPath(); c.arc(5, 0, 6.5, 0, TAU); c.fill();
  c.strokeStyle = "rgba(230,190,90,.55)"; c.lineWidth = 0.7; for (let i = 0; i < 34; i++) { const a = (i / 34) * TAU, r = 6.2; c.beginPath(); c.moveTo(5 + Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6); c.lineTo(5 + Math.cos(a) * (r + 2), Math.sin(a) * (r + 2)); c.stroke(); }
  c.strokeStyle = "#18120a"; c.lineWidth = 0.9; for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(4, sd * 5); c.lineTo(8, sd * 10); c.moveTo(-2, sd * 6); c.lineTo(-5, sd * 11); c.stroke(); }
  c.fillStyle = "#18120a"; c.beginPath(); c.arc(13, 0, 4.6, 0, TAU); c.fill();
  c.fillStyle = "#fff"; c.globalAlpha = 0.7; c.beginPath(); c.arc(14, -2.4, 1, 0, TAU); c.arc(14, 2.4, 1, 0, TAU); c.fill(); c.globalAlpha = 1;
  c.strokeStyle = "#18120a"; c.lineWidth = 0.9; c.beginPath(); c.moveTo(16, -2); c.lineTo(21, -5); c.moveTo(16, 2); c.lineTo(21, 5); c.stroke();
  c.restore();
};

const ladybird: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2, h / 2);
  c.strokeStyle = "#1a1210"; c.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) for (const side of [-1, 1]) { const k = Math.sin(TAU * (ph + i / 3 + (side > 0 ? 0.5 : 0))) * 2.5; c.beginPath(); c.moveTo(-4 + i * 5, side * 7); c.lineTo(-6 + i * 5 + k, side * 13); c.stroke(); }
  c.fillStyle = "#17120f"; c.beginPath(); c.arc(11, 0, 5.2, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(-1, 0, 13, 11, 0, 0, TAU); c.fillStyle = rad(c, -4, -4, 1, 14, [[0, "#f0502a"], [1, "#a8180c"]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.5)"; c.stroke();
  c.strokeStyle = "#1a1210"; c.beginPath(); c.moveTo(11, 0); c.lineTo(-13, 0); c.stroke();
  c.fillStyle = "#1a1210"; for (const [x, y] of [[-2, -5], [-2, 5], [-8, -3], [-8, 3], [4, -3], [4, 3]]) { c.beginPath(); c.arc(x, y, 1.9, 0, TAU); c.fill(); }
  c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.ellipse(-3, -6, 5, 2.4, -0.3, 0, TAU); c.fill();
  c.restore();
};

// ───────────────────────────────────────── grasshopper (side view)
const grasshopper: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2, h / 2 + 4);
  const a = Math.sin(TAU * ph) * 0.12;
  c.strokeStyle = "#51622a"; c.lineWidth = 1.2; c.lineCap = "round";
  c.beginPath(); c.moveTo(22, -8); c.quadraticCurveTo(34, -18 + a * 20, 44, -14 + a * 30); c.moveTo(22, -7); c.quadraticCurveTo(34, -10, 44, -6 - a * 30); c.stroke();
  // hind leg folded: thigh back-up, shin back-down
  c.strokeStyle = "#4b5c25"; c.lineWidth = 4.2; c.beginPath(); c.moveTo(-6, -2); c.lineTo(-18, -10); c.stroke(); c.lineWidth = 2.4; c.beginPath(); c.lineTo(-18, -10); c.lineTo(-26, 6); c.lineTo(-30, 8); c.stroke();
  c.lineWidth = 1.6; c.beginPath(); c.moveTo(6, 2); c.lineTo(10, 10); c.moveTo(14, 2); c.lineTo(20, 10); c.stroke();
  c.beginPath(); c.moveTo(24, -8); c.bezierCurveTo(14, -16, -10, -14, -26, -4); c.bezierCurveTo(-12, 3, 10, 5, 24, 1); c.closePath();
  c.fillStyle = lin(c, 0, -14, 0, 4, [[0, "#9fc247"], [0.6, "#6f9a2c"], [1, "#b6c868"]]); c.fill(); c.strokeStyle = "rgba(20,30,0,.5)"; c.lineWidth = 1; c.stroke();
  c.strokeStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.moveTo(18, -7); c.quadraticCurveTo(0, -12, -20, -5); c.stroke();
  c.fillStyle = "#7da032"; c.beginPath(); c.ellipse(27, -4, 7, 6, 0, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = "#0e1408"; c.beginPath(); c.arc(30, -7, 2, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(30.6, -7.6, 0.6, 0, TAU); c.fill();
  c.restore();
};

// ───────────────────────────────────────── plants that sway (drawn upright, base at the bottom of the cell)
function kelp(c: CanvasRenderingContext2D, w: number, h: number, a: string, b: string) {
  c.save(); c.translate(w / 2, h - 4);
  for (let i = 0; i < 5; i++) {
    const x0 = (i - 2) * 11, hh = h * (0.62 + 0.3 * ((i * 37) % 7) / 7), bw = 6 + (i % 2) * 2;
    c.beginPath(); c.moveTo(x0 - bw, 0);
    const lean = (i - 2) * 6;
    c.bezierCurveTo(x0 - bw, -hh * 0.4, x0 + lean - 12, -hh * 0.6, x0 + lean * 1.6, -hh);
    c.bezierCurveTo(x0 + lean + 6, -hh * 0.6, x0 + bw, -hh * 0.4, x0 + bw, 0);
    c.closePath();
    c.fillStyle = lin(c, 0, 0, 0, -hh, [[0, a], [1, b]]); c.fill();
    c.strokeStyle = "rgba(0,20,10,.35)"; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.1)"; c.lineWidth = 0.8; for (let k = 1; k < 14; k++) { const v = k / 14, yy = -hh * v, xx = x0 + lean * 1.6 * v * v; c.beginPath(); c.moveTo(xx - bw * (1 - v) * 0.9, yy + 3); c.lineTo(xx, yy - 2); c.lineTo(xx + bw * (1 - v) * 0.9, yy + 3); c.stroke(); }
    c.strokeStyle = "rgba(255,255,255,.15)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, 0); c.quadraticCurveTo(x0 + lean * 0.5, -hh * 0.5, x0 + lean * 1.6, -hh * 0.96); c.stroke();
  }
  c.restore();
}

// ───────────────────────────────────────── registry
const BIRDS = {
  sparrow: { body: "#8a6a48", wing: "#6d5236", tip: "#3e2e1e", belly: "#d9c6a8" },
  swallow: { body: "#1d3a68", wing: "#14284a", tip: "#0a1630", belly: "#e8e0d2" },
  dove: { body: "#c9ccd2", wing: "#a8adb7", tip: "#6b7280", belly: "#f1f1f4" },
  robin: { body: "#7a5a3a", wing: "#5a4430", tip: "#34261a", belly: "#e0703a" },
};
const BUTTER = {
  monarch: { a: "#f08a1e", b: "#ffc15a", edge: "#1a1210", dot: "#fff3d6" },
  blue: { a: "#2f6fd6", b: "#7fb4ff", edge: "#0e1a3a", dot: "#e8f2ff" },
  yellow: { a: "#f2d33a", b: "#fff2a0", edge: "#4a3a10", dot: "#d96a1e" },
  white: { a: "#f4f1ea", b: "#ffffff", edge: "#6a6a62", dot: "#3a3a34" },
  pink: { a: "#e86aa8", b: "#ffc3dc", edge: "#4a1230", dot: "#fff0f6" },
};

export const SPECIES: Record<string, Species> = {
  fish_clown: { id: "fish_clown", w: 160, h: 96, frames: 8, paint: fishPainter("clown") },
  fish_tang: { id: "fish_tang", w: 160, h: 96, frames: 8, paint: fishPainter("tang") },
  fish_butterfly: { id: "fish_butterfly", w: 160, h: 96, frames: 8, paint: fishPainter("butterfly") },
  fish_parrot: { id: "fish_parrot", w: 160, h: 96, frames: 8, paint: fishPainter("parrot") },
  fish_angel: { id: "fish_angel", w: 160, h: 112, frames: 8, paint: fishPainter("angel") },
  fish_sardine: { id: "fish_sardine", w: 144, h: 64, frames: 8, paint: fishPainter("sardine") },
  fish_deep: { id: "fish_deep", w: 160, h: 96, frames: 8, paint: fishPainter("deep") },
  fish_tuna: { id: "fish_tuna", w: 192, h: 96, frames: 8, paint: fishPainter("tuna") },
  jelly_cyan: { id: "jelly_cyan", w: 192, h: 144, frames: 12, paint: jellyPainter([120, 220, 255]) },
  jelly_pink: { id: "jelly_pink", w: 192, h: 144, frames: 12, paint: jellyPainter([255, 130, 220]) },
  whale: { id: "whale", w: 360, h: 190, frames: 10, paint: whale },
  shark: { id: "shark", w: 288, h: 140, frames: 10, paint: shark },
  dolphin: { id: "dolphin", w: 208, h: 100, frames: 10, paint: dolphin },
  manta: { id: "manta", w: 220, h: 190, frames: 12, paint: manta },
  turtle: { id: "turtle", w: 156, h: 100, frames: 12, paint: turtle },
  bird_sparrow: { id: "bird_sparrow", w: 128, h: 140, frames: 8, paint: birdPainter(BIRDS.sparrow) },
  bird_swallow: { id: "bird_swallow", w: 128, h: 140, frames: 8, paint: birdPainter(BIRDS.swallow) },
  bird_dove: { id: "bird_dove", w: 128, h: 140, frames: 8, paint: birdPainter(BIRDS.dove, 1.1) },
  bird_robin: { id: "bird_robin", w: 128, h: 140, frames: 8, paint: birdPainter(BIRDS.robin, 0.9) },
  butterfly_monarch: { id: "butterfly_monarch", w: 96, h: 120, frames: 8, paint: butterflyPainter(BUTTER.monarch) },
  butterfly_blue: { id: "butterfly_blue", w: 96, h: 120, frames: 8, paint: butterflyPainter(BUTTER.blue) },
  butterfly_yellow: { id: "butterfly_yellow", w: 96, h: 120, frames: 8, paint: butterflyPainter(BUTTER.yellow) },
  butterfly_white: { id: "butterfly_white", w: 96, h: 120, frames: 8, paint: butterflyPainter(BUTTER.white) },
  butterfly_pink: { id: "butterfly_pink", w: 96, h: 120, frames: 8, paint: butterflyPainter(BUTTER.pink) },
  bee: { id: "bee", w: 64, h: 64, frames: 8, paint: bee },
  ladybird: { id: "ladybird", w: 48, h: 48, frames: 6, paint: ladybird },
  grasshopper: { id: "grasshopper", w: 96, h: 56, frames: 6, paint: grasshopper },
  kelp_a: { id: "kelp_a", w: 120, h: 200, frames: 1, paint: (c, w, h) => kelp(c, w, h, "#1d5a3a", "#6fd19a") },
  kelp_b: { id: "kelp_b", w: 120, h: 200, frames: 1, paint: (c, w, h) => kelp(c, w, h, "#3d5a1d", "#b6d96f") },
};

/** The same light for every creature: from the upper left, a soft shade low right, and a fine grain on the skin, applied over what the painter drew (and only there). */
function finish(c: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  c.save();
  c.globalCompositeOperation = "source-atop";
  let r = seed >>> 0;
  const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296);
  c.lineCap = "round"; c.lineWidth = 1;
  for (let i = 0; i < (w * h) / 220; i++) {
    const x = rnd() * w, y = rnd() * h, l = 2 + rnd() * 3;
    c.strokeStyle = rnd() < 0.5 ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.08)";
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y + (rnd() - 0.5) * 2); c.stroke();
  }
  c.fillStyle = lin(c, 0, 0, w * 0.9, h * 0.9, [[0, "rgba(255,250,235,.2)"], [0.45, "rgba(255,255,255,0)"], [1, "rgba(8,16,36,.22)"]]);
  c.fillRect(0, 0, w, h);
  c.restore();
}

/** Paints one species' sprite sheet (frames in a row) into a canvas. */
export function paintSheet(s: Species, make: (w: number, h: number) => HTMLCanvasElement): HTMLCanvasElement {
  const cv = make(s.w * s.frames, s.h);
  const c = cv.getContext("2d")!;
  for (let i = 0; i < s.frames; i++) {
    c.save();
    c.beginPath(); c.rect(i * s.w, 0, s.w, s.h); c.clip();
    c.translate(i * s.w, 0);
    s.paint(c, s.w, s.h, i / s.frames);
    finish(c, s.w, s.h, s.w * 131 + s.h * 17);
    c.restore();
  }
  return cv;
}
