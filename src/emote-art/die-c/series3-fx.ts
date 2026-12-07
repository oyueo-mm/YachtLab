/* eslint-disable @typescript-eslint/no-explicit-any */
import { ACC, PAL, dropP, fmt as f, ink, puffP, rad_ as rad, star4, type FxFn, type Pose } from "./engine";

/**
 * DIE-EMOTE-UNIFY-1 — hand-drawn props and effects of the 19 redrawn general emotes (series 3). Same rules as fx.ts and
 * series2-fx.ts: time driven, flat colours with the navy outline, a handful of shapes (no glow, no gradients, no particle
 * clouds). The feeling is carried by the character's eyes, mouth and posture; these props only support it.
 */
const win = (t: number, a: number, z: number) => t >= a && t <= z;
const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);
const popE = (u: number) => { const c = clamp01(u); return 1 + 2.2 * Math.pow(c - 1, 3) + 1.2 * Math.pow(c - 1, 2); };
const hit = (t: number, t0: number, life = 0.28) => { const u = (t - t0) / life; return u >= 0 && u <= 1 ? u : -1; };
const sp = (t: number, x: number, y: number, s: number, ph: number, col?: string) => { const a = 0.55 + 0.45 * Math.sin(t * 9 + ph); return star4(x, y, s * (0.6 + 0.5 * a), col || ACC.yellow); };
const loc = (b: Pose, lx: number, ly: number): [number, number] => { const a = rad(b.r || 0), c = Math.cos(a), s = Math.sin(a); return [b.x + lx * c - ly * s, b.y + lx * s + ly * c]; };
const eyeW = (b: Pose, s: number) => loc(b, s * b.w * 0.29, -b.h * 0.17);
const mouthW = (b: Pose) => loc(b, 0, b.h * 0.18 + 2);
const hand = (S: Pose, k: "hL" | "hR"): [number, number] => [S.body.x + S[k].x, S.body.y + S[k].y];
const bodyG = (b: Pose, inner: string) => `<g transform="translate(${f(b.x)} ${f(b.y)}) rotate(${f(b.r || 0)})">${inner}</g>`;
const dust = (x: number, big = 1, u = 0) => `<path d="M${f(x - 22 * big)} 90L${f(x - 28 * big - u * 3)} 94M${f(x + 22 * big)} 90L${f(x + 28 * big + u * 3)} 94M${f(x - 12 * big)} 92L${f(x - 14 * big)} 97M${f(x + 12 * big)} 92L${f(x + 14 * big)} 97" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="${f(1 - u)}"/>`;
const lines = (cx: number, cy: number, r1: number, r2: number, u: number, col: string, angles = [-150, -120, -90, -60, -30]) =>
  angles.map((a) => { const aa = rad(a); return `<path d="M${f(cx + Math.cos(aa) * (r1 + 9 * u))} ${f(cy + Math.sin(aa) * (r1 + 9 * u))}L${f(cx + Math.cos(aa) * (r2 + 9 * u))} ${f(cy + Math.sin(aa) * (r2 + 9 * u))}" stroke="${col}" stroke-width="2" stroke-linecap="round" opacity="${f(1 - u * 0.7)}"/>`; }).join("");
const bangMark = (x: number, y: number, s: number, col = ACC.red) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><path d="M-2.2 -9L2.2 -9L1.4 2.4L-1.4 2.4Z" fill="${col}" stroke="${ink}" stroke-width="1.3" stroke-linejoin="round"/><circle cx="0" cy="6.2" r="1.9" fill="${col}" stroke="${ink}" stroke-width="1.1"/></g>`;
const qMark = (x: number, y: number, s: number, rot = 0) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${f(s)})"><path d="M-4.4 -5Q-4.4 -10.5 0.4 -10.5Q5.2 -10.5 5 -6Q4.8 -2.8 0.6 -0.8L0.6 2.2" fill="none" stroke="${ink}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M-4.4 -5Q-4.4 -10.5 0.4 -10.5Q5.2 -10.5 5 -6Q4.8 -2.8 0.6 -0.8L0.6 2.2" fill="none" stroke="${ACC.yellow}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="0.6" cy="6.6" r="2.2" fill="${ACC.yellow}" stroke="${ink}" stroke-width="1.3"/></g>`;
const zee = (x: number, y: number, s: number, a: number) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" opacity="${f(a)}"><path d="M-4 -4.4H4L-4 4.4H4.4" fill="none" stroke="${ink}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M-4 -4.4H4L-4 4.4H4.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
/** the anger cross (four red arcs) */
const veinMark = (x: number, y: number, s: number) => [0, 1, 2, 3].map((k) => `<path d="M2.2 -8.2Q2.2 -2.2 8.2 -2.2" transform="translate(${f(x)} ${f(y)}) rotate(${k * 90}) scale(${f(s)})" fill="none" stroke="${ACC.red}" stroke-width="2.8" stroke-linecap="round"/>`).join("");
function mini(x: number, y: number, s: number, n: number, rot: number) {
  const P: Record<number, [number, number][]> = { 1: [[0.5, 0.5]], 2: [[0.28, 0.28], [0.72, 0.72]], 3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]], 4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]], 6: [[0.28, 0.24], [0.72, 0.24], [0.28, 0.5], [0.72, 0.5], [0.28, 0.76], [0.72, 0.76]] };
  const pips = P[n].map(([px, py]) => `<circle cx="${f(x + px * s)}" cy="${f(y + py * s)}" r="${f(s * 0.1)}" fill="${n === 1 ? ACC.red : ink}"/>`).join("");
  return `<g transform="rotate(${f(rot)} ${f(x + s / 2)} ${f(y + s / 2)})"><rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.24)}" fill="#fff6dc" stroke="${ink}" stroke-width="1.7"/>${pips}</g>`;
}
/** A thought/speech cloud (white lumps with the navy outline, inner seams hidden). */
function cloud(cx: number, cy: number, s: number, inner: string) {
  const L: [number, number, number][] = [[-9, 1, 6], [-3, -4, 7], [4, -4.5, 7], [10, 0, 6], [5, 4, 6], [-3, 5, 6]];
  const o = L.map(([x, y, r]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#fff" stroke="${ink}" stroke-width="1.7"/>`).join("") + L.map(([x, y, r]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r - 1)}" fill="#fff"/>`).join("") + `<ellipse cx="0" cy="0" rx="10" ry="5.6" fill="#fff"/>`;
  return `<g transform="translate(${f(cx)} ${f(cy)}) scale(${f(s)})">${o}${inner}</g>`;
}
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
/** Paper streamers thrown out of a popper: wavy lines that fall. */
function streamers(t: number, t0: number, cx: number, cy: number, dir: number, life = 1.0) {
  const u = (t - t0) / life; if (u < 0 || u > 1) return "";
  return [0, 1, 2, 3].map((i) => {
    const pts: string[] = [];
    for (let k = 0; k <= 6; k++) { const v = Math.min(u * 1.3, 1) * (k / 6); const x = cx + dir * (8 + i * 4) * v * 2.4 + Math.sin(k * 1.3 + i) * 2.4, y = cy - 15 * Math.sin(v * 2.4) * (1 - i * 0.12) + 26 * v * v * (1 + i * 0.2); pts.push(`${f(x)} ${f(y)}`); }
    const d = "M" + pts.join("L");
    return `<path d="${d}" stroke="${ink}" stroke-width="3.8" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${f(1 - u * u)}"/><path d="${d}" stroke="${CONF[(i * 2 + 1) % 6]}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${f(1 - u * u)}"/>`;
  }).join("");
}
const cone = (x: number, y: number, rot: number) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})"><path d="M-6 -12L6 -12L2.4 5L-2.4 5Z" fill="${ACC.pink}" stroke="${ink}" stroke-width="1.7" stroke-linejoin="round"/><path d="M-4.6 -7.4L4.6 -7.4M-3.4 -2.6L3.4 -2.6" stroke="${ACC.yellow}" stroke-width="1.7" stroke-linecap="round"/></g>`;
const hatShape = (b: Pose, bob = 0) => bodyG(b, `<g transform="translate(0 ${f(-b.h / 2 + 2 + bob)})"><path d="M-9.4 0L0 -21L9.4 0Z" fill="${ACC.red}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/><path d="M-6 -7L5.6 -9M-3.4 -14L3 -15" stroke="${ACC.yellow}" stroke-width="1.9" stroke-linecap="round"/><circle cx="0" cy="-22" r="3" fill="${ACC.yellow}" stroke="${ink}" stroke-width="1.3"/></g>`);
const flame = (x: number, y: number, s: number, ph: number, t: number) => { const w = 1 + 0.14 * Math.sin(t * 17 + ph), h = 1 + 0.2 * Math.cos(t * 13 + ph); return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * w)} ${f(s * h)})"><path d="M0 -12C6 -6 7 -1 5 3C4 6 -4 6 -5 3C-7 -2 -3 -6 0 -12Z" fill="#ff8a2a" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/><path d="M0 -5C3 -2 3.4 1 1.8 3C0 4.6 -2.6 3.4 -2 1C-1.6 -1 -0.4 -2 0 -5Z" fill="${ACC.yellow}"/></g>`; };
const tearDrops = (b: Pose, t: number, n: number, wide: number, speed = 1.6) => {
  const o: string[] = [];
  [-1, 1].forEach((s) => { const [ex, ey] = eyeW(b, s); for (let i = 0; i < n; i++) { const u = (t * speed + i / n + (s > 0 ? 0.2 : 0)) % 1; o.push(dropP(ex + s * (4 + u * wide), ey + 3 - 12 * Math.sin(Math.PI * u * 0.8) + 18 * u * u, 0.75, ACC.blue)); } });
  return o.join("");
};

const FX3: Record<string, { front?: FxFn; behind?: FxFn }> = {
  /* 미소 */
  smile: {
    front: (S, t, lvl) => {
      const o: string[] = [];
      if (lvl === 1) { if (win(t, 0.15, 1.3)) o.push(sp(t, 82, 30, 4, 0)); }
      else { if (win(t, 0.3, lvl === 2 ? 2.0 : 2.8)) o.push(sp(t, 16, 28, 4.6, 0), sp(t, 84, 30, 4, 2)); if (lvl === 3 && win(t, 0.9, 2.6)) o.push(sp(t, 8, 52, 3, 1, ACC.pink), sp(t, 92, 54, 3.2, 3, "#fff")); }
      return o.join("");
    },
  },
  /* 축하 (popper) */
  party: {
    front: (S, t, lvl) => {
      const o: string[] = [], pops = lvl === 1 ? [] : lvl === 2 ? [0.58] : [0.62, 1.26];
      const hr = hand(S, "hR"), hl = hand(S, "hL");
      o.push(cone(hr[0] + 1, hr[1] - 8, 22));
      if (lvl === 3) o.push(cone(hl[0] - 1, hl[1] - 8, -22));
      pops.forEach((p, i) => {
        const [x, y, dir] = lvl === 3 && i === 1 ? [hl[0] - 6, hl[1] - 16, -1] : [hr[0] + 6, hr[1] - 16, 1];
        o.push(conf(t, p, lvl === 3 ? 14 : 10, x, y, 1, 1.1), streamers(t, p, x, y, dir));
        const u = hit(t, p, 0.22);
        if (u >= 0) o.push(`<g transform="translate(${f(x)} ${f(y)}) scale(${f(0.5 + u * 1.4)})" opacity="${f(1 - u)}">${star4(0, 0, 8, ACC.yellow)}</g>`);
      });
      if (lvl === 1 && win(t, 0.3, 1.5)) o.push(sp(t, hr[0] + 6, hr[1] - 20, 3.6, 0));
      if (lvl === 3 && win(t, 1.5, 3.0)) o.push(sp(t, 14, 26, 4.6, 0), sp(t, 86, 28, 4, 2), sp(t, 70, 8, 3, 1, "#fff"));
      return o.join("");
    },
  },
  /* 박수 */
  clap: {
    front: (S, t, lvl) => {
      const o: string[] = [];
      const hl = hand(S, "hL"), hr = hand(S, "hR");
      if (S.hL.f === 1 && Math.abs(hr[0] - hl[0]) < 15) {
        const mx = (hl[0] + hr[0]) / 2, my = (hl[1] + hr[1]) / 2 - 8;
        o.push(lines(mx, my + 3, 6, 11, 0, ink, [-150, -115, -90, -65, -30]));
        if (lvl >= 3) o.push(lines(mx, my + 3, 13, 17, 0.2, ACC.yellow, [-135, -45]));
      }
      if (lvl === 3 && win(t, 0.9, 1.6)) o.push(sp(t, 14, 26, 4.6, 0), sp(t, 86, 28, 4, 2));
      if (lvl === 3 && win(t, 2.6, 3.2)) o.push(sp(t, 18, 20, 5, 0), sp(t, 82, 22, 4.4, 2), sp(t, 50, 8, 3.4, 1, "#fff"));
      return o.join("");
    },
  },
  /* 좋아요 */
  thumbs_up: {
    front: (S, t, lvl) => {
      const o: string[] = [];
      const thumb = (k: "hL" | "hR") => { const [x, y] = hand(S, k); const side = k === "hL" ? -1 : 1; return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(side * 8)})"><path d="M-2.6 -3.4Q-2.6 -11 0 -11Q2.6 -11 2.6 -3.4Z" fill="${PAL.paper}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/></g>`; };
      o.push(thumb("hR"));
      if (lvl === 3) o.push(thumb("hL"));
      const [x, y] = hand(S, "hR");
      if (lvl === 1 && win(t, 0.25, 1.3)) o.push(sp(t, x + 8, y - 16, 4.6, 0));
      if (lvl >= 2 && win(t, 0.4, lvl === 2 ? 1.6 : 2.4)) o.push(sp(t, x + 9, y - 15, 5, 0), sp(t, x - 4, y - 22, 3.2, 2, "#fff"));
      if (lvl === 3 && win(t, 1.2, 2.4)) o.push(sp(t, 12, 30, 4.4, 1), sp(t, 88, 56, 3.4, 3, ACC.pink));
      return o.join("");
    },
  },
  /* 웃음 */
  laugh: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      o.push(tearDrops(b, t, lvl === 1 ? 2 : 3, lvl === 3 ? 30 : 22, 1.8));
      [-1, 1].forEach((s) => { const [ex, ey] = eyeW(b, s); const k = Math.sin(t * 30) > 0 ? 1 : 0; o.push(`<path d="M${f(ex + s * 16)} ${f(ey - 6 + k * 2)}q${s * 4} 5 0 10M${f(ex + s * 21)} ${f(ey - 3 + k * 2)}q${s * 4} 4 0 8" stroke="${ink}" stroke-width="1.7" fill="none" stroke-linecap="round"/>`); });
      if (lvl >= 2) {
        const hl = hand(S, "hL");
        if (S.hL.f === 1 && hl[1] > 74) o.push(lines(hl[0], hl[1] - 2, 4, 9, 0, ink, [-170, -140, -110, -80, -50]));
      }
      if (lvl === 3 && win(t, 1.1, 2.7)) o.push(dust(32, 0.5, ((t * 4) % 1) * 0.6), dust(68, 0.5, ((t * 4 + 0.5) % 1) * 0.6));
      return o.join("");
    },
  },
  /* 놀람 */
  wow: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      if (win(t, 0.1, 0.8)) o.push(lines(b.x, b.y - b.h / 2 - 6, 8, 14, (t - 0.1) / 0.7, ACC.yellow, [-150, -120, -90, -60, -30]));
      if (win(t, 0.2, lvl === 1 ? 1.2 : 2.8)) o.push(sp(t, 18, 26, 5, 0), sp(t, 82, 30, 4.4, 2));
      if (lvl >= 2 && win(t, 0.5, 2.6)) o.push(sp(t, 8, 52, 3.6, 1, ACC.pink), sp(t, 92, 50, 3.6, 3, "#fff"));
      if (lvl === 3 && win(t, 1.2, 3.0)) o.push(sp(t, 30, 8, 4, 2), sp(t, 72, 6, 4.4, 0));
      const u = hit(t, 0.15, 0.4);
      if (u >= 0) o.push(`<g opacity="${f(1 - u * 0.4)}">${bangMark(b.x + b.w / 2 + 8, b.y - b.h / 2 - 2, 0.55 + 0.45 * popE(u))}</g>`);
      return o.join("");
    },
  },
  /* 아쉬움 */
  cry: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      [-1, 1].forEach((s) => {
        const [ex, ey0] = eyeW(b, s); const ey = ey0 + 5;
        const len = lvl === 1 ? 0.3 : lvl === 2 ? 0.45 : 0.55;
        const x0 = ex + s * 2, y1 = ey + (90 - ey) * len;
        const d = `M${f(x0)} ${f(ey)}Q${f(x0 + s * 5)} ${f((ey + y1) / 2)} ${f(x0 + s * 7)} ${f(y1)}`;
        o.push(`<path d="${d}" stroke="${ink}" stroke-width="4.2" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${ACC.blue}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#fff" stroke-width="1" fill="none" stroke-dasharray="4 6" stroke-dashoffset="${f(-t * 40)}" stroke-linecap="round"/>`);
      });
      if (lvl === 3) {
        // the die that almost made it: it drops in from the top right, bounces and rolls off the edge
        const d0 = 0.15;
        if (t > d0 && t < 2.1) {
          const u = Math.min(1, (t - d0) / 0.75);
          let x = 78 + (u >= 1 ? (t - d0 - 0.75) * 40 : 0), y = 8 + 66 * u * u;
          if (u >= 1) { const w = (t - d0 - 0.75); y = 74 - 10 * Math.abs(Math.sin(w * 6)) * Math.exp(-w * 2.2); x = 78 + w * 38; }
          o.push(mini(x - 6, y - 6, 12, 5, (t - d0) * 220));
        }
        if (t > 1.6) { const u = clamp01((t - 1.6) / 1.4); o.push(`<ellipse cx="${f(b.x - 6)}" cy="91" rx="${f(4 + 10 * u)}" ry="${f(1 + 1.4 * u)}" fill="${ACC.blue}" stroke="${ink}" stroke-width="1.2" opacity="0.9"/>`); }
        if (win(t, 1.9, 3.0)) { [0.0, 0.4].forEach((p, i) => { const u = ((t - 1.9 + p) % 0.8) / 0.8; o.push(dropP(b.x + (i ? 8 : -12), 70 + u * 18, 0.7, ACC.blue)); }); }
      }
      return o.join("");
    },
  },
  /* 멋짐 */
  cool: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const dropU = clamp01(t / 0.3);
      let dy = lvl === 1 || t < 0.3 ? -30 * (1 - popE(dropU)) : 0; // shades fall onto the face and bounce
      if (lvl >= 2) dy = win(t, 0.3, 0.8) ? -3 : 0;
      if (lvl === 2 && t < 0.3) dy = -26 * (1 - popE(dropU));
      if (lvl === 3 && t < 0.3) dy = -26 * (1 - popE(dropU));
      const ex = b.w * 0.29, ey = -b.h * 0.17 + dy;
      const lens = [-1, 1].map((s) => `<path d="M${f(s * ex - 8)} ${f(ey - 4.2)}Q${f(s * ex - 8)} ${f(ey - 5)} ${f(s * ex - 6)} ${f(ey - 5)}L${f(s * ex + 6)} ${f(ey - 5)}Q${f(s * ex + 8)} ${f(ey - 5)} ${f(s * ex + 8)} ${f(ey - 3)}L${f(s * ex + 7)} ${f(ey + 3)}Q${f(s * ex + 5)} ${f(ey + 6)} ${f(s * ex)} ${f(ey + 6)}Q${f(s * ex - 6)} ${f(ey + 6)} ${f(s * ex - 8)} ${f(ey + 2)}Z" fill="${ink}" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>`).join("");
      o.push(bodyG(b, `${lens}<path d="M${f(-ex + 8)} ${f(ey - 2)}Q0 ${f(ey - 4)} ${f(ex - 8)} ${f(ey - 2)}M${f(-ex - 8)} ${f(ey - 2)}L${f(-b.w / 2 + 1)} ${f(ey - 5)}M${f(ex + 8)} ${f(ey - 2)}L${f(b.w / 2 - 1)} ${f(ey - 5)}" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`));
      const [gx, gy] = loc(b, ex + 3, -b.h * 0.17 - 8);
      if (lvl === 1 && win(t, 0.4, 1.3)) o.push(sp(t, gx, gy, 4.4, 0, "#fff"));
      if (lvl >= 2 && win(t, 0.55, 1.1)) o.push(sp(t, gx, gy, 5, 0, "#fff"));
      if (lvl === 3 && win(t, 1.7, 2.3)) o.push(sp(t, gx - 12, gy, 5, 1, "#fff"));
      if (lvl === 3 && win(t, 0.6, 3.2)) o.push(sp(t, 14, 24, 4.4, 0), sp(t, 86, 30, 4, 2));
      if (lvl === 3 && win(t, 2.3, 3.2)) o.push(sp(t, gx, gy, 5.4, 2, "#fff"));
      return o.join("");
    },
  },
  /* 고민 */
  think: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const cx = b.x + 24, cy = b.y - b.h / 2 - 12;
      const u = clamp01(t / 0.35);
      const trail = `<circle cx="${f(b.x + 9)}" cy="${f(b.y - b.h / 2 - 1)}" r="1.7" fill="#fff" stroke="${ink}" stroke-width="1.3"/><circle cx="${f(b.x + 14)}" cy="${f(b.y - b.h / 2 - 5)}" r="2.6" fill="#fff" stroke="${ink}" stroke-width="1.3"/>`;
      let inner = "";
      if (lvl === 1) { const k = Math.floor(t * 3) % 4; inner = [0, 1, 2].map((i) => i < k ? `<circle cx="${-5 + i * 5}" cy="0.4" r="1.7" fill="${ink}"/>` : "").join(""); }
      else if (lvl === 2) inner = `<g transform="translate(0 0.5) scale(0.62)">${qMark(0, 0, 1, Math.sin(t * 4) * 8)}</g>`;
      else { const n = 1 + (Math.floor(t / 0.45) % 6); inner = `<g transform="translate(-5.2 -5.2)">${mini(0, 0, 10.4, n, Math.sin(t * 6) * 8)}</g>`; }
      o.push(trail, cloud(cx, cy, 0.5 + 0.5 * popE(u), inner));
      return o.join("");
    },
  },
  /* 머쓱 */
  sweat: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      { const [dx, dy] = eyeW(b, 1); const w = Math.sin(t * 6) * 0.6; o.push(dropP(dx + 8, dy - 6 + w + (lvl === 3 && t > 1.2 ? Math.min(14, (t - 1.2) * 14) : 0), 1.15, ACC.blue)); }
      if (lvl >= 2 && win(t, 0.3, lvl === 2 ? 1.7 : 1.5)) o.push(`<path d="M${f(b.x + 24)} ${f(b.y - 30)}q4 4 0 9M${f(b.x + 29)} ${f(b.y - 27)}q3 3 0 7" stroke="${ink}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.8"/>`);
      if (lvl === 3) {
        const a = clamp01((t - 1.5) / 0.4);
        const [x0, y0] = loc(b, 0, -b.h / 2 + 3);
        o.push(`<g opacity="${f(a)}"><path d="M${f(x0 - 15)} ${f(y0 + 2)}v8M${f(x0 - 7.6)} ${f(y0)}v11M${f(x0)} ${f(y0)}v9M${f(x0 + 7.6)} ${f(y0)}v11M${f(x0 + 15)} ${f(y0 + 2)}v8" stroke="${ACC.gloom}" stroke-width="2" stroke-linecap="round" fill="none"/></g>`);
        const u = ((t - 1.2) / 1.2) % 1; if (t > 1.2) o.push(dropP(b.x - 20, b.y - 12 + u * 30, 0.8, ACC.blue));
      }
      return o.join("");
    },
  },
  /* 부탁 */
  please: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const [hx, hy] = hand(S, "hR");
      if (lvl >= 2 && win(t, 0.45, 1.25)) o.push(lines(hx - 6, hy - 4, 5, 9, 0.2, ink, [-160, -130, -100]), lines(hx + 6, hy - 4, 5, 9, 0.2, ink, [-80, -50, -20]));
      if (lvl >= 2 && win(t, lvl === 2 ? 1.35 : 2.0, lvl === 2 ? 2.4 : 3.0)) o.push(sp(t, b.x - 24, b.y - 16, 4.4, 0, ACC.pink), sp(t, b.x + 26, b.y - 12, 3.8, 2, ACC.pink));
      if (lvl === 1 && win(t, 0.9, 1.6)) o.push(sp(t, b.x + 22, b.y - 20, 3.4, 0, ACC.pink));
      if (lvl === 3 && win(t, 1.1, 1.9)) o.push(`<path d="M${f(b.x - 30)} 82q-3 3 0 6M${f(b.x - 25)} 80q-3 4 0 8" stroke="${ink}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.7"/>`);
      return o.join("");
    },
  },
  /* 졸림 */
  sleepy: {
    behind: (S, t, lvl) => {
      if (lvl < 3 || t < 1.6) return "";
      const a = clamp01((t - 1.6) / 0.4);
      return `<g opacity="${f(a)}"><rect x="70" y="58" width="22" height="30" rx="8" fill="#fff" stroke="${ink}" stroke-width="2"/><path d="M75 66h12M75 72h12" stroke="${ACC.blue}" stroke-width="1.6" stroke-linecap="round"/></g>`;
    },
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const sway = Math.sin(t * 2.4) * 2;
      const [cx, cy] = [0, -b.h / 2 + 2];
      o.push(bodyG(b, `<g transform="translate(${f(cx)} ${f(cy)})"><path d="M-12 1Q-6 -16 ${f(15 + sway)} ${f(-17 + sway)}Q${f(9 + sway)} ${f(-6)} 12 1Z" fill="${ACC.blue}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/><path d="M-11 1.6Q0 -1.6 12 1.6" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="${f(15 + sway)}" cy="${f(-17 + sway)}" r="3.2" fill="#fff" stroke="${ink}" stroke-width="1.4"/></g>`));
      if (lvl === 3 && t > 1.6) {
        const a = clamp01((t - 1.6) / 0.4);
        o.push(`<g opacity="${f(a)}"><path d="M20 62Q32 57 47 64L48 91L18 91Z" fill="${ACC.blue}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><path d="M25 70h3M35 76h3M27 82h3" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.9"/></g>`);
      }
      // the moon and Z's that rise from the face
      const [mx, my] = mouthW(b);
      const zs = lvl === 1 ? 2 : lvl === 2 ? 3 : 4;
      for (let i = 0; i < zs; i++) { const u = ((t * 0.55 + i / zs) % 1); if (t < 0.3) continue; o.push(zee(mx + 12 + u * 16, my - 8 - u * 34, 0.5 + u * 0.7, Math.sin(Math.PI * u))); }
      if (lvl >= 2 && t > 1.0) o.push(`<g transform="translate(84 16) rotate(-20)" opacity="${f(clamp01((t - 1.0) / 0.5))}"><path d="M0 -9A9 9 0 1 0 0 9Q-7 0 0 -9Z" fill="${ACC.yellow}" stroke="${ink}" stroke-width="1.7" stroke-linejoin="round"/></g>`);
      if (lvl === 3 && t > 2.0) o.push(sp(t, 66, 12, 3.4, 0), sp(t, 20, 22, 3, 2, "#fff"), sp(t, 38, 8, 2.8, 1));
      return o.join("");
    },
  },
  /* 신남 */
  yay: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      o.push(hatShape(b, Math.sin(t * 13) * 0.6));
      // party blower: it unrolls on each puff and curls back
      const [mx, my] = mouthW(b);
      const L = Math.max(0, Math.sin(t * (lvl === 1 ? 8 : 12))) * (lvl === 1 && t > 1.2 ? 0 : 1);
      const d = `M${f(mx + 2)} ${f(my)}q${f(9 * L + 1)} ${f(1)} ${f(14 * L + 2)} ${f(-2 * L)}q${f(3 * L)} ${f(-4 * L)} ${f(-1 * L)} ${f(-6 * L)}`;
      o.push(`<path d="${d}" stroke="${ink}" stroke-width="5.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${ACC.pink}" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
      if (lvl >= 2) { o.push(conf(t, 0.2, 8, 50, 20, 1.1, 1.1), conf(t, 1.2, 8, 50, 24, 1.1, 1.1)); if (lvl === 3) o.push(conf(t, 1.25, 14, 50, 22, 1.2, 1.2), conf(t, 2.2, 12, 50, 26, 1.2, 1.2), streamers(t, 1.25, 30, 30, -1), streamers(t, 1.25, 70, 30, 1)); }
      if (win(t, 0.2, lvl === 1 ? 1.6 : 3.5)) o.push(sp(t, 14, 30, 4.4, 0), sp(t, 86, 32, 4, 2));
      return o.join("");
    },
  },
  /* 의욕 */
  fired_up: {
    behind: (S, t, lvl) => {
      if (lvl < 3 || t < 0.4) return "";
      const o: string[] = [];
      for (let i = 0; i < 6; i++) { const x = 12 + i * 15 + (i % 2) * 2, len = 8 + ((i * 7) % 6), ph = (t * 2.4 + i * 0.3) % 1; o.push(`<path d="M${x} ${f(90 - ph * 8)}v${-len}" stroke="${ACC.orange}" stroke-width="2.4" stroke-linecap="round" opacity="${f(0.8 - ph * 0.5)}"/>`); }
      return o.join("");
    },
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      [-1, 1].forEach((s, i) => {
        const [nx, ny] = loc(b, s * (b.w / 2 - 3), 8);
        const rate = lvl === 1 ? 1.6 : 2.2;
        for (let k = 0; k < 2; k++) { const u = (t * rate + i * 0.45 + k * 0.5) % 1; if (t < 0.2) continue; o.push(puffP(nx + s * (2 + u * 12), ny - u * 8, 4.4, u)); }
      });
      if (lvl >= 2) {
        const [hx, hy] = hand(S, "hR");
        if (hy < b.y - 12) o.push(lines(hx, hy - 6, 5, 10, 0.2, ACC.yellow, [-140, -90, -40]));
      }
      if (lvl === 3) {
        // headband: a red band with a knot whose tails flap
        const fl = Math.sin(t * 16) * 2;
        o.push(bodyG(b, `<path d="M${f(-b.w / 2 - 0.4)} ${f(-b.h / 2 + 8)}Q0 ${f(-b.h / 2 + 4)} ${f(b.w / 2 + 0.4)} ${f(-b.h / 2 + 8)}L${f(b.w / 2 + 0.4)} ${f(-b.h / 2 + 13)}Q0 ${f(-b.h / 2 + 9)} ${f(-b.w / 2 - 0.4)} ${f(-b.h / 2 + 13)}Z" fill="${ACC.red}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="0" cy="${f(-b.h / 2 + 9.5)}" r="2.6" fill="#fff" stroke="${ink}" stroke-width="1.2"/><path d="M${f(b.w / 2)} ${f(-b.h / 2 + 10)}l${f(8 + fl)} ${f(-3 + fl)}M${f(b.w / 2)} ${f(-b.h / 2 + 11)}l${f(9 - fl)} ${f(3 + fl)}" stroke="${ACC.red}" stroke-width="2.6" stroke-linecap="round"/>`));
        [[0.5, 24], [1.1, 74], [1.7, 40]].forEach(([t0, x]) => { const u = hit(t, t0, 0.35); if (u >= 0) o.push(sp(t, x, 60 - u * 16, 4, t0 * 3, ACC.orange)); });
      }
      return o.join("");
    },
  },
  /* 화남 */
  angry: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const [vx, vy] = loc(b, b.w * 0.3, -b.h / 2 + 1);
      const k = 1 + 0.18 * Math.sin(t * 14) * (lvl >= 2 ? 1 : 0.6);
      o.push(veinMark(vx, vy, 0.7 * k * popE(t / 0.25)));
      const stomps = lvl === 2 ? [0.32, 0.72, 1.12] : lvl === 3 ? [1.0, 1.35, 1.7] : [];
      stomps.forEach((t0) => { const u = hit(t, t0, 0.3); if (u >= 0) o.push(dust(lvl === 2 && t0 !== 0.72 ? 38 : 62, 0.55, u)); });
      if (lvl >= 2) {
        [-1, 1].forEach((s, i) => { const u = (t * 1.6 + i * 0.5) % 1; if (t > 0.3) o.push(puffP(b.x + s * (b.w / 2 - 8) + s * u * 8, b.y - b.h / 2 - 2 - u * 18, 3.6 + u * 1.6, u)); });
      }
      if (lvl === 3 && win(t, 0.6, 2.9)) o.push(`<path d="M${f(b.x - 30)} ${f(b.y - 14)}q-4 6 0 12M${f(b.x - 36)} ${f(b.y - 12)}q-4 5 0 10" stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.7"/>`);
      return o.join("");
    },
  },
  /* 분노 */
  rage: {
    behind: (S, t, lvl) => {
      if (lvl < 3 || t < 0.3) return "";
      const o: string[] = [], a = clamp01((t - 0.3) / 0.4);
      [[16, 74, 1.7, 0], [30, 80, 1.5, 1], [70, 80, 1.5, 2], [84, 74, 1.7, 3], [50, 22, 1.2, 4], [24, 40, 1.2, 5], [76, 40, 1.2, 6]].forEach(([x, y, s, ph]) => o.push(`<g opacity="${f(a)}">${flame(x, y, s, ph, t)}</g>`));
      return o.join("");
    },
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      [-1, 1].forEach((s, i) => { for (let k = 0; k < 2; k++) { const u = (t * 2.2 + i * 0.5 + k * 0.5) % 1; o.push(puffP(b.x + s * (b.w / 2 - 12) + s * u * 5, b.y - b.h / 2 - 3 - u * 24, 4 + u * 2, u)); } });
      const [vx, vy] = loc(b, b.w * 0.3, -b.h / 2 + 1), k = 1 + 0.25 * Math.sin(t * 20);
      o.push(veinMark(vx, vy, 0.85 * k));
      const [mx, my] = mouthW(b);
      if (lvl >= 2 && Math.sin(t * 22) > -0.2) o.push(`<path d="M${f(mx - 18)} ${f(my - 6)}l-8 -4M${f(mx - 20)} ${f(my + 1)}h-9M${f(mx - 18)} ${f(my + 8)}l-8 4M${f(mx + 18)} ${f(my - 6)}l8 -4M${f(mx + 20)} ${f(my + 1)}h9M${f(mx + 18)} ${f(my + 8)}l8 4" stroke="${ACC.red}" stroke-width="2.2" stroke-linecap="round"/>`);
      const stomps = lvl === 2 ? [0.42, 0.92, 1.42] : lvl === 3 ? [0.75, 1.25] : [];
      stomps.forEach((t0) => { const u = hit(t, t0, 0.35); if (u >= 0) o.push(dust(50, 0.9, u), `<path d="M${f(50 - 8)} 92l-6 4l3 3M${f(50 + 8)} 92l6 4l-3 3" stroke="${ink}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${f(1 - u)}"/>`); });
      return o.join("");
    },
  },
  /* 비웃음 */
  smirk: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const my = b.h * 0.18 + 0.4;
      o.push(bodyG(b, `<path d="M${f(-5)} ${f(my + 1.2)}Q${f(2)} ${f(my + 2.6)} ${f(8.6)} ${f(my - 3.6)}" stroke="${ink}" stroke-width="2.9" fill="none" stroke-linecap="round"/><path d="M${f(10.4)} ${f(my - 6.6)}q2.2 1.4 2.8 3.6" stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`));
      if (lvl >= 2) {
        const [hx, hy] = hand(S, "hR");
        if (lvl === 2 && win(t, 0.3, 1.3)) o.push(`<path d="M${f(hx + 9)} ${f(hy - 6)}q4 4 0 9M${f(hx + 14)} ${f(hy - 3)}q3 3 0 7" stroke="${ink}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.75"/>`);
        if (lvl === 3) [1.45, 1.95].forEach((t0, i) => { const u = hit(t, t0, 0.5); if (u >= 0) o.push(puffP(hx + 8 + u * 20, hy + 2 - u * 10 + i * 2, 4.6, u), puffP(hx + 4 + u * 14, hy + 8 - u * 6, 3.4, u)); });
      }
      if (lvl === 3 && win(t, 0.7, 2.7)) { const [tx, ty] = mouthW(b); o.push(`<path d="M${f(tx + 14)} ${f(ty - 2)}l4 -2M${f(tx + 15)} ${f(ty + 3)}l5 0" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>`); }
      if (lvl === 3 && win(t, 2.7, 3.4)) o.push(sp(t, b.x + b.w / 2 + 6, b.y - b.h / 2 + 6, 4.4, 0, "#fff"));
      return o.join("");
    },
  },
  /* 자신감 */
  confident: {
    behind: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const n = lvl === 1 ? 5 : 9, r1 = 27, r2 = lvl === 3 ? 44 : 38, rot = Math.sin(t * 1.6) * (lvl === 1 ? 0 : 5);
      const cx = b.x, cy = b.y - 4;
      for (let i = 0; i < n; i++) {
        const base = -180 + ((i + 0.5) * 180) / n + rot, w = 11, len = i % 2 ? r2 - 5 : r2;
        const a = rad(base - w / 2), a2 = rad(base + w / 2);
        o.push(`<path d="M${f(cx + Math.cos(a) * r1)} ${f(cy + Math.sin(a) * r1)}L${f(cx + Math.cos(base * Math.PI / 180) * len)} ${f(cy + Math.sin(base * Math.PI / 180) * len)}L${f(cx + Math.cos(a2) * r1)} ${f(cy + Math.sin(a2) * r1)}Z" fill="${ACC.yellow}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>`);
      }
      return o.join("");
    },
    front: (S, t, lvl) => {
      const o: string[] = [];
      if (win(t, 0.3, lvl === 1 ? 1.5 : 3.4)) o.push(sp(t, 14, 28, 4.6, 0, "#fff"), sp(t, 86, 30, 4.2, 2, "#fff"));
      if (lvl === 3 && win(t, 1.3, 2.6)) o.push(sp(t, 24, 10, 4.4, 1), sp(t, 78, 12, 4.8, 3), sp(t, 50, 4, 3.4, 0, ACC.pink));
      return o.join("");
    },
  },
  /* 깜짝 놀람 */
  gasp: {
    front: (S, t, lvl) => {
      const b = S.body, o: string[] = [];
      const jolts = lvl === 1 ? [0.1] : lvl === 2 ? [0.1, 0.9] : [0.1, 2.2];
      jolts.forEach((t0) => {
        const u = hit(t, t0, 0.5);
        if (u >= 0) o.push(lines(b.x, b.y - b.h / 2 + 4, 14, 22, u, ink, [-160, -130, -100, -70, -40, -10]), `<g opacity="${f(1 - u * 0.5)}">${bangMark(b.x - 22, b.y - b.h / 2 - 6, 0.7 + 0.4 * popE(u * 1.4))}${bangMark(b.x + 20, b.y - b.h / 2 - 10, 0.9 + 0.4 * popE(u * 1.4))}</g>`);
      });
      if (lvl === 1 && win(t, 0.1, 1.2)) o.push(bangMark(b.x + 22, b.y - b.h / 2 - 8, 0.8));
      if (lvl >= 2 && win(t, 0.5, 1.5)) o.push(bangMark(b.x + 24, b.y - b.h / 2 - 6, 0.7));
      if (lvl === 3 && win(t, 0.6, 1.8)) o.push(dropP(b.x + b.w / 2 + 2, b.y - 14, 0.9, ACC.blue));
      return o.join("");
    },
  },
};
export const SERIES3_FX = FX3;
export type { Pose };
