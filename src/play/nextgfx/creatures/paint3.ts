import { SPECIES as BASE, paintSheet as paintSheetBase, type Painter, type Species } from "./paint";

/**
 * NATURE-CREATURES-3: the third art pass on the creatures, drawn as animals instead of tuned shapes. Where the second pass (./paint) changed the finish of the
 * same figures, this one redraws the figures that read worst on the boards: the big swimmers seen from above (whale, shark, dolphin) now have a real body
 * profile, swept flippers and tail flukes that beat; the turtle has paddling flippers and a scuted shell; birds have a feather-by-feather wing (secondaries,
 * primaries, coverts) that flaps and tucks, a tail fan, a head and a beak; butterflies have a forewing and a hindwing with veins, a dark border with pale
 * dots and a body with club antennae; the grasshopper has a jointed hind leg, a folded wing and long antennae; the ladybird has a split wing case. Fish,
 * jellyfish, manta, bee and plants stay as in the second pass. Sprite ids, cell sizes and frame counts are identical, so a set needs no change. It is chosen in
 * the lab only (creatureVariant 3); the boards keep the second pass until the owner picks.
 */
const TAU = Math.PI * 2;
type C2 = CanvasRenderingContext2D;
type Stop = [number, string];
const lin = (c: C2, x0: number, y0: number, x1: number, y1: number, stops: Stop[]) => { const g = c.createLinearGradient(x0, y0, x1, y1); for (const [o, col] of stops) g.addColorStop(o, col); return g; };
const rad = (c: C2, x: number, y: number, r0: number, r1: number, stops: Stop[]) => { const g = c.createRadialGradient(x, y, r0, x, y, r1); for (const [o, col] of stops) g.addColorStop(o, col); return g; };
const rng = (seed: number) => { let r = seed >>> 0; return () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function smooth(c: C2, pts: { x: number; y: number }[], close = false) {
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
  c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  if (close) c.closePath();
}

// ───────────────────────────────────────── swimmers seen from above (whale, shark, dolphin)
type Swimmer = {
  len: number; thick: number; amp: number;
  /** Half-width profile: [u, width fraction] from nose (0) to tail stock (1). */
  prof: [number, number][];
  back: string; flank: string; edge: string;
  pec: { u: number; len: number; wid: number; col: string; edgeCol: string; sweep: number };
  tail: { kind: "fluke" | "shark"; len: number };
  dorsal?: { u: number; len: number; wid: number };
  pelvic?: { u: number; len: number };
  eyeU: number; eyeY: number;
  mottle?: number; gills?: boolean; blowhole?: number; beak?: boolean; pleats?: boolean;
};
const widthAt = (prof: [number, number][], u: number) => {
  for (let i = 1; i < prof.length; i++) if (u <= prof[i][0]) { const [u0, w0] = prof[i - 1], [u1, w1] = prof[i], t = (u - u0) / (u1 - u0 || 1), s = (1 - Math.cos(Math.PI * t)) / 2; return lerp(w0, w1, s); }
  return prof[prof.length - 1][1];
};

function swimmer(c: C2, w: number, h: number, ph: number, o: Swimmer, seed: number) {
  c.save();
  c.translate(w / 2 + o.len * 0.02, h / 2);
  c.lineJoin = "round"; c.lineCap = "round";
  const L = o.len, T = o.thick, N = 44;
  // spine: nose at +L/2, the beat grows toward the tail, a trailing wave (head stays calm)
  const spine: { x: number; y: number; nx: number; ny: number }[] = [];
  for (let i = 0; i <= N; i++) { const u = i / N; spine.push({ x: L / 2 - u * L, y: o.amp * Math.pow(u, 1.7) * Math.sin(TAU * (ph - u * 0.85)), nx: 0, ny: 0 }); }
  for (let i = 0; i <= N; i++) { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(N, i + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; spine[i].nx = -dy / l; spine[i].ny = dx / l; }
  const at = (u: number) => spine[Math.max(0, Math.min(N, Math.round(u * N)))];
  const hw = (u: number) => (T / 2) * widthAt(o.prof, u);

  const ground = (col: string, k: number) => { c.fillStyle = col; c.globalAlpha = k; };
  // flippers first (under the body edge), beating opposite to the tail's swing
  const flip = (sgn: 1 | -1) => {
    const p = at(o.pec.u), base = { x: p.x + p.nx * sgn * hw(o.pec.u) * 0.82, y: p.y + p.ny * sgn * hw(o.pec.u) * 0.82 };
    const th = Math.PI * o.pec.sweep + Math.sin(TAU * (ph - 0.3)) * 0.28;
    const dx = Math.cos(th), dy = -Math.sin(th) * sgn, len = o.pec.len, wd = o.pec.wid;
    const tip = { x: base.x + dx * len, y: base.y + dy * len };
    const nx = -dy * sgn, ny = dx * sgn;       // toward the nose side (leading edge)
    c.beginPath();
    c.moveTo(base.x - nx * wd * 0.2, base.y - ny * wd * 0.2);
    c.bezierCurveTo(base.x + dx * len * 0.3 + nx * wd * 0.95, base.y + dy * len * 0.3 + ny * wd * 0.95, base.x + dx * len * 0.78 + nx * wd * 0.35, base.y + dy * len * 0.78 + ny * wd * 0.35, tip.x, tip.y);
    c.bezierCurveTo(base.x + dx * len * 0.7 - nx * wd * 0.1, base.y + dy * len * 0.7 - ny * wd * 0.1, base.x + dx * len * 0.3 - nx * wd * 0.6, base.y + dy * len * 0.3 - ny * wd * 0.6, base.x + nx * wd * 0.3, base.y + ny * wd * 0.3);
    c.closePath();
    c.fillStyle = lin(c, base.x, base.y, tip.x, tip.y, [[0, o.pec.col], [1, o.pec.edgeCol]]); c.fill();
    c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1; c.stroke();
  };
  flip(-1); flip(1);
  if (o.pelvic) for (const s of [-1, 1] as const) {
    const p = at(o.pelvic.u), b = { x: p.x + p.nx * s * hw(o.pelvic.u) * 0.7, y: p.y + p.ny * s * hw(o.pelvic.u) * 0.7 };
    c.beginPath(); c.moveTo(b.x, b.y); c.quadraticCurveTo(b.x - o.pelvic.len * 0.2, b.y + s * o.pelvic.len * 0.7, b.x - o.pelvic.len, b.y + s * o.pelvic.len * 0.6); c.quadraticCurveTo(b.x - o.pelvic.len * 0.5, b.y + s * o.pelvic.len * 0.1, b.x - o.pelvic.len * 0.4, b.y); c.closePath();
    c.fillStyle = o.pec.edgeCol; c.fill(); c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 0.8; c.stroke();
  }
  // tail
  {
    const e = spine[N], b = spine[N - 3];
    const ang = Math.atan2(e.y - b.y, e.x - b.x) + Math.sin(TAU * (ph - 1.05)) * 0.16;
    c.save(); c.translate(e.x, e.y); c.rotate(ang);
    const fl = o.tail.len;
    if (o.tail.kind === "fluke") {
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(3, 0);
        c.bezierCurveTo(-fl * 0.12, s * fl * 0.1, -fl * 0.22, s * fl * 0.42, -fl * 0.5, s * fl * 0.56);
        c.quadraticCurveTo(-fl * 0.42, s * fl * 0.28, -fl * 0.26, s * 1.5);
        c.quadraticCurveTo(-fl * 0.18, 0, 3, 0);
        c.closePath();
        c.fillStyle = lin(c, 0, 0, -fl * 0.5, s * fl * 0.5, [[0, o.flank], [1, o.edge]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1; c.stroke();
      }
    } else {
      // heterocercal blade seen from above: a long swept upper lobe and a short lower one, broadening as the tail swings
      const sw = 0.55 + 0.45 * Math.abs(Math.sin(TAU * (ph - 0.8)));
      c.beginPath(); c.moveTo(4, -1.5);
      c.bezierCurveTo(-fl * 0.25, -fl * 0.22 * sw, -fl * 0.62, -fl * 0.3 * sw, -fl * 1.02, -fl * 0.16 * sw);
      c.bezierCurveTo(-fl * 0.66, -fl * 0.02, -fl * 0.5, fl * 0.02, -fl * 0.36, fl * 0.14 * sw);
      c.bezierCurveTo(-fl * 0.22, fl * 0.2 * sw, -fl * 0.1, fl * 0.1 * sw, 4, 1.5);
      c.closePath();
      c.fillStyle = lin(c, 0, -fl * 0.3, -fl, 0, [[0, o.flank], [1, o.edge]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1; c.stroke();
    }
    c.restore();
  }
  // body
  const top = spine.map((p, i) => ({ x: p.x + p.nx * hw(i / N), y: p.y + p.ny * hw(i / N) }));
  const bot = spine.map((p, i) => ({ x: p.x - p.nx * hw(i / N), y: p.y - p.ny * hw(i / N) })).reverse();
  const outline = [...top, ...bot];
  c.beginPath(); smooth(c, outline, true);
  c.fillStyle = lin(c, 0, -T / 2, 0, T / 2, [[0, o.flank], [0.28, o.back], [0.62, o.back], [1, o.edge]]); c.fill();
  c.save(); c.clip();
  const rnd = rng(seed);
  if (o.mottle) for (let i = 0; i < o.mottle; i++) { const q = at(0.06 + rnd() * 0.8); c.fillStyle = rnd() < 0.6 ? "rgba(225,238,245,.12)" : "rgba(10,25,40,.12)"; c.beginPath(); c.ellipse(q.x + (rnd() - 0.5) * 6, q.y + (rnd() - 0.5) * T * 0.7, 3 + rnd() * 9, 1.4 + rnd() * 2.6, rnd() * 3, 0, TAU); c.fill(); }
  if (o.pleats) { c.strokeStyle = "rgba(0,0,0,.12)"; c.lineWidth = 1; for (let k = 0; k < 14; k++) { const u = 0.14 + k * 0.022, q = at(u), e = hw(u); c.beginPath(); c.moveTo(q.x - 1, q.y + q.ny * e * 0.95); c.lineTo(q.x - 3, q.y + q.ny * e * 0.45); c.moveTo(q.x - 1, q.y - q.ny * e * 0.95); c.lineTo(q.x - 3, q.y - q.ny * e * 0.45); c.stroke(); } }
  if (o.gills) { c.strokeStyle = "rgba(10,20,30,.45)"; c.lineWidth = 1.2; for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const u = 0.2 + k * 0.028, q = at(u), e = hw(u); c.beginPath(); c.moveTo(q.x - 0.5, q.y + q.ny * s * e * 0.78); c.lineTo(q.x - 3.2, q.y + q.ny * s * e * 0.46); c.stroke(); } }
  // the lit back: a soft pale ridge along the top, slightly toward the light
  c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = T * 0.26; c.beginPath(); smooth(c, spine.slice(3, N - 4).map((p) => ({ x: p.x, y: p.y - T * 0.1 })), false); c.stroke();
  c.strokeStyle = "rgba(255,255,255,.14)"; c.lineWidth = T * 0.09; c.beginPath(); smooth(c, spine.slice(4, N - 6).map((p) => ({ x: p.x, y: p.y - T * 0.17 })), false); c.stroke();
  if (o.dorsal) {
    const q = at(o.dorsal.u), d = o.dorsal;
    c.beginPath(); c.moveTo(q.x + d.len * 0.5, q.y); c.quadraticCurveTo(q.x, q.y - d.wid * 0.9, q.x - d.len * 0.55, q.y + d.wid * 0.1); c.quadraticCurveTo(q.x, q.y + d.wid * 0.5, q.x + d.len * 0.5, q.y); c.closePath();
    c.fillStyle = "rgba(10,20,30,.38)"; c.fill();
  }
  if (o.blowhole) { const q = at(o.blowhole); c.strokeStyle = "rgba(0,0,0,.55)"; c.lineWidth = 1.3; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(q.x + 3, q.y + s * 2.2); c.quadraticCurveTo(q.x - 1, q.y + s * 4.2, q.x - 4, q.y + s * 2.2); c.stroke(); } }
  c.restore();
  c.beginPath(); smooth(c, outline, true); c.strokeStyle = "rgba(0,0,0,.34)"; c.lineWidth = 1.2; c.stroke();
  // mouth line, eyes
  { const q = at(0.015), m = at(0.15); c.strokeStyle = "rgba(0,0,0,.4)"; c.lineWidth = 1.1; c.beginPath(); c.moveTo(q.x - 1, q.y); c.quadraticCurveTo(m.x + L * 0.1, m.y + (o.beak ? 0 : 0), m.x, m.y + m.ny * hw(0.15) * 0.82); c.stroke(); c.beginPath(); c.moveTo(q.x - 1, q.y); c.quadraticCurveTo(m.x + L * 0.1, m.y, m.x, m.y - m.ny * hw(0.15) * 0.82); c.stroke(); }
  for (const s of [-1, 1]) { const q = at(o.eyeU); c.fillStyle = "#050a10"; c.beginPath(); c.arc(q.x, q.y + q.ny * s * hw(o.eyeU) * o.eyeY, Math.max(1.6, T * 0.034), 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(q.x + 0.5, q.y + q.ny * s * hw(o.eyeU) * o.eyeY - 0.5, 0.55, 0, TAU); c.fill(); }
  ground("#000", 1); c.globalAlpha = 1;
  c.restore();
}

const WHALE: Swimmer = {
  len: 290, thick: 88, amp: 12,
  prof: [[0, 0.1], [0.03, 0.42], [0.1, 0.72], [0.2, 0.9], [0.34, 1], [0.5, 0.94], [0.66, 0.7], [0.8, 0.4], [0.92, 0.18], [1, 0.1]],
  back: "#4d7690", flank: "#86a8bd", edge: "#2a4a62",
  pec: { u: 0.27, len: 92, wid: 26, col: "#4a7088", edgeCol: "#a9c3d2", sweep: 0.83 },
  tail: { kind: "fluke", len: 92 },
  dorsal: { u: 0.74, len: 18, wid: 7 },
  eyeU: 0.16, eyeY: 0.92, mottle: 70, pleats: true, blowhole: 0.2,
};
const SHARK: Swimmer = {
  len: 236, thick: 52, amp: 10,
  prof: [[0, 0.06], [0.04, 0.34], [0.11, 0.62], [0.21, 0.9], [0.32, 1], [0.46, 0.86], [0.62, 0.54], [0.78, 0.28], [0.92, 0.14], [1, 0.1]],
  back: "#6c7a86", flank: "#9fadb7", edge: "#36424d",
  pec: { u: 0.3, len: 70, wid: 27, col: "#5b6975", edgeCol: "#8c99a4", sweep: 0.84 },
  tail: { kind: "shark", len: 58 },
  dorsal: { u: 0.43, len: 26, wid: 9 },
  pelvic: { u: 0.58, len: 16 },
  eyeU: 0.075, eyeY: 0.78, gills: true,
};
const DOLPHIN: Swimmer = {
  len: 170, thick: 42, amp: 9,
  prof: [[0, 0.04], [0.05, 0.13], [0.13, 0.17], [0.2, 0.5], [0.3, 0.88], [0.42, 1], [0.6, 0.8], [0.78, 0.44], [0.92, 0.2], [1, 0.11]],
  back: "#5f7e94", flank: "#b6cad6", edge: "#8ea8b8",
  pec: { u: 0.33, len: 44, wid: 16, col: "#587890", edgeCol: "#8aa6b8", sweep: 0.83 },
  tail: { kind: "fluke", len: 50 },
  dorsal: { u: 0.56, len: 14, wid: 6 },
  eyeU: 0.22, eyeY: 0.74, beak: true, blowhole: 0.27,
};
const whale: Painter = (c, w, h, ph) => swimmer(c, w, h, ph, WHALE, 11);
const shark: Painter = (c, w, h, ph) => swimmer(c, w, h, ph, SHARK, 23);
const dolphin: Painter = (c, w, h, ph) => swimmer(c, w, h, ph, DOLPHIN, 37);

// ───────────────────────────────────────── turtle from above: heart-shaped shell with large scutes, paddling front flippers
const turtle: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2 + 2, h / 2); c.lineJoin = "round"; c.lineCap = "round";
  const row = Math.sin(TAU * ph), row2 = Math.sin(TAU * (ph + 0.5));
  const skinA = "#9fae6a", skinB = "#5f7a40";
  // front flippers: long, swept back, stroking together; hind flippers small and alternate
  const flipper = (x: number, y: number, sgn: 1 | -1, ang: number, len: number, wd: number) => {
    c.save(); c.translate(x, y); c.rotate(sgn * ang); c.scale(1, sgn);
    c.beginPath(); c.moveTo(0, -wd * 0.2);
    c.bezierCurveTo(len * 0.2, -wd * 0.9, len * 0.7, -wd * 0.9, len, -wd * 0.05);
    c.bezierCurveTo(len * 0.68, wd * 0.25, len * 0.35, wd * 0.5, 0, wd * 0.35);
    c.closePath();
    c.fillStyle = lin(c, 0, 0, len, 0, [[0, skinB], [1, skinA]]); c.fill(); c.strokeStyle = "rgba(10,25,5,.45)"; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(len * 0.1, -wd * 0.35); c.quadraticCurveTo(len * 0.5, -wd * 0.62, len * 0.92, -wd * 0.1); c.stroke();
    c.fillStyle = "rgba(20,35,10,.25)"; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(len * (0.2 + i * 0.09), -wd * 0.1 + ((i * 5) % 3 - 1) * wd * 0.15, 1.4, 0, TAU); c.fill(); }
    c.restore();
  };
  const sweep = 2.35 + row * 0.3, fl = 46 * (0.9 + 0.1 * Math.cos(row));
  flipper(16, -15, -1, sweep, fl, 17);
  flipper(16, 15, 1, sweep, fl, 17);
  flipper(-30, -10, -1, 2.8 + row2 * 0.18, 22, 11);
  flipper(-30, 10, 1, 2.8 - row2 * 0.18, 22, 11);
  // tail
  c.fillStyle = skinB; c.beginPath(); c.moveTo(-40, -2.5); c.quadraticCurveTo(-52, row * 2, -58, row * 3.5); c.quadraticCurveTo(-50, 2 + row, -40, 2.5); c.fill();
  // head, bobbing a little with the stroke
  const hx = 44 + row * 1.6, hy = row * 0.7;
  c.beginPath(); c.moveTo(30, -6); c.bezierCurveTo(38, -11 + hy, 52 + row, -9 + hy, 60 + row, hy); c.bezierCurveTo(52 + row, 9 + hy, 38, 11 + hy, 30, 6); c.closePath();
  c.fillStyle = lin(c, 0, -10, 0, 10, [[0, "#b4c27a"], [1, skinB]]); c.fill(); c.strokeStyle = "rgba(10,25,5,.5)"; c.lineWidth = 1; c.stroke();
  c.fillStyle = "rgba(30,45,15,.35)"; for (const [x, y] of [[40, -3], [46, 2], [38, 3], [50, -2], [43, 6], [42, -7]]) { c.beginPath(); c.ellipse(x + row, y + hy, 3.2, 2.4, 0.3, 0, TAU); c.fill(); }
  c.strokeStyle = "rgba(10,20,5,.55)"; c.lineWidth = 1; c.beginPath(); c.moveTo(60 + row, hy); c.quadraticCurveTo(54 + row, hy + 1.5, 49 + row, hy + 0.2); c.stroke();
  for (const s of [-1, 1]) { c.fillStyle = "#0a0e06"; c.beginPath(); c.arc(50 + row, hy + s * 6, 2.1, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(50.7 + row, hy + s * 6 - 0.7, 0.6, 0, TAU); c.fill(); }
  // carapace: heart-shaped, notch at the tail
  const shell = () => { c.beginPath(); c.moveTo(32, 0); c.bezierCurveTo(30, -17, 16, -33, -8, -33); c.bezierCurveTo(-26, -32, -42, -20, -44, -5); c.lineTo(-47, 0); c.lineTo(-44, 5); c.bezierCurveTo(-42, 20, -26, 32, -8, 33); c.bezierCurveTo(16, 33, 30, 17, 32, 0); c.closePath(); };
  shell(); c.fillStyle = rad(c, 6, -10, 2, 58, [[0, "#b59a52"], [0.45, "#8a7238"], [1, "#4a3c1a"]]); c.fill();
  c.save(); shell(); c.clip();
  c.strokeStyle = "rgba(30,20,6,.7)"; c.lineWidth = 1.6; c.lineJoin = "round";
  // vertebral scutes along the middle, costal scutes beside them, marginal scutes around the rim
  const scute = (x: number, y: number, rx: number, ry: number, rot: number, n = 6) => { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + (i / n) * TAU; c.lineTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry); } c.closePath(); c.stroke(); c.fillStyle = "rgba(255,240,190,.07)"; c.fill(); };
  scute(20, 0, 8, 9, 0, 5); scute(5, 0, 10, 12, 0.52); scute(-12, 0, 10, 12, 0.52); scute(-30, 0, 8, 9, 0.52, 5);
  for (const s of [-1, 1]) { scute(15, s * 15, 9, 9, 0.2); scute(-1, s * 20, 11, 9, 0.2); scute(-18, s * 20, 10, 9, 0.2); scute(-33, s * 13, 7, 7, 0.2, 5); }
  c.lineWidth = 1; c.strokeStyle = "rgba(30,20,6,.5)";
  for (let i = 0; i < 22; i++) { const a = -2.3 + (i / 21) * 4.6 + Math.PI; const ex = Math.cos(a) * 40 - 6 - (Math.cos(a) < 0 ? 4 : 0), ey = Math.sin(a) * 31; c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex * 0.84 - 1, ey * 0.84); c.stroke(); }
  // growth rings inside each scute, algae flecks and a wet highlight
  c.strokeStyle = "rgba(30,20,6,.18)"; c.lineWidth = 0.7; for (const [x, y, r] of [[5, 0, 7], [-12, 0, 7], [15, 15, 6], [-1, 20, 7], [15, -15, 6], [-1, -20, 7]]) for (const k of [0.45, 0.72]) { c.beginPath(); c.ellipse(x, y, r * k, r * k * 1.05, 0, 0, TAU); c.stroke(); }
  const rnd = rng(5); c.fillStyle = "rgba(90,120,50,.22)"; for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(-40 + rnd() * 70, -30 + rnd() * 60, 0.9 + rnd() * 1.8, 0, TAU); c.fill(); }
  c.fillStyle = "rgba(255,248,215,.2)"; c.beginPath(); c.ellipse(2, -15, 24, 6.5, -0.12, 0, TAU); c.fill();
  c.restore();
  shell(); c.strokeStyle = "rgba(25,16,4,.65)"; c.lineWidth = 1.5; c.stroke();
  c.restore();
};

// ───────────────────────────────────────── birds from above: a wing made of feathers
type BirdCol = { body: string; head: string; wing: string; cover: string; tip: string; belly: string; tail: string; beak?: string; patch?: string; bar?: string };
function feather(c: C2, bx: number, by: number, tx: number, ty: number, wid: number, base: string, tip: string, rib = true) {
  const dx = tx - bx, dy = ty - by, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  c.beginPath(); c.moveTo(bx, by);
  c.bezierCurveTo(bx + dx * 0.25 + nx * wid, by + dy * 0.25 + ny * wid, bx + dx * 0.8 + nx * wid * 0.9, by + dy * 0.8 + ny * wid * 0.9, tx, ty);
  c.bezierCurveTo(bx + dx * 0.8 - nx * wid * 0.9, by + dy * 0.8 - ny * wid * 0.9, bx + dx * 0.25 - nx * wid, by + dy * 0.25 - ny * wid, bx, by);
  c.closePath();
  c.fillStyle = lin(c, bx, by, tx, ty, [[0, base], [1, tip]]); c.fill();
  c.strokeStyle = "rgba(0,0,0,.22)"; c.lineWidth = 0.7; c.stroke();
  if (rib) { c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 0.6; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + dx * 0.92, by + dy * 0.92); c.stroke(); }
}
function bird3(c: C2, w: number, h: number, ph: number, col: BirdCol, sz = 1) {
  c.save(); c.translate(w / 2 - 2, h / 2); c.scale(sz, sz); c.lineJoin = "round"; c.lineCap = "round";
  // wingbeat: a strong downstroke (spread wide, flat), a quick folding upstroke (shorter span, tips swept back)
  const s = Math.sin(TAU * ph), cyc = ph < 0.55 ? ph / 0.55 : (ph - 0.55) / 0.45;
  const lift = ph < 0.55 ? Math.sin(Math.PI * cyc) * 0.0 + (0.9 - 1.8 * cyc) : -0.9 + 1.8 * cyc;       // +0.9 raised .. -0.9 lowered
  const span = 60 * (0.42 + 0.58 * Math.cos(lift * 0.95)), fold = 0.5 + 0.5 * Math.abs(lift), tipLag = lift * 7;
  void s;
  // tail
  for (let i = -3; i <= 3; i++) { const a = i * 0.11 + lift * 0.02; feather(c, -20, i * 1.2, -50 - (3 - Math.abs(i)) * 1.5, Math.sin(a) * 30, 3.2, col.tail, col.tip, false); }
  for (const side of [-1, 1] as const) {
    const sh = { x: 6, y: side * 6 }, wr = { x: -2 - tipLag * 0.2, y: side * span * 0.46 }, tip = { x: -8 - tipLag - 6 * fold, y: side * span };
    // secondaries along the arm, primaries fanned from the wrist
    for (let i = 0; i < 9; i++) { const t = i / 8, bx = lerp(sh.x - 2, wr.x - 3, t), by = lerp(sh.y, wr.y, t); feather(c, bx, by, bx - 23 + t * 3 - fold * 3, by + side * (2 + t * 2) + side * (1 - t) * 2, 5, col.wing, col.tip); }
    for (let i = 0; i < 8; i++) { const t = i / 7, a = lerp(0.12, 0.88, t), tx = lerp(wr.x - 22, tip.x - 3 - fold * 6, t) - (7 - i) * 1.2, ty = lerp(wr.y + side * 3, tip.y - side * 2, Math.pow(t, 0.9)) + side * (t * 6); feather(c, wr.x - 2 + a * 3, wr.y - side * 1 + side * t * 2, tx, ty, 4.4, col.wing, col.tip); }
    // coverts: two overlapping rows of short rounded feathers along the arm
    for (let k = 0; k < 2; k++) for (let i = 0; i < 9 - k; i++) { const t = i / 8, bx = lerp(sh.x + 1, wr.x + 1, t), by = lerp(sh.y, wr.y, t) - side * (k * -0.8); feather(c, bx + 3, by, bx - 11 + k * 3, by + side * (1.5 + t * 2.5), 3.6, col.cover, col.wing, false); }
    // leading edge
    c.strokeStyle = col.cover; c.lineWidth = 3.4; c.beginPath(); c.moveTo(sh.x + 3, sh.y); c.quadraticCurveTo((sh.x + wr.x) / 2 + 3, (sh.y + wr.y) / 2, wr.x + 1, wr.y); c.stroke();
    c.strokeStyle = "rgba(0,0,0,.2)"; c.lineWidth = 0.8; c.stroke();
  }
  // body
  c.beginPath(); c.moveTo(24, 0); c.bezierCurveTo(22, -9, 6, -11.5, -8, -9.5); c.bezierCurveTo(-18, -7, -24, -3, -25, 0); c.bezierCurveTo(-24, 3, -18, 7, -8, 9.5); c.bezierCurveTo(6, 11.5, 22, 9, 24, 0); c.closePath();
  c.fillStyle = lin(c, 0, -10, 0, 10, [[0, col.body], [0.55, col.body], [1, col.belly]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1; c.stroke();
  if (col.bar) { c.fillStyle = col.bar; c.beginPath(); c.ellipse(-4, 0, 3, 8.4, 0, 0, TAU); c.fill(); }
  c.strokeStyle = "rgba(0,0,0,.14)"; c.lineWidth = 0.7; for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(-24 + i * 4, 0, 8.4 - Math.abs(i - 3) * 0.8, -1.2, 1.2); c.stroke(); }
  c.fillStyle = "rgba(255,255,255,.16)"; c.beginPath(); c.ellipse(-2, -4.6, 15, 2.6, 0, 0, TAU); c.fill();
  // head + beak + eyes
  c.beginPath(); c.arc(24, 0, 7.6, 0, TAU); c.fillStyle = rad(c, 22, -3, 1, 9, [[0, col.head], [1, col.body]]); c.fill(); c.stroke();
  if (col.patch) { c.fillStyle = col.patch; c.beginPath(); c.ellipse(28, 0, 4.2, 5.6, 0, 0, TAU); c.fill(); }
  c.fillStyle = col.beak ?? "#d6932a"; c.beginPath(); c.moveTo(30, -2.4); c.lineTo(39, 0); c.lineTo(30, 2.4); c.closePath(); c.fill(); c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 0.7; c.stroke();
  for (const sd of [-1, 1]) { c.fillStyle = "#070707"; c.beginPath(); c.arc(25.5, sd * 5.2, 1.5, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.85)"; c.beginPath(); c.arc(26, sd * 5.2 - 0.5, 0.45, 0, TAU); c.fill(); }
  c.restore();
}
const birdPainter3 = (col: BirdCol, sz = 1): Painter => (c, w, h, ph) => bird3(c, w, h, ph, col, sz);
const BIRDS3: Record<string, BirdCol> = {
  sparrow: { body: "#8f6b46", head: "#a7835c", wing: "#6b4c30", cover: "#9a7650", tip: "#3d2a1b", belly: "#d8c4a4", tail: "#6b4c30", bar: "rgba(60,40,25,.4)" },
  swallow: { body: "#1f4478", head: "#23508c", wing: "#14305a", cover: "#1d3f70", tip: "#08142c", belly: "#efe6d6", tail: "#14305a", patch: "#b8452e", beak: "#2a2a2a" },
  dove: { body: "#c4c8d0", head: "#d4d7de", wing: "#aab0bb", cover: "#c5cad3", tip: "#5f6674", belly: "#f3f3f6", tail: "#aab0bb", beak: "#8a8a8a" },
  robin: { body: "#7a5c3c", head: "#8a6a46", wing: "#5d4630", cover: "#7c5f40", tip: "#2f2216", belly: "#e8c0a0", tail: "#5d4630", patch: "#e5662c", beak: "#2c2a28" },
};

// ───────────────────────────────────────── butterflies: forewing + hindwing, veins, dark border with pale dots
type Wing = { a: string; b: string; edge: string; dot: string; vein?: string; band?: string };
function butterfly3(c: C2, w: number, h: number, ph: number, col: Wing, sz = 1) {
  c.save(); c.translate(w / 2 + 2, h / 2); c.scale(sz, sz); c.lineJoin = "round"; c.lineCap = "round";
  const open = Math.cos(Math.PI * 2 * ph), f = 0.14 + 0.86 * Math.abs(open), up = open < 0 ? 0.85 : 1;
  const wingPaint = (path: () => void, R: number, hind: boolean) => {
    c.beginPath(); path();
    c.fillStyle = lin(c, 0, 0, hind ? -16 : 4, -R, [[0, col.b], [0.55, col.a], [1, col.a]]); c.fill();
    c.save(); c.clip();
    c.strokeStyle = col.edge; c.lineWidth = col.vein ? 9 : 5.5; c.beginPath(); path(); c.stroke();
    if (col.band) { c.strokeStyle = col.band; c.lineWidth = 3; c.globalAlpha = 0.6; c.beginPath(); c.arc(0, -2, R * 0.66, -Math.PI * 0.95, -Math.PI * 0.05); c.stroke(); c.globalAlpha = 1; }
    c.strokeStyle = col.vein ?? "rgba(20,10,5,.3)"; c.lineWidth = 0.8;
    for (let i = 0; i < 5; i++) { const a = -Math.PI * (0.52 + (hind ? 0.34 : 0.08)) - (i / 4) * (hind ? 0.9 : 1.02) + (hind ? 0.5 : 0.35); c.beginPath(); c.moveTo(0, -2); c.lineTo(Math.cos(a) * R * 0.9, -2 + Math.sin(a) * R * 0.9); c.stroke(); }
    c.fillStyle = "rgba(255,255,255,.1)"; const rnd = rng(hind ? 3 : 8); for (let i = 0; i < 46; i++) { c.beginPath(); c.arc(-34 + rnd() * 50, -50 + rnd() * 48, 0.8 + rnd() * 0.7, 0, TAU); c.fill(); }
    c.fillStyle = col.dot; for (const [x, y] of hind ? [[-36, -24], [-38, -34], [-32, -41], [-24, -40], [-17, -34]] : [[12, -45], [5, -50], [-5, -49], [-13, -43], [-17, -35], [-17, -27]]) { c.beginPath(); c.arc(x, y, 1.7, 0, TAU); c.fill(); }
    c.restore();
    c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 1; c.beginPath(); path(); c.stroke();
  };
  for (const side of [-1, 1] as const) {
    c.save(); c.scale(up * (1 - (1 - f) * 0.12), side * f);
    // hindwing under the forewing
    wingPaint(() => { c.moveTo(-1, -2); c.bezierCurveTo(-10, -8, -28, -12, -38, -22); c.bezierCurveTo(-44, -30, -42, -42, -34, -44); c.bezierCurveTo(-26, -46, -20, -38, -14, -36); c.bezierCurveTo(-8, -30, -4, -16, 0, -4); c.closePath(); }, 46, true);
    wingPaint(() => { c.moveTo(4, -2); c.bezierCurveTo(14, -14, 20, -34, 14, -50); c.bezierCurveTo(8, -56, -4, -54, -12, -48); c.bezierCurveTo(-20, -42, -24, -30, -20, -24); c.bezierCurveTo(-16, -14, -8, -6, -2, -2); c.closePath(); }, 54, false);
    c.restore();
  }
  // body: abdomen, thorax, head, club antennae
  c.fillStyle = "#241a12"; c.beginPath(); c.ellipse(-12, 0, 13, 2.5, 0, 0, TAU); c.fill();
  c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 0.6; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-4 - i * 3.6, -2.2); c.lineTo(-4 - i * 3.6, 2.2); c.stroke(); }
  c.fillStyle = rad(c, 3, -1, 0.5, 5, [[0, "#6a5236"], [1, "#2a1d12"]]); c.beginPath(); c.ellipse(3, 0, 6.2, 3.7, 0, 0, TAU); c.fill();
  c.fillStyle = "#1c130c"; c.beginPath(); c.arc(11, 0, 3.1, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.arc(11.4, -1.1, 0.7, 0, TAU); c.fill();
  c.strokeStyle = "#241a12"; c.lineWidth = 0.9; const wob = Math.sin(TAU * ph * 2) * 1.2;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(12, s * 1.2); c.quadraticCurveTo(20, s * (5 + wob), 27, s * (11 + wob)); c.stroke(); c.fillStyle = "#241a12"; c.beginPath(); c.arc(27.4, s * (11.3 + wob), 1.5, 0, TAU); c.fill(); }
  c.restore();
}
const butterflyPainter3 = (col: Wing, sz = 1): Painter => (c, w, h, ph) => butterfly3(c, w, h, ph, col, sz);
const WINGS3: Record<string, Wing> = {
  monarch: { a: "#ee7d12", b: "#ffbe4a", edge: "#14100e", dot: "#fff6dc", vein: "rgba(20,12,8,.8)" },
  blue: { a: "#2c6bd2", b: "#8fc2ff", edge: "#0b1736", dot: "#eaf3ff", band: "#bfe0ff" },
  yellow: { a: "#f0cf2c", b: "#fff4a4", edge: "#3e300d", dot: "#e0782a", band: "#ffe56a" },
  white: { a: "#f1eee6", b: "#ffffff", edge: "#6f6e66", dot: "#2f2f2a", vein: "rgba(60,60,50,.35)" },
  pink: { a: "#e0589c", b: "#ffc6de", edge: "#431030", dot: "#fff1f7", band: "#ff9ec6" },
};

// ───────────────────────────────────────── ladybird: split wing case that opens a hair as it walks
const ladybird: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2 - 3, h / 2); c.lineCap = "round"; c.lineJoin = "round";
  const walk = TAU * ph;
  c.strokeStyle = "#16100d"; c.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
    const k = Math.sin(walk * 1 + i * 2.1 + (side > 0 ? Math.PI : 0)), x0 = 6 - i * 7;
    c.beginPath(); c.moveTo(x0, side * 8); c.lineTo(x0 + k * 3.2 + (1 - i) * 1.5, side * 13); c.lineTo(x0 + k * 3.6 + (1 - i) * 3.5, side * 15.5); c.stroke();
  }
  c.lineWidth = 1; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(16.5, s * 2.2); c.quadraticCurveTo(21, s * (5 + Math.sin(walk * 2) * 0.8), 23, s * (8 + Math.sin(walk * 2))); c.stroke(); }
  const open = 0.5 + 0.5 * Math.sin(walk * 2);
  c.fillStyle = "#14100d"; c.beginPath(); c.ellipse(-0.5, 0, 12.4, 9.2, 0, 0, TAU); c.fill();
  for (const side of [-1, 1]) {
    c.save(); c.scale(1, side); c.translate(0, open * 0.5);
    c.beginPath(); c.moveTo(11, 0.5); c.bezierCurveTo(10, -9.4, -7, -11.2, -13.6, -2); c.bezierCurveTo(-14, -0.5, -13, 0.5, -12, 0.5); c.closePath();
    c.fillStyle = rad(c, -2, -5, 1, 14, [[0, "#ff5f35"], [0.55, "#d6301a"], [1, "#8f1409"]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 0.8; c.stroke();
    c.fillStyle = "#17110e"; for (const [x, y, r] of [[-1, -6.5, 1.9], [-8, -4.6, 1.6], [3.6, -3.2, 1.5]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    c.restore();
  }
  c.fillStyle = "#17110e"; c.beginPath(); c.arc(-14.2, 0, 1.2, 0, TAU); c.fill(); c.beginPath(); c.arc(-1, 0, 1.9, 0, TAU); c.fill();
  c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.ellipse(-2, -6.3, 5, 1.8, -0.3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-4, -3, 2, 0.8, 0, 0, TAU); c.fill();
  // pronotum with its pale marks, head
  c.beginPath(); c.moveTo(14.5, -5.6); c.quadraticCurveTo(10.5, -7, 10.5, 0); c.quadraticCurveTo(10.5, 7, 14.5, 5.6); c.quadraticCurveTo(18.5, 3, 18.5, 0); c.quadraticCurveTo(18.5, -3, 14.5, -5.6); c.closePath();
  c.fillStyle = "#17110e"; c.fill();
  c.fillStyle = "#f6efe0"; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(15.5, s * 3.6, 2.2, 1.3, s * 0.5, 0, TAU); c.fill(); }
  c.beginPath(); c.arc(19.6, 0, 3.2, -1.3, 1.3); c.fillStyle = "#17110e"; c.fill();
  c.restore();
};

// ───────────────────────────────────────── grasshopper (side view): jointed legs, folded wing, long antennae
const grasshopper: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2 - 1, h / 2 + 7); c.lineCap = "round"; c.lineJoin = "round";
  const t = TAU * ph, br = Math.sin(t) * 0.5, an = Math.sin(t) * 0.12;
  const dark = "#3f5420", mid = "#7da232", lite = "#b9d65a";
  // antennae: thin, long, swaying
  c.strokeStyle = "#566b2a"; c.lineWidth = 0.9;
  for (const k of [0, 1]) { c.beginPath(); c.moveTo(35, -18 + k * 1.2); c.quadraticCurveTo(46, -33 + Math.sin(t + k) * 4, 60 + k * 2, -32 + Math.sin(t * 1.3 + k * 2) * 6 + an * 20); c.stroke(); }
  // legs: the far side first (darker), then the near side
  const leg = (x: number, y: number, pts: [number, number][], wdt: number, col: string) => { c.strokeStyle = col; c.lineWidth = wdt; c.beginPath(); c.moveTo(x, y); for (const [dx, dy] of pts) c.lineTo(x + dx, y + dy); c.stroke(); };
  leg(8, -6, [[8, 9], [10, 15]], 1.8, "#35471a"); leg(21, -6, [[-4, 9], [-10, 15]], 1.8, "#35471a");
  leg(-10, -6, [[-18, -14], [-34, 2], [-40, 3]], 3.2, "#35471a");
  // near hind leg: big femur (thicker), serrated edge, long tibia with spines, folded for the jump
  c.fillStyle = lin(c, -10, -22, -34, 2, [[0, mid], [1, dark]]); c.beginPath(); c.moveTo(-8, -9); c.bezierCurveTo(-18, -26, -32, -20, -36, 0); c.bezierCurveTo(-30, -8, -20, -12, -12, -3); c.closePath(); c.fill(); c.strokeStyle = "rgba(15,25,5,.55)"; c.lineWidth = 0.9; c.stroke();
  c.strokeStyle = "rgba(20,30,5,.45)"; c.lineWidth = 0.7; for (let i = 0; i < 8; i++) { const u = i / 7, x = lerp(-12, -32, u), y = lerp(-8, -22, Math.sin(u * 3.0) * 0.7) - 0.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.2, y + 3); c.stroke(); }
  leg(-36, 0, [[3, 5], [13, 10], [17, 11]], 2.1, "#566b2a");
  c.strokeStyle = "#2c3a14"; c.lineWidth = 0.8; for (let i = 0; i < 6; i++) { const x = -33 + i * 2.8, y = 3 + i * 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 0.5, y + 2.6); c.stroke(); }
  leg(7, -5, [[10, 9], [13, 16]], 2.1, "#566b2a"); leg(20, -5, [[-6, 9], [-13, 16]], 2.1, "#566b2a");
  // abdomen (segmented), thorax, folded wing
  c.beginPath(); c.moveTo(24, -15); c.bezierCurveTo(14, -24, -12, -23 - br, -30, -9); c.bezierCurveTo(-34, -5, -32, -2, -28, -2); c.bezierCurveTo(-12, 3, 12, 0, 24, -6); c.closePath();
  c.fillStyle = lin(c, 0, -24, 0, 2, [[0, lite], [0.5, mid], [1, "#a8c24c"]]); c.fill(); c.strokeStyle = "rgba(20,30,5,.55)"; c.lineWidth = 1; c.stroke();
  c.save(); c.clip(); c.strokeStyle = "rgba(25,40,5,.35)"; c.lineWidth = 0.8; for (let i = 0; i < 9; i++) { const x = -26 + i * 4.2; c.beginPath(); c.moveTo(x, -23); c.quadraticCurveTo(x - 1.4, -12, x - 0.4, 1); c.stroke(); }
  c.fillStyle = "rgba(60,40,10,.35)"; c.beginPath(); c.ellipse(4, -19, 24, 3.4, -0.07, 0, TAU); c.fill(); c.restore();
  c.beginPath(); c.moveTo(18, -19); c.bezierCurveTo(4, -26, -22, -24, -42, -10); c.bezierCurveTo(-26, -13, -4, -12, 18, -15); c.closePath(); c.fillStyle = "rgba(150,170,80,.65)"; c.fill(); c.strokeStyle = "rgba(40,55,10,.6)"; c.lineWidth = 0.8; c.stroke();
  c.strokeStyle = "rgba(40,55,10,.35)"; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(14 - i * 7, -18); c.lineTo(8 - i * 8, -13); c.stroke(); }
  // head: tall face, big eye, mandible
  c.beginPath(); c.moveTo(24, -19); c.bezierCurveTo(33, -23, 41, -17, 41, -8); c.bezierCurveTo(40, -2, 34, 0, 29, -3); c.bezierCurveTo(24, -6, 22, -14, 24, -19); c.closePath();
  c.fillStyle = lin(c, 24, -22, 40, 0, [[0, lite], [1, mid]]); c.fill(); c.strokeStyle = "rgba(20,30,5,.55)"; c.lineWidth = 1; c.stroke();
  c.fillStyle = rad(c, 32, -15, 0.5, 6.5, [[0, "#d9b25a"], [1, "#4a3a14"]]); c.beginPath(); c.ellipse(32, -14.5, 5.2, 6.4, 0.2, 0, TAU); c.fill();
  c.fillStyle = "#0b0f05"; c.beginPath(); c.ellipse(32.8, -14.5, 2.2, 3, 0, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(31.8, -16.4, 0.9, 0, TAU); c.fill();
  c.strokeStyle = "rgba(25,35,5,.6)"; c.lineWidth = 1; c.beginPath(); c.moveTo(37, -6); c.lineTo(41, -5); c.stroke();
  c.restore();
};

// ───────────────────────────────────────── registry: the second pass's species with the redrawn ones swapped in
const swap = (id: string, paint: Painter): [string, Species] => [id, { ...BASE[id], paint }];
export const SPECIES: Record<string, Species> = {
  ...BASE,
  ...Object.fromEntries([
    swap("whale", whale), swap("shark", shark), swap("dolphin", dolphin), swap("turtle", turtle),
    swap("bird_sparrow", birdPainter3(BIRDS3.sparrow, 1.0)), swap("bird_swallow", birdPainter3(BIRDS3.swallow, 1.0)), swap("bird_dove", birdPainter3(BIRDS3.dove, 1.08)), swap("bird_robin", birdPainter3(BIRDS3.robin, 0.92)),
    swap("butterfly_monarch", butterflyPainter3(WINGS3.monarch)), swap("butterfly_blue", butterflyPainter3(WINGS3.blue)), swap("butterfly_yellow", butterflyPainter3(WINGS3.yellow)), swap("butterfly_white", butterflyPainter3(WINGS3.white)), swap("butterfly_pink", butterflyPainter3(WINGS3.pink)),
    swap("ladybird", ladybird), swap("grasshopper", grasshopper),
  ]),
};
export const paintSheet = (s: Species, make: (w: number, h: number) => HTMLCanvasElement) => paintSheetBase(s, make);
