/**
 * A staging of its own for each item, so no two moments are the same burst with other bits: stars fall as meteors, petals ride a gust and wind up into a column,
 * frost grows one large crystal, the festive one hangs lights and lights a tree, notes ride a stave, coins gush and pile up, paper is shot from two corners.
 * As in painter.ts every position is a formula of the clock.
 */
import { clamp, ease, glint, glowOf, stamp, STEPS, TAU, type Draw, type FxMoment } from "./draw";

type Tools = { /** the item's sheet; items drawn as shapes of their own (ribbons) have none and do not read it */ img: HTMLImageElement; r: () => number; share: number; light: boolean; end: number };
type Act = (a: Tools) => Draw;
type X = CanvasRenderingContext2D;
const many = <T,>(n: number, share: number, f: (i: number, n: number) => T) => { const k = Math.max(6, Math.round(n * Math.max(0.4, share))); return Array.from({ length: k }, (_, i) => f(i, k)); };
const add = (x: X, on: boolean) => { x.globalCompositeOperation = on ? "lighter" : "source-over"; };

/** A tapering tail of light behind a moving head. */
function tail(x: X, px: number, py: number, dx: number, dy: number, wide: number, from: string, to: string, a: number) {
  const L = Math.hypot(dx, dy); if (L < 1 || a <= 0.01) return; const nx = (-dy / L) * wide, ny = (dx / L) * wide, g = x.createLinearGradient(px, py, px - dx, py - dy); g.addColorStop(0, from); g.addColorStop(0.35, to); g.addColorStop(1, to.slice(0, 7) + "00");
  x.globalAlpha = a; x.fillStyle = g; x.beginPath(); x.moveTo(px + nx, py + ny); x.quadraticCurveTo(px - dx * 0.4 + nx * 0.5, py - dy * 0.4 + ny * 0.5, px - dx, py - dy); x.quadraticCurveTo(px - dx * 0.4 - nx * 0.5, py - dy * 0.4 - ny * 0.5, px - nx, py - ny); x.arc(px, py, wide, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true); x.fill();
}

// ------------------------------------------------------------------ stars
const meteors: Act = ({ img, r, share, light, end }) => {
  const fall = many(11, share, (i, n) => ({ x: -0.15 + 1.0 * (((i * 0.382) % 1) + r() * 0.08), y: -0.12 - 0.12 * r(), t0: 0.02 + ((end - 1.25) * i) / n, s: 0.7 + 0.6 * r(), ph: r() })), sky = many(26, share, () => ({ x: r(), y: r() * 0.8, t0: r() * (end - 0.6), s: 0.4 + r() }));
  return (x, w, h, t) => {
    const m = Math.min(w, h);
    for (const s of sky) { const q = (t - s.t0) / 0.6; if (q > 0 && q < 1) glint(x, s.x * w, s.y * h, m * 0.035 * s.s, light ? "#f0a010" : "#ffe9a0", Math.sin(q * Math.PI)); }
    for (const s of fall) { const q = t - s.t0; if (q < 0 || q > 1.2) continue; const go = q * (0.75 + 0.35 * q) * s.s, px = (s.x + 0.52 * go) * w, py = (s.y + 1.05 * go) * h, L = m * 0.5 * s.s * clamp(q * 3), u = Math.hypot(0.52 * w, 1.05 * h), a = clamp((1.2 - q) * 4);
      add(x, !light); tail(x, px, py, (0.52 * w * L) / u, (1.05 * h * L) / u, m * 0.021 * s.s, light ? "#ffb300cc" : "#fff3c0dd", light ? "#ff9a1f99" : "#ffb83a88", a); add(x, false);
      for (let i = 1; i < 6; i++) { const b = i * 0.055, k = q - b; if (k > 0) glint(x, px - ((0.52 * w * L) / u) * b * 3.2 + m * 0.018 * Math.sin(i * 5 + s.ph * 9), py - ((1.05 * h * L) / u) * b * 3.2, m * 0.018 * (1 - b * 2), light ? "#f59a00" : "#fff6d0", a * (0.5 + 0.5 * Math.sin(t * 20 + i * 2))); }
      stamp(x, img, 0, s.ph + q * 0.9, px, py, m * 0.17 * s.s, -0.3 + q * 0.6, a); }
  };
};
const starBurst: Act = ({ img, r, share, light, end }) => {
  const rays = many(34, share, (i, n) => ({ a: ((i + 0.9 * (r() - 0.5)) / n) * TAU, v: i % 3 ? 0.25 + 0.55 * r() : 0.75 + 0.35 * r(), s: i % 3 ? 0.5 + 0.2 * r() : 0.9 + 0.35 * r(), ph: r() }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), cx = w / 2, cy = h * 0.42, boom = 0.42;
    if (t < boom + 0.12) { const k = clamp(t / 0.22), over = 1 + 0.25 * Math.sin(k * Math.PI), out = clamp((boom + 0.12 - t) / 0.12), big = m * 0.44 * ease(k) * over * (1 + 0.5 * (1 - out)); add(x, !light); x.globalAlpha = 0.6 * out; x.drawImage(glowOf("#ffc23a"), cx - big, cy - big, big * 2, big * 2); add(x, false); stamp(x, img, 0, ease(t / boom) * 0.99, cx, cy, big, 0.25 * Math.sin(t * 9), out); glint(x, cx, cy, big * 0.5 * Math.sin(clamp((t - 0.2) / 0.22) * Math.PI), "#ffffff", 1); }
    const q = t - boom; if (q < 0) return;
    for (const s of rays) { const go = 1 - Math.exp(-3.6 * q), d = m * 0.78 * s.v * go, px = cx + Math.cos(s.a) * d * 1.25, py = cy + Math.sin(s.a) * d + 0.16 * m * q * q, a = clamp((end - t) * 3), L = m * 0.26 * Math.exp(-3.4 * q); add(x, !light); tail(x, px, py, Math.cos(s.a) * L, Math.sin(s.a) * L, m * 0.020 * s.s, "#fff0b0", light ? "#ff9a1f" : "#ffb83a", a * 0.9); add(x, false); stamp(x, img, s.s > 0.8 ? 0 : 1, 0.09 * Math.sin(s.ph * TAU + q * 7), px, py, m * 0.15 * s.s, s.a + q * 1.5, a) /* rocks, never edge-on: a thin star with a tail reads as a pin */; }
  };
};

// ------------------------------------------------------------------ petals
const gust: Act = ({ img, r, share, light, end }) => {
  const lanes = [{ y: 0.30, t0: 0, k: 1 }, { y: 0.62, t0: 0.55, k: 1.15 }, { y: 0.42, t0: 1.2, k: 0.9 }], bits = many(78, share, (i) => ({ lane: i % 3, off: (r() + r() - 1) * 0.16, lag: r() ** 1.3 * 0.75, s: 0.55 + 0.75 * r(), ph: r() * TAU, sp: r() }));
  const way = (l: (typeof lanes)[0], u: number) => [-0.15 + 1.3 * u, l.y + 0.13 * Math.sin(u * 5.2 + l.y * 9) - 0.10 * u + 0.12 * u * u] as const;
  return (x, w, h, t) => {
    const m = Math.min(w, h);
    x.lineCap = "round"; for (const l of lanes) for (let j = -1; j < 2; j++) { const u1 = (t - l.t0 - 0.1 - 0.06 * j) / 1.25; if (u1 < 0 || u1 > 1.5) continue; x.beginPath(); for (let i = 0; i <= 16; i++) { const [a, b] = way(l, u1 - 0.42 * (i / 16)); x.lineTo(a * w, (b + 0.06 * j) * h); } x.globalAlpha = 0.2; x.strokeStyle = light ? "#f3a9c2" : "#ffe3ec"; x.lineWidth = Math.max(1, m * 0.004); x.stroke(); }
    for (const p of bits) { const l = lanes[p.lane], u = (t - l.t0 - p.lag * 0.9) / (1.55 / (0.75 + 0.4 * p.s)); if (u < 0 || u > 1) continue; const [px, py] = way(l, u), spread = 0.9 + 0.8 * u; stamp(x, img, p.sp < 0.62 ? 0 : 1, p.ph + u * 2.2, px * w, (py + p.off * spread + 0.03 * Math.sin(p.ph + u * 11)) * h, m * 0.115 * p.s * l.k, p.ph + u * 4, clamp((end - t) * 4)); }
  };
};
const whirl: Act = ({ img, r, share, light, end }) => {
  const bits = many(64, share, () => ({ k: r(), a: r() * TAU, s: 0.7 + 0.6 * r(), ph: r(), off: 0.8 + 0.4 * r(), row: r() < 0.65 ? 0 : 1 }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), rise = ease(t / 0.8), blow = clamp((t - 1.15) / 0.95), all = bits.map((p) => { const up = clamp(rise * 1.15 - p.k * 0.15) * (0.08 + 0.92 * p.k), R = m * (0.07 + 0.34 * up * up + 0.06) * p.off * (1 + 2.6 * blow * blow), a = p.a + t * (7.2 - 3 * up) * (1 - 0.35 * blow) , z = Math.sin(a); return { p, up, z, px: w / 2 + Math.cos(a) * R + m * 0.05 * Math.sin(up * 5 + t * 3), py: h * 0.96 - up * h * 0.86 + z * R * 0.30 + blow * blow * h * 0.12 }; }).sort((a, b) => a.z - b.z);
    x.lineCap = "round"; for (let j = 0; j < 4; j++) { x.beginPath(); for (let i = 0; i <= 90; i++) { const up = (i / 90) * rise, a = up * 9 + j * (TAU / 4) + t * 6, R = m * (0.13 + 0.34 * up * up); x.lineTo(w / 2 + Math.cos(a) * R + m * 0.05 * Math.sin(up * 5 + t * 3), h * 0.96 - up * h * 0.86 + Math.sin(a) * R * 0.30); } x.globalAlpha = 0.16 * (1 - blow) * clamp(t * 5); x.strokeStyle = light ? "#f08cb0" : "#ffe0ea"; x.lineWidth = Math.max(1, m * 0.0045); x.stroke(); }
    for (const { p, z, px, py } of all) stamp(x, img, p.row, p.ph + t * 1.1, px, py, m * 0.105 * p.s * (1 + 0.30 * z), p.a + t * 2, clamp(t * 6) * clamp((end - t) * 3) * (0.72 + 0.28 * z));
  };
};

// ------------------------------------------------------------------ snow
const snowfall: Act = ({ img, r, share, light, end }) => {
  const flakes = many(20, share, () => ({ x: r(), lag: r(), s: 0.6 + 0.9 * r(), ph: r() * TAU, row: 0 })), dots = many(80, share, () => ({ x: r(), lag: r(), s: 0.3 + r() ** 2, ph: r() * TAU })), bumps = Array.from({ length: 6 }, () => 0.55 + 0.8 * r());
  return (x, w, h, t) => {
    const m = Math.min(w, h), out = clamp((end - t) * 2.5), at = (p: { x: number; lag: number; s: number; ph: number }) => { const life = 2.6 / (0.7 + 0.6 * p.s), q = ((t + p.lag * life) % life) / life; return [((p.x + 0.05 * Math.sin(p.ph + q * 6) + 0.10 * q + 1) % 1) * w * 1.06 - 0.03 * w, (-0.08 + 1.05 * q) * h, q] as const; }, start = clamp(t * 2.2);
    for (const p of dots) { const [px, py, q] = at(p), R = m * 0.017 * p.s + 1; const g = x.createRadialGradient(px - R * 0.3, py - R * 0.3, 0, px, py, R); g.addColorStop(0, "#ffffff"); g.addColorStop(0.7, light ? "#cfe4fa" : "#eef8ff"); g.addColorStop(1, light ? "#8fbbe8" : "#d6ecff00"); x.globalAlpha = start * out * clamp((1 - q) * 6); x.fillStyle = g; x.beginPath(); x.arc(px, py, R, 0, TAU); x.fill(); }
    for (const p of flakes) { const [px, py, q] = at(p); stamp(x, img, light ? 2 : 0, p.ph / TAU + q * 0.35, px, py, m * 0.115 * p.s, p.ph + q * 1.5, start * out * clamp((1 - q) * 6)); }
    const pile = ease(t / 2.6) * m * 0.11; x.globalAlpha = out; const g = x.createLinearGradient(0, h - pile * 1.3, 0, h); g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, light ? "#dcebfb" : "#eaf5ff"); g.addColorStop(1, light ? "#a9cbee" : "#b9d8f2"); x.fillStyle = g; x.strokeStyle = light ? "#a9cbee" : "#ffffff00"; x.lineWidth = Math.max(1, m * 0.004); x.beginPath(); x.moveTo(-9, h + 9); const n = bumps.length - 1; let px = -9, py = h - pile * bumps[0]; x.lineTo(px, py); for (let i = 1; i <= n; i++) { const nx = (i / n) * (w + 18) - 9, ny = h - pile * bumps[i]; x.bezierCurveTo(px + (nx - px) * 0.5, py, px + (nx - px) * 0.5, ny, nx, ny); px = nx; py = ny; } x.lineTo(w + 9, h + 9); x.closePath(); x.fill(); x.stroke();
  };
};
const crystal: Act = ({ img, r, share, light, end }) => {
  const twigs = [0.22, 0.36, 0.50, 0.64, 0.78, 0.90].map((k, i) => ({ k, L: [0.16, 0.30, 0.24, 0.30, 0.18, 0.10][i] })), bits = many(38, share, (i) => ({ a: (Math.floor(r() * 6) / 6) * TAU + (r() - 0.5) * 0.5, d: 0.2 + 0.8 * r(), v: 0.5 + r(), s: 0.5 + 0.8 * r(), ph: r(), row: light ? 1 + (i % 2) : i % 2 }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), cx = w / 2, cy = h * 0.45, R = m * 0.30, grow = ease(t / 0.6), crack = clamp((t - 0.95) / 0.16), q = t - 0.95;
    if (crack < 1) { const turn = 0.12 * ease(t / 0.95), arms = (width: number, color: string, a: number) => { x.strokeStyle = color; x.lineCap = x.lineJoin = "round"; x.globalAlpha = a * (1 - crack); for (let i = 0; i < 6; i++) { const an = turn + (i / 6) * TAU - TAU / 4, c = Math.cos(an), s = Math.sin(an), line = (r0: number, a0: number, r1: number, a1: number, k: number) => { x.lineWidth = width * k; x.beginPath(); x.moveTo(cx + c * r0 - s * a0, cy + s * r0 + c * a0); x.lineTo(cx + c * r1 - s * a1, cy + s * r1 + c * a1); x.stroke(); }; line(0, 0, R * grow, 0, 1); for (const g of twigs) { const b = clamp((grow - g.k) / 0.18) * g.L * R; if (b > 0) for (const side of [-1, 1]) { line(g.k * R, 0, g.k * R + b * 0.5, side * b * 0.866, 0.72); if (g.L > 0.22) line(g.k * R + b * 0.27, side * b * 0.47, g.k * R + b * 0.27 + b * 0.34, side * b * 0.47, 0.5); } } const f = clamp(grow * 3) * R * 0.17; line(f * 0.866, -f * 0.5, f * 0.866, f * 0.5, 0.8); } };
      add(x, !light); x.globalAlpha = 0.55 * grow * (1 - crack); x.drawImage(glowOf("#8fd0ff"), cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8); add(x, false); arms(m * 0.016, light ? "#3f86d8" : "#4da3e8", 0.75); arms(m * 0.010, light ? "#a9d4fb" : "#cfeaff", 1); arms(m * 0.0035, "#ffffff", 1); if (t < 0.7) for (let i = 0; i < 6; i++) { const an = turn + (i / 6) * TAU - TAU / 4; glint(x, cx + Math.cos(an) * R * grow, cy + Math.sin(an) * R * grow, m * 0.06, light ? "#5fb0ff" : "#ffffff", 1 - t / 0.7); } }
    if (q < 0) return; if (q < 0.3) { x.globalAlpha = 1 - q / 0.3; x.strokeStyle = light ? "#6fb4f5" : "#dff2ff"; x.lineWidth = 1 + m * 0.02 * (1 - q / 0.3); x.beginPath(); x.arc(cx, cy, R * (0.6 + 1.1 * ease(q / 0.3)), 0, TAU); x.stroke(); }
    for (const p of bits) { const d = R * p.d + m * 0.20 * p.v * (1 - Math.exp(-3 * q)); stamp(x, img, p.row, p.ph + q * 0.5, cx + Math.cos(p.a) * d * 1.2, cy + Math.sin(p.a) * d + 0.13 * m * q * q, m * 0.13 * p.s, p.ph * 6 + q, clamp((end - t) * 2.6)); }
  };
};

// ------------------------------------------------------------------ festive lights
const BULB = ["#ff3b4e", "#ffc531", "#35c96b", "#3f9dff", "#ff7ac8"];
function bulb(x: X, px: number, py: number, R: number, hang: number, color: string, on: number, light: boolean) {
  add(x, !light); x.globalAlpha = (light ? 0.45 : 0.75) * on; const G = R * 4.2; x.drawImage(glowOf(color), px - G, py + R - G, G * 2, G * 2); add(x, false); x.save(); x.translate(px, py); x.rotate(hang); x.globalAlpha = 1; x.fillStyle = "#2d5a3c"; x.fillRect(-R * 0.38, -R * 0.55, R * 0.76, R * 0.75);
  const g = x.createRadialGradient(-R * 0.25, R * 0.9, R * 0.05, 0, R * 1.15, R * 1.3); g.addColorStop(0, "#ffffff"); g.addColorStop(0.30, on > 0.6 ? "#fff3d8" : color); g.addColorStop(0.62, color); g.addColorStop(1, color); x.fillStyle = g; x.beginPath(); x.moveTo(-R * 0.36, R * 0.15); x.bezierCurveTo(-R * 1.15, R * 0.9, -R * 0.75, R * 1.9, 0, R * 2.35); x.bezierCurveTo(R * 0.75, R * 1.9, R * 1.15, R * 0.9, R * 0.36, R * 0.15); x.closePath(); x.fill(); x.restore();
}
const lights: Act = ({ img, r, share, light, end }) => {
  const ropes = [{ y: 0.05, sag: 0.24, n: 3, t0: 0 }, { y: -0.02, sag: 0.50, n: 2, t0: 0.25 }], flakes = many(26, share, () => ({ x: r(), lag: r(), s: 0.5 + 0.7 * r(), ph: r() * TAU }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), out = clamp((end - t) * 3);
    for (const p of flakes) { const life = 2.4, q = ((t + p.lag * life) % life) / life; stamp(x, img, light ? 1 : 0, p.ph + q * 0.4, (p.x + 0.04 * Math.sin(p.ph + q * 6)) * w, (-0.06 + 1.12 * q) * h, m * 0.085 * p.s, p.ph + q, clamp(t * 3) * out * 0.9); }
    ropes.forEach((c, j) => { const drop = (1 - ease((t - c.t0) / 0.5)) * -0.7, swing = 0.05 * Math.sin(t * 3.2 + j) * Math.exp(-t * 0.7), at = (u: number) => { const k = (u * c.n) % 1 || (u >= 1 ? 1 : 0); return [(u * 1.08 - 0.04) * w, (c.y + drop + (c.sag / c.n) * 1.5 * 4 * k * (1 - k) * (1 + swing)) * h] as const; };
      x.globalAlpha = out; x.strokeStyle = light ? "#2f6b46" : "#1c4a30"; x.lineWidth = Math.max(1.5, m * 0.009); x.lineJoin = "round"; x.beginPath(); for (let i = 0; i <= 72; i++) { const [a, b] = at(i / 72); x.lineTo(a, b); } x.stroke(); if (!light) { x.strokeStyle = "#4f9a6c"; x.lineWidth *= 0.4; x.stroke(); }
      const n = j ? 13 : 17; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, [px, py] = at(u), lit = clamp((t - c.t0 - 0.45 - u * 0.5) * 8), on = lit * (0.55 + 0.45 * Math.sin(t * 5 + i * (TAU / 3) + j)); x.save(); bulb(x, px, py, m * (j ? 0.026 : 0.022), 0.16 * Math.sin(t * 3 + i), BULB[(i + j * 2) % 5], on * out, light); x.restore(); } });
  };
};
const tree: Act = ({ img, r, share, light, end }) => {
  const dots = many(120, share, (i, n) => ({ k: (i + 0.5) / n, s: 0.6 + 0.7 * r(), ph: r() * TAU, c: BULB[i % 5] })), flakes = many(18, share, () => ({ a: r() * TAU, v: 0.5 + 0.8 * r(), s: 0.6 + 0.6 * r(), ph: r() }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), cx = w / 2, top = h * 0.17, H = h * 0.72, wide = m * 0.36, grow = ease(t / 0.85), spin = t * 1.9, out = clamp((end - t) * 3), at = (k: number) => { const a = k * TAU * 5.5 + spin, R = wide * (1 - k) ** 0.9 + m * 0.012; return [cx + Math.cos(a) * R, top + H * (1 - k) + Math.sin(a) * R * 0.24, Math.sin(a)] as const; };
    add(x, !light); x.globalAlpha = 0.45 * grow * out; const G = m * 0.55; x.drawImage(glowOf(light ? "#5fd08a" : "#2f9a5a"), cx - G, top + H * 0.5 - G * 1.1, G * 2, G * 2.2); add(x, false);
    const N = 230; x.lineCap = "round"; for (const front of [false, true]) { x.lineWidth = Math.max(1.4, m * (front ? 0.013 : 0.008)); for (let i = 0; i < N * grow; i++) { const [ax, ay, z] = at(i / N), [bx, by] = at((i + 1) / N); if (z > 0 !== front) continue; x.globalAlpha = out * (front ? 1 : 0.55); x.strokeStyle = light ? (front ? "#1f9a55" : "#8fcfa8") : front ? "#58d78a" : "#2a7d4c"; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); }
      for (const d of dots) { if (d.k > grow) continue; const [px, py, z] = at(d.k); if (z > 0 !== front) continue; const R = m * 0.0125 * d.s * (front ? 1.15 : 0.7), on = 0.6 + 0.4 * Math.sin(d.ph + t * 7); add(x, !light); x.globalAlpha = out * on * (front ? 0.9 : 0.4); x.drawImage(glowOf(d.c), px - R * 4, py - R * 4, R * 8, R * 8); add(x, false); x.globalAlpha = out * (front ? 1 : 0.6); x.fillStyle = d.c; x.beginPath(); x.arc(px, py, R, 0, TAU); x.fill(); x.fillStyle = "#ffffff"; x.globalAlpha *= on; x.beginPath(); x.arc(px - R * 0.25, py - R * 0.25, R * 0.45, 0, TAU); x.fill(); } }
    const q = t - 0.72; if (q > 0) { const k = clamp(q / 0.25), R = m * 0.115 * ease(k) * (1 + 0.35 * Math.sin(k * Math.PI)); add(x, !light); x.globalAlpha = 0.5 * out; x.drawImage(glowOf("#ffd24a"), cx - R * 2.2, top - R * 2.2, R * 4.4, R * 4.4); add(x, false); for (const [f, c] of [[1, "#f09a00"], [0.80, "#ffd94a"], [0.42, "#fff7d0"]] as const) { x.globalAlpha = out; x.fillStyle = c; x.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.12 * Math.sin(t * 5), d = R * f * (i % 2 ? 0.44 : 1); x.lineTo(cx + Math.sin(a) * d, top - Math.cos(a) * d); } x.closePath(); x.fill(); } glint(x, cx, top, R * 1.3 * Math.max(0, Math.sin(q * 6)), light ? "#ffb31f" : "#fff6d0", out);
      for (const p of flakes) { const d = m * 0.72 * p.v * (1 - Math.exp(-2.6 * q)); stamp(x, img, light ? 1 : 0, p.ph + q * 0.5, cx + Math.cos(p.a) * d * 1.2, top + Math.sin(p.a) * d * 0.8 + 0.35 * m * q * q, m * 0.10 * p.s, p.ph * 6 + q, out * clamp(q * 6)); } }
  };
};

// ------------------------------------------------------------------ music
/** Five lines along a curve; notes sit on them and bob with the beat. */
function stave(x: X, at: (u: number) => readonly [number, number], u0: number, u1: number, gap: number, light: boolean, a: number) {
  if (u1 <= u0) return; const n = 64, pts = Array.from({ length: n + 1 }, (_, i) => at(u0 + ((u1 - u0) * i) / n)); x.lineCap = x.lineJoin = "round";
  for (let k = -2; k <= 2; k++) { x.beginPath(); for (let i = 0; i <= n; i++) { const p = pts[i], b = pts[Math.min(n, i + 1)], c = pts[Math.max(0, i - 1)], dx = b[0] - c[0], dy = b[1] - c[1], L = Math.hypot(dx, dy) || 1, near = Math.min(1, 0.25 + i / 12); x.lineTo(p[0] - (dy / L) * k * gap * near, p[1] + (dx / L) * k * gap * near); }
    const g = x.createLinearGradient(pts[0][0], pts[0][1], pts[n][0], pts[n][1]); for (const [i, c] of (light ? ["#7a45f0", "#1c86ea", "#0fb884"] : ["#c9b0ff", "#8fd0ff", "#8ff0cc"]).entries()) g.addColorStop(i / 2, c); x.strokeStyle = g; x.globalAlpha = a; x.lineWidth = Math.max(1, gap * 0.13); x.stroke(); }
}
const melody: Act = ({ img, r, share, light, end }) => {
  const notes = many(12, share, (i, n) => ({ u: (i + 0.5) / n, k: Math.round((r() - 0.5) * 3.4), row: i % 3, s: 0.85 + 0.4 * r(), ph: r() * TAU }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), gap = m * 0.042, out = clamp((end - t) * 2.5), at = (u: number) => [(u * 1.16 - 0.08) * w, (0.50 + 0.17 * Math.sin(u * 6.2 - t * 1.7) + 0.05 * Math.sin(u * 13 - t * 2.6)) * h] as const, head = ease(t / 1.1) * 1.02, back = clamp((t - (end - 0.9)) / 0.9) ** 2;
    stave(x, at, back, head, gap, light, out * 0.9);
    for (const p of notes) { const q = t - p.u * 0.95 - 0.12; if (q < 0) continue; const u = p.u, [px, py] = at(u), hop = Math.abs(Math.sin(t * 5.2 + p.ph)) * gap * 0.9, k = clamp(q / 0.22), fly = clamp((t - (end - 1.1) - p.u * 0.35) / 0.8); stamp(x, img, p.row, 0.04 * Math.sin(t * 3 + p.ph), px, py + p.k * gap - gap * 1.2 - hop - fly * fly * h * 0.6, m * 0.20 * p.s * ease(k) * (1 + 0.3 * Math.sin(k * Math.PI)), 0.14 * Math.sin(t * 4 + p.ph), out * (1 - fly)); }
  };
};
const spiralTune: Act = ({ img, r, share, light, end }) => {
  const notes = many(13, share, (i, n) => ({ u: 0.14 + (0.84 * (i + 0.5)) / n, row: i % 3, ph: r() * TAU, k: Math.round((r() - 0.5) * 2.4) }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), out = clamp((end - t) * 3), turn = t * 0.9, wide = 1 + 0.5 * clamp((t - 1.4) / 0.7) ** 2, at = (u: number) => { const a = u * TAU * 1.55 - turn + 1.2, R = m * (0.05 + 0.50 * u) * wide; return [w / 2 + Math.cos(a) * R * 1.2, h * 0.47 + Math.sin(a) * R * 0.88] as const; }, head = ease(t / 0.9);
    add(x, !light); const G = m * 0.3; x.globalAlpha = 0.6 * out * clamp(t * 5); x.drawImage(glowOf("#9a7bff"), w / 2 - G, h * 0.47 - G, G * 2, G * 2); add(x, false); stave(x, at, 0, head, m * 0.027, light, out);
    for (const p of notes) { const k = clamp((head - p.u) / 0.10); if (k <= 0) continue; const [px, py] = at(p.u); stamp(x, img, p.row, 0.04 * Math.sin(t * 4 + p.ph), px, py + p.k * m * 0.027 - m * 0.05 - Math.abs(Math.sin(t * 6 + p.ph)) * m * 0.025, m * (0.13 + 0.10 * p.u) * ease(k) * (1 + 0.3 * Math.sin(k * Math.PI)), 0.15 * Math.sin(t * 4 + p.ph), out); }
  };
};

// ------------------------------------------------------------------ coins
/** Flat-lying frames of the coin sheet, for coins that have come to rest. */
const REST = 2.5 / STEPS;
const coinRain: Act = ({ img, r, share, end }) => {
  const n = Math.max(18, Math.round(46 * Math.max(0.4, share))), coins = Array.from({ length: n }, (_, i) => { const k = i / n, x = (r() + r() + r()) / 3; return { x, t0: 0.02 + k * 1.75 + 0.1 * r(), floor: 0.95 - 0.34 * k * (1 - Math.abs(x - 0.5) * 2.4) + 0.02 * r(), s: 0.85 + 0.35 * r(), ph: r(), dir: r() < 0.5 ? -1 : 1, tilt: (r() - 0.5) * 0.5 }; });
  return (x, w, h, t) => {
    const m = Math.min(w, h), g = 3.4, out = clamp((end - t) * 3);
    for (const c of coins) { const q = t - c.t0; if (q < 0) continue; const hit = Math.sqrt((2 * (c.floor + 0.14)) / g); let py: number, px = c.x, turn: number, rot = c.tilt; if (q < hit) { py = -0.14 + 0.5 * g * q * q; turn = c.ph + q * 1.9; } else { const v = g * hit * 0.26, k = q - hit, T = (2 * v) / g, u = Math.min(k, T); py = c.floor - (v * u - 0.5 * g * u * u); px += c.dir * 0.05 * (u / T); const from = c.ph + hit * 1.9; turn = from + (Math.ceil((from + 0.25 - REST) * 2) / 2 + REST - from) * ease(k / T); rot *= 1; }
      stamp(x, img, 0, turn, (0.5 + (px - 0.5) * 1.25) * w, py * h, m * 0.155 * c.s, rot, out); if (q > hit && q < hit + 0.18) glint(x, (0.5 + (px - 0.5) * 1.25) * w, py * h, m * 0.09 * Math.sin(((q - hit) / 0.18) * Math.PI), "#ffd24a", 1); }
  };
};
const fountain: Act = ({ img, r, share, light, end }) => {
  const coins = many(32, share, (i, n) => ({ t0: 0.02 + (i / n) * 0.75, vx: (((i * 0.382) % 1) - 0.5) * 1.9, vy: 1.65 + 0.85 * r(), s: 0.6 + 0.75 * r(), ph: r(), sp: 1.2 + 1.2 * r(), gl: r() }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), g = 2.7, out = clamp((end - t) * 3), on = clamp(t * 8) * clamp((1.0 - t) * 4); add(x, !light); if (on > 0) { const G = m * 0.5; x.globalAlpha = 0.8 * on; x.drawImage(glowOf("#ffc12e"), w / 2 - G, h * 1.0 - G, G * 2, G * 2); x.globalAlpha = 0.55 * on; x.drawImage(glowOf("#ffe59a"), w / 2 - m * 0.2, h * 0.3, m * 0.4, h * 1.4); /* light from below, without edges */ } add(x, false);
    for (const c of coins) { const q = t - c.t0; if (q < 0) continue; const T = (2 * c.vy) / g; let py = 1.05 - (c.vy * q - 0.5 * g * q * q), px = c.vx * q * 0.62; if (q > T) { const k = q - T, v = c.vy * 0.32; py = 1.0 - Math.max(0, v * k - 0.5 * g * k * k); } px = w / 2 + px * m * 1.35; stamp(x, img, 0, c.ph + q * c.sp, px, py * h, m * 0.145 * c.s, c.vx * 0.8, out); const s = Math.max(0, Math.sin(c.ph * 20 + q * 7)) ** 8; if (c.gl > 0.6) glint(x, px, py * h, m * 0.09 * s, light ? "#ffb31f" : "#fff6cf", out * s); }
  };
};

// ------------------------------------------------------------------ paper
const poppers = (pops: number[]): Act => ({ img, r, share, light, end }) => {
  const paper = pops.flatMap((t0, j) => many(58, share, (i) => { const side = pops.length > 2 ? (j % 2 ? 1 : -1) : i % 2 ? 1 : -1; return { t0: t0 + 0.05 * r(), side, a: 0.62 + 0.75 * r(), v: 1.3 + 2.0 * r(), s: 0.6 + 0.7 * r(), ph: r() * TAU, sp: 0.8 + 1.5 * r(), row: i % 3 }; })), curls = pops.flatMap((t0, j) => Array.from({ length: 4 }, (_, i) => ({ t0, side: pops.length > 2 ? (j % 2 ? 1 : -1) : i % 2 ? 1 : -1, a: 0.75 + 0.18 * i, v: 2.0 + 0.8 * r(), ph: r() * TAU, c: ["#ffb300", "#ff7a2e", "#ffd640", "#f0980c"][i] })));
  return (x, w, h, t) => {
    const m = Math.min(w, h), out = clamp((end - t) * 2.6), D = Math.hypot(w, h), pos = (p: { side: number; a: number; v: number; ph: number }, q: number) => { const go = (1 - Math.exp(-3.4 * q)) / 3.4, sink = 0.20 * q + 0.10 * Math.max(0, q - 0.4); return [(p.side < 0 ? 0.02 * w : 0.98 * w) - p.side * Math.cos(p.a) * p.v * go * D * 0.92 + 0.02 * w * Math.sin(p.ph + q * 4) * clamp(q), h * 1.0 - Math.sin(p.a) * p.v * go * D * 0.92 + sink * h] as const; };
    for (const t0 of pops) { const q = t - t0; if (q < 0 || q > 0.22) continue; add(x, !light); for (const s of [-1, 1]) { if (pops.length > 2 && (pops.indexOf(t0) % 2 ? 1 : -1) !== s) continue; const G = m * (0.25 + q * 1.6); x.globalAlpha = 1 - q / 0.22; x.drawImage(glowOf("#ffc83a"), (s < 0 ? 0 : w) - G, h - G, G * 2, G * 2); } add(x, false); }
    x.lineCap = x.lineJoin = "round"; for (const c of curls) { const q = t - c.t0; if (q < 0.02) continue; const L = 0.22 + 0.45 * clamp(q); const run: [number, number][] = []; for (let i = 0; i <= 26; i++) { const b = q - L * (i / 26); if (b < 0) break; const [px, py] = pos(c, b), k = (i / 26) * 9 + t * 5 + c.ph; run.push([px + Math.cos(k) * m * 0.018 * clamp(q * 3), py + Math.sin(k) * m * 0.018 * clamp(q * 3) + (i / 26) * m * 0.10 * clamp(q - 0.2)]); }
      // a flat strip that twists: its width breathes to an edge and the paler back shows on the other side of each twist
      x.globalAlpha = out; for (let i = 1; i < run.length; i++) { const wide = (j: number) => m * 0.017 * Math.cos((j / 26) * 13 + t * 4 + c.ph) * Math.min(1, (27 - j) / 5, j / 3 + 0.3), [ax, ay] = run[i - 1], [bx, by] = run[i], d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d, wa = wide(i - 1), wb = wide(i); x.fillStyle = wa + wb > 0 ? c.c : "#fff0b8"; x.beginPath(); x.moveTo(ax + nx * wa, ay + ny * wa); x.lineTo(bx + nx * wb, by + ny * wb); x.lineTo(bx - nx * wb, by - ny * wb); x.lineTo(ax - nx * wa, ay - ny * wa); x.closePath(); x.fill(); x.strokeStyle = x.fillStyle; x.lineWidth = Math.max(0.8, m * 0.0018); x.stroke(); } }
    for (const p of paper) { const q = t - p.t0; if (q < 0) continue; const [px, py] = pos(p, q); if (py > h * 1.1) continue; stamp(x, img, p.row, p.ph + q * p.sp, px, py, m * 0.088 * p.s, p.ph + q * 1.7 * p.side, out); }
  };
};

// ------------------------------------------------------------------ ribbons
const SILK = [["#ff6f9f", "#a3224f"], ["#8f6bff", "#3f2596"], ["#2fc4d8", "#0c6374"], ["#ffc14d", "#a8620c"]].map((c) => c.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))));
/** A silk band wound around a moving line, like a gymnast's ribbon. The far side of every turn is painted first and shows the darker back; the near side catches the light. */
function band(x: X, at: (u: number) => readonly [number, number], u0: number, u1: number, R: number, wide: number, turns: number, phase: number, silk: number[][], a: number) {
  if (u1 - u0 < 0.01 || a <= 0.01) return;
  const n = Math.max(12, Math.round((u1 - u0) * turns * 48)), pts = Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n, u = u0 + (u1 - u0) * k, [px, py] = at(u), [qx, qy] = at(u + 0.004), d = Math.hypot(qx - px, qy - py) || 1, tx = (qx - px) / d, ty = (qy - py) / d, f = u * turns * TAU - phase, open = Math.min(1, k * 5 + 0.15, (1 - k) * 4 + 0.25), r = R * open, w = wide * (0.35 + 0.65 * open);
    const cx = px - ty * r * Math.cos(f), cy = py + tx * r * Math.cos(f), lean = 0.35 * Math.sin(f); // the band leans along the line, so a turn never closes to a flat bar
    return { f, ax: cx - (tx + ty * lean) * w, ay: cy - (ty - tx * lean) * w, bx: cx + (tx + ty * lean) * w, by: cy + (ty - tx * lean) * w };
  });
  x.globalAlpha = a; x.lineJoin = "round";
  for (const near of [false, true]) for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1], z = Math.sin((p.f + q.f) / 2); if (z > 0 !== near) continue;
    const c = silk[near ? 0 : 1], lit = near ? 0.62 + 0.38 * z + 0.42 * Math.max(0, Math.sin((p.f + q.f) / 2 + 0.5)) ** 10 : 0.75 - 0.35 * z, col = `rgb(${c.map((v) => Math.round(lit > 1 ? v + (255 - v) * (lit - 1) * 1.7 : v * lit)).join()})`;
    x.fillStyle = x.strokeStyle = col; x.lineWidth = 1; x.beginPath(); x.moveTo(p.ax, p.ay); x.lineTo(q.ax, q.ay); x.lineTo(q.bx, q.by); x.lineTo(p.bx, p.by); x.closePath(); x.fill(); x.stroke();
  }
}
const streamers: Act = ({ r, end }) => {
  const lanes = [0, 1, 2].map((i) => ({ y: [0.24, 0.80, 0.52][i], dir: i % 2 ? -1 : 1, t0: i * 0.35, ph: r() * TAU, silk: SILK[i], k: [1, 0.68, 1.3][i], R: [0.050, 0.066, 0.036][i], wide: [0.030, 0.040, 0.021][i] }));
  return (x, w, h, t) => {
    const m = Math.min(w, h);
    for (const l of lanes) { const q = (t - l.t0) / (end - 0.75 - l.t0 * 0.4); if (q < 0 || q > 1.4) continue; const at = (u: number) => [(l.dir > 0 ? u * 1.3 - 0.15 : 1.15 - u * 1.3) * w, (l.y + 0.11 * Math.sin(u * 5.4 + l.ph) - 0.06 * u) * h] as const; band(x, at, Math.max(0, q * 1.55 - 0.62), Math.min(1, q * 1.55), m * l.R, m * l.wide, Math.max(5, (w / m) * 6) * l.k, t * 5, l.silk, clamp((end - t) * 4)); }
  };
};
const silkBurst: Act = ({ r, end }) => {
  const arms = Array.from({ length: 8 }, (_, i) => ({ a: ((i + 0.3 * (r() - 0.5)) / 8) * TAU - 0.2, v: 0.85 + 0.3 * r(), bend: (r() < 0.5 ? -1 : 1) * (0.5 + 0.5 * r()), silk: SILK[i % 4], ph: r() * TAU, k: 0.7 + 0.65 * r() }));
  return (x, w, h, t) => {
    const m = Math.min(w, h), cx = w / 2, cy = h * 0.42, go = ease(t / 0.75), let_go = ease((t - 0.55) / 0.9), fall = Math.max(0, t - 0.8);
    { const k = t / 0.4; if (k < 1) { const G = m * (0.2 + 0.5 * k); x.globalAlpha = 0.7 * (1 - k); x.drawImage(glowOf("#ffd0e2"), cx - G, cy - G, G * 2, G * 2); } }
    for (const p of arms) { const at = (u: number) => { const a = p.a + p.bend * u * 0.9, d = m * 0.66 * p.v * u; return [cx + Math.cos(a) * d * Math.min(1.5, Math.max(1, w / h)), cy + Math.sin(a) * d + 0.30 * m * fall * fall * (0.6 + u)] as const; }; band(x, at, let_go * 0.62, 0.08 + 0.92 * go, (m * 0.034) / p.k, (m * 0.023) / p.k ** 0.7, 5.5 * p.k, t * 6 + p.ph, p.silk, clamp((end - t) * 3)); }
  };
};
const silkRow: Act = ({ r, end }) => {
  const ph = r() * TAU;
  return (x, w, h, t) => {
    const m = Math.min(w, h);
    for (const j of [1, 0]) { const q = (t - j * 0.14) / (end - 0.35), at = (u: number) => [(u * 1.3 - 0.15) * w, (0.55 + (j ? -1 : 1) * 0.085 * Math.sin(u * 6.6 + ph)) * h] as const; if (q > 0) band(x, at, Math.max(0, q * 1.7 - 0.7), Math.min(1, q * 1.7), m * (j ? 0.040 : 0.060), m * (j ? 0.022 : 0.036), Math.max(5, (w / m) * 6) * (j ? 1.35 : 0.8), t * 7, SILK[j ? 2 : 0], clamp((end - t) * 5)); }
  };
};

/** Moments an item stages itself; the rest use the common sweep in painter.ts. */
export const ACTS: Record<string, Partial<Record<FxMoment, Act>>> = {
  stars: { win: meteors, yacht: starBurst, bonus: starBurst }, petals: { win: gust, yacht: whirl, large: gust, bonus: whirl }, snow: { win: snowfall, yacht: crystal, bonus: crystal },
  christmas: { win: lights, yacht: tree, large: lights, bonus: tree }, notes: { win: melody, yacht: spiralTune, large: melody, bonus: spiralTune }, coins: { win: coinRain, yacht: fountain, bonus: fountain },
  ribbons: { win: streamers, yacht: silkBurst, large: silkRow, bonus: silkBurst },
  confetti: { win: poppers([0.05, 0.85, 1.6]), yacht: poppers([0.02]), large: poppers([0.02]), bonus: poppers([0.02]) },
};
