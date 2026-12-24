import { clamp, glint, glowOf, TAU } from "../next-fx/draw";
import type { LightTheme } from "./themes";

/** A point of a die's way. `a` = how fresh it is: 1 just drawn, 0 gone. */
export type Way = { x: number; y: number; a: number };
type G = CanvasRenderingContext2D;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Even steps along a way, so a slow frame does not change the texture. */
export function even(way: Way[], step: number): (Way & { nx: number; ny: number; s: number })[] {
  const out: (Way & { nx: number; ny: number; s: number })[] = [];
  let left = 0, run = 0;
  for (let i = 1; i < way.length; i++) {
    const p = way[i - 1], q = way[i], d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < 0.01) continue;
    for (let u = left; u < d; u += step) { const f = u / d; out.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, a: p.a + (q.a - p.a) * f, nx: -(q.y - p.y) / d, ny: (q.x - p.x) / d, s: run + u }); }
    left = (((left - d) % step) + step) % step; run += d;
  }
  return out;
}

/** A band whose width is given point by point: melted rock, a brush stroke. */
function band(g: G, pts: ReturnType<typeof even>, wide: (p: (typeof pts)[number], i: number, side: 1 | -1) => number) {
  if (pts.length < 2) return;
  g.beginPath();
  pts.forEach((p, i) => { const w = wide(p, i, 1); g.lineTo(p.x + p.nx * w, p.y + p.ny * w); });
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i], w = wide(p, i, -1); g.lineTo(p.x - p.nx * w, p.y - p.ny * w); }
  g.closePath(); g.fill();
}
const taper = (i: number, n: number) => Math.min(1, i / 3, (n - 1 - i) / 3);

function molten(g: G, way: Way[], u: number, now: number, c: LightTheme["colors"], link: boolean) {
  const pts = even(way, u * 0.22), n = pts.length, k = link ? 0.66 : 0.62; // a crack in the floor, never brighter than the dice
  const near = (i: number) => 0.35 + 0.65 * Math.min(1, i / 7, (n - 1 - i) / 7); // thin and dark where it meets a die
  const rough = (p: (typeof pts)[number], side: number) => 0.6 + 0.8 * hash(Math.round(p.s / (u * 0.22)) * 3.1 + side * 7 + Math.round(p.x * 0.02));
  // cooled crust, then the glow it lets out, then the melt itself: hot in the middle, darker where it is older
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 0.72; g.fillStyle = "#170a08";
  band(g, pts, (p, i, s) => u * 0.30 * k * rough(p, s) * taper(i, n) * clamp(p.a * 3));
  g.globalCompositeOperation = "lighter"; const lit = glowOf(c[1]);
  for (let i = 0; i < n; i += 3) { const p = pts[i], r = u * 1.1 * k; g.globalAlpha = 0.18 * near(i) * p.a * p.a; g.drawImage(lit, p.x - r, p.y - r, r * 2, r * 2); }
  g.globalCompositeOperation = "source-over";
  for (const [col, w, from] of [[c[2], 0.19, 0], [c[1], 0.125, 0.22], [c[0], 0.035, 0.6]] as const) {
    g.fillStyle = col; g.globalAlpha = 1;
    band(g, pts, (p, i, s) => u * w * k * rough(p, s) * taper(i, n) * near(i) * clamp((p.a - from) * 3.2) * (0.86 + 0.14 * Math.sin(now / 260 - p.s * 0.06)));
  }
}

/** The floor split open: a jagged gap between broken slabs with the fire below showing through, its light on the stone around it, hair cracks running off at the bends. */
function fissure(g: G, way: Way[], u: number, now: number, c: LightTheme["colors"], link: boolean) {
  const pts = even(way, u * 0.42), n = pts.length; if (n < 3) return;
  const at = (p: { s: number }, k: number) => hash(Math.round(p.s / (u * 0.42)) * 2.3 + k), end = (i: number) => clamp(Math.min(i + 0.4, n - 1 - i + 0.4) / 2.4);
  // bends are sharp and uneven; both banks follow the same line, so the gap stays a gap and never swells into a thorn
  const mid = pts.map((p, i) => { const o = (i % 2 ? 1 : -1) * u * (0.05 + 0.15 * at(p, 1)) * end(i); return { x: p.x + p.nx * o + p.ny * u * 0.12 * (at(p, 5) - 0.5), y: p.y + p.ny * o - p.nx * u * 0.12 * (at(p, 5) - 0.5), a: p.a, nx: p.nx, ny: p.ny, w: u * (link ? 0.17 : 0.13) * (0.65 + 0.6 * at(p, 9)) * (0.45 + 0.55 * end(i)) * clamp(p.a * 2.5) }; });
  const gap = (k: number, dx = 0, dy = 0) => { g.beginPath(); mid.forEach((p) => g.lineTo(p.x + p.nx * p.w * k + dx, p.y + p.ny * p.w * k + dy)); for (let i = n - 1; i >= 0; i--) { const p = mid[i]; g.lineTo(p.x - p.nx * p.w * k + dx, p.y - p.ny * p.w * k + dy); } g.closePath(); };
  const beat = (i: number) => 0.82 + 0.18 * Math.sin(now / 300 - i * 0.8), fade = clamp(mid[n - 1].a * 2.5);
  g.globalCompositeOperation = "lighter"; const lit = glowOf(c[1]);
  mid.forEach((p, i) => { const r = u * 1.15; g.globalAlpha = 0.24 * p.a * beat(i); g.drawImage(lit, p.x - r, p.y - r, r * 2, r * 2); });
  g.globalCompositeOperation = "source-over"; g.lineJoin = "miter"; g.miterLimit = 3; g.lineCap = "butt";
  mid.forEach((p, i) => { // hair cracks
    if (i < 1 || i > n - 2 || at(pts[i], 13) < 0.45) return; const side = i % 2 ? 1 : -1; let x = p.x, y = p.y; g.beginPath(); g.moveTo(x, y);
    for (let q = 0; q < 3; q++) { x += (p.nx * side + p.ny * (at(pts[i], q) - 0.5) * 1.8) * u * 0.21; y += (p.ny * side - p.nx * (at(pts[i], q) - 0.5) * 1.8) * u * 0.21; g.lineTo(x, y); }
    g.globalAlpha = 0.85 * clamp(p.a * 2.5); g.strokeStyle = "#140605"; g.lineWidth = u * 0.085; g.stroke(); g.strokeStyle = c[1]; g.lineWidth = Math.max(0.6, u * 0.03); g.stroke();
  });
  g.globalAlpha = 0.9 * fade; g.fillStyle = "#120504"; gap(2.1); g.fill(); // the depth of the slab, seen on the far bank
  g.globalAlpha = 0.55 * fade; g.strokeStyle = "#e8906a"; g.lineWidth = Math.max(0.6, u * 0.035); g.beginPath(); mid.forEach((p) => { const s = p.nx * 0.5 + p.ny > 0 ? 2.2 : -2.2; g.lineTo(p.x + p.nx * p.w * s, p.y + p.ny * p.w * s); }); g.stroke(); // the edge the fire catches
  g.globalAlpha = fade; g.fillStyle = c[2]; gap(1.15); g.fill(); g.fillStyle = c[1]; gap(0.85); g.fill(); g.fillStyle = c[0]; g.globalAlpha = 0.95 * fade * beat(0); gap(0.30); g.fill();
}

function bolt(g: G, way: Way[], u: number, now: number, c: LightTheme["colors"], link: boolean) {
  if (way.length < 2) return;
  const beat = Math.floor(now / 70), pts = even(way, u * 0.34), n = pts.length; if (n < 2) return;
  // the same channel is struck again and again, never the same twice; between strikes only its glow stays
  const on = hash(beat * 1.7 + n) > 0.25, line = pts.map((p, i) => { const j = (hash(beat * 31 + i * 5.3) - 0.5) * u * 0.62 * (i === 0 || i === n - 1 ? 0 : 1); return [p.x + p.nx * j, p.y + p.ny * j, p.a] as const; });
  g.globalCompositeOperation = "lighter"; g.lineJoin = g.lineCap = "round";
  const halo = glowOf(c[2]); for (let i = 0; i < n; i += 3) { const [x, y, a] = line[i], r = u * 1.2; g.globalAlpha = 0.26 * a; g.drawImage(halo, x - r, y - r, r * 2, r * 2); }
  if (!on) return;
  const stroke = (from: number, to: number, l: readonly (readonly [number, number, number])[]) => { for (let i = from + 1; i < to; i++) { const a = l[i][2]; if (a < 0.05) continue; for (const [w, col, al] of [[0.20, c[2], 0.45], [0.10, c[1], 0.8], [0.045, c[0], 1]] as const) { g.strokeStyle = col; g.globalAlpha = al * clamp(a * 2); g.lineWidth = Math.max(0.7, u * w * (link ? 1.1 : 0.9)); g.beginPath(); g.moveTo(l[i - 1][0], l[i - 1][1]); g.lineTo(l[i][0], l[i][1]); g.stroke(); } } };
  stroke(0, n, line);
  for (let b = 0; b < Math.min(5, 1 + n / 7); b++) { // side branches
    const i = 1 + Math.floor(hash(beat * 7 + b * 3.7) * (n - 2)), p = pts[i], s = hash(beat + b * 9) > 0.5 ? 1 : -1; let x = line[i][0], y = line[i][1]; const arm: [number, number, number][] = [[x, y, p.a]];
    for (let q = 1; q <= 4; q++) { x += (p.nx * s * 0.8 + p.ny * 0.5) * u * 0.34 + (hash(beat * 3 + b * 11 + q) - 0.5) * u * 0.4; y += (p.ny * s * 0.8 - p.nx * 0.5) * u * 0.34 + (hash(beat * 5 + b * 13 + q) - 0.5) * u * 0.4; arm.push([x, y, p.a * (0.7 - 0.14 * q)]); }
    stroke(0, arm.length, arm);
  }
}

function stars(g: G, way: Way[], u: number, now: number, c: LightTheme["colors"], link: boolean) {
  g.globalCompositeOperation = "lighter";
  const cloud = even(way, u * 0.55);
  if (!link) cloud.forEach((p, i) => { const r = u * (1.0 + 0.8 * hash(i * 3.3)), o = (hash(i * 7.9) - 0.5) * u * 0.9; g.globalAlpha = 0.20 * p.a; g.drawImage(glowOf(c[1 + (i % 2)]), p.x + p.nx * o - r, p.y + p.ny * o - r, r * 2, r * 2); });
  else { const e = way[way.length - 1], s = way[0], l = g.createLinearGradient(s.x, s.y, e.x, e.y); l.addColorStop(0, c[0]); l.addColorStop(0.5, c[1]); l.addColorStop(1, c[0]); g.strokeStyle = l; g.lineWidth = Math.max(0.8, u * 0.045); g.globalAlpha = 0.75 * s.a; g.beginPath(); way.forEach((p) => g.lineTo(p.x, p.y)); g.stroke(); }
  const dust = even(way, u * (link ? 0.7 : 0.17));
  dust.forEach((p, i) => {
    const q = hash(i * 12.7 + 3), o = (hash(i * 5.1) + hash(i * 8.3) - 1) * u * (link ? 0.35 : 1.15), tw = 0.55 + 0.45 * Math.sin(now / (140 + 160 * q) + i * 2.4), x = p.x + p.nx * o, y = p.y + p.ny * o;
    if (q > 0.86) glint(g, x, y, u * (0.30 + 0.30 * hash(i)) * (0.7 + 0.3 * tw), q > 0.93 ? c[0] : "#d8c8ff", p.a * tw);
    else { g.globalAlpha = p.a * tw; g.fillStyle = q > 0.5 ? "#ffffff" : c[1]; g.beginPath(); g.arc(x, y, u * (0.018 + 0.045 * q), 0, TAU); g.fill(); }
  });
}

/** One column of the curtain, painted once: a hard bright hem, rays that thin out upwards. */
let hem: HTMLCanvasElement | null = null;
function curtain(g: G, way: Way[], u: number, now: number, c: LightTheme["colors"], link: boolean) {
  if (!hem) { hem = document.createElement("canvas"); hem.width = 4; hem.height = 128; const x = hem.getContext("2d")!, l = x.createLinearGradient(0, 0, 0, 128); for (const [s, col] of [[0, "#9a6cff00"], [0.35, c[2] + "38"], [0.70, c[1] + "80"], [0.92, c[0] + "c8"], [0.97, "#c8ffe8d0"], [1, c[0] + "00"]] as const) l.addColorStop(s, col); x.fillStyle = l; x.fillRect(0, 0, 4, 128); }
  g.globalCompositeOperation = "lighter"; const st = Math.max(1, u * 0.05);
  // the way is lifted a little at the back, so the light hangs over the board like a cloth
  for (const p of even(way, st)) {
    const wave = Math.sin(p.s / (u * 0.9) - now / 520) * u * 0.20 + Math.sin(p.s / (u * 0.37) + now / 830) * u * 0.08, ray = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(p.s / (u * 0.21) + now / 410 + 2 * Math.sin(p.s / u)));
    const h = u * (link ? 2.6 : 2.1) * (0.65 + 0.35 * ray) * clamp(p.a * 2.2); g.globalAlpha = clamp(p.a * 1.6) * (0.16 + 0.34 * ray) * (0.12 + 0.88 * Math.abs(p.ny)); /* where the cloth is seen edge on it must not burn out */ g.drawImage(hem, p.x - st * 0.75, p.y + p.ny * wave - h, st * 1.5, h);
  }
}

function tube(g: G, way: Way[], u: number, now: number, c: LightTheme["colors"], link: boolean, no: number) {
  if (way.length < 2) return; const col = c[1 + (no % 2)], age = 1 - way[way.length - 1].a;
  const flick = !link && age < 0.10 ? (Math.floor(now / 45) % 2 ? 1 : 0.35) : 0.94 + 0.06 * Math.sin(now / 90), w = u * (link ? 0.20 : 0.17);
  const pts = even(way, u * 0.5).filter((p) => p.a > 0.02), last = way[way.length - 1]; if (pts.length < 2) return;
  const line = (dx: number, dy: number) => { g.beginPath(); g.moveTo(pts[0].x + dx, pts[0].y + dy); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; g.quadraticCurveTo(a.x + dx, a.y + dy, (a.x + b.x) / 2 + dx, (a.y + b.y) / 2 + dy); } g.lineTo(last.x + dx, last.y + dy); g.stroke(); };
  g.lineCap = g.lineJoin = "round"; const a = clamp(last.a * 3);
  g.globalCompositeOperation = "source-over"; g.strokeStyle = "#000"; g.globalAlpha = 0.35 * a; g.lineWidth = w; line(w * 0.7, w * 0.9);
  g.globalCompositeOperation = "lighter"; g.strokeStyle = col; { const halo = glowOf(col), r = w * 5.5; for (const p of pts) { g.globalAlpha = 0.17 * a * flick; g.drawImage(halo, p.x - r, p.y - r, r * 2, r * 2); } }
  g.globalCompositeOperation = "source-over"; g.globalAlpha = a * flick; g.lineWidth = w * 1.25; line(0, 0); g.strokeStyle = "#fff"; g.globalAlpha = 0.92 * a * flick; g.lineWidth = w * 0.45; line(0, 0);
  g.fillStyle = "#20222c"; g.globalAlpha = a; for (const e of [pts[0], last]) { g.beginPath(); g.arc(e.x, e.y, w * 0.8, 0, TAU); g.fill(); } // the metal caps of the tube
}

function brush(g: G, way: Way[], u: number, c: LightTheme["colors"], link: boolean) {
  const pts = even(way, u * 0.14), n = pts.length; if (n < 4) return; g.globalCompositeOperation = "source-over"; g.lineCap = "round";
  // the wet body, then single hairs: the stroke runs dry towards its end and shows the paper
  const press = (i: number) => Math.min(1, i / 5) * (0.55 + 0.45 * Math.sin((i / n) * Math.PI)) * (0.9 + 0.2 * hash(i >> 1)), body = u * (link ? 0.075 : 0.19);
  g.fillStyle = c[0]; for (const [w, al] of [[1.35, 0.18], [1, 0.80]] as const) { g.globalAlpha = al * clamp(pts[n - 1].a * 2.5); band(g, pts, (p, i, s) => body * w * press(i) * (0.85 + 0.3 * hash(i * 3 + s)) * (1 - 0.75 * clamp((i / n - 0.55) / 0.45))); }
  for (let h = 0; h < 7; h++) { const o = ((h + 0.5) / 7 - 0.5) * 2.1; g.strokeStyle = c[h % 3]; g.lineWidth = Math.max(0.6, u * (0.022 + 0.03 * hash(h * 5))); g.globalAlpha = 0.45 * clamp(pts[n - 1].a * 2.5); g.beginPath(); let pen = false; for (let i = 1; i < n; i++) { const p = pts[i], dry = hash(h * 17 + (i >> 2)) < clamp((i / n - 0.35) * 0.9), w = body * press(i) * o; if (dry) { pen = false; continue; } if (pen) g.lineTo(p.x + p.nx * w, p.y + p.ny * w); else g.moveTo(p.x + p.nx * w, p.y + p.ny * w); pen = true; } g.stroke(); }
  if (!link) for (let i = 4; i < n; i += 9) { const p = pts[i], q = hash(i * 2.9), o = (q > 0.5 ? 1 : -1) * u * (0.35 + 0.4 * hash(i)); g.globalAlpha = 0.55 * p.a; g.fillStyle = c[0]; g.beginPath(); g.ellipse(p.x + p.nx * o, p.y + p.ny * o, u * (0.03 + 0.05 * q), u * (0.025 + 0.03 * q), q * 3, 0, TAU); g.fill(); }
  else for (const f of n > 26 ? [0.36, 0.64] : [0.5]) { // a joint of bamboo: leaves pressed down at the stem and drawn off to a point
    const p = pts[Math.round(f * n)], flip = f > 0.5 ? -1 : 1; g.fillStyle = c[0];
    for (const [turn, l, al] of [[0.55, 1.5, 0.86], [1.15, 1.2, 0.72], [-0.15, 1.05, 0.55]] as const) { const L = u * l; g.globalAlpha = al * clamp(p.a * 2.5); g.save(); g.translate(p.x, p.y); g.scale(flip, 1); g.rotate(turn); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.18, -L * 0.13, L * 0.55, -L * 0.09, L, L * 0.05); g.bezierCurveTo(L * 0.6, L * 0.07, L * 0.25, L * 0.09, 0, 0); g.fill(); g.restore(); }
  }
}

export function light(g: G, t: LightTheme, way: Way[], u: number, now: number, link: boolean, no: number) {
  if (way.length < 2) return; g.save();
  if (t.form === "molten") molten(g, way, u, now, t.colors, link); else if (t.form === "fissure") fissure(g, way, u, now, t.colors, link); else if (t.form === "bolt") bolt(g, way, u, now, t.colors, link); else if (t.form === "stars") stars(g, way, u, now, t.colors, link);
  else if (t.form === "curtain") curtain(g, way, u, now, t.colors, link); else if (t.form === "tube") tube(g, way, u, now, t.colors, link, no); else brush(g, way, u, t.colors, link);
  g.restore();
}
