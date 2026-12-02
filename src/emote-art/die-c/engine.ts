/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * "다이" in the original C style (DIE-DESIGN-2): a hand-drawn die character, all original vector art drawn in code.
 * Poses are keyframes (see timelines.ts), faces are swapped parts (eyes/brows/mouth), every outline is redrawn per
 * frame with a small wobble ("line boil"), and fast moves get squash & stretch and a smear. Frames are stepped
 * (12 fps) by the player (DieCArt.tsx), so the picture reads as hand-drawn frames instead of a smooth tween.
 *
 * Style guard (OWNER): no gloss, no eye highlights, no gradients; irregular lines, an offset yellow fill and small hands
 * and feet are the identity of the character. Poses/props are numbers in a 100×100 box, the ground line is y = 90.
 */
export type Pose = any;
export type Pt = [number, number];

const f = (n: number) => Math.round(n * 100) / 100;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rad = (d: number) => (d * Math.PI) / 180;
const isObj = (v: any) => v && typeof v === "object" && !Array.isArray(v);
export const clone = <T,>(v: T): T => (Array.isArray(v) ? (v.slice() as any) : isObj(v) ? (Object.fromEntries(Object.entries(v as any).map(([k, x]) => [k, clone(x)])) as any) : v);
export function merge(base: any, over?: any): any {
  const o = clone(base);
  if (!over) return o;
  for (const k of Object.keys(over)) o[k] = isObj(over[k]) && isObj(o[k]) ? merge(o[k], over[k]) : clone(over[k]);
  return o;
}
export function lerpPose(a: any, b: any, u: number): any {
  if (typeof a === "number") return a + (b - a) * u;
  if (Array.isArray(a)) return a.map((v, i) => lerpPose(v, b[i], u));
  if (isObj(a)) { const o: any = {}; for (const k of Object.keys(a)) o[k] = lerpPose(a[k], b[k], u); return o; }
  return u < 1 ? a : b; // discrete values (eye shape, hand shape, mouth kind) switch at the next key
}
export const EASE: Record<string, (u: number) => number> = {
  l: (u) => u,
  i: (u) => u * u,
  o: (u) => 1 - (1 - u) * (1 - u),
  io: (u) => u * u * (3 - 2 * u),
  b: (u) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); },
  h: (u) => (u < 1 ? 0 : 1),
};
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mixc = (a: string, b: string, t: number) => { if (!t) return a; const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * clamp(t, 0, 1)).toString(16).padStart(2, "0")).join(""); };

/* ------------------------------------------------------------ curves */
function smooth(pts: Pt[], closed?: boolean) {
  const n = pts.length;
  if (n < 2) return "";
  const g = (i: number) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? d + "Z" : d;
}
const lineD = (pts: Pt[], closed?: boolean) => "M" + pts.map((p) => f(p[0]) + " " + f(p[1])).join("L") + (closed ? "Z" : "");
const circlePts = (cx: number, cy: number, rx: number, ry: number | undefined, n: number): Pt[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i * 2 * Math.PI) / n) * rx, cy + Math.sin((i * 2 * Math.PI) / n) * (ry ?? rx)] as Pt);
const quadPts = (p0: Pt, c: Pt, p1: Pt, n: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]] as Pt; });
function jit(pts: Pt[], amp: number, seed: number): Pt[] {
  return pts.map((p, i) => [p[0] + amp * (Math.sin(i * 1.31 + seed * 3.1) + 0.55 * Math.sin(i * 2.77 + seed * 1.3)), p[1] + amp * (Math.cos(i * 1.17 + seed * 2.3) + 0.55 * Math.sin(i * 2.41 + seed * 5.1))] as Pt);
}
const unit = (a: Pt, b: Pt): Pt => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };

/* ------------------------------------------------------------ the character */
export const REST: Pose = {
  gs: 1,
  body: { x: 50, y: 50, w: 44, h: 42, r: 0, tl: [0, 0], tr: [0, 0], br: [0, 0], bl: [0, 0], bu: [0, 0, 0, 0], sh: 0 },
  hL: { x: -31, y: 20, t: "mitt", f: 0 },
  hR: { x: 31, y: 20, t: "mitt", f: 0 },
  fL: { x: 39, y: 88, a: -4 },
  fR: { x: 61, y: 88, a: 4 },
  face: { e: "pip", es: 1, pr: 1, lx: 0, ly: 0, lid: 0, ba: 0, by: 0, bz: 0, mt: "curve", mc: 0.55, mo: 0, mw: 1, tg: 0, ck: 1, ckL: 1, ckR: 1, bl: 0, tear: 0, red: 0, pale: 0, sweat: 0 },
  ghost: { a: 0, x: 50, y: 30, s: 1, r: 0 },
  pip: { a: 0, x: 76, y: 86, r: 0 },
  crown: { a: 0, y: 0, r: 0, s: 1 },
  cracks: 0,
};
const V = { sw: 1, sh: 1, round: 0.24, morph: 0.35, lw: 3.1, flw: 2.8, amp: 0.85, limbW: 2.9, limbK: 1, handR: 6, footR: 5.2, eyeR: 4.6, ex: 0.29, ey: -0.17, cy: 0.2, my: 0.18, mw: 1, browW: 1, cheekR: 3.9 };
/** The one palette (original C): yellow face, paper edge, navy ink. */
export const PAL = { fill: "#ffd870", paper: "#fff6dc", ink: "#23304f", cheek: "#ef5b47", blush: "#ff9d8c", mouth: "#9a2a40", tongue: "#ff7b9c" };
export const ACC = { yellow: "#ffc93c", pink: "#ff8fa8", red: "#e5392e", blue: "#6ec1ff", gloom: "#5a6a9a", gold: "#ffcf3b", goldDeep: "#c98a0b", orange: "#ff9a3c" };

/* ------------------------------------------------------------ renderer */
export type Ctx = { boil: number; uid: number; t: number };
let R: Ctx = { boil: 0, uid: 0, t: 0 };

export function Pth(pts: Pt[], o: { amp?: number; small?: number; seed?: number; sharp?: boolean; closed?: boolean; fill?: string; stroke?: string; lw?: number; op?: number } = {}) {
  const amp = V.amp * (o.amp == null ? 1 : o.amp) * (o.small ? Math.min(1, o.small / 9) : 1);
  const p = amp ? jit(pts, amp, (o.seed || 1) + R.boil * 7.13) : pts;
  const d = o.sharp ? lineD(p, o.closed) : smooth(p, o.closed);
  return `<path d="${d}" fill="${o.fill || "none"}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${f(o.lw ?? 2)}" stroke-linecap="round" stroke-linejoin="round"` : ""}${o.op != null ? ` opacity="${o.op}"` : ""}/>`;
}
export const Cir = (x: number, y: number, r: number, o: any = {}) => Pth(circlePts(x, y, r * (o.rx || 1), r * (o.ry || 1), 12), { ...o, closed: true, small: r });

function bodyPts(b: Pose): Pt[] {
  const hw = b.w / 2, hh = b.h / 2, k = V.morph;
  const Cn: Pt[] = [[-hw + b.tl[0] * k, -hh + b.tl[1] * k], [hw + b.tr[0] * k, -hh + b.tr[1] * k], [hw + b.br[0] * k, hh + b.br[1] * k], [-hw + b.bl[0] * k, hh + b.bl[1] * k]];
  const r = Math.min(b.w, b.h) * V.round;
  const A: Pt[] = [], B: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const c = Cn[i], p = Cn[(i + 3) % 4], n = Cn[(i + 1) % 4];
    const dp = unit(c, p), dn = unit(c, n);
    A.push([c[0] + dp[0] * r, c[1] + dp[1] * r]); B.push([c[0] + dn[0] * r, c[1] + dn[1] * r]);
  }
  const pts: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    quadPts(A[i], Cn[i], B[i], 4).forEach((q) => pts.push(q));
    const a = B[i], e = A[(i + 1) % 4];
    const d = unit(a, e), m = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2], bu = (b.bu[i] || 0) * k * 1.6;
    pts.push([m[0] + d[1] * bu, m[1] - d[0] * bu]);
  }
  return pts;
}

function drawFace(b: Pose, S: Pose) {
  const F = S.face, w = b.w, h = b.h, ink = PAL.ink, lw = V.flw;
  const exs = w * V.ex, ey = h * V.ey, cy = h * V.cy, my = h * V.my;
  const cx = exs + 0.6;
  const o: string[] = [];
  const er = V.eyeR;
  const eyeAt = (s: number): Pt => [s * exs + F.lx * 1.7, ey + F.ly * 1.7];
  for (const s of [-1, 1]) {
    const [x, y] = eyeAt(s);
    const r = er * F.es;
    switch (F.e) {
      case "pip": {
        const topCut = y - r + 2 * r * F.lid;
        const pts = circlePts(x, y, r, r, 14).map((p) => [p[0], F.lid ? Math.max(p[1], topCut) : p[1]] as Pt);
        o.push(Pth(pts, { closed: true, fill: ink, seed: s + 2, small: r, amp: 0.6 }));
        if (F.lid) o.push(Pth([[x - r - 1.2, topCut], [x + r + 1.2, topCut]], { stroke: ink, lw: lw * 0.8, seed: s + 5, amp: 0.4 }));
        break;
      }
      case "arc": o.push(Pth(quadPts([x - 5.6, ey + 2.6], [x, ey - 7.6], [x + 5.6, ey + 2.6], 7), { stroke: ink, lw: lw * 1.2, seed: s + 3 })); break;
      case "arcD": o.push(Pth(quadPts([x - 5.4, ey - 1.2], [x, ey + 6.6], [x + 5.4, ey - 1.2], 7), { stroke: ink, lw: lw * 1.15, seed: s + 3 })); break;
      case "wide": o.push(Cir(x, y, er * 1.8, { fill: "#fff", stroke: ink, lw: lw * 0.95, seed: s + 2 }), `<circle cx="${f(x - s * 0.5)}" cy="${f(y - 0.4)}" r="${f(er * 0.5 * F.es * F.pr)}" fill="${ink}"/>`); break;
      case "puppy": {
        const R2 = er * 1.5 * F.es;
        // a plain wide dark eye (no highlight dots: the hand-drawn look must not turn glossy)
        o.push(Cir(x, y + 1.4, R2, { fill: ink, seed: s + 2 }));
        if (F.tear > 0.05) o.push(Pth([[x - R2 * 0.85, y + R2 * 0.65], [x, y + R2 * 1.05], [x + R2 * 0.85, y + R2 * 0.65]], { stroke: ACC.blue, lw: 1.7, seed: s + 4, amp: 0.2 }));
        break;
      }
      case "x": o.push(Pth([[x - 4.2, y - 4.2], [x + 4.2, y + 4.2]], { stroke: ink, lw: lw * 1.05, seed: s + 1, amp: 0.4 }), Pth([[x + 4.2, y - 4.2], [x - 4.2, y + 4.2]], { stroke: ink, lw: lw * 1.05, seed: s + 4, amp: 0.4 })); break;
      case "dash": o.push(Pth([[x - 5, y], [x + 5, y + 0.6]], { stroke: ink, lw: lw * 1.1, seed: s + 3, amp: 0.4 })); break;
      case "swirl": {
        const pts: Pt[] = []; for (let i = 0; i <= 14; i++) { const a = i * 0.62 * (s > 0 ? 1 : -1) + R.t * 0; const rr = 0.8 + i * 0.36; pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
        o.push(Pth(pts, { stroke: ink, lw: lw * 0.8, seed: s + 3, amp: 0.2 })); break;
      }
    }
  }
  // brows
  const showB = Math.abs(F.ba) > 0.1 || Math.abs(F.by) > 1 || F.e === "wide" || F.e === "puppy";
  if (showB) {
    for (const s of [-1, 1]) {
      const y0 = ey - 8 + F.by, a = F.ba;
      const out: Pt = [s * (exs + 7.2), y0 - a * 4.2], inn: Pt = [s * (exs - 5.8), y0 + a * 4.4];
      const mid: Pt = [(out[0] + inn[0]) / 2, (out[1] + inn[1]) / 2 - F.bz * 3.2];
      o.push(Pth([out, mid, inn], { stroke: ink, lw: lw * 1.05, seed: s + 7, amp: 0.45 }));
    }
  }
  // mouth
  const mwid = 8.6 * F.mw * V.mw;
  switch (F.mt) {
    case "grit": {
      const hgt = 7.6 + F.mo * 4;
      o.push(Pth([[-mwid, my - 3.6], [mwid, my - 3.6], [mwid, my - 3.6 + hgt], [-mwid, my - 3.6 + hgt]], { closed: true, sharp: true, fill: "#fff", stroke: ink, lw, seed: 2, amp: 0.5 }), `<path d="M${f(-mwid / 2)} ${f(my - 3.6)}V${f(my - 3.6 + hgt)}M0 ${f(my - 3.6)}V${f(my - 3.6 + hgt)}M${f(mwid / 2)} ${f(my - 3.6)}V${f(my - 3.6 + hgt)}M${f(-mwid)} ${f(my - 3.6 + hgt / 2)}H${f(mwid)}" stroke="${ink}" stroke-width="${f(lw * 0.5)}" fill="none"/>`);
      break;
    }
    case "o": {
      const rx = (2.6 + F.mo * 1.9) * F.mw * V.mw, ry = (3.4 + F.mo * 3.2) * F.mw * V.mw;
      o.push(Pth(circlePts(0, my + 2, rx, ry, 12), { closed: true, fill: PAL.mouth, stroke: ink, lw, seed: 3, amp: 0.4 }));
      break;
    }
    case "wavy": {
      const p: Pt[] = [[-mwid * 0.6, my + 3.4]]; for (let i = 1; i <= 4; i++) p.push([-mwid * 0.6 + (mwid * 1.2 * i) / 4, my + (i % 2 ? 0.9 : 3.4)]);
      o.push(Pth(p, { stroke: ink, lw: lw * 0.95, seed: 2, amp: 0.3 }));
      break;
    }
    case "tongue": {
      // a wide grin with the tongue hanging out to the side (메롱); F.tg = how far it is out, F.mc = smile depth
      const tx = 3 + F.tg * 0.4, len = 4 + F.tg * 9;
      o.push(Pth(quadPts([-mwid, my - 1.2], [0, my + F.mc * 6.6], [mwid, my - 1.2], 6), { stroke: ink, lw: lw * 1.08, seed: 2, amp: 0.4 }));
      o.push(Pth([[tx - 4.4, my + 1.4], [tx - 4.4, my + len], [tx - 2, my + len + 3.4], [tx + 2.2, my + len + 3.4], [tx + 4.4, my + len], [tx + 4.4, my + 1.4]], { closed: true, fill: PAL.tongue, stroke: ink, lw: lw * 0.85, seed: 6, amp: 0.4 }));
      o.push(`<path d="M${f(tx)} ${f(my + 2.4)}V${f(my + len - 0.6)}" stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="0.55"/>`);
      break;
    }
    default: {
      if (F.mo > 0.14) {
        const top: Pt[] = [[-mwid, my - 3 - F.mc * 0.6], [mwid, my - 3 - F.mc * 0.6]];
        const bot = quadPts([mwid, top[1][1]], [0, my - 3 + F.mo * 17 + F.mc * 2], [-mwid, top[0][1]], 7);
        o.push(Pth([top[0], ...bot.slice(1)], { closed: true, fill: PAL.mouth, stroke: ink, lw, seed: 2, amp: 0.45 }));
        if (F.mo > 0.55) o.push(`<path d="M${f(-mwid * 0.45)} ${f(my + 4.8 + F.mo * 2)}Q0 ${f(my + 2.2 + F.mo)} ${f(mwid * 0.45)} ${f(my + 4.8 + F.mo * 2)}Q0 ${f(my + 8.8 + F.mo * 2)} ${f(-mwid * 0.45)} ${f(my + 4.8 + F.mo * 2)}Z" fill="${PAL.tongue}"/>`);
      } else {
        o.push(Pth(quadPts([-mwid, my - F.mc * 1.4], [0, my + F.mc * 7.4], [mwid, my - F.mc * 1.4], 6), { stroke: ink, lw: lw * 1.08, seed: 2, amp: 0.4 }));
      }
    }
  }
  // sweat drops on the face (식은땀)
  if (F.sweat > 0.02) {
    const n = F.sweat;
    o.push(`<path d="M${f(exs + 9)} ${f(ey - 9)}q2 3 0 5.4q-2 -2.4 0 -5.4Z" fill="${ACC.blue}" stroke="${ink}" stroke-width="1.2" opacity="${f(Math.min(1, n * 2))}"/>`);
  }
  // cheek pips (the two lower pips of the die's "4" face), in the same column as the eyes
  const cheek = (x: number, y: number, r: number) => (r <= 0.2 ? "" : Cir(x, y, r, { fill: PAL.cheek, seed: 4 }));
  if (F.bl > 0.05) o.unshift(`<ellipse cx="${f(-cx)}" cy="${f(cy + 0.6)}" rx="${f(V.cheekR * (1.55 + F.bl * 0.3))}" ry="${f(V.cheekR * 1.15)}" fill="${PAL.blush}" opacity="${f(clamp(F.bl * 0.8, 0, 0.8))}"/><ellipse cx="${f(cx)}" cy="${f(cy + 0.6)}" rx="${f(V.cheekR * (1.55 + F.bl * 0.3))}" ry="${f(V.cheekR * 1.15)}" fill="${PAL.blush}" opacity="${f(clamp(F.bl * 0.8, 0, 0.8))}"/>`);
  if (F.ckL > 0.05) o.push(cheek(-cx, cy, V.cheekR * F.ck * F.ckL));
  if (F.ckR > 0.05) o.push(cheek(cx, cy, V.cheekR * F.ck * F.ckR));
  return o.join("");
}

function drawBody(b: Pose, S: Pose) {
  const pts = bodyPts(b);
  const fillCol = mixc(mixc(mixc(PAL.fill, "#ff6a55", S.face.red * 0.7), "#dfe5ee", S.face.pale * 0.75), "#9fd0ee", S.face.sweat * 0.5);
  const paperCol = mixc(mixc(PAL.paper, "#ffb3a6", S.face.red * 0.55), "#eef1f6", S.face.pale * 0.6);
  const ink = PAL.ink;
  const out: string[] = [];
  const clipId = "c" + R.uid;
  out.push(`<clipPath id="${clipId}">${Pth(pts, { closed: true, fill: "#000", seed: 1, amp: 0.6 })}</clipPath>`);
  out.push(Pth(pts, { closed: true, fill: paperCol, seed: 1, amp: 0.7 }));
  // the colour fill is drawn a little off the outline: the "misregistered print" look of the original C
  out.push(`<g transform="translate(2.6 2.2)">${Pth(pts, { closed: true, fill: fillCol, amp: 0.8, seed: 5 })}</g>`);
  const hatch = [0, 1, 2, 3, 4].map((i) => `M${f(b.w * 0.06 + i * 3.6)} ${f(b.h * 0.5 - 2)}L${f(b.w * 0.28 + i * 3.6 + 3)} ${f(b.h * 0.5 - 12 + i * 0.4)}`).join("");
  out.push(`<g clip-path="url(#${clipId})"><path d="${hatch}" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" opacity="0.5" fill="none"/></g>`);
  out.push(Pth(pts, { closed: true, stroke: ink, lw: V.lw, seed: 1 }), Pth(pts, { closed: true, stroke: ink, lw: V.lw * 0.45, seed: 3, op: 0.7, amp: 1.2 }));
  if (S.cracks > 0.02) {
    const c = S.cracks, top = -b.h / 2;
    const seg = (pts2: Pt[], k: number) => Pth(pts2.slice(0, Math.max(2, Math.ceil(pts2.length * clamp(c * k, 0, 1)))), { stroke: ink, lw: 1.9, seed: 11, amp: 0.25, sharp: true });
    out.push(seg([[-2, top + 0.5], [-5, top + 6], [-2, top + 10], [-6, top + 16]], 1.1), seg([[6, top + 0.5], [4, top + 5], [9, top + 9], [7, top + 14]], 1.3), seg([[-12, top + 2], [-10, top + 7], [-14, top + 10]], 1.6));
  }
  return out.join("");
}

function hand(x: number, y: number, type: string, key: number) {
  const r = V.handR, ink = PAL.ink, o: string[] = [];
  const blob = (cx: number, cy: number, rr: number, s: number) => Cir(cx, cy, rr, { fill: PAL.paper, stroke: ink, lw: V.lw * 0.62, seed: key + s });
  if (type === "open") {
    for (const a of [-0.8, 0, 0.8]) {
      const ang = -Math.PI / 2 + a * 0.62;
      o.push(Pth([[x + Math.cos(ang) * r * 0.6, y + Math.sin(ang) * r * 0.6], [x + Math.cos(ang) * r * 1.5, y + Math.sin(ang) * r * 1.5]], { stroke: ink, lw: V.lw * 0.55, seed: key + a * 3, amp: 0.3 }));
    }
    o.push(blob(x, y, r * 0.86, 1));
  } else if (type === "fist") {
    o.push(blob(x, y, r * 1.02, 1), `<path d="M${f(x - r * 0.5)} ${f(y - r * 0.15)}H${f(x + r * 0.5)}M${f(x - r * 0.5)} ${f(y + r * 0.28)}H${f(x + r * 0.5)}" stroke="${ink}" stroke-width="${f(V.lw * 0.42)}" stroke-linecap="round"/>`);
  } else if (type === "clasp") {
    o.push(blob(x, y, r * 1.05, 1), `<path d="M${f(x - r * 0.45)} ${f(y - r * 0.5)}Q${f(x)} ${f(y - r * 0.05)} ${f(x + r * 0.45)} ${f(y - r * 0.5)}M${f(x - r * 0.6)} ${f(y + r * 0.1)}Q${f(x)} ${f(y + r * 0.55)} ${f(x + r * 0.6)} ${f(y + r * 0.1)}" stroke="${ink}" stroke-width="${f(V.lw * 0.4)}" fill="none" stroke-linecap="round"/>`);
  } else o.push(blob(x, y, r, 1));
  return o.join("");
}
function foot(x: number, y: number, a: number, side: number, key: number) {
  const r = V.footR, ink = PAL.ink;
  const rx = r * 1.35, ry = r * 0.82;
  return `<g transform="rotate(${f(a)} ${f(x)} ${f(y)})">${Pth(circlePts(x + side * 1.6, y - 0.4, rx, ry, 12), { closed: true, fill: PAL.paper, stroke: ink, lw: V.lw * 0.7, seed: key })}</g>`;
}
function limbPts(p0: Pt, p1: Pt, bend: number, side: number, n: number): Pt[] {
  const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1;
  let nx = -dy / l, ny = dx / l;
  if (nx * side < 0) { nx = -nx; ny = -ny; }
  return quadPts(p0, [mx + nx * bend * 1.8, my + ny * bend * 1.8], p1, n);
}
const limb = (pts: Pt[], key: number) => Pth(pts, { stroke: PAL.ink, lw: V.limbW, seed: key, amp: 0.55 });

/* ------------------------------------------------------------ small drawing kit for effects (fx.ts) */
export const star4 = (x: number, y: number, s: number, fill: string) => `<path d="M${f(x)} ${f(y - s)}Q${f(x)} ${f(y)} ${f(x + s)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + s)}Q${f(x)} ${f(y)} ${f(x - s)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - s)}Z" fill="${fill}" stroke="${PAL.ink}" stroke-width="1.3" stroke-linejoin="round"/>`;
export const dropP = (x: number, y: number, s: number, fill: string) => `<path d="M${f(x)} ${f(y - 5 * s)}C${f(x + 4 * s)} ${f(y - s)} ${f(x + 3.6 * s)} ${f(y + 4 * s)} ${f(x)} ${f(y + 4 * s)}C${f(x - 3.6 * s)} ${f(y + 4 * s)} ${f(x - 4 * s)} ${f(y - s)} ${f(x)} ${f(y - 5 * s)}Z" fill="${fill}" stroke="${PAL.ink}" stroke-width="1.3" stroke-linejoin="round"/>`;
export const puffP = (x: number, y: number, r: number, u: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * (0.6 + u * 0.8))}" fill="#fff" stroke="${PAL.ink}" stroke-width="1.5" opacity="${f(1 - u * u)}"/>`;
export const ink = PAL.ink;
export const fmt = f;
export const rad_ = rad;
export const ctx = () => R;

export function drawGhost(G: Pose, t: number) {
  if (G.a < 0.03) return "";
  const s = G.s, w = 11 * s, h = 13 * s;
  const wob = (i: number) => Math.sin(t * 7 + i * 1.7) * 1.2 * s;
  const body = `M${f(-w)} ${f(h * 0.2)}C${f(-w)} ${f(-h * 1.05)} ${f(w)} ${f(-h * 1.05)} ${f(w)} ${f(h * 0.2)}L${f(w * 0.96)} ${f(h * 1.05 + wob(0))}L${f(w * 0.5)} ${f(h * 0.7 + wob(1))}L${f(w * 0.02)} ${f(h * 1.15 + wob(2))}L${f(-w * 0.5)} ${f(h * 0.7 + wob(3))}L${f(-w * 0.96)} ${f(h * 1.05 + wob(4))}Z`;
  return `<g transform="translate(${f(G.x)} ${f(G.y)}) rotate(${f(G.r + Math.sin(t * 4) * 5)})" opacity="${f(G.a)}"><path d="${body}" fill="#f4f7ff" stroke="#6d78a8" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${f(-w * 0.34)}" cy="${f(-h * 0.15)}" r="${f(1.7 * s)}" fill="${ink}"/><circle cx="${f(w * 0.34)}" cy="${f(-h * 0.15)}" r="${f(1.7 * s)}" fill="${ink}"/><ellipse cx="0" cy="${f(h * 0.3)}" rx="${f(1.5 * s)}" ry="${f(2.2 * s)}" fill="${ink}"/></g>`;
}

/** The king's crown on the head (flat gold, ink outline, no shine). Drawn in body space. */
function drawCrown(b: Pose, C: Pose) {
  if (C.a < 0.03) return "";
  const y = -b.h / 2 - 5 + C.y, s = C.s;
  const pts: Pt[] = [[-9, 8], [-10, -4], [-4.5, 1], [0, -8], [4.5, 1], [10, -4], [9, 8]];
  return `<g transform="translate(0 ${f(y)}) rotate(${f(C.r)}) scale(${f(s)})" opacity="${f(C.a)}">${Pth(pts, { closed: true, sharp: true, fill: ACC.gold, stroke: ink, lw: 2.2, seed: 21, amp: 0.35 })}<path d="M-8.6 6.4H8.6" stroke="${ACC.goldDeep}" stroke-width="1.4" stroke-linecap="round"/>${[[-10, -4], [0, -8], [10, -4]].map(([x, yy]) => `<circle cx="${x}" cy="${yy}" r="1.7" fill="${ACC.red}" stroke="${ink}" stroke-width="1"/>`).join("")}</g>`;
}

/** Effect callback: draws world-space effects for the current pose and time. */
export type FxFn = (S: Pose, t: number, lvl: number) => string;

/**
 * One frame as an SVG fragment (`<g>…`).
 * o: { S pose, t seconds, lvl, uid (unique clip ids per player), boil 0..3 (jitter seed, 0 = none), ss squash&stretch,
 *      smear, vel [vx, vy], trail previous poses, gs pop-in scale override, fx effects callback }
 */
export function renderFrame(o: { S: Pose; t: number; lvl: number; uid: number; boil: number; ss?: boolean; smear?: boolean; vel?: Pt; trail?: Pose[] | null; gs?: number; fx?: FxFn | null; behind?: FxFn | null }): string {
  R = { uid: o.uid, boil: o.boil || 0, t: o.t };
  const S = o.S, out: string[] = [];
  const b = { ...S.body };
  b.w *= V.sw; b.h *= V.sh;
  let sqx = 1, sqy = 1;
  if (o.ss && o.vel) { const k = clamp(Math.abs(o.vel[1]) / 170, 0, 0.34); sqy = 1 + k; sqx = 1 / Math.sqrt(sqy); }
  b.w *= sqx; b.h *= sqy;
  const sh = b.sh || 0, shx = sh ? Math.sin(R.t * 71 + R.boil * 5) * sh : 0, shy = sh ? Math.cos(R.t * 53) * sh * 0.6 : 0;
  b.x += shx; b.y += shy;
  const lift = clamp(88 - (b.y + b.h / 2), 0, 40);
  const sr = Math.max(7, 22 - lift * 0.35) * (0.55 + b.w / 90);
  out.push(`<ellipse cx="${f(b.x)}" cy="90.5" rx="${f(sr)}" ry="${f(sr * 0.2)}" fill="${ink}" opacity="${f(0.13 * (1 - lift / 70))}"/>`);
  if (o.behind) out.push(o.behind(S, o.t, o.lvl));
  const toW = (lx: number, ly: number): Pt => { const a = rad(b.r), c = Math.cos(a), s = Math.sin(a); return [b.x + lx * c - ly * s, b.y + lx * s + ly * c]; };
  const hips = [-1, 1].map((s) => toW(s * b.w * 0.22, b.h / 2 - 2));
  const pipD = S.pip.a > 0.05 ? `<g transform="rotate(${f(S.pip.r)} ${f(S.pip.x)} ${f(S.pip.y)})"><ellipse cx="${f(S.pip.x)}" cy="${f(Math.max(S.pip.y, 86) + 3)}" rx="4.4" ry="1.2" fill="${ink}" opacity="0.14"/>${Cir(S.pip.x, S.pip.y, V.cheekR, { fill: PAL.cheek, stroke: ink, lw: 1.3, seed: 8 })}</g>` : "";
  [["fL", 0], ["fR", 1]].forEach(([k, i]: any) => {
    const side = i ? 1 : -1, ft = S[k], p0 = hips[i];
    out.push(limb(limbPts(p0, [ft.x, ft.y], 6, side, 8), i + 5), foot(ft.x, ft.y, ft.a, side, i + 7));
  });
  const front: string[] = [];
  [["hL", -1], ["hR", 1]].forEach(([k, side]: any, i) => {
    const hnd = S[k];
    const p0 = toW(side * (b.w / 2 - 1.8), hnd.f ? b.h * 0.12 : -b.h * 0.02);
    let p1: Pt;
    if (hnd.f) p1 = [b.x + hnd.x, b.y + hnd.y];
    else { const vx = hnd.x - side * (S.body.w / 2 - 1.8), vy = hnd.y + S.body.h * 0.02; p1 = [p0[0] + vx * V.limbK, p0[1] + vy * V.limbK]; }
    const seg = limb(limbPts(p0, p1, hnd.f ? 12 : 7 * V.limbK, side, 10), i + 1) + hand(p1[0], p1[1], hnd.t, i + 3);
    (hnd.f ? front : out).push(seg);
  });
  let tf = `translate(${f(b.x)} ${f(b.y)}) rotate(${f(b.r)})`;
  if (o.smear && o.vel) {
    const sp = Math.hypot(o.vel[0], o.vel[1]);
    if (sp > 70) {
      const k = clamp((sp - 70) / 260, 0, 0.5), ang = Math.atan2(o.vel[1], o.vel[0]) * 180 / Math.PI;
      tf = `translate(${f(b.x)} ${f(b.y)}) rotate(${f(ang)}) scale(${f(1 + k)} ${f(1 / (1 + k * 0.7))}) rotate(${f(-ang)}) rotate(${f(b.r)})`;
      if (o.trail) o.trail.forEach((T, j) => { const tb = T.body; out.push(`<g transform="translate(${f(tb.x)} ${f(tb.y)}) rotate(${f(tb.r)})" opacity="${f(0.34 - j * 0.13)}">${Pth(bodyPts({ ...tb, w: tb.w * V.sw, h: tb.h * V.sh }), { closed: true, stroke: ink, lw: V.lw * 0.6, seed: 1 + j })}</g>`); });
    }
  }
  out.push(`<g transform="${tf}">${drawBody(b, S)}${drawFace(b, S)}${drawCrown(b, S.crown)}</g>`);
  out.push(...front);
  out.push(pipD);
  if (o.fx) out.push(o.fx({ ...S, body: b }, o.t, o.lvl));
  out.push(drawGhost(S.ghost, o.t));
  const gs = o.gs != null ? o.gs : S.gs;
  return `<g transform="translate(50 88) scale(${f(gs)}) translate(-50 -88)">${out.join("")}</g>`;
}
