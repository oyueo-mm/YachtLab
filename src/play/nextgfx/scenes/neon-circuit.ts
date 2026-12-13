import { add, edgePoint, SIDE, PITCH, WIRE, type Layout, type Side } from "../../board-art/neon-layout";
export * from "../../board-art/neon-layout";

// ── painting ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const NET_RGB = ["rgb(255,0,0)", "rgb(0,255,0)", "rgb(0,0,255)"];
type Ctx = CanvasRenderingContext2D;
const rr = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
};

export function paintCircuit(L: Layout, H: number): { cond: HTMLCanvasElement; body: HTMLCanvasElement; w: number; h: number } {
  const W = Math.max(8, Math.round(L.A * H));
  const mk = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
  const cond = mk(), body = mk();
  const a = cond.getContext("2d")!, b = body.getContext("2d")!;
  for (const c of [a, b]) { c.fillStyle = "#000"; c.fillRect(0, 0, W, H); c.globalCompositeOperation = "lighter"; c.lineCap = "round"; c.lineJoin = "round"; }
  const S = H;

  // wires
  for (const w of L.wires) {
    a.strokeStyle = NET_RGB[w.net]; a.lineWidth = w.w * S;
    a.beginPath(); w.pts.forEach((p, i) => (i ? a.lineTo(p.x * S, p.y * S) : a.moveTo(p.x * S, p.y * S))); a.stroke();
  }

  // chips: body plateau, die top, engraved marks (body.r) and the die's own wiring (cond)
  for (const ch of L.chips) {
    const x = (ch.cx - ch.w / 2) * S, y = (ch.cy - ch.h / 2) * S, w = ch.w * S, h = ch.h * S;
    b.fillStyle = "rgb(120,0,0)"; rr(b, x, y, w, h, 0.012 * S); b.fill();
    const m = 0.03 * S;
    b.fillStyle = "rgb(110,0,0)"; rr(b, x + m, y + m, w - 2 * m, h - 2 * m, 0.008 * S); b.fill();
    if (ch.main) {
      // heat spreader: a raised plate with a recessed die window
      const q = 0.075 * S;
      b.globalCompositeOperation = "source-over";
      b.fillStyle = "rgb(150,0,0)"; rr(b, x + 0.014 * S, y + 0.014 * S, w - 0.028 * S, h - 0.028 * S, 0.01 * S); b.fill();
      b.fillStyle = "rgb(70,0,0)"; rr(b, x + q, y + q, w - 2 * q, h - 2 * q, 0.006 * S); b.fill();
      b.globalCompositeOperation = "lighter";
    }
    // engraved index ticks along the lower edge and a pin-1 notch
    b.fillStyle = "rgb(0,0,0)"; b.globalCompositeOperation = "source-over";
    b.fillStyle = "rgb(120,0,0)"; b.globalCompositeOperation = "lighter";
    const di = ch.main ? 0.06 : 0.045;
    // wiring inside the die: two rings, spokes to the pads, and on the main chip a core block grid
    a.strokeStyle = NET_RGB[ch.net]; a.lineWidth = WIRE * 0.8 * S;
    const ring = (inset: number, r: number) => { rr(a, x + inset * S, y + inset * S, w - 2 * inset * S, h - 2 * inset * S, r * S); a.stroke(); };
    ring(0.017, 0.008); ring(di + 0.012, 0.006);
    a.lineWidth = WIRE * 0.65 * S;
    const spokes = (side: Side) => {
      const eP = edgePoint(ch, side), { out, tan } = SIDE[side];
      const span = (side === "W" || side === "E" ? ch.h : ch.w) / 2 - 0.03;
      for (let j = -Math.floor(span / PITCH); j * PITCH <= span; j++) {
        if (j % 2) continue;
        const p0 = add(add(eP, tan, j * PITCH), out, -0.006), p1 = add(p0, out, -(0.017 - 0.006) - 0.001);
        a.beginPath(); a.moveTo(p0.x * S, p0.y * S); a.lineTo((p1.x - out.x * 0.011) * S, (p1.y - out.y * 0.011) * S); a.stroke();
      }
    };
    (["W", "E", "N", "S"] as Side[]).forEach(spokes);
    if (ch.main) {
      // a core block grid in the middle of the main chip: 3 × 3 small dies with their own outlines
      const cx0 = x + (di + 0.03) * S, cy0 = y + (di + 0.03) * S, cw = w - 2 * (di + 0.03) * S, chh = h - 2 * (di + 0.03) * S;
      a.lineWidth = WIRE * 0.7 * S;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if (i === 1 && j === 1) continue;
        const gw = cw / 3 - 0.01 * S, gh = chh / 3 - 0.01 * S;
        const gx = cx0 + (cw / 3) * i + 0.005 * S, gy = cy0 + (chh / 3) * j + 0.005 * S;
        rr(a, gx, gy, gw, gh, 0.004 * S); a.stroke();
        b.fillStyle = "rgb(60,0,0)"; rr(b, gx + 0.004 * S, gy + 0.004 * S, gw - 0.008 * S, gh - 0.008 * S, 0.003 * S); b.fill();
      }
      // the central core: a double ring and cross hair wired to the grid
      const gx = cx0 + cw / 3 + 0.005 * S, gy = cy0 + chh / 3 + 0.005 * S, gw = cw / 3 - 0.01 * S, gh = chh / 3 - 0.01 * S;
      a.lineWidth = WIRE * S; rr(a, gx, gy, gw, gh, 0.005 * S); a.stroke();
      rr(a, gx + 0.012 * S, gy + 0.012 * S, gw - 0.024 * S, gh - 0.024 * S, 0.003 * S); a.stroke();
      b.fillStyle = "rgb(100,0,0)"; rr(b, gx + 0.006 * S, gy + 0.006 * S, gw - 0.012 * S, gh - 0.012 * S, 0.004 * S); b.fill();
      a.lineWidth = WIRE * 0.7 * S;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const mx = gx + gw / 2, my = gy + gh / 2;
        a.beginPath(); a.moveTo(mx + dx * gw / 2, my + dy * gh / 2); a.lineTo(mx + dx * (gw / 2 + 0.02 * S), my + dy * (gh / 2 + 0.02 * S)); a.stroke();
      }
    } else {
      // two smaller dies and a link between them
      a.lineWidth = WIRE * 0.8 * S;
      const iw = (w - 2 * (di + 0.02) * S), ih = (h - 2 * (di + 0.02) * S);
      const horiz = ch.w >= ch.h;
      const g1 = horiz ? [x + (di + 0.02) * S, y + (di + 0.02) * S, iw * 0.46, ih] : [x + (di + 0.02) * S, y + (di + 0.02) * S, iw, ih * 0.46];
      const g2 = horiz ? [x + (di + 0.02) * S + iw * 0.54, y + (di + 0.02) * S, iw * 0.46, ih] : [x + (di + 0.02) * S, y + (di + 0.02) * S + ih * 0.54, iw, ih * 0.46];
      for (const g of [g1, g2]) { rr(a, g[0], g[1], g[2], g[3], 0.004 * S); a.stroke(); b.fillStyle = "rgb(90,0,0)"; rr(b, g[0] + 0.004 * S, g[1] + 0.004 * S, g[2] - 0.008 * S, g[3] - 0.008 * S, 0.003 * S); b.fill(); }
      a.beginPath();
      if (horiz) { a.moveTo(g1[0] + g1[2], g1[1] + g1[3] / 2); a.lineTo(g2[0], g2[1] + g2[3] / 2); } else { a.moveTo(g1[0] + g1[2] / 2, g1[1] + g1[3]); a.lineTo(g2[0] + g2[2] / 2, g2[1]); }
      a.stroke();
    }
    // engraved ticks (a code strip) lowering the relief a little in the bottom-right corner of the body
    b.globalCompositeOperation = "source-over";
    b.fillStyle = "rgb(60,0,0)";
    const tx = x + w - m - 0.075 * S, ty = y + h - m + 0.002 * S;
    for (let i = 0; i < 9; i++) { const tw = (i % 3 === 0 ? 0.0045 : 0.0026) * S; b.fillRect(tx + i * 0.0085 * S, ty - 0.007 * S, tw, 0.012 * S); }
    b.globalCompositeOperation = "lighter";
  }

  // capacitors
  for (const c of L.caps) {
    b.fillStyle = "rgb(105,0,0)"; rr(b, (c.x - c.hw) * S, (c.y - c.hh) * S, c.hw * 2 * S, c.hh * 2 * S, 0.003 * S); b.fill();
  }
  // pads (metal)
  b.fillStyle = "rgb(0,255,0)";
  for (const p of L.pads) { rr(b, (p.x - p.hw) * S, (p.y - p.hh) * S, p.hw * 2 * S, p.hh * 2 * S, Math.min(p.hw, p.hh) * 0.5 * S); b.fill(); }
  // vias: a ring, and a smaller solid centre
  for (const v of L.vias) {
    b.strokeStyle = "rgb(0,255,0)"; b.lineWidth = 0.0032 * S; b.beginPath(); b.arc(v.x * S, v.y * S, v.r * S, 0, Math.PI * 2); b.stroke();
    b.fillStyle = "rgb(0,150,0)"; b.beginPath(); b.arc(v.x * S, v.y * S, v.r * 0.38 * S, 0, Math.PI * 2); b.fill();
  }
  // mounting screws in the corners: a metal ring with a slot
  for (const sc of L.screws) {
    b.strokeStyle = "rgb(0,255,0)"; b.lineWidth = 0.0045 * S; b.beginPath(); b.arc(sc.x * S, sc.y * S, 0.0125 * S, 0, Math.PI * 2); b.stroke();
    b.fillStyle = "rgb(0,170,0)"; b.beginPath(); b.arc(sc.x * S, sc.y * S, 0.0085 * S, 0, Math.PI * 2); b.fill();
  }
  // the glass frame: a groove with an LED strip (b.b)
  b.strokeStyle = "rgb(0,0,140)"; b.lineWidth = 0.0055 * S;
  b.beginPath(); L.frame.forEach((p, i) => (i ? b.lineTo(p.x * S, p.y * S) : b.moveTo(p.x * S, p.y * S))); b.stroke();
  b.strokeStyle = "rgb(0,0,115)"; b.lineWidth = 0.0016 * S;
  b.beginPath(); L.frame.forEach((p, i) => (i ? b.lineTo(p.x * S, p.y * S) : b.moveTo(p.x * S, p.y * S))); b.stroke();
  return { cond, body, w: W, h: H };
}
