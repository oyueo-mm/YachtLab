import { TAU, mk, rng } from "./kit";

/**
 * 브론즈 플레이트·실버 플레이트 그림 (POLISH-1 트랙 B 재설계, OWNER 12-13). 두 판은 서로 다른 공예품이다.
 *  브론즈 = 오래된 청동 제기(祭器): 어두운 주조 표면, 뇌문(雷紋) 띠와 젖꼭지 못, 홈마다 앉은 녹청.
 *  실버 = 정밀 은세공: 거울 광택 판 위의 각인 덩굴무늬, 기요셰 장미 문양, 진주 테두리와 꼬임 줄.
 * 같은 기하를 세 가지로 그린다: "floor"(조명이 구워진 한 장, Canvas2D 대체·상점 미리보기용), "alb"(조명 없는 색, WebGL용),
 * "hgt"(높이 지도: 0.5 = 평면, 밝을수록 솟음, WebGL 셰이더가 법선을 만든다). 960×600 가상 공간.
 */
export const METAL_W = 960, METAL_H = 600;
export type MetalKind = "silver" | "bronze";
export type MapMode = "floor" | "alb" | "hgt";
type Ctx = CanvasRenderingContext2D;

/** Strokes `trace()` as a raised/cut line: baked shading in "floor", flat colour in "alb", a soft rounded profile in "hgt" (+ = raised, − = cut). */
function line(g: Ctx, m: MapMode, trace: () => void, lw: number, o: { body: string; hi?: string; sh?: string; h: number }) {
  g.lineJoin = "round"; g.lineCap = "round";
  if (m === "hgt") {
    const v = o.h >= 0 ? 255 : 0, a = Math.abs(o.h);
    for (const k of [1, 0.72, 0.44]) { g.strokeStyle = `rgba(${v},${v},${v},${a * 0.38})`; g.lineWidth = lw * k; trace(); g.stroke(); }
    return;
  }
  g.lineWidth = lw;
  if (m === "floor" && o.sh && o.hi) {
    g.save(); g.translate(1.3, 1.5); g.strokeStyle = o.sh; trace(); g.stroke(); g.restore();
    g.save(); g.translate(-0.9, -1); g.strokeStyle = o.hi; trace(); g.stroke(); g.restore();
  }
  g.strokeStyle = o.body; trace(); g.stroke();
}
/** A round dome (stud / pearl / boss). */
function dome(g: Ctx, m: MapMode, x: number, y: number, r: number, c0: string, c1: string, shadow = true) {
  if (m === "hgt") {
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.7, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); return;
  }
  if (shadow && m === "floor") { g.fillStyle = "rgba(0,0,0,0.38)"; g.beginPath(); g.arc(x + r * 0.25, y + r * 0.35, r * 1.05, 0, TAU); g.fill(); }
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, m === "floor" ? c0 : c1); gr.addColorStop(1, c1);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
const base = (g: Ctx, m: MapMode, W: number, H: number, fill: (g: Ctx) => void) => {
  if (m === "hgt") { g.fillStyle = "#808080"; g.fillRect(0, 0, W, H); } else fill(g);
};

// ─── 브론즈 ────────────────────────────────────────────────────────────────
/** One square spiral (a 雷紋 key) in a cell of size s at (x, y); `fx` mirrors it so neighbours interlock. */
function leiwen(g: Ctx, x: number, y: number, s: number, fx: boolean, fy: boolean) {
  const P: [number, number][] = [[0, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96], [0.04, 0.26], [0.74, 0.26], [0.74, 0.74], [0.26, 0.74], [0.26, 0.5], [0.5, 0.5]];
  g.beginPath();
  P.forEach(([u, v], i) => { const px = x + (fx ? 1 - u : u) * s, py = y + (fy ? 1 - v : v) * s; i ? g.lineTo(px, py) : g.moveTo(px, py); });
}
type Patch = { x: number; y: number; r: number; n: number };
const patinaPatches = (VW: number, VH: number): Patch[] => {
  const r = rng(7211), o: Patch[] = [];
  // gathers in the recesses: along the frieze rails, in the four corners, and a few long streaks running down from the top rail
  for (let i = 0; i < 150 * (VW / 960); i++) {
    const side = r() * 4 | 0, t = r();
    const x = side < 2 ? 30 + t * (VW - 60) : side === 2 ? 20 + r() * 70 : VW - 20 - r() * 70;
    const y = side === 0 ? 20 + r() * 70 : side === 1 ? VH - 20 - r() * 70 : 30 + t * (VH - 60);
    o.push({ x, y, r: 10 + r() * 34, n: 6 + (r() * 14 | 0) });
  }
  for (let i = 0; i < 38; i++) o.push({ x: r() * VW, y: r() * VH, r: 8 + r() * 26, n: 4 + (r() * 9 | 0) });
  return o;
};

function bronze(g: Ctx, m: MapMode, W: number, H: number) {
  const r = rng(62);
  const flat = m === "hgt", baked = m === "floor";
  base(g, m, W, H, (c) => {
    const b = c.createRadialGradient(W * 0.38, H * 0.3, 40, W / 2, H / 2, W * 0.75);
    b.addColorStop(0, "#5b3a1b"); b.addColorStop(0.5, "#40260f"); b.addColorStop(1, "#24140a");
    c.fillStyle = b; c.fillRect(0, 0, W, H);
    // cast mottling: big soft blotches of darker and redder metal
    for (let i = 0; i < 160; i++) { const x = r() * W, y = r() * H, rad = 20 + r() * 70, dark = r() < 0.55; c.fillStyle = dark ? `rgba(18,9,3,${0.05 + r() * 0.08})` : `rgba(150,92,40,${0.04 + r() * 0.06})`; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill(); }
  });
  // sand-cast pitting
  for (let i = 0; i < 3400 * (W / 960); i++) {
    const x = r() * W, y = r() * H, rad = 0.5 + r() * 1.5;
    if (flat) g.fillStyle = r() < 0.7 ? `rgba(0,0,0,${0.025 + r() * 0.05})` : `rgba(255,255,255,${0.015 + r() * 0.03})`;
    else g.fillStyle = r() < 0.7 ? `rgba(12,6,2,${0.12 + r() * 0.2})` : `rgba(176,116,60,${0.08 + r() * 0.12})`;
    g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
  }
  // faint field of large 雷紋 over the whole sheet, faded out toward the middle so the dice rest on calm metal
  {
    const t = mk(W, H), tg = t.getContext("2d")!, S = 56;
    for (let j = 0; j * S < H; j++) for (let i = 0; i * S < W; i++) {
      const fx = i % 2 === 1, fy = j % 2 === 1;
      line(tg, m, () => leiwen(tg, i * S + 6, j * S + 6, S - 12, fx, fy), 4, { body: "rgba(118,76,38,0.9)", h: 0.34 });
    }
    tg.globalCompositeOperation = "destination-out";
    const mask = tg.createRadialGradient(W / 2, H / 2, 70, W / 2, H / 2, W * 0.46);
    mask.addColorStop(0, "rgba(0,0,0,1)"); mask.addColorStop(0.55, "rgba(0,0,0,0.9)"); mask.addColorStop(1, "rgba(0,0,0,0.35)");
    tg.fillStyle = mask; tg.fillRect(0, 0, W, H);
    g.globalAlpha = flat ? 1 : 0.5; g.drawImage(t, 0, 0); g.globalAlpha = 1;
  }
  // central medallion: cut rings
  for (const [rad, lw, d] of [[212, 3, 0.5], [222, 1.6, 0.4], [262, 5, 0.45], [272, 1.4, 0.35]] as const) {
    line(g, m, () => { g.beginPath(); g.ellipse(W / 2, H / 2, rad * 1.18, rad * 0.78, 0, 0, TAU); }, lw, { body: "rgba(14,7,2,0.55)", hi: "rgba(210,150,90,0.18)", sh: "rgba(0,0,0,0.5)", h: -d });
  }
  // 雲紋: round curls running around the band between the medallion rings, a second hand next to the square 雷紋
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU, cx = W / 2 + Math.cos(a) * 243 * 1.18, cy = H / 2 + Math.sin(a) * 243 * 0.78, dir = i % 2 ? 1 : -1, rot = a + Math.PI / 2;
    line(g, m, () => { g.beginPath(); for (let k = 0; k <= 26; k++) { const t = k / 26, ang = rot + dir * t * TAU * 1.35, rr = 11 * (1 - t * 0.8); const px = cx + Math.cos(ang) * rr - dir * Math.cos(rot) * 6, py = cy + Math.sin(ang) * rr * 0.8 - dir * Math.sin(rot) * 5; k ? g.lineTo(px, py) : g.moveTo(px, py); } }, 3.2, { body: "#9a6129", hi: "rgba(240,182,108,0.45)", sh: "rgba(6,2,0,0.7)", h: 0.5 });
  }
  // the border frieze: four bands of 雷紋 between raised rails
  const C = 40;
  const rails = (x0: number, y0: number, x1: number, y1: number, h: number) =>
    line(g, m, () => { g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); }, 6, { body: "#7b4f26", hi: "rgba(230,170,100,0.5)", sh: "rgba(8,3,0,0.7)", h });
  if (flat) { g.fillStyle = "rgba(255,255,255,0.1)"; g.fillRect(14, 14, W - 28, 62); g.fillRect(14, H - 76, W - 28, 62); g.fillRect(14, 76, 62, H - 152); g.fillRect(W - 76, 76, 62, H - 152); }
  else { g.fillStyle = "rgba(10,5,1,0.35)"; g.fillRect(14, 14, W - 28, 62); g.fillRect(14, H - 76, W - 28, 62); g.fillRect(14, 76, 62, H - 152); g.fillRect(W - 76, 76, 62, H - 152); }
  const body = "#a86a30", hi = "rgba(240,182,108,0.55)", sh = "rgba(6,2,0,0.75)";
  for (let i = 0, x = 22; x + C <= W - 20; i++, x += C) {
    line(g, m, () => leiwen(g, x, 24, C - 4, i % 2 === 1, false), 4.4, { body, hi, sh, h: 0.62 });
    line(g, m, () => leiwen(g, x, H - 24 - (C - 4), C - 4, i % 2 === 1, true), 4.4, { body, hi, sh, h: 0.62 });
  }
  for (let j = 0, y = 22 + C; y + C <= H - 22 - C + 1; j++, y += C) {
    line(g, m, () => leiwen(g, 24, y, C - 4, false, j % 2 === 1), 4.4, { body, hi, sh, h: 0.62 });
    line(g, m, () => leiwen(g, W - 24 - (C - 4), y, C - 4, true, j % 2 === 1), 4.4, { body, hi, sh, h: 0.62 });
  }
  rails(12, 12, W - 12, H - 12, 0.55); rails(78, 78, W - 78, H - 78, 0.5);
  // 乳钉: rows of round studs on the inner field, a heavy boss in each corner
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + 0.17;
    dome(g, m, W / 2 + Math.cos(a) * 262 * 1.18, H / 2 + Math.sin(a) * 262 * 0.78, 8.5, "#d9a566", "#6a4220");
  }
  for (const [x, y] of [[48, 48], [W - 48, 48], [48, H - 48], [W - 48, H - 48]]) dome(g, m, x, y, 13, "#e6b573", "#704520");
  for (const x of [W / 2 - 120, W / 2, W / 2 + 120]) { dome(g, m, x, 46, 7, "#d9a566", "#6a4220"); dome(g, m, x, H - 46, 7, "#d9a566", "#6a4220"); }
  // verdigris: gathers in the grooves and on the rails (green-teal crust, a paler chalky bloom, a little red cuprite)
  const gr = rng(33);
  for (const p of patinaPatches(W, H)) {
    for (let k = 0; k < p.n * 2; k++) {
      const a = gr() * TAU, d = gr() * p.r, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.8, rad = 0.8 + gr() * 3.2, kind = gr();
      if (flat) { g.fillStyle = `rgba(255,255,255,${0.08 + gr() * 0.1})`; }
      else if (kind < 0.55) g.fillStyle = `rgba(${58 + (gr() * 20 | 0)},${116 + (gr() * 30 | 0)},${96 + (gr() * 20 | 0)},${0.22 + gr() * 0.26})`;
      else if (kind < 0.85) g.fillStyle = `rgba(${130 + (gr() * 30 | 0)},${176 + (gr() * 20 | 0)},${158 + (gr() * 20 | 0)},${0.14 + gr() * 0.18})`;
      else g.fillStyle = `rgba(${150 + (gr() * 30 | 0)},56,28,${0.25 + gr() * 0.2})`;
      g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
  }
  // streaks of green run down from the top rails
  for (let i = 0; i < 22; i++) {
    const x = 90 + gr() * (W - 180), y0 = 28 + gr() * 40, len = 24 + gr() * 80;
    if (flat) { g.strokeStyle = "rgba(255,255,255,0.07)"; g.lineWidth = 2 + gr() * 2; } else { g.strokeStyle = `rgba(66,150,120,${0.1 + gr() * 0.14})`; g.lineWidth = 1.5 + gr() * 2.5; }
    g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (gr() - 0.5) * 6, y0 + len); g.stroke();
  }
  if (!flat) {
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.66);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, baked ? "rgba(10,4,0,0.62)" : "rgba(10,4,0,0.35)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
}

// ─── 실버 ────────────────────────────────────────────────────────────────
/** An S-shaped vine from (x0,y) to (x1,y) with a curl at each end of the S (dir = +1 curls up). */
function vine(g: Ctx, x0: number, y: number, x1: number, dir: number, size: number, vertical = false) {
  const P = (u: number, v: number): [number, number] => (vertical ? [y + v, x0 + u] : [x0 + u, y + v]);
  const w = x1 - x0, mv = (u: number, v: number) => { const [a, b] = P(u, v); g.moveTo(a, b); };
  const bz = (a: number, b: number, c: number, d: number, e: number, f: number) => { const p = P(a, b), q = P(c, d), r2 = P(e, f); g.bezierCurveTo(p[0], p[1], q[0], q[1], r2[0], r2[1]); };
  const ln = (u: number, v: number) => { const [a, b] = P(u, v); g.lineTo(a, b); };
  g.beginPath();
  mv(0, 0); bz(w * 0.3, -dir * size * 1.1, w * 0.7, dir * size * 1.1, w, 0);
  // curl at the 1/4 point (spiral) and a leaf at the 3/4 point
  const cx = w * 0.26, cy = -dir * size * 0.62;
  mv(cx, cy);
  for (let k = 1; k <= 22; k++) { const a = (k / 22) * TAU * 1.6, rr = size * 0.5 * (1 - k / 26); ln(cx + Math.cos(a * dir + 1.2) * rr, cy + Math.sin(a * dir + 1.2) * rr * -dir); }
  const lx = w * 0.74, ly = dir * size * 0.62;
  mv(lx, ly); bz(lx + size * 0.3, ly + dir * size * 0.5, lx + size * 0.7, ly + dir * size * 0.3, lx + size * 0.72, ly - dir * size * 0.1);
  bz(lx + size * 0.5, ly - dir * size * 0.1, lx + size * 0.2, ly - dir * size * 0.05, lx, ly);
}
function rosette(g: Ctx, x: number, y: number, a: number, R: number, n: number, ry = 1) {
  g.beginPath();
  for (let i = 0; i < n; i++) { const t = (i / n) * TAU; g.moveTo(x + Math.cos(t) * a + R, y + Math.sin(t) * a * ry); g.ellipse(x + Math.cos(t) * a, y + Math.sin(t) * a * ry, R, R * ry, 0, 0, TAU); }
}
const silverBeads = (W: number, H: number) => {
  const o: [number, number][] = [], ins = 52, step = 15;
  for (let x = ins; x <= W - ins; x += step) { o.push([x, ins], [x, H - ins]); }
  for (let y = ins + step; y < H - ins; y += step) { o.push([ins, y], [W - ins, y]); }
  return o;
};

function silver(g: Ctx, m: MapMode, W: number, H: number) {
  const r = rng(61);
  const flat = m === "hgt";
  base(g, m, W, H, (c) => {
    const b = c.createLinearGradient(0, 0, W, H);
    b.addColorStop(0, "#9aa3ae"); b.addColorStop(0.28, "#dde3ea"); b.addColorStop(0.5, "#f6f8fb"); b.addColorStop(0.74, "#c4ccd5"); b.addColorStop(1, "#8b95a1");
    c.fillStyle = b; c.fillRect(0, 0, W, H);
    // the polished sheet: broad soft reflections lying across it
    for (let i = 0; i < 7; i++) { const y = r() * H, hh = 40 + r() * 90, gg = c.createLinearGradient(0, y - hh, 0, y + hh); gg.addColorStop(0, "rgba(255,255,255,0)"); gg.addColorStop(0.5, `rgba(255,255,255,${0.1 + r() * 0.12})`); gg.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = gg; c.fillRect(0, y - hh, W, hh * 2); }
  });
  if (flat) {
    // a slow swell in the sheet so reflections slide across it, and fine brushing
    for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * H, rad = 120 + r() * 220, gg = g.createRadialGradient(x, y, 0, x, y, rad), up = r() < 0.5; gg.addColorStop(0, `rgba(${up ? 255 : 0},${up ? 255 : 0},${up ? 255 : 0},0.13)`); gg.addColorStop(1, "rgba(128,128,128,0)"); g.fillStyle = gg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  }
  g.lineCap = "round";
  g.strokeStyle = flat ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.1)"; g.lineWidth = 0.7; g.beginPath();
  for (let i = 0; i < 260; i++) { const y = r() * H, x = r() * W; g.moveTo(x, y); g.lineTo(x + 60 + r() * 260, y + (r() - 0.5) * 1.2); }
  g.stroke();
  const cut = (trace: () => void, lw: number, d: number) => line(g, m, trace, lw, { body: "rgba(48,62,82,0.62)", hi: "rgba(255,255,255,0.95)", sh: "rgba(38,50,68,0.45)", h: -d });
  // guilloché: a large rose-engine rosette in the middle, plus a smaller one in each corner panel
  for (const [a, R, n, lw] of [[70, 128, 56, 0.7], [40, 82, 40, 0.6]] as const) cut(() => rosette(g, W / 2, H / 2, a, R, n, 0.78), lw, 0.26);
  // a laurel wreath of cut leaves around the rosette, and a curled flourish in each corner
  for (let i = 0; i < 40; i++) {
    const a2 = (i / 40) * TAU, ex = W / 2 + Math.cos(a2) * 330, ey = H / 2 + Math.sin(a2) * 200, tx = -Math.sin(a2) * 330, ty = Math.cos(a2) * 200, ang = Math.atan2(ty, tx) + (i % 2 ? 0.55 : -0.55);
    cut(() => { g.beginPath(); g.save(); g.translate(ex, ey); g.rotate(ang); g.moveTo(0, 0); g.bezierCurveTo(8, -9, 22, -9, 30, 0); g.bezierCurveTo(22, 9, 8, 9, 0, 0); g.moveTo(2, 0); g.lineTo(27, 0); g.restore(); }, 1.3, 0.4);
  }
  for (const [x, y, sx, sy] of [[130, 120, 1, 1], [W - 130, 120, -1, 1], [130, H - 120, 1, -1], [W - 130, H - 120, -1, -1]] as const) {
    cut(() => { g.beginPath(); for (let k = 0; k <= 60; k++) { const t = k / 60, ang = t * TAU * 2.2, rr = 52 * (1 - t * 0.88); const px = x + sx * Math.cos(ang) * rr, py = y + sy * Math.sin(ang) * rr; k ? g.lineTo(px, py) : g.moveTo(px, py); } }, 1.8, 0.5);
    cut(() => { g.beginPath(); g.moveTo(x + sx * 52, y); g.bezierCurveTo(x + sx * 90, y - sy * 20, x + sx * 130, y + sy * 14, x + sx * 170, y - sy * 6); }, 1.6, 0.45);
  }
  // engraved scrolling vine around the sheet: along each edge, curls alternating
  const sz = 34, step = 132;
  for (let i = 0, x = 96; x + step <= W - 96 + 1; i++, x += step) {
    cut(() => vine(g, x, 90, x + step, i % 2 ? -1 : 1, sz), 2, 0.55);
    cut(() => vine(g, x, H - 90, x + step, i % 2 ? 1 : -1, sz), 2, 0.55);
  }
  for (let i = 0, y = 134; y + 112 <= H - 134 + 1; i++, y += 112) {
    cut(() => vine(g, y, 90, y + 112, i % 2 ? -1 : 1, sz, true), 2, 0.55);
    cut(() => vine(g, y, W - 90, y + 112, i % 2 ? 1 : -1, sz, true), 2, 0.55);
  }
  // twisted-rope line and the pearl border
  const rope = (x0: number, y0: number, x1: number, y1: number, h: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len, n = Math.floor(len / 5);
    for (let i = 0; i < n; i++) {
      const px = x0 + ux * i * 5, py = y0 + uy * i * 5;
      line(g, m, () => { g.beginPath(); g.moveTo(px - uy * 3 - ux * 1.5, py + ux * 3 - uy * 1.5); g.lineTo(px + uy * 3 + ux * 1.5, py - ux * 3 + uy * 1.5); }, 1.8, { body: "rgba(60,74,94,0.7)", hi: "rgba(255,255,255,0.9)", sh: "rgba(30,40,58,0.4)", h });
    }
  };
  rope(30, 30, W - 30, 30, 0.5); rope(30, H - 30, W - 30, H - 30, 0.5); rope(30, 30, 30, H - 30, 0.5); rope(W - 30, 30, W - 30, H - 30, 0.5);
  for (const [x, y] of silverBeads(W, H)) dome(g, m, x, y, 4.6, "#ffffff", "#8a95a3");
  // outer rim: a bright bevel
  line(g, m, () => { g.beginPath(); g.rect(9, 9, W - 18, H - 18); }, 6, { body: "#cfd6de", hi: "rgba(255,255,255,0.95)", sh: "rgba(30,38,52,0.7)", h: 0.6 });
  for (const [x, y] of [[48, 48], [W - 48, 48], [48, H - 48], [W - 48, H - 48]]) dome(g, m, x, y, 11, "#ffffff", "#7d8997");
  if (!flat) {
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.68);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, m === "floor" ? "rgba(18,24,34,0.4)" : "rgba(18,24,34,0.2)"); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
}

/** One map of a metal plate at `scale` (1 = 960×600). */
export function metalMap(kind: MetalKind, mode: MapMode, W = METAL_W, H = METAL_H, scale = 1) {
  const c = mk(Math.round(W * scale), Math.round(H * scale)), g = c.getContext("2d")!;
  // the drawing is laid out on a 600-high sheet of any width: a wide tray gets more frieze and vine, not stretched art
  const u = H / 600;
  g.scale(scale * u, scale * u);
  (kind === "silver" ? silver : bronze)(g, mode, W / u, 600);
  return c;
}
