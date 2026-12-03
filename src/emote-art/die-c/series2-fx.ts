/* eslint-disable @typescript-eslint/no-explicit-any */
import { ACC, dropP, fmt as f, ink, puffP, rad_ as rad, star4, type FxFn, type Pose } from "./engine";

/**
 * DIE-DESIGN-3 — hand-drawn effects of the 12 new Die emotes. Same rule as fx.ts: time driven, flat colours with the
 * navy outline, a handful of shapes (no glow, no gradients, no particle clouds). The count of shapes grows a little
 * with the level, but the drawing style never becomes flashier.
 */
const win = (t: number, a: number, z: number) => t >= a && t <= z;
const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);
const popE = (u: number) => { const c = clamp01(u); return 1 + 2.2 * Math.pow(c - 1, 3) + 1.2 * Math.pow(c - 1, 2); };
const sp = (t: number, x: number, y: number, s: number, ph: number, col?: string) => { const a = 0.55 + 0.45 * Math.sin(t * 9 + ph); return star4(x, y, s * (0.6 + 0.5 * a), col || ACC.yellow); };
const lines = (cx: number, cy: number, r1: number, r2: number, u: number, col: string, angles = [-150, -120, -90, -60, -30]) =>
  angles.map((a) => { const aa = rad(a); return `<path d="M${f(cx + Math.cos(aa) * (r1 + 9 * u))} ${f(cy + Math.sin(aa) * (r1 + 9 * u))}L${f(cx + Math.cos(aa) * (r2 + 9 * u))} ${f(cy + Math.sin(aa) * (r2 + 9 * u))}" stroke="${col}" stroke-width="2" stroke-linecap="round" opacity="${f(1 - u * 0.7)}"/>`; }).join("");
const dust = (x: number, big = 1, u = 0) => `<path d="M${f(x - 22 * big)} 90L${f(x - 28 * big - u * 3)} 94M${f(x + 22 * big)} 90L${f(x + 28 * big + u * 3)} 94M${f(x - 12 * big)} 92L${f(x - 14 * big)} 97M${f(x + 12 * big)} 92L${f(x + 14 * big)} 97" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="${f(1 - u)}"/>`;
const hit = (t: number, t0: number, life = 0.28) => { const u = (t - t0) / life; return u >= 0 && u <= 1 ? u : -1; };
const bangMark = (x: number, y: number, s: number, col = ACC.red) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><path d="M-2.2 -9L2.2 -9L1.4 2.4L-1.4 2.4Z" fill="${col}" stroke="${ink}" stroke-width="1.3" stroke-linejoin="round"/><circle cx="0" cy="6.2" r="1.9" fill="${col}" stroke="${ink}" stroke-width="1.1"/></g>`;
const qMark = (x: number, y: number, s: number, rot = 0) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${f(s)})"><path d="M-4.4 -5Q-4.4 -10.5 0.4 -10.5Q5.2 -10.5 5 -6Q4.8 -2.8 0.6 -0.8L0.6 2.2" fill="none" stroke="${ink}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M-4.4 -5Q-4.4 -10.5 0.4 -10.5Q5.2 -10.5 5 -6Q4.8 -2.8 0.6 -0.8L0.6 2.2" fill="none" stroke="${ACC.yellow}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="0.6" cy="6.6" r="2.2" fill="${ACC.yellow}" stroke="${ink}" stroke-width="1.3"/></g>`;
const zee = (x: number, y: number, s: number, a: number) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" opacity="${f(a)}"><path d="M-4 -4.4H4L-4 4.4H4.4" fill="none" stroke="${ink}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M-4 -4.4H4L-4 4.4H4.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
function mini(x: number, y: number, s: number, n: number, rot: number, fill = "#fff6dc", pipCol = ink, edge = ink) {
  const P: Record<number, [number, number][]> = { 1: [[0.5, 0.5]], 2: [[0.28, 0.28], [0.72, 0.72]], 3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]], 4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]], 6: [[0.28, 0.24], [0.72, 0.24], [0.28, 0.5], [0.72, 0.5], [0.28, 0.76], [0.72, 0.76]] };
  const pips = P[n].map(([px, py]) => `<circle cx="${f(x + px * s)}" cy="${f(y + py * s)}" r="${f(s * 0.1)}" fill="${n === 1 && fill === "#fff6dc" ? ACC.red : pipCol}"/>`).join("");
  return `<g transform="rotate(${f(rot)} ${f(x + s / 2)} ${f(y + s / 2)})"><rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.24)}" fill="${fill}" stroke="${edge}" stroke-width="1.7"/>${pips}</g>`;
}
const eyeXY = (b: Pose, s: number): [number, number] => [b.x + s * b.w * 0.29, b.y - b.h * 0.17];

const FX2: Record<string, { front?: FxFn; behind?: FxFn }> = {
  /* 빵 터짐 */
  burst_laugh: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const j = lvl >= 2 ? 1 : 0.7;
      if (t > 0.14 && (lvl >= 3 ? t < 3.0 : t < 2.0)) {
        const k = Math.sin(t * 30) > 0 ? 1 : 0;
        [-1, 1].forEach((s) => o.push(`<path d="M${f(b.x + s * (b.w / 2 + 5))} ${f(b.y - 12 + k * 2)}q${s * 4 * j} 5 0 10M${f(b.x + s * (b.w / 2 + 10))} ${f(b.y - 9 + k * 2)}q${s * 4 * j} 4 0 8" stroke="${ink}" stroke-width="1.7" fill="none" stroke-linecap="round"/>`));
      }
      if (lvl >= 2) {
        [-1, 1].forEach((s) => { const [ex, ey] = eyeXY(b, s); for (let i = 0; i < 2; i++) { const u = (t * 1.6 + i * 0.5 + (s > 0 ? 0.25 : 0)) % 1; o.push(dropP(ex + s * (4 + u * 16), ey + 3 - 12 * Math.sin(Math.PI * u * 0.8) + 18 * u * u, 0.75, ACC.blue)); } });
      }
      if (lvl === 3) {
        Array.from({ length: 9 }, (_, i) => 1.26 + i * 0.17).forEach((t0, i) => { const u = hit(t, t0 + 0.04, 0.3); if (u >= 0) o.push(dust(i % 2 ? 68 : 32, 0.5, u)); });
                if (win(t, 3.3, 4.0)) o.push(sp(t, 16, 28, 4.6, 0), sp(t, 84, 30, 4, 2));
      }
      return o.join("");
    },
  },
  /* 오열 */
  wail: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const len = lvl === 1 ? 0.35 : lvl === 2 ? 0.62 : 1;
      const ground = 90;
      [-1, 1].forEach((s) => {
        const [ex, ey0] = eyeXY(b, s); const ey = ey0 + 4;
        const x0 = ex + s * 2, y1 = ey + (ground - ey) * len, mid = (ey + y1) / 2;
        const d = `M${f(x0)} ${f(ey)}Q${f(x0 + s * (lvl === 3 ? 13 : 8))} ${f(mid)} ${f(x0 + s * (lvl === 3 ? 17 : 11))} ${f(y1)}`;
        if (lvl >= 2) o.push(`<path d="${d}" stroke="${ink}" stroke-width="${lvl === 3 ? 6.4 : 5}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${ACC.blue}" stroke-width="${lvl === 3 ? 3.8 : 2.7}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#fff" stroke-width="1.2" fill="none" stroke-dasharray="5 6" stroke-dashoffset="${f(-t * 46)}" stroke-linecap="round"/>`);
        else for (let i = 0; i < 2; i++) { const u = (t * 1.4 + i * 0.5) % 1; o.push(dropP(x0 + s * u * 9, ey + u * 28, 0.8, ACC.blue)); }
      });
      if (lvl >= 2) {
        const grow = clamp01((t - 0.3) / (lvl === 3 ? 2.2 : 1.8));
        const rx = 8 + grow * (lvl === 3 ? 34 : 22);
        o.push(`<ellipse cx="${f(b.x)}" cy="91" rx="${f(rx)}" ry="${f(1.6 + grow * 2.2)}" fill="${ACC.blue}" stroke="${ink}" stroke-width="1.5" opacity="0.92"/>`);
        const rip = (t * 0.9) % 1;
        o.push(`<ellipse cx="${f(b.x)}" cy="91" rx="${f(rx * (0.5 + rip * 0.5))}" ry="${f((1.6 + grow * 2.2) * (0.5 + rip * 0.5))}" fill="none" stroke="#fff" stroke-width="1.2" opacity="${f(1 - rip)}"/>`);
        for (let i = 0; i < (lvl === 3 ? 4 : 2); i++) { const u = (t * 1.5 + i * 0.25) % 1; o.push(dropP(b.x + (i % 2 ? 1 : -1) * (rx * 0.7 + u * 3), 90 - 10 * Math.sin(Math.PI * u), 0.6, ACC.blue)); }
      }
      if (lvl === 3 && win(t, 0.5, 2.8)) o.push(`<path d="M${f(b.x + b.w / 2 + 4)} ${f(b.y - 12)}q3 -2 5 0M${f(b.x + b.w / 2 + 4)} ${f(b.y - 7)}q3 -2 5 0M${f(b.x - b.w / 2 - 9)} ${f(b.y - 12)}q3 -2 5 0M${f(b.x - b.w / 2 - 9)} ${f(b.y - 7)}q3 -2 5 0" stroke="${ACC.gloom}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
      return o.join("");
    },
  },
  /* 억울해 */
  protest: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const stomps = lvl === 1 ? [] : lvl === 2 ? [0.28, 0.82, 1.36] : [0.28, 0.82, 1.36, 1.9];
      stomps.forEach((t0, i) => { const u = hit(t, t0, 0.3); if (u >= 0) o.push(dust(b.x + (i % 2 ? 6 : -6), 0.8, u)); });
      const pulse = 0.8 + 0.2 * Math.sin(t * 20);
      if (t > 0.1 && t < (lvl === 3 ? 2.4 : 1.7)) {
        o.push(lines(b.x - 31, b.y - 14, 3, 8, 0, ACC.red, [-170, -140, -110]), lines(b.x + 31, b.y - 14, 3, 8, 0, ACC.red, [-70, -40, -10]));
        o.push(bangMark(b.x - 29, b.y - b.h / 2 - 7, 0.8 * pulse), bangMark(b.x + 29, b.y - b.h / 2 - 7, 0.8 * pulse));
      }
      const [ex, ey] = eyeXY(b, 1);
      if (lvl >= 2) for (let i = 0; i < 2; i++) { const u = (t * 1.5 + i * 0.5) % 1; o.push(dropP(ex + 10 + u * 12, ey + 2 - 8 * Math.sin(Math.PI * u) + 14 * u * u, 0.7, ACC.blue)); }
      if (lvl === 3 && win(t, 1.1, 2.0)) o.push(sp(t, 16, 18, 4, 0, ACC.red), sp(t, 84, 18, 4, 2, ACC.red));
      return o.join("");
    },
  },
  /* 현타 */
  blank: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const gx = b.x - 15, gy = b.y - b.h / 2;
      const gl = Math.min(1, Math.max(0, (t - 0.3) * 2.4)) * (lvl === 1 ? 0.7 : 1);
      if (gl > 0.05) o.push(`<g opacity="${f(gl)}"><path d="M${f(gx)} ${f(gy + 2)}v7M${f(gx + 7.4)} ${f(gy + 1)}v10M${f(gx + 15)} ${f(gy + 1)}v8M${f(gx + 22.4)} ${f(gy + 1)}v11M${f(gx + 30)} ${f(gy + 2)}v7" stroke="${ACC.gloom}" stroke-width="2" stroke-linecap="round" fill="none"/></g>`);
      // the "…" bubble
      const bx = b.x + 26, by = b.y - b.h / 2 - 15, u = popE((t - (lvl === 1 ? 0.2 : 0.9)) / 0.3);
      if (t > (lvl === 1 ? 0.2 : 0.9)) {
        const dots = [0, 1, 2].filter((i) => t > (lvl === 1 ? 0.2 : 0.9) + 0.25 + i * 0.28).length;
        o.push(`<g transform="translate(${f(bx)} ${f(by)}) scale(${f(u)})"><path d="M-14 -8Q-14 -11 -11 -11H11Q14 -11 14 -8V4Q14 7 11 7H-4L-9 12L-8 7H-11Q-14 7 -14 4Z" fill="#fff" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>${[0, 1, 2].map((i) => i < dots ? `<circle cx="${-7 + i * 7}" cy="-2" r="1.9" fill="${ink}"/>` : "").join("")}</g>`);
      }
      if (lvl >= 2) {
        const lu = ((t - 0.6) % 4.2) / 4.2; // a dry leaf drifts across, then a tumbleweed
        if (t > 0.6 && lvl === 2) o.push(`<g transform="translate(${f(110 - lu * 140)} ${f(80 + Math.sin(lu * 22) * 4)}) rotate(${f(lu * 700)})"><path d="M0 -4C5 -3 5 3 0 5C-5 3 -5 -3 0 -4Z" fill="#c9a24a" stroke="${ink}" stroke-width="1.3"/><path d="M0 -4V5" stroke="${ink}" stroke-width="1"/></g>`);
        if (lvl === 3 && t > 1.2) { const w = ((t - 1.2) % 3.2) / 3.2; const x = 112 - w * 130; o.push(`<g transform="translate(${f(x)} ${f(82 - Math.abs(Math.sin(w * 18)) * 3)}) rotate(${f(-w * 900)})"><circle r="7.5" fill="#e9dfc4" stroke="${ink}" stroke-width="1.5"/><path d="M-5 -2Q0 -7 5 -2M-6 2Q0 -3 6 3M-3 -6Q2 0 -2 6M3 -6Q-2 0 3 6" fill="none" stroke="${ink}" stroke-width="1.1" stroke-linecap="round"/></g>`); }
      }
      return o.join("");
    },
  },
  /* 수상한데? */
  side_eye: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const qx = b.x + 27, qy = b.y - b.h / 2 - 8;
      if (t > 0.18) o.push(qMark(qx, qy + Math.sin(t * 6) * 1.2, 0.85 * popE((t - 0.18) / 0.3), 12 * Math.sin(t * 3)));
      if (lvl >= 2 && t > 0.9) o.push(qMark(b.x - 27, b.y - b.h / 2 - 2, 0.6 * popE((t - 0.9) / 0.3), -14));
      if (lvl >= 2 && win(t, 0.4, 0.8)) o.push(`<path d="M${f(b.x - 30)} ${f(b.y - 6)}h-8M${f(b.x - 30)} ${f(b.y)}h-11M${f(b.x - 30)} ${f(b.y + 6)}h-8" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" opacity="0.6"/>`);
      if (lvl === 3 && t > 1.2 && t < 3.0) {
        // a magnifying glass sweeps across and settles in front of the eyes
        const u = clamp01((t - 1.2) / 1.0), v = clamp01((t - 2.2) / 0.5);
        const mx = (b.x - 24 + u * 40) * (1 - v) + (b.x + 10) * v, my = (b.y - 4 + Math.sin(u * 5) * 3) * (1 - v) + (b.y - 6) * v;
        o.push(`<g transform="translate(${f(mx)} ${f(my)}) rotate(-35)"><path d="M0 9L0 22" stroke="${ink}" stroke-width="5.2" stroke-linecap="round"/><path d="M0 9L0 22" stroke="#b9854a" stroke-width="2.8" stroke-linecap="round"/><circle r="10" fill="#bfe6ff" fill-opacity="0.4" stroke="${ink}" stroke-width="2.6"/><path d="M-5 -4A6 6 0 0 1 0 -7" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/></g>`);
      }
      if (lvl === 3 && win(t, 3.1, 3.7)) o.push(bangMark(b.x + 20, b.y - b.h / 2 - 8, 0.9 * popE((t - 3.1) / 0.2)));
      return o.join("");
    },
  },
  /* 씩 웃음 */
  smug_grin: {
    behind: (S, t, lvl) => {
      if (lvl < 3 || t < 0.9 || t > 2.9) return "";
      const b = S.body, o: string[] = [], u = clamp01((t - 0.9) / 0.25) * (1 - clamp01((t - 2.5) / 0.4));
      for (let i = 0; i < 10; i++) { const a = rad(i * 36 + t * 14), a2 = rad(i * 36 + 12 + t * 14); o.push(`<path d="M${f(b.x)} ${f(b.y)}L${f(b.x + Math.cos(a) * 60 * u)} ${f(b.y + Math.sin(a) * 60 * u)}L${f(b.x + Math.cos(a2) * 60 * u)} ${f(b.y + Math.sin(a2) * 60 * u)}Z" fill="#fff0b3" opacity="0.8"/>`); }
      return o.join("");
    },
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const tx = lvl === 3 ? 0.9 : 0.4;
      if (t > tx) { const u = clamp01((t - tx) / 0.3); o.push(star4(b.x + 9, b.y + b.h * 0.18 + 4, (4 + 3 * Math.sin(u * Math.PI)) * (u < 1 ? 1 : 0.8 + 0.2 * Math.sin(t * 5)), "#fff")); o.push(`<path d="M${f(b.x + 9)} ${f(b.y + b.h * 0.18 + 4 - 8)}v-3M${f(b.x + 9 + 8)} ${f(b.y + b.h * 0.18 + 4)}h3" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" opacity="${f(u < 1 ? 1 : 0.7)}"/>`); }
      if (lvl >= 2 && win(t, 0.3, 1.2)) o.push(`<path d="M${f(b.x - 36)} ${f(b.y - 8)}h-10M${f(b.x - 34)} ${f(b.y)}h-14M${f(b.x - 36)} ${f(b.y + 8)}h-10" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>`);
      if (lvl === 3 && win(t, 0.1, 0.55)) o.push(`<path d="M${f(b.x - 28)} ${f(b.y - 12)}h-18M${f(b.x - 30)} ${f(b.y - 3)}h-26M${f(b.x - 28)} ${f(b.y + 6)}h-20M${f(b.x - 24)} ${f(b.y + 14)}h-14" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity="0.7"/>`);
      if (lvl === 3 && win(t, 1.6, 2.6)) o.push(sp(t, 80, 24, 5, 0, "#fff"), sp(t, 20, 30, 4, 2));
      return o.join("");
    },
  },
  /* 졸려 */
  doze_off: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const n = lvl === 1 ? 2 : 3, endT = lvl === 3 ? 3.2 : 99;
      if (t < endT) for (let i = 0; i < n; i++) { const u = ((t * 0.6 + i / n) % 1); o.push(zee(b.x + 18 + u * 12 + i * 2, b.y - b.h / 2 - 2 - u * 22, 0.6 + u * 0.7 + (lvl === 3 ? 0.2 : 0), Math.sin(u * Math.PI))); }
      if (lvl === 3 && t > 1.6) {
        const grow = clamp01((t - 1.6) / 1.4);
        if (t < 3.3) { const br = (1 + grow * 10) * (1 + 0.06 * Math.sin(t * 5)); o.push(`<circle cx="${f(b.x + b.w * 0.18 - 4)}" cy="${f(b.y + b.h * 0.18 + 4)}" r="${f(br)}" fill="#fff" fill-opacity="0.7" stroke="${ink}" stroke-width="1.4"/><path d="M${f(b.x + b.w * 0.18 - 4 - br * 0.5)} ${f(b.y + b.h * 0.18 + 4 - br * 0.3)}Q${f(b.x + b.w * 0.18 - 4 - br * 0.2)} ${f(b.y + b.h * 0.18 + 4 - br * 0.6)} ${f(b.x + b.w * 0.18 - 4 + br * 0.1)} ${f(b.y + b.h * 0.18 + 4 - br * 0.6)}" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round"/>`); }
        else if (win(t, 3.3, 3.65)) { const u = (t - 3.3) / 0.35; o.push(lines(b.x + 6, b.y + 6, 10 + u * 8, 15 + u * 10, 0, ink, [-180, -140, -100, -60, -20, 20, 60, 100, 140]), bangMark(b.x + 26, b.y - 26, 0.9)); }
      }
      return o.join("");
    },
  },
  /* 몰래 보기 */
  peek_out: {
    front: (S, t, lvl) => {
      const o: string[] = [], b = S.body;
      const wall = `<g><path d="M-6 -6H28Q30 -6 30 -4V95Q30 97 28 97H-6Z" fill="#e6dcbf" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/><path d="M6 6L24 4M4 22L26 20M6 38L26 36M4 54L24 52M6 70L26 68M4 86L24 84" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" opacity="0.45"/></g>`;
      o.push(wall);
      if (lvl >= 2) {
        const out = b.x > 38;
        if (out && t > 0.3) o.push(`<path d="M${f(b.x + 28)} ${f(b.y - 12)}q4 4 0 9M${f(b.x + 33)} ${f(b.y - 14)}q5 5 0 12" stroke="${ink}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.55"/>`);
        if (lvl === 3 && win(t, 2.0, 3.0)) o.push(bangMark(b.x + 22, b.y - b.h / 2 - 8, 0.9 * popE((t - 2.0) / 0.2)), sp(t, 82, 22, 4.6, 0), sp(t, 70, 8, 3.4, 2, "#fff"));
      }
      return o.join("");
    },
  },
  /* 이게 되네? */
  flip_back: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      if (win(t, 0.05, 0.6)) o.push(lines(b.x, b.y - 4, b.w / 2 + 6, b.w / 2 + 14, clamp01((t - 0.05) / 0.5), ink, [-160, -130, -100, -70, -40, -10]));
      if (win(t, 0.12, 0.8)) o.push(bangMark(b.x + 22, b.y - b.h / 2 - 9, 0.95 * popE((t - 0.12) / 0.2)), qMark(b.x - 22, b.y - b.h / 2 - 6, 0.7 * popE((t - 0.2) / 0.2), -12));
      if (lvl >= 2) {
        const u = hit(t, 0.98, 0.45); if (u >= 0) o.push(dust(b.x - 4, 1, u), dust(b.x + 4, 0.7, u));
        if (t > 1.2 && t < (lvl === 3 ? 2.1 : 2.6)) for (let i = 0; i < 3; i++) o.push(star4(b.x + Math.cos(t * 6 + i * 2.1) * 20, b.y - b.h / 2 - 8 + Math.sin(t * 6 + i * 2.1) * 4, 3.4, ACC.yellow));
      }
      if (lvl === 3 && t > 2.05) {
        const u = clamp01((t - 2.8) / 0.6);
        if (win(t, 2.7, 3.9)) o.push(sp(t, 14, 24, 5, 0), sp(t, 86, 26, 5, 2), sp(t, 24, 8, 3.4, 1, "#fff"), sp(t, 76, 6, 3.4, 3, ACC.pink));
        if (win(t, 3.0, 4.0)) o.push(lines(b.x, b.y - 12, 26, 34, u, ACC.yellow, [-150, -120, -90, -60, -30]));
      }
      return o.join("");
    },
  },
  /* 망했다 */
  crash_flat: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      if (lvl === 1) { if (t > 0.3) o.push(`<g opacity="${f(clamp01((t - 0.3) * 2))}"><path d="M${f(b.x - 14)} ${f(b.y - 22)}v6M${f(b.x - 6)} ${f(b.y - 24)}v9M${f(b.x + 2)} ${f(b.y - 24)}v7M${f(b.x + 10)} ${f(b.y - 23)}v9" stroke="${ACC.gloom}" stroke-width="2" stroke-linecap="round"/></g>`); return o.join(""); }
      const u = hit(t, 0.9, 0.5); if (u >= 0) o.push(dust(b.x, 1.2, u), dust(b.x - 6, 0.8, u));
      if (win(t, 0.72, 1.4)) o.push(lines(b.x, 84, 18, 26, clamp01((t - 0.72) / 0.6), ink, [-170, -140, -40, -10]));
      if (lvl === 3 && t > 1.5) {
        const hx = b.x + S.hL.x, hy = b.y + S.hL.y, k = clamp01((t - 1.5) / 0.7);
        const top = hy - 4 - 26 * k, wv = Math.sin(t * 7) * 2.2;
        o.push(`<path d="M${f(hx)} ${f(hy - 2)}L${f(hx)} ${f(top)}" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/><path d="M${f(hx)} ${f(hy - 2)}L${f(hx)} ${f(top)}" stroke="#b9854a" stroke-width="1.6" stroke-linecap="round"/>`);
        if (k > 0.2) o.push(`<path d="M${f(hx + 1)} ${f(top)}Q${f(hx + 8)} ${f(top - 3 + wv)} ${f(hx + 15)} ${f(top + 1)}Q${f(hx + 9)} ${f(top + 4 - wv)} ${f(hx + 15)} ${f(top + 9)}Q${f(hx + 8)} ${f(top + 7 + wv)} ${f(hx + 1)} ${f(top + 10)}Z" fill="#fff" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>`);
        if (t > 2.4) o.push(`<g opacity="${f(clamp01((t - 2.4) * 1.5))}"><path d="M${f(b.x - 22)} ${f(b.y - 28)}v7M${f(b.x - 14)} ${f(b.y - 30)}v10M${f(b.x - 6)} ${f(b.y - 30)}v8" stroke="${ACC.gloom}" stroke-width="2" stroke-linecap="round"/></g>`);
      }
      return o.join("");
    },
  },
  /* 주사위 폭주 */
  dice_frenzy: {
    behind: (S, t, lvl) => orbit(S, t, lvl, false),
    front: (S, t, lvl) => orbit(S, t, lvl, true) + (lvl >= 2 && win(t, 0.3, 2.4) ? sweepLines(S, t) : "") + (lvl === 3 && win(t, 1.4, 2.5) ? lines(50, 8, 4, 10, clamp01((t - 1.4) / 1.0), ACC.yellow, [-130, -90, -50]) : ""),
  },
  /* 행운 폭발 */
  luck_burst: {
    behind: (S, t, lvl) => {
      if (lvl < 3 || t < 0.4) return "";
      const u = clamp01((t - 0.4) / 0.3) * (1 - clamp01((t - 3.0) / 0.6)), o: string[] = [];
      for (let i = 0; i < 8; i++) { const a = rad(i * 45 + t * 18 - 90), a2 = rad(i * 45 + 16 + t * 18 - 90); o.push(`<path d="M50 48L${f(50 + Math.cos(a) * 58 * u)} ${f(48 + Math.sin(a) * 58 * u)}L${f(50 + Math.cos(a2) * 58 * u)} ${f(48 + Math.sin(a2) * 58 * u)}Z" fill="#fff0b3"/>`); }
      return o.join("");
    },
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const n = lvl === 1 ? 3 : lvl === 2 ? 7 : 12, t0 = lvl === 1 ? 0.15 : 0.4, span = lvl === 3 ? 2.6 : 1.9;
      for (let i = 0; i < n; i++) {
        const st = t0 + (i * span) / n, life = 0.95, u = (t - st) / life; if (u < 0 || u > 1) continue;
        const x = 10 + ((i * 53) % 80), land = 86 - ((i * 7) % 5);
        const fall = u < 0.6 ? (u / 0.6) * (u / 0.6) : 1;
        const bounce = u < 0.6 ? 0 : Math.abs(Math.sin((u - 0.6) / 0.4 * Math.PI * 1.2)) * 9 * (1 - (u - 0.6) / 0.4);
        const y = -8 + (land - -8) * fall - bounce;
        o.push(mini(x - 5, y - 10, 10, (i % 6) + 1, u * 260 * (i % 2 ? 1 : -1), ACC.gold, ink, ink));
      }
      if (t > 0.25 && t < (lvl === 3 ? 3.4 : 2.4)) o.push(sp(t, 14, 26, 5, 0), sp(t, 86, 22, 5, 2), sp(t, 26, 8, 3.4, 1, "#fff"), sp(t, 74, 6, 3.4, 3, ACC.gold));
      if (lvl === 3 && win(t, 1.2, 1.6)) o.push(lines(b.x, 86, 10, 22, clamp01((t - 1.2) / 0.4), ACC.goldDeep, [-160, -130, -50, -20]));
      return o.join("");
    },
  },
};
function sweepLines(S: Pose, t: number) {
  const o: string[] = [], u = (t * 1.1) % 1;
  for (const s of [-1, 1]) o.push(`<path d="M${f(50 + s * 38)} ${f(30 + u * 6)}q${s * 6} 12 0 24" stroke="${ink}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.4"/>`);
  return o.join("");
}
/** The orbiting dice: the half behind the body is drawn before it, the half in front after it. */
function orbit(S: Pose, t: number, lvl: number, front: boolean) {
  const b = S.body, n = lvl === 1 ? 3 : lvl === 2 ? 5 : 8;
  const o: string[] = [];
  const grow = lvl === 3 ? clamp01((t - 0.2) / 1.0) : clamp01((t - 0.1) / 0.6);
  const speed = lvl === 1 ? 2.4 : lvl === 2 ? 3.6 + t * 0.8 : 4.2 + clamp01(t / 1.6) * 5;
  const calm = lvl === 3 ? clamp01((t - 3.0) / 0.9) : lvl === 2 ? clamp01((t - 1.7) / 0.5) : clamp01((t - 1.0) / 0.4);
  const rx = (20 + 20 * grow) * (1 - calm * 0.5), ry = (6 + 9 * grow) * (1 - calm * 0.5);
  const phase0 = lvl === 3 ? 0.2 * t * t : 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (lvl === 3 ? phase0 * speed * 0.3 + t * speed * 0.5 : t * speed);
    const z = Math.sin(a), isFront = z > 0;
    if (isFront !== front) continue;
    const cx = b.x + Math.cos(a) * rx, cy = b.y - 2 + z * ry + (i % 2 ? -4 : 4) * grow;
    const s = (9.5 + z * 1.8) * (0.4 + 0.6 * grow + calm * 0.2);
    o.push(mini(cx - s / 2, cy - s / 2, s, (i % 6) + 1, t * 260 * (i % 2 ? 1 : -1) + i * 40));
  }
  if (lvl === 3 && front && t > 1.3 && t < 1.9) { const u = (t - 1.3) / 0.6; o.push(puffP(b.x, b.y - b.h / 2 - 4, 6, u)); }
  if (lvl >= 2 && front && t > 0.6 && t < (lvl === 3 ? 3.4 : 1.9)) for (let i = 0; i < 3; i++) o.push(star4(b.x + Math.cos(t * 5 + i * 2.1) * 16, b.y - b.h / 2 - 10 + Math.sin(t * 5 + i * 2.1) * 3, 3, ACC.yellow));
  return o.join("");
}

export const SERIES2_FX = FX2;
