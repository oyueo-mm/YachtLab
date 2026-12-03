/* eslint-disable @typescript-eslint/no-explicit-any */
import { SERIES2_FX } from "./series2-fx";
import { SERIES3_FX } from "./series3-fx";
import { ACC, dropP, fmt as f, ink, puffP, rad_ as rad, star4, ctx, type FxFn, type Pose } from "./engine";

/**
 * Hand-drawn effects of the 14 Die emotes. They are time driven (not part of a pose), flat colours with the same
 * navy outline as the character, a handful of shapes each: no glow, no gradients, no dense particle clouds
 * (OWNER: a higher level must not mean a flashier art style).
 */
const win = (t: number, a: number, z: number) => t >= a && t <= z;
const popE = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2));
const sp = (t: number, x: number, y: number, s: number, ph: number, col?: string) => { const a = 0.55 + 0.45 * Math.sin(t * 9 + ph); return star4(x, y, s * (0.6 + 0.5 * a), col || ACC.yellow); };
const CONF = [ACC.red, ACC.yellow, ACC.blue, "#69db7c", ACC.pink, "#9775fa"];
function conf(t: number, t0: number, n: number, cx: number, cy: number, spread: number, life: number) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const u = (t - t0) / life; if (u < 0 || u > 1) continue;
    const ang = -Math.PI / 2 + Math.sin(i * 7.7) * spread, v = 26 + ((i * 37) % 22);
    const x = cx + Math.cos(ang) * v * u + Math.sin(i * 3.1) * 4 * u, y = cy + Math.sin(ang) * v * u * (1 - u * 0.2) + 46 * u * u;
    s += `<rect x="${f(x - 1.5)}" y="${f(y - 2.4)}" width="3" height="4.8" rx="0.8" fill="${CONF[i % 6]}" stroke="${ink}" stroke-width="0.7" transform="rotate(${f(i * 47 + u * 300)} ${f(x)} ${f(y)})" opacity="${f(1 - u * u)}"/>`;
  }
  return s;
}
const mark = (x: number, y: number, s: number) => [0, 1, 2, 3].map((k) => `<path d="M2.2 -8.2Q2.2 -2.2 8.2 -2.2" transform="translate(${f(x)} ${f(y)}) rotate(${k * 90}) scale(${f(s)})" fill="none" stroke="${ACC.red}" stroke-width="2.8" stroke-linecap="round"/>`).join("");
const lines = (cx: number, cy: number, r1: number, r2: number, u: number, col?: string) => [-150, -120, -90, -60, -30].map((a) => { const aa = rad(a); return `<path d="M${f(cx + Math.cos(aa) * (r1 + 9 * u))} ${f(cy + Math.sin(aa) * (r1 + 5 * u))}L${f(cx + Math.cos(aa) * (r2 + 9 * u))} ${f(cy + Math.sin(aa) * (r2 + 5 * u))}" stroke="${col || ink}" stroke-width="2.4" stroke-linecap="round"/>`; }).join("");
const dust = (b: Pose, big = 1) => `<path d="M${f(b.x - 22 * big)} 90L${f(b.x - 28 * big)} 94M${f(b.x + 22 * big)} 90L${f(b.x + 28 * big)} 94M${f(b.x - 12 * big)} 92L${f(b.x - 14 * big)} 97M${f(b.x + 12 * big)} 92L${f(b.x + 14 * big)} 97" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>`;
const gloom = (b: Pose, a: number) => `<g transform="rotate(${f(b.r)} ${f(b.x)} ${f(b.y)})"><path d="M${f(b.x - 15)} ${f(b.y - b.h / 2 + 2)}v7M${f(b.x - 7.6)} ${f(b.y - b.h / 2 + 1)}v10M${f(b.x)} ${f(b.y - b.h / 2 + 1)}v8M${f(b.x + 7.6)} ${f(b.y - b.h / 2 + 1)}v10M${f(b.x + 15)} ${f(b.y - b.h / 2 + 2)}v7" stroke="${ACC.gloom}" stroke-width="2" stroke-linecap="round" fill="none" opacity="${f(Math.max(0, Math.min(1, a)))}"/></g>`;
const blob = (x: number, y: number, r: number, fill: string) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" stroke="${ink}" stroke-width="1.5"/>`;
const flame = (x: number, y: number, s: number, ph: number, t: number) => { const w = 1 + 0.14 * Math.sin(t * 17 + ph), h = 1 + 0.2 * Math.cos(t * 13 + ph); return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * w)} ${f(s * h)})"><path d="M0 -12C6 -6 7 -1 5 3C4 6 -4 6 -5 3C-7 -2 -3 -6 0 -12Z" fill="#ff8a2a" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/><path d="M0 -5C3 -2 3.4 1 1.8 3C0 4.6 -2.6 3.4 -2 1C-1.6 -1 -0.4 -2 0 -5Z" fill="${ACC.yellow}"/></g>`; };
const bolt = (x: number, y0: number, y1: number) => { const n = 4, pts: [number, number][] = []; for (let i = 0; i <= n; i++) pts.push([x + (i % 2 ? 5 : -4) * (i && i < n ? 1 : 0), y0 + ((y1 - y0) * i) / n]); const d = `M${f(pts[0][0] - 3)} ${f(pts[0][1])}L${f(pts[1][0] + 4)} ${f(pts[1][1])}L${f(pts[2][0] - 1)} ${f(pts[2][1] - 1)}L${f(pts[3][0] + 5)} ${f(pts[3][1])}L${f(x)} ${f(y1 + 6)}L${f(pts[3][0] - 4)} ${f(pts[3][1] - 4)}L${f(pts[2][0] - 6)} ${f(pts[2][1] - 3)}L${f(pts[1][0] - 3)} ${f(pts[1][1] - 3)}Z`; return `<path d="${d}" fill="${ACC.yellow}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`; };
function die(x: number, y: number, s: number, n: number, rot = 0) {
  const P: Record<number, [number, number][]> = { 1: [[0.5, 0.5]], 2: [[0.28, 0.28], [0.72, 0.72]], 3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]], 4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]], 6: [[0.3, 0.24], [0.7, 0.24], [0.3, 0.5], [0.7, 0.5], [0.3, 0.76], [0.7, 0.76]] };
  const pips = P[n].map(([px, py]) => `<circle cx="${f(x + px * s)}" cy="${f(y + py * s)}" r="${f(s * 0.1)}" fill="${n === 1 ? ACC.red : ink}"/>`).join("");
  return `<g transform="rotate(${f(rot)} ${f(x + s / 2)} ${f(y + s / 2)})"><rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.24)}" fill="#fff6dc" stroke="${ink}" stroke-width="1.8"/>${pips}</g>`;
}
function trophy(x: number, y: number) {
  return `<g transform="translate(${f(x)} ${f(y)})"><path d="M-10 -9C-15 -9 -15 -1 -9 0M10 -9C15 -9 15 -1 9 0" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/><path d="M-9 -12H9C9 -4 7 3 0 4C-7 3 -9 -4 -9 -12Z" fill="${ACC.gold}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/><path d="M0 4V9M-5 10.5H5" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/><path d="M-5 -8C-5 -4 -4 -1 -2 0" fill="none" stroke="${ACC.goldDeep}" stroke-width="1.5" stroke-linecap="round"/></g>`;
}

const FX: Record<string, { front?: FxFn; behind?: FxFn }> = {
  /* 만세! */
  banzai: {
    front: (S, t, lvl) => {
      const o: string[] = [];
      if (lvl >= 2) {
        if (win(t, 0.3, 1.5)) o.push(sp(t, 13, 24, 5.4, 0), sp(t, 87, 28, 4.6, 2), sp(t, 70, 6, 3.4, 4, "#fff"), sp(t, 30, 5, 3, 1, ACC.pink));
        o.push(conf(t, 0.34, lvl === 3 ? 14 : 8, 50, 28, 1.0, 1.0));
        if (lvl === 3) { o.push(conf(t, 1.28, 18, 50, 26, 1.1, 1.1), conf(t, 1.8, 14, 50, 30, 1.1, 1.0)); if (win(t, 1.2, 2.5)) o.push(sp(t, 8, 40, 5, 3), sp(t, 92, 42, 5, 1), sp(t, 20, 12, 3.4, 2, "#fff")); }
      } else o.push(sp(t, 14, 26, 5, 0), sp(t, 86, 28, 4.4, 2));
      return o.join("");
    },
  },
  /* 부글부글 */
  magma_die: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [], top = b.y - b.h / 2;
      const bubbles = lvl >= 2 ? [[0.45, -8], [0.7, 6], [0.95, -2], [1.15, 10], [1.4, -10], [1.6, 3]] : [[0.1, -4]];
      bubbles.forEach(([t0, dx]) => { const u = (t - t0) / 0.6; if (u < 0 || u > 1) return; const r = 2 + u * 3.4; o.push(u > 0.86 ? `<path d="M${f(b.x + dx - 5)} ${f(top - 9 - u * 6)}l-2.4 -2.2M${f(b.x + dx + 5)} ${f(top - 9 - u * 6)}l2.4 -2.2M${f(b.x + dx)} ${f(top - 13 - u * 6)}v-3" stroke="${ink}" stroke-width="1.5" stroke-linecap="round"/>` : blob(b.x + dx + Math.sin(u * 5) * 1.5, top - 2 - u * 10, r, "#ff9a4a")); });
      const pp = lvl >= 2 ? [[0.5, 24, 22], [0.9, 70, 20], [1.3, 30, 16], [1.7, 74, 24]] : [[0.1, 26, 18]];
      pp.forEach(([t0, x, y]) => { const u = (t - t0) / 0.9; if (u >= 0 && u <= 1) o.push(puffP(x + u * 5, y - u * 14, 5, u)); });
      if (t >= (lvl >= 2 ? 0.9 : 0.12)) o.push(mark(b.x + b.w / 2 - 1, top + 1, 0.9 * popE((t - (lvl >= 2 ? 0.9 : 0.12)) / 0.22) * (1 + 0.1 * Math.sin(t * 22))));
      if (lvl >= 2 && (win(t, 0.45, 0.6) || win(t, 0.9, 1.05) || win(t, 1.4, 1.55))) o.push(dust(b));
      if (lvl === 3 && win(t, 1.75, 2.6)) {
        for (let i = 0; i < 7; i++) {
          const u = (t - 1.8 - i * 0.03) / 0.7; if (u < 0 || u > 1) continue;
          const ang = -Math.PI / 2 + (i - 3) * 0.32, v = 40 + (i % 3) * 8;
          o.push(blob(b.x + Math.cos(ang) * v * u * 0.8, top + Math.sin(ang) * v * u + 62 * u * u - 4, 3.2 - u * 1.2, i % 2 ? "#ff7a2a" : "#ffb347"));
        }
        if (t > 2.35) o.push(`<ellipse cx="${f(b.x - 22)}" cy="91" rx="4.4" ry="1.4" fill="#ff7a2a" stroke="${ink}" stroke-width="1.1"/><ellipse cx="${f(b.x + 24)}" cy="91.4" rx="3.4" ry="1.2" fill="#ffb347" stroke="${ink}" stroke-width="1.1"/>`);
      }
      return o.join("");
    },
  },
  /* 시무룩 */
  pensive: {
    front: (S, t) => {
      const b = S.body, o: string[] = [];
      o.push(gloom(b, (t - 0.3) * 3));
      // a pebble kicked twice
      const hit = (t0: number, x0: number, x1: number) => { const u = (t - t0) / 0.4; if (u < 0) return ""; const k = Math.min(1, u); return `<path d="M${f(x0 + (x1 - x0) * k - 3)} ${f(90 - 8 * Math.sin(Math.PI * k) + 1)}l1.8 -3.2l3.6 0.4l1.4 3l-2 2.2l-3.8 -0.4Z" fill="#c9ced9" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>`; };
      if (t >= 0.85) o.push(t < 1.2 ? hit(0.85, b.x - 24, b.x - 32) : hit(1.2, b.x - 32, b.x - 40));
      if (win(t, 0.85, 1.0) || win(t, 1.2, 1.35)) o.push(`<path d="M${f(b.x - 14)} 90L${f(b.x - 19)} 93M${f(b.x - 12)} 92L${f(b.x - 15)} 96" stroke="${ink}" stroke-width="1.5" stroke-linecap="round"/>`);
      return o.join("");
    },
  },
  /* 한숨 */
  sigh_puff: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const cloud = (t0: number, big: number) => { const u = (t - t0) / 1.0; if (u < 0 || u > 1) return ""; const x = b.x + 8 + u * 22 * big, y = b.y + 4 - u * 12; const r = (5 + u * 7) * big, a = 1 - u * u * u; return `<g opacity="${f(a)}"><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#fff" stroke="${ink}" stroke-width="1.5"/><circle cx="${f(x + r * 0.9)}" cy="${f(y - r * 0.5)}" r="${f(r * 0.8)}" fill="#fff" stroke="${ink}" stroke-width="1.5"/><circle cx="${f(x + r * 1.7)}" cy="${f(y + r * 0.1)}" r="${f(r * 0.65)}" fill="#fff" stroke="${ink}" stroke-width="1.5"/><circle cx="${f(x + r * 0.8)}" cy="${f(y + r * 0.2)}" r="${f(r * 0.7)}" fill="#fff"/></g>`; };
      if (lvl === 1) { if (t > 0.35) o.push(cloud(0.35, 0.8)); } else { o.push(cloud(1.0, 1)); if (lvl === 3) o.push(cloud(2.2, 1.25)); }
      if (lvl >= 2 && t > (lvl === 3 ? 2.2 : 1.5)) o.push(gloom(b, (t - (lvl === 3 ? 2.2 : 1.5)) * 3));
      if (lvl === 3 && t > 2.4) { const u = ((t - 2.4) % 1.6) / 1.6; o.push(`<g transform="translate(${f(b.x - 26 + Math.sin(u * 6) * 5)} ${f(16 + u * 62)}) rotate(${f(u * 200)})"><path d="M0 -4C5 -3 5 3 0 5C-5 3 -5 -3 0 -4Z" fill="#c9a24a" stroke="${ink}" stroke-width="1.3"/><path d="M0 -4V5" stroke="${ink}" stroke-width="1"/></g>`); }
      return o.join("");
    },
  },
  /* 울먹 */
  teary: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [], T = S.face.tear;
      const ex = b.w * 0.29, ey = b.y - b.h * 0.17;
      if (T > 0.08) [-1, 1].forEach((s) => { for (let i = 0; i < (lvl >= 2 ? 2 : 1); i++) { const u = (t * 1.1 + i * 0.5 + (s > 0 ? 0.2 : 0)) % 1; o.push(dropP(b.x + s * ex * 1.05, ey + 8 + u * 24 * T, 0.8 * T + 0.1, ACC.blue)); } });
      if (lvl === 3 && win(t, 1.45, 2.9)) {
        [-1, 1].forEach((s) => { for (let i = 0; i < 4; i++) { const u = ((t - 1.45) * 1.3 + i * 0.25) % 1; o.push(dropP(b.x + s * (ex + 6 + u * 26), ey + 4 - 10 * Math.sin(Math.PI * u * 0.9) + 40 * u * u, 0.8, ACC.blue)); } });
      }
      if (lvl === 3 && t > 1.7) { const k = Math.min(1, (t - 1.7) / 1.2); o.push(`<ellipse cx="${f(b.x)}" cy="91" rx="${f(8 + 20 * k)}" ry="${f(1.2 + 1.8 * k)}" fill="${ACC.blue}" stroke="${ink}" stroke-width="1.3" opacity="0.9"/>`); }
      if (lvl >= 2 && win(t, 0.5, 1.4)) o.push(`<path d="M${f(b.x + b.w / 2 + 3)} ${f(b.y - 8)}q3 -2 5 0M${f(b.x + b.w / 2 + 3)} ${f(b.y - 3)}q3 -2 5 0" stroke="${ACC.gloom}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
      return o.join("");
    },
  },
  /* 메롱 */
  tongue_out: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      if (lvl >= 2) {
        const beats = lvl === 3 ? [0.5, 0.82, 1.2, 1.5, 2.1, 2.4] : [0.5, 0.86, 1.22];
        beats.forEach((t0, i) => { const u = (t - t0) / 0.28; if (u < 0 || u > 1) return; const s = i % 2 ? -1 : 1; o.push(`<path d="M${f(b.x + s * (b.w / 2 + 5))} ${f(b.y - 8)}q${s * 4} 5 0 10M${f(b.x + s * (b.w / 2 + 10))} ${f(b.y - 6)}q${s * 4} 4 0 8" stroke="${ink}" stroke-width="1.7" fill="none" stroke-linecap="round" opacity="${f(1 - u)}"/>`); });
        if (lvl === 3 && (win(t, 1.0, 1.15) || win(t, 1.78, 1.92))) o.push(dust(b));
      }
      const g = S.face.tg;
      if (g > 0.3 && t > 0.3) { const u = (t * 3.2) % 1; o.push(star4(b.x + 4 + u * 3, b.y + b.h * 0.18 + 16 + g * 9 + u * 8, 1.9 * (1 - u * 0.6), ACC.pink)); }
      return o.join("");
    },
  },
  /* 턱 빠짐 */
  jaw_drop: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const t0 = lvl >= 2 ? 0.25 : 0.05;
      if (win(t, t0, t0 + 0.9)) o.push(lines(b.x, b.y - b.h / 2 + 4, 14, 22, Math.min(1, (t - t0) / 0.35)));
      if (lvl >= 2 && (win(t, 0.55, 0.7) || win(t, 0.8, 0.95))) o.push(dust(b, 1.1));
      if (lvl === 3) {
        if (win(t, 0.85, 1.12)) o.push(dust(b, 1.4));
        if (t > 1.0) { const u = Math.min(1, (t - 1.0) / 0.25); o.push(`<g transform="translate(${f(b.x + 26)} ${f(b.y - b.h / 2 + 2)}) scale(${f(popE(u))})"><path d="M0 -12C5 -12 6 -4 3 4L-1 4C-4 -4 -4 -12 0 -12Z" fill="${ACC.red}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="1" cy="9" r="2.6" fill="${ACC.red}" stroke="${ink}" stroke-width="1.5"/></g>`); }
        if (win(t, 1.0, 2.4)) o.push(sp(t, b.x - 28, b.y - 28, 4, 0), sp(t, b.x + 40, b.y - 6, 3.4, 2));
      }
      if (t > (lvl >= 2 ? 0.7 : 0.2)) { const u = ((t - 0.7) % 1.1) / 1.1; o.push(dropP(b.x + b.w / 2 + 6, b.y - 14 + u * 10, 0.95, ACC.blue)); }
      return o.join("");
    },
  },
  /* 식은땀 */
  cold_sweat: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [], tx = b.x + b.w * 0.29 + 9;
      const n = lvl === 1 ? 1 : lvl === 2 ? 2 : 3;
      for (let i = 0; i < n; i++) { const u = ((t * (lvl === 3 ? 0.9 : 0.7) + i / n) % 1); const x = tx + (i % 2 ? 7 : 0) + i * 1.5; o.push(dropP(x, b.y - b.h * 0.27 + u * 36, 0.75 + 0.2 * Math.sin(u * 3), ACC.blue)); }
      o.push(`<path d="M${f(b.x - 12)} ${f(b.y - b.h / 2 + 1)}v6M${f(b.x - 5)} ${f(b.y - b.h / 2)}v8M${f(b.x + 2)} ${f(b.y - b.h / 2)}v7" stroke="${ACC.gloom}" stroke-width="1.9" stroke-linecap="round" fill="none"/>`);
      if (lvl >= 2) o.push(`<path d="M${f(b.x - b.w / 2 - 6)} ${f(b.y - 6)}v6M${f(b.x + b.w / 2 + 6)} ${f(b.y - 6)}v6M${f(b.x - b.w / 2 - 10)} ${f(b.y + 2)}v5M${f(b.x + b.w / 2 + 10)} ${f(b.y + 2)}v5" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" opacity="${f(0.5 + 0.5 * Math.sin(t * 30))}"/>`);
      if (lvl === 3 && t > 1.6) { const k = Math.min(1, (t - 1.6) / 1.6); o.push(`<ellipse cx="${f(b.x)}" cy="91" rx="${f(6 + 20 * k)}" ry="${f(1.1 + 1.6 * k)}" fill="${ACC.blue}" stroke="${ink}" stroke-width="1.3"/>`); const u = Math.min(1, (t - 1.6) / 0.9); o.push(dropP(tx + 8, b.y - b.h * 0.22, 0.6 + 1.1 * u, ACC.blue)); }
      return o.join("");
    },
  },
  /* 머리 펑! */
  head_pop: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [], top = b.y - b.h / 2;
      if (t < 1.28) {
        const k = lvl === 1 ? [0.1] : [0.3, 0.6, 0.85, 1.05];
        k.forEach((t0) => { const u = (t - t0) / 0.5; if (u >= 0 && u <= 1) o.push(puffP(b.x - 14 + (t0 * 37) % 28, top - 3 - u * 12, 4, u)); });
        if (lvl >= 2) { const m = b.x + b.w / 2 - 2; o.push(mark(m, top + 1, 0.9 * popE((t - 0.5) / 0.22) * (t > 0.5 ? 1 : 0))); }
      } else {
        const u = (t - 1.28) / 0.7;
        if (u < 1) {
          for (let i = 0; i < 7; i++) { const ang = -Math.PI / 2 + (i - 3) * 0.42, v = 46 + (i % 3) * 8; const x = b.x + Math.cos(ang) * v * u, y = top + Math.sin(ang) * v * u + 50 * u * u; o.push(`<path d="M0 -3.4L3.4 2.6L-3 2.2Z" transform="translate(${f(x)} ${f(y)}) rotate(${f(i * 70 + u * 420)})" fill="${i % 2 ? "#ffd870" : "#fff6dc"}" stroke="${ink}" stroke-width="1.3" stroke-linejoin="round" opacity="${f(1 - u * u)}"/>`); }
          o.push(lines(b.x, top + 4, 16, 24, Math.min(1, u * 2), ACC.red));
        }
        for (let i = 0; i < 3; i++) { const uu = (t - 1.32 - i * 0.12) / 1.0; if (uu < 0 || uu > 1) continue; o.push(`<circle cx="${f(b.x - 8 + i * 8 + Math.sin(uu * 4 + i) * 3)}" cy="${f(top - 2 - uu * 18)}" r="${f(4 + uu * 4)}" fill="#e7e9f1" stroke="${ink}" stroke-width="1.5" opacity="${f(1 - uu * uu)}"/>`); }
        if (lvl >= 2 && t > 1.6) for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; o.push(star4(b.x + Math.cos(a) * 16, top - 5 + Math.sin(a) * 4, 2.6, ACC.yellow)); }
        if (lvl === 3 && win(t, 2.7, 3.3)) { const u = (t - 2.7) / 0.6; o.push(`<circle cx="${f(b.x + 2)}" cy="${f(top - 4)}" r="${f(4 + u * 14)}" fill="none" stroke="${ink}" stroke-width="1.6" opacity="${f(1 - u)}"/>`, lines(b.x, top + 4, 10, 16, u, ink)); }
      }
      return o.join("");
    },
  },
  /* 두 손 모아 */
  hope_hands: {
    front: (S, t, lvl) => {
      const o: string[] = [];
      const k = lvl >= 2 ? 0.25 : 0.05;
      if (t > k) o.push(sp(t, 14, 24, 5.4, 0), sp(t, 86, 28, 4.4, 2), sp(t, 26, 10, 3, 1, "#fff"), sp(t, 76, 12, 2.8, 3, ACC.pink));
      const b = S.body;
      if (lvl >= 2 && t > 0.3) o.push(`<path d="M${f(b.x - 3)} ${f(b.y - 4)}l-2 -5M${f(b.x + 3)} ${f(b.y - 4)}l2 -5M${f(b.x)} ${f(b.y - 6)}v-6" stroke="${ACC.yellow}" stroke-width="2.2" stroke-linecap="round" opacity="${f(0.5 + 0.5 * Math.sin(t * 8))}"/>`);
      if (lvl === 3 && t > 1.6) o.push(sp(t, 8, 52, 4, 2), sp(t, 92, 56, 4, 0), sp(t, 50, 6, 3, 1, ACC.pink));
      return o.join("");
    },
  },
  /* 영혼 이탈 */
  ghost_die: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      if (lvl === 1) return "";
      if (t > 0.2 && t < 0.9) o.push(lines(b.x, b.y - b.h / 2 + 4, 12, 19, Math.min(1, (t - 0.2) / 0.3)));
      if (t > 0.9 && t < 1.25) o.push(`<path d="M${f(b.x + 24)} 90L${f(b.x + 31)} 94M${f(b.x - 24)} 90L${f(b.x - 31)} 94M${f(b.x)} 92V97" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>`);
      if (lvl === 3 && t > 3.2 && t < 3.9) { o.push(lines(b.x, b.y - b.h / 2 + 4, 13, 21, Math.min(1, (t - 3.2) / 0.25), ACC.yellow)); o.push(sp(t, b.x - 26, b.y - 30, 4, 0), sp(t, b.x + 26, b.y - 26, 4.4, 2)); }
      if (lvl === 3 && t > 3.55) { const u = ((t - 3.55) % 1); o.push(dropP(b.x + b.w / 2 + 4, b.y - 14 + u * 10, 0.95, ACC.blue)); }
      return o.join("");
    },
  },
  /* 요트! */
  yacht_row: {
    front: (S, t, lvl) => {
      const o: string[] = [], b = S.body;
      const t0 = 0.34, land = 1.3;
      if (t >= t0) {
        for (let i = 0; i < 5; i++) {
          const tx = 22 + i * 14, ty = 8;
          let x: number, y: number, rot: number, val: number;
          if (t < land) {
            const u = (t - t0) / (land - t0);
            const sx = b.x + (i - 2) * 6, sy = b.y - 34;
            x = sx + (tx - sx) * Math.min(1, u * 1.1); y = sy + (ty - sy) * u - Math.sin(Math.PI * u) * (18 + (i % 2) * 6);
            rot = u * (300 + i * 80); val = 1 + ((Math.floor(t * 12) + i * 2) % 6);
          } else {
            const u = t - land, hop = u < 0.3 ? Math.sin((u / 0.3) * Math.PI) * 2.4 : 0;
            x = tx; y = ty - hop; rot = u < 0.2 ? (1 - u / 0.2) * (i % 2 ? -14 : 14) : 0; val = 5;
          }
          o.push(die(x - 5.5, y - 5.5, 11, val, rot));
        }
      }
      if (t > land) {
        const k = Math.min(1, (t - land) / 0.25);
        o.push(sp(t, 14, 18, 4 * k, 0), sp(t, 86, 20, 4 * k, 2), sp(t, 50, 24, 3 * k, 1, ACC.pink));
        if (lvl === 3) { o.push(lines(50, 8, 40 + k * 4, 48 + k * 4, k, ACC.yellow)); o.push(conf(t, land, 12, 50, 14, 1.2, 1.0)); if (t > 2.15) o.push(conf(t, 2.15, 10, 50, 20, 1.2, 0.9), sp(t, 8, 44, 5, 1), sp(t, 92, 46, 5, 3)); }
      }
      return o.join("");
    },
  },
  /* 대역전 */
  reversal_bolt: {
    behind: (S, t, lvl) => {
      const b = S.body;
      if (lvl < 3 || t < 2.25) return "";
      return `${flame(b.x - b.w / 2 - 4, 86, 1.5, 0, t)}${flame(b.x + b.w / 2 + 4, 86, 1.5, 2, t)}${flame(b.x - b.w / 2 - 10, 74, 1, 1, t)}${flame(b.x + b.w / 2 + 10, 74, 1, 3, t)}`;
    },
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [], top = b.y - b.h / 2;
      if (lvl === 1) { o.push(mark(b.x + b.w / 2 - 1, top + 1, 0.8)); return o.join(""); }
      if (t < 0.95) o.push(gloom(b, t * 3));
      const strike = (t0: number) => {
        if (!win(t, t0, t0 + 0.3)) return "";
        const u = (t - t0) / 0.3, r = 8 + u * 22;
        return `${bolt(b.x, -6, top + 6)}${star4(b.x, top, 12 * (1 - u * 0.5), "#fff")}${lines(b.x, top + 8, r, r + 8, u, ACC.yellow)}<path d="M${f(b.x - 24)} 90l-5 4M${f(b.x + 24)} 90l5 4M${f(b.x - 10)} 92l-2 5M${f(b.x + 10)} 92l2 5" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>`;
      };
      o.push(strike(0.95));
      if (lvl === 3) o.push(strike(1.95));
      const f0 = lvl === 3 ? 2.25 : 1.45;
      if (t > f0) { o.push(mark(b.x + b.w / 2 - 1, top + 1, 0.9 * popE((t - f0) / 0.22))); if (lvl === 2) o.push(flame(b.x - b.w / 2 - 6, 84, 1.2, 0, t), flame(b.x + b.w / 2 + 6, 84, 1.2, 2, t)); }
      if (lvl === 3 && win(t, 2.6, 2.9)) { const u = (t - 2.6) / 0.3; o.push(`<ellipse cx="${f(b.x)}" cy="91" rx="${f(14 + u * 26)}" ry="${f(3 + u * 3)}" fill="none" stroke="${ink}" stroke-width="1.8" opacity="${f(1 - u)}"/>`); }
      return o.join("");
    },
  },
  /* 챔피언 */
  champion_crown: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      if (lvl === 1) { o.push(sp(t, 16, 26, 4.6, 0), sp(t, 84, 30, 4, 2)); return o.join(""); }
      if (win(t, 0.75, 1.6)) o.push(sp(t, 14, 22, 5, 0), sp(t, 86, 26, 4.6, 2), sp(t, 28, 6, 3, 1, "#fff"), sp(t, 72, 8, 3, 3, ACC.pink));
      o.push(conf(t, 0.75, lvl === 3 ? 12 : 10, 50, 26, 1.1, 1.0));
      if (lvl === 3) {
        const th = S.hL.y;
        if (t > 1.1) o.push(trophy(b.x, b.y + th + 4));
        if (t > 1.1) o.push(conf(t, 1.2, 14, 50, 24, 1.2, 1.1), conf(t, 2.25, 14, 50, 24, 1.2, 1.1));
        if (win(t, 1.5, 2.4)) o.push(sp(t, 10, 38, 5, 0), sp(t, 90, 40, 5, 2), `<g transform="translate(18 14)">${lines(0, 0, 3, 8, 1, ACC.red)}</g><g transform="translate(82 16)">${lines(0, 0, 3, 8, 1, "#4dabf7")}</g>`);
      }
      return o.join("");
    },
  },
};
Object.assign(FX, SERIES2_FX); // DIE-DESIGN-3
Object.assign(FX, SERIES3_FX); // DIE-EMOTE-UNIFY-1
export const fxFor = (id: string, lvl: number) => ({ front: FX[id]?.front ?? null, behind: FX[id]?.behind ?? null, lvl });
export { ctx as _ctx };
