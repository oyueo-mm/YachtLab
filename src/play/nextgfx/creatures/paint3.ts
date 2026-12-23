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
      // forked tail with a longer upper lobe, broadening as it swings
      const sw = 0.7 + 0.3 * Math.abs(Math.sin(TAU * (ph - 0.8)));
      c.beginPath(); c.moveTo(4, -2);
      c.bezierCurveTo(-fl * 0.2, -fl * 0.18 * sw, -fl * 0.5, -fl * 0.42 * sw, -fl * 0.98, -fl * 0.5 * sw);
      c.bezierCurveTo(-fl * 0.72, -fl * 0.2 * sw, -fl * 0.58, -fl * 0.06, -fl * 0.54, 0);
      c.bezierCurveTo(-fl * 0.58, fl * 0.06, -fl * 0.62, fl * 0.2 * sw, -fl * 0.74, fl * 0.34 * sw);
      c.bezierCurveTo(-fl * 0.46, fl * 0.26 * sw, -fl * 0.2, fl * 0.12 * sw, 4, 2);
      c.closePath();
      c.fillStyle = lin(c, 0, -fl * 0.3, -fl, 0, [[0, o.flank], [1, o.edge]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.34)"; c.lineWidth = 1.1; c.stroke();
      c.strokeStyle = "rgba(255,255,255,.14)"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(0, 0); c.lineTo(-fl * 0.8, -fl * 0.4 * sw); c.stroke();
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
  tail: { kind: "shark", len: 78 },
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
  c.save(); c.translate(w / 2 - 4, h / 2); c.scale(0.9, 0.9); c.lineCap = "round"; c.lineJoin = "round";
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
  c.save(); c.translate(w / 2 - 3, h / 2 + 8); c.scale(0.76, 0.76); c.lineCap = "round"; c.lineJoin = "round";
  const t = TAU * ph, br = Math.sin(t) * 0.5;
  const dark = "#3f5420", mid = "#7da232", lite = "#b9d65a";
  const limb = (pts: [number, number][], wdt: number, col: string) => { c.strokeStyle = col; c.lineWidth = wdt; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) c.lineTo(x, y); c.stroke(); };
  // antennae: thin, swaying, inside the cell
  c.strokeStyle = "#566b2a"; c.lineWidth = 1;
  for (const k of [0, 1]) { c.beginPath(); c.moveTo(38, -18 + k * 1.2); c.quadraticCurveTo(48, -30 + Math.sin(t + k) * 3, 58 + k * 1.5, -28 + Math.sin(t * 1.3 + k * 2) * 4); c.stroke(); }
  // far legs (darker)
  limb([[8, -6], [14, 4], [15, 12]], 1.9, "#35471a"); limb([[21, -6], [17, 4], [11, 12]], 1.9, "#35471a");
  limb([[-8, -9], [-34, -17], [-12, 3], [-6, 6]], 3, "#35471a");
  // body: abdomen, thorax
  c.beginPath(); c.moveTo(28, -15); c.bezierCurveTo(14, -25, -12, -24 - br, -34, -9); c.bezierCurveTo(-39, -4, -37, -1, -32, -1); c.bezierCurveTo(-12, 3, 14, 0, 28, -6); c.closePath();
  c.fillStyle = lin(c, 0, -24, 0, 2, [[0, lite], [0.5, mid], [1, "#a8c24c"]]); c.fill(); c.strokeStyle = "rgba(20,30,5,.6)"; c.lineWidth = 1.2; c.stroke();
  c.save(); c.clip(); c.strokeStyle = "rgba(25,40,5,.35)"; c.lineWidth = 0.9; for (let i = 0; i < 10; i++) { const x = -31 + i * 4.4; c.beginPath(); c.moveTo(x, -24); c.quadraticCurveTo(x - 1.4, -12, x - 0.4, 2); c.stroke(); }
  c.fillStyle = "rgba(60,40,10,.35)"; c.beginPath(); c.ellipse(2, -20, 27, 3.4, -0.07, 0, TAU); c.fill(); c.restore();
  // folded wing over the back, with veins
  c.beginPath(); c.moveTo(22, -19); c.bezierCurveTo(6, -27, -24, -25, -44, -9); c.bezierCurveTo(-28, -13, -4, -12, 22, -14); c.closePath(); c.fillStyle = "rgba(150,172,80,.7)"; c.fill(); c.strokeStyle = "rgba(40,55,10,.65)"; c.lineWidth = 0.9; c.stroke();
  c.strokeStyle = "rgba(40,55,10,.4)"; c.lineWidth = 0.7; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(18 - i * 8, -19 + i * 0.5); c.lineTo(10 - i * 8.5, -14); c.stroke(); }
  // near legs: the hind leg is built from the hip: thick femur back along the body, knee behind, tibia folded forward and down to the foot
  const hip: [number, number] = [-8, -9], knee: [number, number] = [-36, -18];
  c.beginPath(); c.moveTo(hip[0] + 2, hip[1] - 3); c.quadraticCurveTo(-20, -27, knee[0], knee[1] - 2); c.lineTo(knee[0] + 2, knee[1] + 4); c.quadraticCurveTo(-18, -8, hip[0] - 2, hip[1] + 4); c.closePath();
  c.fillStyle = lin(c, -8, -26, -30, -6, [[0, mid], [1, dark]]); c.fill(); c.strokeStyle = "rgba(15,25,5,.6)"; c.lineWidth = 1; c.stroke();
  c.strokeStyle = "rgba(20,30,5,.5)"; c.lineWidth = 0.8; for (let i = 1; i < 8; i++) { const u = i / 8, x = lerp(hip[0], knee[0], u), y = lerp(hip[1], knee[1], u) - Math.sin(u * Math.PI) * 7; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 0.6, y + 3.4); c.stroke(); }
  limb([knee, [-22, -6], [-10, 4], [-4, 7]], 2.3, "#566b2a");
  c.strokeStyle = "#2c3a14"; c.lineWidth = 0.9; for (let i = 0; i < 6; i++) { const u = (i + 1) / 7, x = lerp(knee[0], -10, u), y = lerp(knee[1], 4, u); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.4, y + 2.4); c.stroke(); }
  limb([[9, -5], [18, 6], [20, 14]], 2.2, "#566b2a"); limb([[22, -5], [15, 6], [9, 14]], 2.2, "#566b2a");
  // head: tall face, big compound eye, mandible
  c.beginPath(); c.moveTo(28, -19); c.bezierCurveTo(37, -23, 45, -17, 45, -8); c.bezierCurveTo(44, -2, 38, 0, 33, -3); c.bezierCurveTo(28, -6, 26, -14, 28, -19); c.closePath();
  c.fillStyle = lin(c, 28, -22, 44, 0, [[0, lite], [1, mid]]); c.fill(); c.strokeStyle = "rgba(20,30,5,.6)"; c.lineWidth = 1.1; c.stroke();
  c.fillStyle = rad(c, 36, -15, 0.5, 7, [[0, "#d9b25a"], [1, "#4a3a14"]]); c.beginPath(); c.ellipse(36, -14.5, 5.6, 6.8, 0.2, 0, TAU); c.fill();
  c.fillStyle = "#0b0f05"; c.beginPath(); c.ellipse(36.8, -14.5, 2.3, 3.2, 0, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.85)"; c.beginPath(); c.arc(35.8, -16.6, 0.95, 0, TAU); c.fill();
  c.strokeStyle = "rgba(25,35,5,.65)"; c.lineWidth = 1.1; c.beginPath(); c.moveTo(41, -6); c.lineTo(45, -5); c.stroke();
  c.restore();
};

// ───────────────────────────────────────── fish (side view): a body profile per species, fins with rays, scales, patterns
type Band = { u: number; w: number; col: string; edge?: string };
type FishDef = {
  len: number; th: number; top: number; bot: number; peak: number; stalk: number;
  body: [string, string, string]; fin: string; finEdge: string;
  dorsal: { u0: number; u1: number; h: number; peak?: number; tail?: number }; anal: { u0: number; u1: number; h: number };
  fork: number; tail: number; eye: { u: number; r: number; iris: string };
  bands?: Band[]; spots?: string; glow?: string; lateral?: string; hump?: number; beak?: boolean; stripesH?: string; mask?: Band;
};
function fish3(c: C2, w: number, h: number, ph: number, f: FishDef) {
  c.save(); c.translate(w / 2 - f.len * 0.04, h / 2); c.lineJoin = "round"; c.lineCap = "round";
  const L = f.len, T = f.th, N = 36, amp = T * 0.2;
  const aexp = Math.log(0.5) / Math.log(f.peak);
  const half = (u: number, k: number) => Math.max(T * f.stalk * 0.5, T * k * Math.pow(Math.sin(Math.PI * Math.pow(u, aexp)), 0.85) * (1 - 0.3 * u * u)) + (u < 0.12 ? T * 0.09 * (1 - u / 0.12) : 0);
  const hump = (u: number) => (f.hump ?? 0) * T * Math.exp(-Math.pow((u - 0.14) / 0.1, 2));
  const sy = (u: number) => amp * Math.pow(u, 1.5) * Math.sin(TAU * (ph - u * 1.0));
  const X = (u: number) => L / 2 - u * L;
  const topP = (u: number) => ({ x: X(u), y: sy(u) - half(u, f.top) - hump(u) });
  const botP = (u: number) => ({ x: X(u), y: sy(u) + half(u, f.bot) });
  const sp = (u: number) => ({ x: X(u), y: sy(u) });
  const col = (u: number) => u;
  void col;
  const finShape = (pts: { x: number; y: number }[], base: { x: number; y: number }[]) => {
    c.beginPath(); c.moveTo(base[0].x, base[0].y); for (const q of pts) c.lineTo(q.x, q.y);
    c.lineTo(base[base.length - 1].x, base[base.length - 1].y); for (let i = base.length - 2; i >= 0; i--) c.lineTo(base[i].x, base[i].y); c.closePath();
    c.fillStyle = f.fin; c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1; c.strokeStyle = f.finEdge; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 0.7;
    for (let i = 1; i < pts.length - 1; i++) { const b = base[Math.min(base.length - 1, Math.round((i / (pts.length - 1)) * (base.length - 1)))]; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(pts[i].x, pts[i].y); c.stroke(); }
  };
  // caudal fin
  {
    const e = sp(1), b = sp(0.93), ang = Math.atan2(e.y - b.y, e.x - b.x) + Math.sin(TAU * (ph - 1.2)) * 0.3, tl = f.tail, tw = T * (0.5 + f.fork * 0.22);
    c.save(); c.translate(e.x, e.y); c.rotate(ang);
    c.beginPath(); c.moveTo(1, -T * 0.06);
    c.bezierCurveTo(tl * 0.35, -tw * 0.45, tl * 0.85, -tw * 1.0, tl, -tw);
    c.quadraticCurveTo(tl * (1 - f.fork * 0.55), 0, tl, tw);
    c.bezierCurveTo(tl * 0.85, tw * 1.0, tl * 0.35, tw * 0.45, 1, T * 0.06); c.closePath();
    c.fillStyle = lin(c, 0, 0, tl, 0, [[0, f.body[1]], [0.35, f.fin], [1, f.fin]]); c.globalAlpha = 0.92; c.fill(); c.globalAlpha = 1; c.strokeStyle = f.finEdge; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.28)"; c.lineWidth = 0.7; for (let k = -5; k <= 5; k++) { c.beginPath(); c.moveTo(2, k * T * 0.01); c.lineTo(tl * (1 - Math.abs(k) * f.fork * 0.055), k * tw * 0.19); c.stroke(); }
    c.restore();
  }
  // dorsal + anal fins
  {
    const d = f.dorsal, n = 18, base: { x: number; y: number }[] = [], pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) { const u = lerp(d.u0, d.u1, i / n), t = i / n, pk = d.peak ?? 0.4, shape = Math.pow(Math.sin(Math.PI * Math.pow(t, Math.log(0.5) / Math.log(pk))), 0.8), tp = topP(u); base.push({ x: tp.x, y: tp.y + 1 }); pts.push({ x: tp.x - (d.tail ?? 0) * t * T * 0.5, y: tp.y - d.h * T * (shape * 0.9 + 0.1 * (1 - t)) * (i === 0 || i === n ? 0.3 : 1) }); }
    finShape(pts, base);
    const a = f.anal, base2: { x: number; y: number }[] = [], pts2: { x: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) { const u = lerp(a.u0, a.u1, i / n), t = i / n, shape = Math.sin(Math.PI * t) * 0.85 + 0.15 * (1 - t), bp = botP(u); base2.push({ x: bp.x, y: bp.y - 1 }); pts2.push({ x: bp.x, y: bp.y + a.h * T * shape * (i === 0 || i === n ? 0.3 : 1) }); }
    finShape(pts2, base2);
  }
  // body
  const top: { x: number; y: number }[] = [], bot: { x: number; y: number }[] = [];
  for (let i = 0; i <= N; i++) { top.push(topP(i / N)); bot.push(botP(i / N)); }
  const outline = [...top, ...bot.reverse()];
  bot.reverse();
  c.beginPath(); smooth(c, outline, true);
  c.fillStyle = lin(c, 0, -T * 0.6, 0, T * 0.6, [[0, f.body[0]], [0.5, f.body[1]], [1, f.body[2]]]); c.fill();
  c.save(); c.clip();
  const bandPath = (b: Band, grow: number) => { const u0 = b.u - b.w / 2 - grow, u1 = b.u + b.w / 2 + grow; c.beginPath(); for (let i = 0; i <= 10; i++) { const q = topP(lerp(u0, u1, i / 10)); i ? c.lineTo(q.x, q.y - 3) : c.moveTo(q.x, q.y - 3); } for (let i = 10; i >= 0; i--) { const q = botP(lerp(u0, u1, i / 10)); c.lineTo(q.x, q.y + 3); } c.closePath(); };
  for (const b of f.bands ?? []) { if (b.edge) { bandPath(b, 0.012); c.fillStyle = b.edge; c.fill(); } bandPath(b, 0); c.fillStyle = b.col; c.fill(); }
  if (f.mask) { const b = f.mask; bandPath(b, 0); c.fillStyle = b.col; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1; }
  // scales: overlapping scallops in staggered rows, pale on top
  { const sr = Math.max(2.6, T * 0.075); c.lineWidth = 0.8; for (let row = -7; row <= 7; row++) for (let u = 0.12; u < 0.9; u += sr / L * 1.5) { const q = sp(u), x = q.x + (row & 1 ? sr * 0.7 : 0), y = q.y + row * sr * 0.75; if (y < topP(u).y + 2 || y > botP(u).y - 2) continue; c.beginPath(); c.arc(x, y, sr * 0.62, -1.2, 1.2); c.strokeStyle = "rgba(255,255,255,.16)"; c.stroke(); c.beginPath(); c.arc(x - 0.8, y + 0.6, sr * 0.62, -1, 1); c.strokeStyle = "rgba(0,0,0,.09)"; c.stroke(); } }
  if (f.spots) { c.fillStyle = f.spots; for (let i = 0; i < 12; i++) { const q = sp(0.2 + (i % 6) * 0.1); c.beginPath(); c.arc(q.x, q.y + (i % 2 ? 1 : -1) * T * (0.1 + (i % 3) * 0.06), T * 0.04, 0, TAU); c.fill(); } }
  if (f.glow) for (let i = 0; i < 6; i++) { const q = sp(0.28 + i * 0.09); c.fillStyle = rad(c, q.x, q.y + T * 0.27, 0, T * 0.15, [[0, f.glow], [1, "rgba(0,0,0,0)"]]); c.beginPath(); c.arc(q.x, q.y + T * 0.27, T * 0.15, 0, TAU); c.fill(); }
  if (f.lateral) { c.strokeStyle = f.lateral; c.lineWidth = 1.2; c.beginPath(); smooth(c, Array.from({ length: 26 }, (_, i) => { const u = 0.22 + (i / 25) * 0.7, q = sp(u); return { x: q.x, y: q.y - T * 0.04 }; }), false); c.stroke(); }
  // lit back and shaded belly
  c.fillStyle = lin(c, 0, -T * 0.6, 0, T * 0.05, [[0, "rgba(255,255,255,.4)"], [1, "rgba(255,255,255,0)"]]); c.fillRect(-L, -T, L * 2, T * 1.1);
  c.fillStyle = lin(c, 0, T * 0.05, 0, T * 0.6, [[0, "rgba(0,0,40,0)"], [1, "rgba(0,0,40,.26)"]]); c.fillRect(-L, 0, L * 2, T);
  { const g = sp(0.22); c.strokeStyle = "rgba(0,0,0,.22)"; c.lineWidth = 1.3; c.beginPath(); c.arc(g.x + 1, g.y, T * 0.3, 1.9, 4.4); c.stroke(); }
  c.restore();
  c.beginPath(); smooth(c, outline, true); c.strokeStyle = "rgba(0,0,0,.34)"; c.lineWidth = 1.2; c.stroke();
  // pelvic + pectoral fins
  { const q = sp(0.3), b = botP(0.3); c.save(); c.translate(b.x, b.y - 2); c.rotate(0.6 + Math.sin(TAU * ph * 2) * 0.12); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-T * 0.18, T * 0.32, -T * 0.38, T * 0.44); c.quadraticCurveTo(-T * 0.2, T * 0.12, 0, -2); c.closePath(); c.fillStyle = f.fin; c.fill(); c.strokeStyle = f.finEdge; c.lineWidth = 0.8; c.stroke(); c.restore(); void q; }
  { const q = sp(0.24); c.save(); c.translate(q.x, q.y + T * 0.08); c.rotate(0.35 + Math.sin(TAU * ph * 2) * 0.26); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-T * 0.3, T * 0.2, -T * 0.66, T * 0.3); c.quadraticCurveTo(-T * 0.36, T * 0.02, 0, -T * 0.05); c.closePath(); c.fillStyle = f.fin; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1; c.strokeStyle = f.finEdge; c.lineWidth = 0.8; c.stroke(); c.restore(); }
  // mouth and eye
  { const m = sp(0), mt = f.beak ? 0.06 : 0.04; c.strokeStyle = "rgba(50,15,10,.6)"; c.lineWidth = 1.3; c.beginPath(); c.moveTo(m.x, m.y + T * mt); c.quadraticCurveTo(m.x - T * 0.1, m.y + T * (mt + 0.06), m.x - T * 0.22, m.y + T * (mt + 0.03)); c.stroke(); }
  { const q = sp(f.eye.u), er = f.eye.r, ey = q.y - T * 0.08 - (f.hump ? T * 0.03 : 0), ex = q.x;
    c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.arc(ex, ey, er * 1.25, 0, TAU); c.fill();
    c.fillStyle = rad(c, ex, ey, 0, er, [[0, "#fffbe0"], [1, "#e9dfb4"]]); c.beginPath(); c.arc(ex, ey, er, 0, TAU); c.fill();
    c.fillStyle = f.eye.iris; c.beginPath(); c.arc(ex + er * 0.1, ey, er * 0.74, 0, TAU); c.fill();
    c.fillStyle = "#05080c"; c.beginPath(); c.arc(ex + er * 0.14, ey, er * 0.46, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,.95)"; c.beginPath(); c.arc(ex - er * 0.18, ey - er * 0.3, er * 0.2, 0, TAU); c.fill(); c.beginPath(); c.arc(ex + er * 0.28, ey + er * 0.28, er * 0.09, 0, TAU); c.fill(); }
  c.restore();
}
const FISH3: Record<string, FishDef> = {
  fish_clown: { len: 104, th: 50, top: 0.5, bot: 0.5, peak: 0.42, stalk: 0.34, body: ["#f06a10", "#ff8f26", "#ffc276"], fin: "#f2761a", finEdge: "rgba(20,10,5,.75)", dorsal: { u0: 0.2, u1: 0.78, h: 0.34, peak: 0.35 }, anal: { u0: 0.58, u1: 0.8, h: 0.2 }, fork: 0.1, tail: 28, eye: { u: 0.1, r: 6, iris: "#c98a1a" }, bands: [{ u: 0.22, w: 0.08, col: "#fff8ee", edge: "#14100c" }, { u: 0.52, w: 0.1, col: "#fff8ee", edge: "#14100c" }, { u: 0.84, w: 0.05, col: "#fff8ee", edge: "#14100c" }] },
  fish_tang: { len: 108, th: 60, top: 0.5, bot: 0.5, peak: 0.45, stalk: 0.26, body: ["#0a3a9a", "#2a74e0", "#79b4f2"], fin: "#ffd21e", finEdge: "rgba(10,20,60,.7)", dorsal: { u0: 0.14, u1: 0.84, h: 0.2, peak: 0.45 }, anal: { u0: 0.4, u1: 0.84, h: 0.16 }, fork: 0.6, tail: 30, eye: { u: 0.1, r: 6, iris: "#2a5cc0" }, lateral: "rgba(10,20,60,.55)", mask: { u: 0.5, w: 0.5, col: "rgba(8,16,50,.0)" }, spots: "rgba(255,255,255,.0)" },
  fish_butterfly: { len: 98, th: 68, top: 0.5, bot: 0.5, peak: 0.45, stalk: 0.3, body: ["#f2c820", "#ffe45a", "#fff3b2"], fin: "#f1c01e", finEdge: "rgba(60,40,5,.7)", dorsal: { u0: 0.16, u1: 0.84, h: 0.17, peak: 0.55, tail: 0.8 }, anal: { u0: 0.4, u1: 0.84, h: 0.14 }, fork: 0.05, tail: 24, eye: { u: 0.1, r: 6, iris: "#b87a14" }, bands: [{ u: 0.08, w: 0.07, col: "#16120e" }, { u: 0.7, w: 0.05, col: "#16120e" }] },
  fish_parrot: { len: 110, th: 58, top: 0.5, bot: 0.5, peak: 0.4, stalk: 0.3, body: ["#10968c", "#3fc9a6", "#e6b0d4"], fin: "#e57fb6", finEdge: "rgba(60,10,50,.6)", dorsal: { u0: 0.2, u1: 0.84, h: 0.2, peak: 0.4 }, anal: { u0: 0.5, u1: 0.84, h: 0.16 }, fork: 0.2, tail: 28, eye: { u: 0.14, r: 5.6, iris: "#d49a1a" }, hump: 0.12, beak: true, spots: "rgba(255,255,255,.35)", mask: { u: 0.1, w: 0.2, col: "rgba(230,120,190,.45)" } },
  fish_angel: { len: 92, th: 60, top: 0.55, bot: 0.55, peak: 0.45, stalk: 0.26, body: ["#5a3ec0", "#9a78f0", "#e7d9ff"], fin: "#ffb24a", finEdge: "rgba(30,15,70,.7)", dorsal: { u0: 0.2, u1: 0.9, h: 0.36, peak: 0.3, tail: 1.2 }, anal: { u0: 0.3, u1: 0.9, h: 0.3 }, fork: 0.3, tail: 26, eye: { u: 0.1, r: 5.6, iris: "#c43a2a" }, bands: [{ u: 0.34, w: 0.06, col: "#221750", edge: "rgba(255,255,255,.25)" }, { u: 0.6, w: 0.06, col: "#221750", edge: "rgba(255,255,255,.25)" }] },
  fish_sardine: { len: 100, th: 28, top: 0.5, bot: 0.5, peak: 0.42, stalk: 0.36, body: ["#34485f", "#b4c8da", "#f4f8fb"], fin: "#9fb3c8", finEdge: "rgba(20,30,50,.55)", dorsal: { u0: 0.4, u1: 0.55, h: 0.22, peak: 0.4 }, anal: { u0: 0.64, u1: 0.78, h: 0.14 }, fork: 0.9, tail: 24, eye: { u: 0.1, r: 3.6, iris: "#c8c2a0" }, lateral: "rgba(40,60,90,.5)", spots: "rgba(20,40,70,.5)" },
  fish_deep: { len: 106, th: 42, top: 0.5, bot: 0.5, peak: 0.4, stalk: 0.3, body: ["#16264a", "#2f4b7c", "#6aa0c4"], fin: "#27406a", finEdge: "rgba(120,200,255,.5)", dorsal: { u0: 0.3, u1: 0.6, h: 0.26, peak: 0.4 }, anal: { u0: 0.56, u1: 0.8, h: 0.18 }, fork: 0.55, tail: 26, eye: { u: 0.11, r: 7, iris: "#3aa6c8" }, glow: "rgba(150,255,235,.95)", lateral: "rgba(150,230,255,.4)" },
  fish_tuna: { len: 126, th: 48, top: 0.5, bot: 0.5, peak: 0.38, stalk: 0.2, body: ["#0c2248", "#3c78b0", "#e8f1f8"], fin: "#e4c53a", finEdge: "rgba(10,20,40,.6)", dorsal: { u0: 0.3, u1: 0.5, h: 0.3, peak: 0.3 }, anal: { u0: 0.62, u1: 0.78, h: 0.22 }, fork: 0.95, tail: 34, eye: { u: 0.1, r: 5.2, iris: "#b8a040" }, lateral: "rgba(255,255,255,.4)" },
};
const fishPainter3 = (k: string): Painter => (c, w, h, ph) => fish3(c, w, h, ph, FISH3[k]);

// ───────────────────────────────────────── jellyfish (side view, bell toward +x): glowing bell, gonads, ruffled oral arms, beaded tentacles
function jelly3(c: C2, w: number, h: number, ph: number, hue: [number, number, number]) {
  const [r, g, b] = hue, col = (a: number) => `rgba(${r},${g},${b},${a})`, lt = (a: number) => `rgba(${Math.min(255, r + 70)},${Math.min(255, g + 50)},${Math.min(255, b + 40)},${a})`;
  c.save(); c.translate(w / 2, h / 2); c.rotate(Math.PI / 2); c.lineJoin = "round"; c.lineCap = "round";
  const pulse = Math.sin(TAU * ph), bw = 46 * (1 - 0.12 * pulse), bh = 38 * (1 + 0.16 * pulse), y0 = -h * 0.1;
  // fine tentacles: beaded, trailing late against the pulse
  for (let i = 0; i < 14; i++) {
    const x0 = (i - 6.5) * (bw * 0.14), len = 78 + (i * 37 % 5) * 12;
    c.beginPath(); c.moveTo(x0, y0 + 2);
    const pts: [number, number][] = [];
    for (let s = 1; s <= 16; s++) { const v = s / 16; pts.push([x0 * (1 - v * 0.3) + Math.sin(TAU * (ph - v * 0.9) + i * 1.3) * 6 * v - pulse * 3 * v, y0 + 2 + v * len]); c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); }
    c.strokeStyle = col(0.3); c.lineWidth = 1.2; c.stroke();
    c.fillStyle = lt(0.5); for (let s = 3; s < 16; s += 3) { c.beginPath(); c.arc(pts[s][0], pts[s][1], 1.2, 0, TAU); c.fill(); }
  }
  // oral arms: four wavy ribbons
  for (let i = 0; i < 4; i++) {
    const x0 = (i - 1.5) * bw * 0.26, len = 70 + (i % 2) * 14; const L: [number, number][] = [], R: [number, number][] = [];
    for (let s = 0; s <= 14; s++) { const v = s / 14, cx = x0 * (1 - v * 0.2) + Math.sin(TAU * (ph - v * 0.7) + i * 1.9) * 8 * v, wd = (1 - v * 0.6) * (4.5 + Math.sin(v * 22 + i) * 1.4); L.push([cx - wd, y0 + 4 + v * len]); R.push([cx + wd, y0 + 4 + v * len]); }
    c.beginPath(); c.moveTo(L[0][0], L[0][1]); for (const q of L) c.lineTo(q[0], q[1]); for (const q of R.reverse()) c.lineTo(q[0], q[1]); c.closePath();
    c.fillStyle = lin(c, 0, y0, 0, y0 + len, [[0, col(0.62)], [1, col(0.12)]]); c.fill(); c.strokeStyle = lt(0.3); c.lineWidth = 0.8; c.stroke();
  }
  // bell
  c.beginPath(); c.moveTo(-bw, y0); c.bezierCurveTo(-bw, y0 - bh * 1.3, bw, y0 - bh * 1.3, bw, y0);
  const sc = 10; for (let i = sc; i >= 0; i--) { const x = -bw + (i / sc) * bw * 2; c.quadraticCurveTo(x + bw / sc, y0 + 8 + 2.4 * Math.sin(i * 2 + ph * TAU), x, y0 + (i % 2 ? 2.5 : 0)); }
  c.closePath();
  c.fillStyle = lin(c, 0, y0 - bh, 0, y0 + 8, [[0, col(0.8)], [0.6, col(0.42)], [1, col(0.2)]]); c.fill();
  c.save(); c.clip();
  c.fillStyle = rad(c, 0, y0 - bh * 0.25, 2, bw * 0.8, [[0, lt(0.65)], [1, "rgba(0,0,0,0)"]]); c.fillRect(-bw, y0 - bh * 1.3, bw * 2, bh * 1.4);
  c.strokeStyle = lt(0.35); c.lineWidth = 0.8; for (let i = 0; i < 12; i++) { const a = -Math.PI + (i / 11) * Math.PI; c.beginPath(); c.moveTo(0, y0 - 2); c.quadraticCurveTo(Math.cos(a) * bw * 0.5, y0 - bh * 0.4 + Math.sin(a) * bh * 0.2, Math.cos(a) * bw * 0.96, y0 + Math.sin(a) * bh * 0.5); c.stroke(); }
  c.strokeStyle = lt(0.7); c.lineWidth = 2; for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; c.beginPath(); c.arc(Math.cos(a) * bw * 0.22, y0 - bh * 0.42 + Math.sin(a) * bh * 0.1, bw * 0.13, a, a + 4.6); c.stroke(); }
  c.fillStyle = "rgba(255,255,255,.5)"; for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(((i * 29) % 80) - 40, y0 - ((i * 17) % 34) - 3, 0.9, 0, TAU); c.fill(); }
  c.restore();
  c.strokeStyle = lt(0.7); c.lineWidth = 1.2; c.beginPath(); c.moveTo(-bw, y0); c.bezierCurveTo(-bw, y0 - bh * 1.3, bw, y0 - bh * 1.3, bw, y0); c.stroke();
  c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 2.2; c.beginPath(); c.arc(0, y0 - bh * 0.4, bw * 0.45, Math.PI * 1.1, Math.PI * 1.4); c.stroke();
  c.restore();
}
const jellyPainter3 = (hue: [number, number, number]): Painter => (c, w, h, ph) => jelly3(c, w, h, ph, hue);

// ───────────────────────────────────────── manta ray from above: cephalic lobes, mouth, gill slits, white shoulder marks, rippling wings
const manta3: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2 + 6, h / 2); c.lineJoin = "round"; c.lineCap = "round";
  const f = Math.sin(TAU * ph), span = 78, bl = 66;
  const wing = (side: 1 | -1) => {
    c.save(); c.scale(1, side);
    const tipY = -span * (0.9 + 0.14 * f), tipX = -bl * (0.5 - 0.14 * f);
    c.beginPath(); c.moveTo(bl * 0.4, -5);
    c.bezierCurveTo(bl * 0.3, -span * 0.38, bl * 0.02, -span * (0.74 + 0.12 * f), tipX + 6, tipY);
    c.bezierCurveTo(tipX - 8, -span * (0.62 + 0.1 * f), -bl * 0.46, -span * (0.3 + 0.08 * f), -bl * 0.5, -6);
    c.lineTo(bl * 0.4, -5); c.closePath();
    c.fillStyle = lin(c, 0, -4, -bl * 0.3, -span, [[0, "#1b2f46"], [0.55, "#2a4f70"], [1, "#4f84a8"]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.32)"; c.lineWidth = 1.2; c.stroke();
    c.save(); c.clip();
    c.fillStyle = "rgba(235,245,250,.85)"; c.beginPath(); c.moveTo(bl * 0.28, -10); c.quadraticCurveTo(bl * 0.18, -span * 0.3, bl * 0.04, -span * 0.38); c.quadraticCurveTo(bl * 0.12, -span * 0.2, bl * 0.12, -9); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,.7)"; for (const [x, y, r] of [[-bl * 0.08, -span * 0.3, 3.2], [-bl * 0.16, -span * 0.42, 2.4], [-bl * 0.02, -span * 0.5, 2], [-bl * 0.26, -span * 0.56, 1.8]] as const) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = 1; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(bl * 0.2 - i * 5, -8); c.quadraticCurveTo(-bl * 0.1 - i * 3, -span * 0.5, tipX + 6 - i * 3, tipY * (0.9 - i * 0.05)); c.stroke(); }
    c.fillStyle = lin(c, 0, -4, 0, -span, [[0, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]]); c.fillRect(-bl, -span, bl * 2, span);
    c.restore();
    // cephalic lobe
    c.beginPath(); c.moveTo(bl * 0.4, -4); c.quadraticCurveTo(bl * 0.7, -11, bl * 0.86, -9); c.quadraticCurveTo(bl * 0.7, -3, bl * 0.44, 0); c.closePath(); c.fillStyle = "#172a3e"; c.fill(); c.stroke();
    c.restore();
  };
  wing(-1); wing(1);
  c.beginPath(); c.moveTo(bl * 0.46, 0); c.bezierCurveTo(bl * 0.3, -17, -bl * 0.3, -15, -bl * 0.5, 0); c.bezierCurveTo(-bl * 0.3, 15, bl * 0.3, 17, bl * 0.46, 0); c.closePath();
  c.fillStyle = lin(c, 0, -15, 0, 15, [[0, "#38607f"], [0.5, "#1b3248"], [1, "#38607f"]]); c.fill(); c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 1; c.stroke();
  c.fillStyle = "#05090d"; c.beginPath(); c.ellipse(bl * 0.46, 0, 2.6, 6, 0, 0, TAU); c.fill();
  for (const s of [-1, 1]) { c.fillStyle = "#05090d"; c.beginPath(); c.arc(bl * 0.34, s * 11, 1.8, 0, TAU); c.fill(); }
  c.strokeStyle = "#16283a"; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-bl * 0.5, 0); c.quadraticCurveTo(-bl * 0.9, Math.sin(TAU * (ph - 0.3)) * 6, -bl * 1.28, Math.sin(TAU * (ph - 0.5)) * 10); c.stroke();
  c.lineWidth = 1.4; c.beginPath(); c.moveTo(-bl * 1.2, Math.sin(TAU * (ph - 0.48)) * 9.4); c.lineTo(-bl * 1.34, Math.sin(TAU * (ph - 0.52)) * 10.6); c.stroke();
  c.restore();
};

// ───────────────────────────────────────── bee: fuzzy thorax, striped abdomen, veined wings
const bee3: Painter = (c, w, h, ph) => {
  c.save(); c.translate(w / 2, h / 2); c.lineCap = "round"; c.lineJoin = "round";
  const f = 0.45 + 0.55 * Math.abs(Math.sin(TAU * ph * 2));
  for (const side of [-1, 1] as const) {
    c.save(); c.scale(1, side); c.rotate(-0.2 * f);
    for (const [rx, ry, ox, oy, rot, a] of [[6.5, 15, -1, -10, -0.4, 0.55], [4.4, 10, -8, -6, 0.3, 0.42]] as const) {
      c.save(); c.translate(ox, oy * f - 3); c.rotate(rot); c.scale(1, f);
      c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fillStyle = `rgba(235,245,255,${a})`; c.fill(); c.strokeStyle = "rgba(110,135,160,.7)"; c.lineWidth = 0.8 / Math.max(0.3, f); c.stroke();
      c.strokeStyle = "rgba(110,135,160,.5)"; c.lineWidth = 0.5; c.beginPath(); c.moveTo(0, ry); c.lineTo(0, -ry); c.moveTo(0, 2); c.lineTo(rx * 0.7, -ry * 0.5); c.moveTo(0, 2); c.lineTo(-rx * 0.7, -ry * 0.4); c.stroke();
      c.restore();
    }
    c.restore();
  }
  for (const sd of [-1, 1]) { c.strokeStyle = "#18120a"; c.lineWidth = 1; c.beginPath(); c.moveTo(5, sd * 5); c.lineTo(10, sd * 11); c.moveTo(0, sd * 6); c.lineTo(-3, sd * 12); c.moveTo(-6, sd * 6); c.lineTo(-11, sd * 11); c.stroke(); }
  c.beginPath(); c.moveTo(-1, 0); c.bezierCurveTo(-2, -8.5, -16, -9, -24, -2); c.quadraticCurveTo(-27, 0, -24, 2); c.bezierCurveTo(-16, 9, -2, 8.5, -1, 0); c.closePath();
  c.fillStyle = lin(c, 0, -8, 0, 8, [[0, "#ffd23a"], [1, "#d9960f"]]); c.fill();
  c.save(); c.clip(); c.fillStyle = "#1c1509"; for (const x of [-20, -13, -6.5]) c.fillRect(x, -10, 3.6, 20); c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(-24, -8, 24, 3); c.restore();
  c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 1; c.beginPath(); c.moveTo(-1, 0); c.bezierCurveTo(-2, -8.5, -16, -9, -24, -2); c.quadraticCurveTo(-27, 0, -24, 2); c.bezierCurveTo(-16, 9, -2, 8.5, -1, 0); c.stroke();
  c.fillStyle = rad(c, 5, -2, 1, 9, [[0, "#e2b64a"], [1, "#8a6a1e"]]); c.beginPath(); c.arc(5, 0, 7, 0, TAU); c.fill();
  c.strokeStyle = "rgba(240,205,110,.7)"; c.lineWidth = 0.7; for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; c.beginPath(); c.moveTo(5 + Math.cos(a) * 5, Math.sin(a) * 5); c.lineTo(5 + Math.cos(a) * 8.2, Math.sin(a) * 8.2); c.stroke(); }
  c.fillStyle = "#18120a"; c.beginPath(); c.arc(13.5, 0, 4.6, 0, TAU); c.fill();
  for (const sd of [-1, 1]) { c.fillStyle = "#0a0805"; c.beginPath(); c.ellipse(14.5, sd * 2.8, 2, 2.4, 0, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.arc(15, sd * 2.8 - 0.8, 0.6, 0, TAU); c.fill(); }
  c.strokeStyle = "#18120a"; c.lineWidth = 1; c.beginPath(); c.moveTo(16.5, -1.8); c.quadraticCurveTo(21, -4, 24, -8); c.moveTo(16.5, 1.8); c.quadraticCurveTo(21, 4, 24, 8); c.stroke();
  c.restore();
};

// ───────────────────────────────────────── kelp: blades with a midrib, wavy edges and small air bladders
function kelp3(c: C2, w: number, h: number, a: string, b: string) {
  c.save(); c.translate(w / 2, h - 4); c.lineJoin = "round"; c.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    const x0 = (i - 2) * 11, hh = h * (0.62 + 0.3 * ((i * 37) % 7) / 7), bw = 5 + (i % 2) * 2, lean = (i - 2) * 6;
    const cx = (v: number) => x0 + lean * 1.6 * v * v + Math.sin(v * 7 + i) * 3 * v, cy = (v: number) => -hh * v;
    c.beginPath(); c.moveTo(x0 - bw, 0);
    for (let s = 0; s <= 24; s++) { const v = s / 24, wd = bw * (1 - v * 0.82) * (1 + Math.sin(v * 38 + i * 2) * 0.16); c.lineTo(cx(v) - wd, cy(v)); }
    for (let s = 24; s >= 0; s--) { const v = s / 24, wd = bw * (1 - v * 0.82) * (1 + Math.sin(v * 38 + i * 2 + 1.6) * 0.16); c.lineTo(cx(v) + wd, cy(v)); }
    c.closePath(); c.fillStyle = lin(c, 0, 0, 0, -hh, [[0, a], [1, b]]); c.fill(); c.strokeStyle = "rgba(0,25,12,.4)"; c.lineWidth = 1; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 1; c.beginPath(); for (let s = 0; s <= 24; s++) { const v = s / 24; s ? c.lineTo(cx(v), cy(v)) : c.moveTo(cx(v), cy(v)); } c.stroke();
    c.fillStyle = "rgba(255,255,255,.1)"; c.beginPath(); for (let s = 0; s <= 24; s++) { const v = s / 24; s ? c.lineTo(cx(v) - bw * (1 - v * 0.82) * 0.5, cy(v)) : c.moveTo(cx(v) - bw * 0.5, cy(v)); } for (let s = 24; s >= 0; s--) { const v = s / 24; c.lineTo(cx(v) - bw * (1 - v * 0.82) * 0.05, cy(v)); } c.closePath(); c.fill();
    for (const v of [0.35, 0.55, 0.75]) { c.fillStyle = rad(c, cx(v) + 4 - 1, cy(v) - 1, 0.5, 4.4, [[0, b], [1, a]]); c.beginPath(); c.ellipse(cx(v) + bw * (1 - v * 0.82) + 2, cy(v), 3, 4.4, 0.2, 0, TAU); c.fill(); c.strokeStyle = "rgba(0,25,12,.4)"; c.lineWidth = 0.8; c.stroke(); }
  }
  c.restore();
}

// ───────────────────────────────────────── registry: every species redrawn; small ones at twice the sheet resolution (UVs and the Canvas2D copy read the sheet's own size)
/** `k` times the pixels of the base cell for the same drawing: the painters keep working in base units. */
const make = (id: string, paint: Painter, k = 1): [string, Species] => [id, { ...BASE[id], w: BASE[id].w * k, h: BASE[id].h * k, paint: k === 1 ? paint : (c, w, h, ph) => { c.save(); c.scale(k, k); paint(c, w / k, h / k, ph); c.restore(); } }];
export const SPECIES: Record<string, Species> = {
  ...BASE,
  ...Object.fromEntries([
    make("whale", whale), make("shark", shark), make("dolphin", dolphin), make("manta", manta3), make("turtle", turtle, 2),
    make("bird_sparrow", birdPainter3(BIRDS3.sparrow, 1.0), 2), make("bird_swallow", birdPainter3(BIRDS3.swallow, 1.0), 2), make("bird_dove", birdPainter3(BIRDS3.dove, 1.08), 2), make("bird_robin", birdPainter3(BIRDS3.robin, 0.92), 2),
    make("butterfly_monarch", butterflyPainter3(WINGS3.monarch), 2), make("butterfly_blue", butterflyPainter3(WINGS3.blue), 2), make("butterfly_yellow", butterflyPainter3(WINGS3.yellow), 2), make("butterfly_white", butterflyPainter3(WINGS3.white), 2), make("butterfly_pink", butterflyPainter3(WINGS3.pink), 2),
    make("ladybird", ladybird, 3), make("grasshopper", grasshopper, 2), make("bee", bee3, 3),
    ...Object.keys(FISH3).map((k) => make(k, fishPainter3(k), 2)),
    make("jelly_cyan", jellyPainter3([120, 220, 255])), make("jelly_pink", jellyPainter3([255, 130, 220])),
    make("kelp_a", (c, w, h) => kelp3(c, w, h, "#1d5a3a", "#6fd19a"), 2), make("kelp_b", (c, w, h) => kelp3(c, w, h, "#3d5a1d", "#b6d96f"), 2),
  ]),
};
export const paintSheet = (s: Species, mk: (w: number, h: number) => HTMLCanvasElement) => paintSheetBase(s, mk);
