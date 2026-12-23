/**
 * Win / yacht / straight / bonus moments, candidate version. Bits are solid models turned once and photographed (scripts/art3d/fx/sprites.py), so a petal shows its curl
 * and a coin its edge; fire, lightning, the rainbow and the galaxy are drawn as light. One canvas, no DOM particles. Every position is a formula of the clock:
 * a moment can be frozen at any time, and a slow device drops frames without changing the picture.
 */
export type FxMoment = "win" | "yacht" | "large" | "bonus";
export const FX_SECONDS: Record<FxMoment, number> = { win: 3.4, yacht: 2.1, large: 1.8, bonus: 2.0 };

const FILES = import.meta.glob<string>("./assets/fx-bits/*.webp", { query: "?url", import: "default", eager: true });
const STEPS = 12, TAU = Math.PI * 2;
type Way = "fall" | "rise" | "float" | "drop";
/** size = share of the short side; g = pull in screen heights per s²; sway in widths; spin = turns per second */
type Bits = { art: string; rows: number; way: Way; size: number; sway: number; spin: number; n: number; glint?: string; glow: string };
const BITS: Record<string, Bits> = {
  hearts: { art: "heart", rows: 3, way: "rise", size: 0.115, sway: 0.03, spin: 0.35, n: 26, glow: "#ff5f8a" },
  stars: { art: "star", rows: 2, way: "fall", size: 0.105, sway: 0.01, spin: 0.7, n: 28, glint: "#fff3c0", glow: "#ffcf4a" },
  bubbles: { art: "bubble", rows: 3, way: "rise", size: 0.16, sway: 0.035, spin: 0.25, n: 20, glow: "#bfe8ff" },
  petals: { art: "petal", rows: 2, way: "float", size: 0.085, sway: 0.07, spin: 0.55, n: 40, glow: "#ffb3cb" },
  snow: { art: "snow", rows: 3, way: "float", size: 0.095, sway: 0.05, spin: 0.22, n: 34, glint: "#e8f7ff", glow: "#cfeaff" },
  christmas: { art: "snow", rows: 3, way: "float", size: 0.105, sway: 0.05, spin: 0.25, n: 34, glint: "#ffe9a0", glow: "#ffe2a0" },
  maple: { art: "maple", rows: 3, way: "float", size: 0.115, sway: 0.09, spin: 0.5, n: 30, glow: "#ffb060" },
  notes: { art: "note", rows: 3, way: "rise", size: 0.12, sway: 0.045, spin: 0.3, n: 22, glow: "#a58bff" },
  coins: { art: "coin", rows: 1, way: "drop", size: 0.115, sway: 0, spin: 1.5, n: 34, glint: "#fff6cf", glow: "#ffc12e" },
  ribbons: { art: "ribbon", rows: 3, way: "fall", size: 0.17, sway: 0.05, spin: 0.8, n: 26, glow: "#ff8fc0" },
  confetti: { art: "confetti", rows: 3, way: "fall", size: 0.07, sway: 0.04, spin: 1.1, n: 54, glint: "#fff0b8", glow: "#ffcf4a" },
};
/** Items made of light instead of solid bits. */
const LIGHTS = new Set(["fireworks", "lightning", "galaxy", "rainbow"]);
export const FX_NEXT = [...Object.keys(BITS), ...LIGHTS];

const sheets = new Map<string, Promise<HTMLImageElement>>();
const sheet = (name: string) => {
  let p = sheets.get(name);
  if (!p) { p = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = FILES[`./assets/fx-bits/${name}.webp`]; }); sheets.set(name, p); }
  return p;
};
const random = (seed: string) => { let s = 7; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const clamp = (x: number) => Math.max(0, Math.min(1, x)), ease = (x: number) => 1 - (1 - clamp(x)) ** 3;

/** Soft round light, painted once per colour. */
const glows = new Map<string, HTMLCanvasElement>();
function glowOf(color: string) {
  let c = glows.get(color);
  if (!c) { c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, color); g.addColorStop(0.25, color + "88"); g.addColorStop(0.6, color + "22"); g.addColorStop(1, color + "00"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); glows.set(color, c); }
  return c;
}
/** Four-point glint: two crossed slivers of light. */
function glint(x: CanvasRenderingContext2D, px: number, py: number, r: number, color: string, a: number) {
  if (a <= 0.01) return; x.globalAlpha = a; x.fillStyle = color; x.beginPath();
  for (let i = 0; i < 8; i++) { const q = (i * Math.PI) / 4, k = i % 2 ? r * 0.13 : r; x.lineTo(px + Math.sin(q) * k, py - Math.cos(q) * k); }
  x.closePath(); x.fill(); x.drawImage(glowOf(color), px - r * 0.6, py - r * 0.6, r * 1.2, r * 1.2);
}

type Draw = (x: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

function bits(b: Bits, img: HTMLImageElement, kind: FxMoment, r: () => number, share: number, light: boolean): Draw {
  const n = Math.max(8, Math.round((kind === "win" ? b.n : b.n * 0.95) * share)), tile = img.width / STEPS;
  const parts = Array.from({ length: n }, (_, i) => {
    const z = 0.62 + 0.76 * ((i + r() * 0.6) / n); // far ones first, so near ones pass in front
    const a = r() * TAU, u = r();
    return { z, a, u, v: r(), ph: r() * TAU, row: b.art === "snow" ? (light ? 1 + (i % 2) : i % 2) : i % b.rows, dir: r() < 0.5 ? -1 : 1, lag: r(), tilt: (r() - 0.5) * 0.9, gl: r() };
  });
  return (x, w, h, t) => {
    const m = Math.min(w, h), end = FX_SECONDS[kind];
    if (kind === "yacht" || kind === "bonus") { const k = t / 0.5; if (k < 1) { const R = m * (0.35 + 0.9 * ease(k)); x.globalCompositeOperation = "lighter"; x.globalAlpha = (1 - k) ** 2 * 0.8; x.drawImage(glowOf(b.glow), w / 2 - R, h * (kind === "yacht" ? 0.42 : 0.6) - R, 2 * R, 2 * R); x.globalCompositeOperation = "source-over"; } }
    if (kind === "large") { const k = t / 0.75; if (k < 1.25) { const px = w * (0.02 + 0.96 * k), R = m * 0.42; x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.65 * clamp((1.25 - k) * 4) * clamp(k * 6); x.drawImage(glowOf(b.glow), px - R, h * 0.62 - R, 2 * R, 2 * R); x.globalCompositeOperation = "source-over"; } }
    for (const p of parts) {
      let born: number, px: number, py: number; const s = p.z;
      const up = b.way === "rise", soft = b.way === "float";
      if (kind === "win") {
        const life = b.way === "drop" ? 1.7 : soft ? 2.5 : 2.1; born = p.lag * (end - life); const q = t - born; if (q < 0 || q > life) continue;
        const wind = soft ? 0.13 * q * s : 0; px = p.u * 1.1 - 0.05 - (soft ? 0.12 : 0) + wind + b.sway * Math.sin(p.ph + q * (soft ? 2.1 : 2.8)) * s;
        if (up) py = 1.08 - (0.52 * q + 0.05 * q * q) * s; // rising things leave through the top
        else if (soft) py = -0.10 + 0.50 * q * s + 0.03 * Math.sin(p.ph + q * 4.2);
        else if (b.way === "drop") { // coins fall, ring on the floor and hop
          const g = 3.1, floor = 0.86 + 0.09 * (s - 0.62), hit = Math.sqrt((2 * (floor + 0.12)) / g); if (q < hit) py = -0.12 + 0.5 * g * q * q; else { const v = g * hit * 0.36, k = q - hit, k1 = (2 * v) / g; py = k < k1 ? floor - (v * k - 0.5 * g * k * k) : floor - Math.max(0, v * 0.35 * (k - k1) - 0.5 * g * (k - k1) ** 2); px += p.dir * 0.05 * Math.min(k, k1 * 1.4); }
        } else py = -0.10 + (0.34 * q + 0.16 * q * q) * s;
        const f = Math.min(clamp(q * 5), clamp((life - q) * (b.art === "bubble" ? 12 : 3.5))); one(px * w, py * h, f, q);
      } else if (kind === "large") {
        const at = (p.u * 5) | 0; born = 0.05 + at * 0.15 + p.lag * 0.08; const q = t - born; if (q < 0 || q > 1.0) continue;
        px = 0.10 + at * 0.2 + (p.v - 0.5) * 0.10 + (p.dir * 0.05 * ease(q * 2) + b.sway * 0.4 * Math.sin(p.ph + q * 4)); const v = (0.95 + 0.5 * p.v) * s; py = 0.68 - v * q * (up ? 0.55 : 1) + (up ? 0 : 1.15 * q * q); one(px * w, py * h, Math.min(clamp(q * 9), clamp((1 - q) * 4)), q);
      } else {
        born = kind === "bonus" ? p.lag * 0.45 : p.lag * 0.06; const life = kind === "bonus" ? 1.5 : 1.95, q = t - born; if (q < 0 || q > life) continue;
        const wide = kind === "bonus" ? 0.75 : TAU / 2, dir = kind === "bonus" ? (p.u - 0.5) * 2 * wide : p.a, drag = kind === "bonus" ? 1.4 : 4.6, go = (1 - Math.exp(-drag * q)) / drag, v = (kind === "bonus" ? 1.15 + 0.7 * p.v : 0.9 + 1.7 * p.v) * m * s;
        px = w / 2 + Math.sin(dir) * v * go * (w > h ? 1.35 : 1) + b.sway * m * Math.sin(p.ph + q * 3) * clamp(q * 2); py = h * (kind === "bonus" ? 0.66 : 0.42) - Math.cos(dir) * v * go + m * (up ? -0.10 : soft ? 0.12 : kind === "bonus" ? 0.55 : 0.16) * q * q; one(px, py, Math.min(clamp(q * 12), clamp((life - q) * 3)), q);
      }
      function one(sx: number, sy: number, a: number, q: number) {
        const pop = kind === "win" ? 1 : 0.35 + 0.65 * ease(q * 5), size = b.size * m * s * pop * 1.25, turn = p.ph / TAU + q * b.spin * (0.7 + 0.6 * p.v) * p.dir, k = ((Math.floor(turn * STEPS) % STEPS) + STEPS) % STEPS;
        if (b.art === "bubble" && kind === "win" && a < 1 && q > 1) { x.globalAlpha = a; x.strokeStyle = "#e8f6ff"; x.lineWidth = Math.max(1, size * 0.02); for (let i = 0; i < 7; i++) { const c = p.ph + (i * TAU) / 7, r0 = size * (0.5 + 0.25 * (1 - a)); x.beginPath(); x.moveTo(sx + Math.cos(c) * r0, sy + Math.sin(c) * r0); x.lineTo(sx + Math.cos(c) * (r0 + size * 0.10), sy + Math.sin(c) * (r0 + size * 0.10)); x.stroke(); } return; } // a bubble bursts, it does not fade
        x.globalAlpha = a; x.save(); x.translate(sx, sy); x.rotate(b.art === "bubble" ? 0 : p.tilt + 0.35 * Math.sin(p.ph + q * 2.2) + (soft ? q * 0.5 * p.dir : 0)); x.drawImage(img, k * tile, p.row * tile, tile, tile, -size / 2, -size / 2, size, size); x.restore();
        if (b.glint && p.gl > 0.45) { const g = Math.max(0, Math.sin(p.ph + q * 5.5)) ** 10; if (g > 0.05) { x.globalCompositeOperation = "lighter"; glint(x, sx + size * 0.16 * p.dir, sy - size * 0.18, size * 0.55 * g, b.glint, a * g); x.globalCompositeOperation = "source-over"; } }
      }
    }
  };
}

/** Shells climb, open and rain; each spark is a streak from where it was a moment ago. */
function fireworks(kind: FxMoment, r: () => number, share: number, light: boolean): Draw {
  // on a pale card light cannot add anything, so the sparks are painted in full colour instead
  const pairs = light ? [["#e8203a", "#ff9a2e"], ["#f08a00", "#ffc21f"], ["#1f7be8", "#38c3ff"], ["#12a150", "#8fd61f"], ["#8a35e0", "#ff5fc4"]] : [["#ff5b5b", "#ffd08a"], ["#ffd23f", "#fff6cf"], ["#4db1ff", "#d6f0ff"], ["#5fe08a", "#eaffd0"], ["#c07bff", "#ffd3f4"]];
  const at = kind === "win" ? [[0.26, 0.34, 0.25, 1], [0.74, 0.26, 0.65, 1.1], [0.50, 0.44, 1.05, 1.25], [0.18, 0.24, 1.5, 0.8], [0.84, 0.48, 1.7, 0.85]] : kind === "yacht" ? [[0.5, 0.42, 0, 1.35], [0.27, 0.34, 0.28, 0.75], [0.73, 0.34, 0.42, 0.75]] : kind === "large" ? [0.1, 0.3, 0.5, 0.7, 0.9].map((x, i) => [x, 0.46, 0.05 + i * 0.15, 0.55]) : [[0.5, 0.42, 0.18, 1.1], [0.3, 0.5, 0.42, 0.6], [0.7, 0.5, 0.5, 0.6]];
  const shells = at.map(([x, y, t0, k], i) => ({ x, y, t0, k, c: pairs[(i + ((r() * 5) | 0)) % 5], rise: kind === "win" || kind === "bonus" ? 0.34 : 0, sparks: Array.from({ length: Math.round((kind === "large" ? 22 : 64) * Math.max(0.5, share)) }, (_, j) => { const q = r() * 2 - 1, a = r() * TAU, c = Math.sqrt(1 - q * q), sp = j % 4 === 0 ? 0.48 : 0.90 + 0.14 * r(); return { x: c * Math.cos(a) * sp, y: q * sp, in: j % 4 === 0, tw: r() * TAU, l: 0.85 + 0.35 * r() }; }) }));
  return (x, w, h, t) => {
    const m = Math.min(w, h); x.globalCompositeOperation = light ? "source-over" : "lighter"; x.lineCap = "round";
    for (const s of shells) {
      const q = t - s.t0, cx = s.x * w, cy = s.y * h, R = m * 0.44 * s.k;
      if (q < 0 && s.rise && q > -s.rise) { const k = 1 + q / s.rise, y0 = h * 1.02, yy = y0 + (cy - y0) * (1 - (1 - k) ** 2), k2 = Math.max(0, k - 0.14), y2 = y0 + (cy - y0) * (1 - (1 - k2) ** 2); const g = x.createLinearGradient(cx, yy, cx, y2); g.addColorStop(0, light ? "#ff8a1f" : "#fff3d0"); g.addColorStop(1, "#ffb04000"); x.globalAlpha = 0.9; x.strokeStyle = g; x.lineWidth = Math.max(1.2, m * 0.007); x.beginPath(); x.moveTo(cx, y2); x.lineTo(cx, yy); x.stroke(); }
      if (q < 0 || q > 1.5) continue;
      if (q < 0.28) { const k = 1 - q / 0.28; x.globalAlpha = k * k; x.drawImage(glowOf(light ? s.c[1] : "#fff4dc"), cx - R * 0.9, cy - R * 0.9, R * 1.8, R * 1.8); }
      x.globalAlpha = 0.30 * clamp(1 - q); x.drawImage(glowOf(s.c[0]), cx - R * 1.25, cy - R * 1.25, R * 2.5, R * 2.5);
      const pos = (p: { x: number; y: number }, u: number) => { const e = (1 - Math.exp(-4.2 * Math.max(0, u))); return [cx + p.x * R * e, cy + p.y * R * e + 0.20 * R * u * u] as const; };
      for (const p of s.sparks) { const life = p.l * (p.in ? 0.8 : 1.15), k = q / life; if (k >= 1) continue; const [ax, ay] = pos(p, q), [bx, by] = pos(p, q - 0.05 - 0.13 * k); let a = k < 0.55 ? 1 : (1 - k) / 0.45; if (k > 0.55) a *= 0.45 + 0.55 * Math.sin(p.tw + q * 42); if (a <= 0) continue;
        x.globalAlpha = a; x.strokeStyle = p.in ? s.c[1] : s.c[0]; x.lineWidth = Math.max(1, m * (light ? 0.013 : 0.0085) * s.k ** 0.5 * (1 - 0.5 * k)); x.beginPath(); x.moveTo(bx, by); x.lineTo(ax, ay); x.stroke(); x.fillStyle = light ? x.strokeStyle : "#fffdf2"; const d = Math.max(0.8, m * (light ? 0.009 : 0.0052) * (1 - 0.5 * k)); x.beginPath(); x.arc(ax, ay, d, 0, TAU); x.fill(); }
    }
    x.globalCompositeOperation = "source-over";
  };
}

/** Real strokes: a jagged leader with side branches, struck two or three times along the same channel, then the afterglow. */
function lightning(kind: FxMoment, r: () => number, light: boolean): Draw {
  type P = [number, number]; const jag = (a: P, b: P, rough: number): P[] => { let l: P[] = [a, b]; for (let k = 0, q = rough; k < 6; k++, q *= 0.56) { const o: P[] = [l[0]]; for (let i = 1; i < l.length; i++) { const [x0, y0] = l[i - 1], [x1, y1] = l[i], dx = x1 - x0, dy = y1 - y0, n = Math.hypot(dx, dy) || 1, d = (r() - 0.5) * q; o.push([(x0 + x1) / 2 - (dy / n) * d, (y0 + y1) / 2 + (dx / n) * d], l[i]); } l = o; } return l; };
  const bolt = (a: P, b: P, t0: number, k: number) => { const main = jag(a, b, 0.32 * k), arms = [0.2, 0.36, 0.52, 0.68].map((q) => { const i = Math.round(q * (main.length - 1)), s = main[i], an = Math.atan2(b[1] - a[1], b[0] - a[0]) + (r() < 0.5 ? -1 : 1) * (0.45 + 0.4 * r()), L = (0.16 + 0.18 * r()) * k; return jag(s, [s[0] + Math.cos(an) * L, s[1] + Math.sin(an) * L], 0.09 * k); }); return { main, arms, t0, k, sparks: Array.from({ length: 14 }, () => ({ a: -Math.PI * r(), v: 0.25 + 0.55 * r() })) }; };
  const DARK = [[0.075, "#3d6bff", 0.10], [0.034, "#5d8dff", 0.28], [0.014, "#a9cdff", 0.8], [0.0062, "#ffffff", 1]] as const, LIT = [[0.075, "#7c5cff", 0.10], [0.040, "#4f6bff", 0.30], [0.020, "#2f57f5", 1], [0.0085, "#fffbe0", 1]] as const;
  const list = kind === "win" ? [bolt([0.30, -0.05], [0.22, 0.92], 0.1, 1), bolt([0.72, -0.05], [0.80, 0.90], 0.75, 1.05), bolt([0.46, -0.05], [0.52, 0.96], 1.5, 1.25)] : kind === "yacht" ? [0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * TAU + 0.4 + r() * 0.4, L = 0.50 + 0.16 * r(); return bolt([0.5, 0.42], [0.5 + Math.cos(a) * L, 0.42 + Math.sin(a) * L * 0.8], 0.05 + (i % 3) * 0.12, 0.62); }) : kind === "large" ? [0, 1, 2, 3].map((i) => bolt([0.1 + i * 0.2, 0.62], [0.3 + i * 0.2, 0.62], 0.05 + i * 0.16, 0.62)) : [bolt([0.5, -0.05], [0.5, 0.64], 0.05, 1), bolt([0.5, 0.64], [0.16, 0.36], 0.35, 0.5), bolt([0.5, 0.64], [0.84, 0.36], 0.42, 0.5)];
  return (x, w, h, t) => {
    const m = Math.min(w, h); x.globalCompositeOperation = light ? "source-over" : "lighter"; x.lineJoin = x.lineCap = "round";
    for (const b of list) {
      const q = t - b.t0; if (q < 0 || q > 0.95) continue; const strike = q < 0.07 ? 1 : q < 0.13 ? 0.25 : q < 0.22 ? 0.95 : q < 0.27 ? 0.35 : q < 0.34 ? 0.8 : 0.8 * (1 - (q - 0.34) / 0.45), grow = clamp(q / 0.05), end = b.main[b.main.length - 1];
      if (strike > 0) { const path = (l: P[], upTo = 1) => { x.beginPath(); const n = Math.max(2, Math.round(l.length * upTo)); for (let i = 0; i < n; i++) x.lineTo(l[i][0] * w, l[i][1] * h); x.stroke(); };
        if (q < 0.30 && kind === "win") { x.globalAlpha = (light ? 0.30 : 0.16) * strike; x.fillStyle = light ? "#2b3f8f" : "#9cc4ff"; x.fillRect(0, 0, w, h); }
        for (const [lw, col, a] of light ? LIT : DARK) { x.strokeStyle = col; x.globalAlpha = a * strike; x.lineWidth = Math.max(0.8, lw * m * b.k); path(b.main, grow); if (grow === 1) { x.lineWidth *= 0.5; x.globalAlpha = a * strike * 0.8; for (const l of b.arms) path(l); } }
        const R = m * 0.28 * b.k; x.globalAlpha = strike * 0.9; x.drawImage(glowOf(light ? "#5d7dff" : "#a9cdff"), end[0] * w - R, end[1] * h - R, R * 2, R * 2); }
      if (q > 0.05) for (const s of b.sparks) { const u = q - 0.05, px = end[0] * w + Math.cos(s.a) * s.v * m * u, py = end[1] * h + Math.sin(s.a) * s.v * m * u + 0.9 * m * u * u; x.globalAlpha = clamp(1 - u / 0.8); x.strokeStyle = light ? "#ff9a1f" : "#ffe9a0"; x.lineWidth = Math.max(1, m * 0.006); x.beginPath(); x.moveTo(px, py); x.lineTo(px - Math.cos(s.a) * s.v * m * 0.03, py - (Math.sin(s.a) * s.v + 1.8 * u) * m * 0.03); x.stroke(); }
    }
    x.globalCompositeOperation = "source-over";
  };
}

/** A tilted spiral of a few hundred stars winds up, holds and scatters. */
function galaxy(kind: FxMoment, r: () => number, share: number): Draw {
  const hue = ["#ffe3b8", "#ffd0ea", "#c9b0ff", "#8fb0ff", "#6fd6ff"], wide = kind === "large";
  const stars = Array.from({ length: Math.round((kind === "win" ? 420 : 260) * Math.max(0.45, share)) }, (_, i) => { const d = Math.pow(r(), 0.72), arm = i % 2; return { d, a: arm * Math.PI + 4.6 * Math.log(d + 0.10) + (r() - 0.5) * (0.35 + 0.5 * (1 - d)), y: (r() - 0.5) * 0.10 * (1 - d), s: Math.pow(r(), 4), c: hue[Math.min(4, Math.floor(d * 4.2 + r()))], tw: r() * TAU }; });
  const gas = Array.from({ length: 22 }, (_, i) => { const d = 0.16 + 0.75 * (i / 22); return { d, a: (i % 2) * Math.PI + 4.6 * Math.log(d + 0.10) + (r() - 0.5) * 0.3, c: i % 3 === 0 ? "#ff6fc0" : i % 3 === 1 ? "#7a5cff" : "#2f7bff" }; });
  return (x, w, h, t) => {
    const m = Math.min(w, h), end = FX_SECONDS[kind], open = ease(t / 0.8), out = clamp((end - t) / 0.7), burst = 1 + 0.7 * (1 - out) ** 2, R = (wide ? w * 0.5 : Math.min(w * 0.52, m * 0.78)) * (0.25 + 0.75 * open) * burst, cx = w / 2, cy = h * (wide ? 0.6 : 0.46), flat = wide ? 0.22 : 0.42, roll = wide ? 0 : -0.32, turn = t * 0.55 + (1 - open) * 2.6;
    const at = (d: number, a: number, y = 0) => { const u = Math.cos(a - turn) * d * R, v = Math.sin(a - turn) * d * R * flat + y * R; return [cx + u * Math.cos(roll) - v * Math.sin(roll), cy + u * Math.sin(roll) + v * Math.cos(roll)] as const; };
    x.globalAlpha = 0.55 * open * out; x.save(); x.translate(cx, cy); x.rotate(roll); x.scale(1, flat * 1.35); const D = R * 1.35; const g = x.createRadialGradient(0, 0, 0, 0, 0, D); g.addColorStop(0, "#1a0f4acc"); g.addColorStop(0.65, "#120a3888"); g.addColorStop(1, "#120a3800"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, D, 0, TAU); x.fill(); x.restore(); // a patch of night, so the stars also show on a light card
    x.globalCompositeOperation = "lighter";
    for (const s of gas) { const [px, py] = at(s.d, s.a), q = R * 0.26; x.globalAlpha = 0.34 * open * out; x.drawImage(glowOf(s.c), px - q, py - q * 0.7, q * 2, q * 1.4); }
    { const q = R * 0.34; x.globalAlpha = 0.95 * open * out; x.drawImage(glowOf("#ffdca8"), cx - q, cy - q * 0.72, q * 2, q * 1.44); }
    for (const s of stars) { const [px, py] = at(s.d, s.a, s.y), a = out * open * (0.65 + 0.35 * Math.sin(s.tw + t * 6)), d = m * (0.0030 + 0.0075 * s.s); if (s.s > 0.72) glint(x, px, py, d * 5.5, s.c, a); else { x.globalAlpha = a; x.fillStyle = s.c; x.beginPath(); x.arc(px, py, Math.max(0.6, d), 0, TAU); x.fill(); } }
    for (let i = 0; i < 3; i++) { const q = t - 0.7 - i * 0.55; if (q < 0 || q > 0.55 || wide) continue; const k = q / 0.55, sx = w * (0.15 + 0.3 * i + 0.35 * k), sy = h * (0.06 + 0.10 * i + 0.34 * k), L = m * 0.22, gg = x.createLinearGradient(sx, sy, sx - L * 0.72, sy - L * 0.62); gg.addColorStop(0, "#ffffff"); gg.addColorStop(1, "#8fb0ff00"); x.globalAlpha = Math.sin(k * Math.PI); x.strokeStyle = gg; x.lineWidth = Math.max(1.2, m * 0.007); x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx - L * 0.72, sy - L * 0.62); x.stroke(); glint(x, sx, sy, m * 0.035, "#ffffff", Math.sin(k * Math.PI)); }
    x.globalCompositeOperation = "source-over";
  };
}

/** A soft band of light sweeps over in an arc and lets go of stars. */
function rainbow(kind: FxMoment, r: () => number, img: HTMLImageElement): Draw {
  const stops = ["#ff4d5e00", "#ff4d5e", "#ff9a3c", "#ffe14a", "#52d87c", "#3fa8ff", "#8a63ff", "#8a63ff00"], tile = img.width / STEPS;
  const drops = Array.from({ length: 22 }, () => ({ k: r(), ph: r() * TAU, v: r(), dir: r() < 0.5 ? -1 : 1 })), clouds = Array.from({ length: 9 }, (_, i) => ({ x: (i - 4) / 4, r: 0.75 + 0.5 * r() }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), end = FX_SECONDS[kind], out = clamp((end - t) / 0.6), low = kind === "large", cx = w / 2, R = low ? w * 0.52 : Math.min(w * 0.42, h * 0.62), ky = low ? Math.min(1, (h * 0.42) / R) : 1, cy = low ? h * 0.80 : h * 0.80, band = R * (low ? 0.17 : 0.26), sweep = ease(t / 0.75);
    x.save(); x.translate(cx, cy); x.scale(1, ky);
    const g = x.createRadialGradient(0, 0, R - band, 0, 0, R); stops.slice().reverse().forEach((c, i) => g.addColorStop([0, 0.14, 0.30, 0.45, 0.60, 0.75, 0.88, 1][i], c));
    x.globalAlpha = 0.82 * out; x.strokeStyle = g; x.lineWidth = band; x.lineCap = "butt"; x.beginPath(); x.arc(0, 0, R - band / 2, Math.PI, Math.PI + Math.PI * sweep); x.stroke();
    const sh = x.createRadialGradient(0, 0, R - band, 0, 0, R); sh.addColorStop(0.55, "#ffffff00"); sh.addColorStop(0.72, "#ffffff70"); sh.addColorStop(0.86, "#ffffff00"); x.strokeStyle = sh; x.beginPath(); x.arc(0, 0, R - band / 2, Math.PI, Math.PI + Math.PI * sweep); x.stroke(); x.restore();
    const an = Math.PI + Math.PI * sweep, hx = cx + Math.cos(an) * (R - band / 2), hy = cy + Math.sin(an) * (R - band / 2) * ky;
    if (sweep < 0.995) { x.globalCompositeOperation = "lighter"; x.globalAlpha = 0.9; const q = band * 1.1; x.drawImage(glowOf("#fffbe0"), hx - q, hy - q, 2 * q, 2 * q); glint(x, hx, hy, band * 0.9, "#ffffff", 1); x.globalCompositeOperation = "source-over"; }
    for (const side of [-1, 1]) { const grown = side < 0 ? ease(t / 0.35) : ease((t - 0.55) / 0.35); if (grown <= 0) continue; const ox = cx + side * (R - band / 2), q = band * 0.62 * grown; for (const pass of [0, 1]) for (const c of clouds) { const rr = q * c.r * (1 - 0.35 * Math.abs(c.x)); const px = ox + c.x * q * 1.7, py = cy - rr * 0.25 + (pass ? -q * 0.06 : q * 0.10); const cg = x.createRadialGradient(px - rr * 0.35, py - rr * 0.45, rr * 0.1, px, py, rr); cg.addColorStop(0, pass ? "#ffffff" : "#c9d3ee"); cg.addColorStop(0.75, pass ? "#f1f4ff" : "#c9d3ee"); cg.addColorStop(1, pass ? "#dfe6fa" : "#b7c3e4"); x.globalAlpha = out; x.fillStyle = cg; x.beginPath(); x.arc(px, py, rr * (pass ? 0.92 : 1), 0, TAU); x.fill(); } }
    for (const d of drops) { const q = t - 0.15 - d.k * 0.6; if (q < 0 || q > 1.35) continue; const a0 = Math.PI + Math.PI * d.k, sx = cx + Math.cos(a0) * R * (1 + 0.12 * q) + d.dir * 0.05 * m * q, sy = cy + Math.sin(a0) * R * ky - (0.35 * d.v + 0.12) * m * q + 0.55 * m * q * q, size = m * (0.055 + 0.05 * d.v), k = (((Math.floor((d.ph / TAU + q * 0.9) * STEPS) % STEPS) + STEPS) % STEPS); x.globalAlpha = Math.min(clamp(q * 8), clamp((1.35 - q) * 3)); x.drawImage(img, k * tile, 0, tile, tile, sx - size / 2, sy - size / 2, size, size); }
  };
}

/** Loads what the item needs and returns a painter: draw(t) shows the moment at t seconds. `share` = effect budget 0..1, `light` = plays over a pale card. */
export async function fxPainter(id: string, kind: FxMoment, seed: string, share = 1, light = false): Promise<(canvas: HTMLCanvasElement, t: number) => void> {
  const r = random(id + kind + seed), b = BITS[id];
  const draw = b ? bits(b, await sheet(b.art), kind, r, share, light) : id === "fireworks" ? fireworks(kind, r, share, light) : id === "lightning" ? lightning(kind, r, light) : id === "galaxy" ? galaxy(kind, r, share) : rainbow(kind, r, await sheet("star"));
  return (canvas, t) => {
    const x = canvas.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.clearRect(0, 0, canvas.width, canvas.height);
    if (t >= 0 && t < FX_SECONDS[kind]) draw(x, canvas.width, canvas.height, t);
  };
}
