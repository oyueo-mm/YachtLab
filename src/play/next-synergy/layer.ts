import type { SynergyKind } from "../../economy/live/collections";
import type { LandSound } from "../../dice3d/dice-fx";
import { onFx, type FxEvent } from "../../fx-bus";
import { addFxLoad, fxTierParams } from "../../fx-quality";
import { playSfx } from "../../sound";
import { clamp, ease, glint, glowOf, random, TAU } from "../next-fx/draw";
import { rectCache } from "../rect-cache";
import { TrayCanvas, type TrayPainter } from "../tray-canvas";
import { even, light, type Way } from "./lights";
import { THEMES, type PropTheme } from "./themes";

/**
 * A die and a board of one collection, equipped together (D-1716). Where the die went, the theme leaves real things on the board: flowers, shells, sweets,
 * feathers, photographed from solid models (scripts/art3d/fx/props.py) with one light from the upper left; fire, lightning, stars and ink are drawn as such.
 * When the dice rest, the same things are strung between them. Everything lies under the dice. Presentation only: it hears the cosmetic event bus and
 * never reads values, physics or the AI. Same moments and lengths as the painter it replaces (board-synergy.ts, still used when the pictures do not arrive).
 */
const FILES = import.meta.glob<string>("./props/*.webp", { query: "?url", import: "default", eager: true });
/** A picture that never answers must not leave the table without any synergy: after this long the earlier painter takes over (ms). */
const SHEET_WAIT = 6000;
const YAWS = 6, LIFE = 4.4, LINK_LIFE = 3.6, MAX = 90;
const SOUND: Record<SynergyKind, LandSound> = { lightning: "zap", meadow: "whoosh", bloom: "chime", sakura: "chime", forest: "thud", abyss: "glass", sea: "whoosh", lava: "fire", frost: "ice", cosmos: "cosmic", aurora: "cosmic", zen: "chime", cafe: "chime", arcade: "zap", nautical: "whoosh", ink: "whoosh", gold: "glass", neon: "zap", silver: "glass", bronze: "thud", marble: "thud", christmas: "chime", heaven: "chime", hell: "fire" };

/** x, y = where it lies; fx, fy = where it was thrown from; t = when it appears (ms), may lie ahead */
type Piece = { x: number; y: number; fx: number; fy: number; high: number; t: number; row: number; yaw: number; k: number; seed: number; life: number; hop: number; /** when it was last moved */ mt: number };
type Pt = { x: number; y: number; t: number };
type Rest = { x: number; y: number; at: number; id: number };

const sheets = new Map<string, Promise<HTMLImageElement>>();
export function synergySheet(kind: SynergyKind): Promise<HTMLImageElement | null> {
  const th = THEMES[kind], name = th.form === "props" ? th.art : ""; if (!name) return Promise.resolve(null);
  let p = sheets.get(name);
  if (!p) { p = new Promise((ok, no) => { const i = new Image(); let arrived = false; i.onload = () => { arrived = true; ok(i); }; const fail = () => { if (arrived) return; sheets.delete(name); no(new Error(`synergy ${name}`)); }; i.onerror = fail; setTimeout(fail, SHEET_WAIT); i.src = FILES[`./props/${name}.webp`]; }); sheets.set(name, p); }
  return p;
}

/** A crack wanders off the straight line, always the same way for the same place. */
const crack = (way: Way[], u: number): Way[] => even(way, u * 0.3).map((p, i) => { const o = (((Math.sin(i * 12.99 + 4) * 43758.5) % 1) + (Math.sin(i * 1.7) * 0.6)) * u * 0.16; return { x: p.x + p.nx * o, y: p.y + p.ny * o, a: p.a }; });

export class NextSynergyLayer implements TrayPainter {
  readonly ambient = false;
  private theme: (typeof THEMES)[SynergyKind];
  private pieces: Piece[] = [];
  private paths = new Map<number, Pt[]>();
  private last = new Map<number, Pt>();
  private rest: Rest[] = [];
  private links: { pts: Pt[]; at: number }[] = [];
  private linkKey = "";
  private flare = 0;
  private w = 1; private h = 1;
  /** the size everything is measured by: roughly half a die */
  private u = 24;
  private r = random("synergy");
  private rect: ReturnType<typeof rectCache>;
  private lease: ReturnType<typeof TrayCanvas.acquire>;
  private host: TrayCanvas;
  private lastSound = 0; private count = 0;
  private off: () => void;

  constructor(tray: HTMLElement, private kind: SynergyKind, private power: number, private budget: number, private sound: () => boolean, private cross: boolean, private img: HTMLImageElement | null) {
    this.theme = THEMES[kind]; this.rect = rectCache(tray);
    this.lease = TrayCanvas.acquire(tray, this, 1, { className: "board-synergy-canvas", data: ["synergy", kind], budget }); this.host = this.lease.host;
    const a = onFx((e) => this.on(e)), b = addFxLoad(1); this.off = () => (a(), b());
  }
  layout(w: number, h: number) { this.rect?.reset(); this.w = w; this.h = h; this.u = Math.max(13, Math.min(30, Math.min(w * 0.062, h * 0.15))); }
  dispose() { this.off(); this.lease.release(); this.rect.dispose(); }

  private on(e: FxEvent) {
    if (!this.host.isVisible || document.hidden || this.budget <= 0) return; const now = performance.now();
    if (e.type === "roll") { this.host.hold(); this.rest = []; this.links = []; this.linkKey = ""; this.paths.clear(); this.last.clear(); for (const p of this.pieces) p.life = Math.min(p.life, (now - p.t) / 1000 + 0.7); return this.host.wake(); }
    if (e.type === "straight" || e.type === "yacht" || e.type === "win") { this.flare = 1; for (const p of this.rest) this.toss(p.x, p.y, now, 4); this.pieces.forEach((p) => (p.hop = now + 260 * (p.x / this.w))); return this.host.wake(); }
    if ((e.type !== "trail" && e.type !== "land") || e.x === undefined || e.y === undefined) return;
    const q = this.rect.get(), x = e.x - q.left, y = e.y - q.top, id = e.id ?? -1; if (x < -10 || y < -10 || x > this.w + 10 || y > this.h + 10) return;
    if (e.type === "trail") { this.extend(id, x, y, now); return this.host.wake(); }
    // the 2.5D table sends no way: write a short one from the player's edge
    if (!this.paths.has(id)) for (let k = 0; k <= 8; k++) this.extend(id, x + (1 - k / 8) * this.u * Math.sin(id * 2.1), this.h - (k / 8) * (this.h - y), now - (8 - k) * 30);
    this.rest = this.rest.filter((p) => p.id !== id || id < 0); this.rest.push({ x, y, at: now, id }); if (this.rest.length > 5) this.rest.shift();
    this.sweep(x, y); this.toss(x, y, now, 2.4); this.join(now);
    if (this.sound() && now - this.lastSound > 700) { this.lastSound = now; playSfx("boardFx", { land: SOUND[this.kind], intensity: 0.45 }); }
    this.host.wake();
  }

  private extend(id: number, x: number, y: number, t: number) {
    let path = this.paths.get(id); if (!path) this.paths.set(id, (path = []));
    const end = path[path.length - 1]; if (end && Math.hypot(x - end.x, y - end.y) < 3) return;
    path.push({ x, y, t }); if (path.length > 70) path.shift();
    const th = this.theme, from = this.last.get(id) ?? path[0]; if (!this.img || th.form !== "props") return;
    const step = this.u * th.step / Math.max(0.55, Math.min(1, fxTierParams().particles * this.budget)), d = Math.hypot(x - from.x, y - from.y);
    if (!this.last.has(id)) this.last.set(id, { x, y, t }); if (d < step) return; this.last.set(id, { x, y, t });
    const s = (this.r() < 0.5 ? -1 : 1) * (th.furrow ? 0.9 : 0.10 + 0.30 * this.r()) * this.u, nx = -(y - from.y) / d, ny = (x - from.x) / d; this.put(x + nx * s, y + ny * s, t + 40, x, y, this.u * 0.25);
  }

  /** Lays one piece, unless another already lies there: things do not pile up. */
  private put(x: number, y: number, t: number, fx = x, fy = y, high = 0, k = 1) {
    const th = this.theme; if (th.form !== "props") return; const row = this.rowOf(th.rows, this.count++), size = this.u * th.size * (th.small?.[row] ?? 1);
    if (x < size * 0.4 || y < size * 0.4 || x > this.w - size * 0.4 || y > this.h - size * 0.4) return;
    if (this.pieces.some((p) => Math.hypot(p.x - x, p.y - y) < size * 0.92 && (performance.now() - p.t) / 1000 < p.life - 0.4)) return;
    if (this.pieces.length >= MAX) this.pieces.shift(); if (th.grid) { x = Math.round(x / 4) * 4; y = Math.round(y / 4) * 4; }
    this.pieces.push({ x, y, fx, fy, high, t, row, yaw: th.grid ? 0 : Math.floor(this.r() * YAWS), k: k * (0.74 + 0.42 * this.r()), seed: this.r(), life: LIFE, hop: 0, mt: t });
  }
  /** Only gold feathers on the hell board. */
  private rowOf(rows: number[], i: number) { return this.kind === "heaven" && this.cross ? 1 : rows[i % rows.length]; }
  /** A few pieces jump out from under the die and land around it. */
  private toss(x: number, y: number, now: number, n: number) {
    if (!this.img || this.kind === "nautical") return; const a0 = this.r() * TAU; n = Math.max(2, Math.round(n * this.power * Math.min(1, this.budget)));
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, d = this.u * (1.75 + 0.35 * this.r()); this.put(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, now + 30 * i, x, y, this.u * 1.5, 0.92); }
  }
  /** What lies where the die stops is pushed aside. */
  private sweep(x: number, y: number) { const R = this.u * 1.75; for (const p of this.pieces) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy); if (d < R) { const k = R / Math.max(d, 1); p.fx = p.x; p.fy = p.y; p.high = 0; p.mt = performance.now(); p.x = x + dx * k; p.y = y + dy * k; } } }

  /** The resting dice, strung together from left to right. A cord runs on under the die (which covers its end); the pieces on it keep clear. */
  private join(now: number) {
    const rest = [...this.rest].sort((a, b) => a.x - b.x), key = rest.map((p) => `${p.x | 0},${p.y | 0}`).join(); if (rest.length < 2 || key === this.linkKey) return; this.linkKey = key;
    const old = this.links; this.links = []; const edge = this.u * 0.75;
    for (let i = 1; i < rest.length; i++) {
      const a = rest[i - 1], b = rest[i], d = Math.hypot(b.x - a.x, b.y - a.y); if (d < this.u * 2.4) continue;
      const sag = Math.min(d * 0.18, this.u * 1.3) * (i % 2 ? 1 : -1), mx = (a.x + b.x) / 2 - ((b.y - a.y) / d) * sag, my = (a.y + b.y) / 2 + ((b.x - a.x) / d) * sag, pts: Pt[] = [];
      for (let k = 0; k <= 24; k++) { const f = k / 24, x = (1 - f) ** 2 * a.x + 2 * f * (1 - f) * mx + f * f * b.x, y = (1 - f) ** 2 * a.y + 2 * f * (1 - f) * my + f * f * b.y; if (Math.hypot(x - a.x, y - a.y) > edge && Math.hypot(x - b.x, y - b.y) > edge) pts.push({ x, y, t: 0 }); }
      if (pts.length < 3) continue; const same = old.find((l) => Math.hypot(l.pts[0].x - pts[0].x, l.pts[0].y - pts[0].y) < 2 && Math.hypot(l.pts[l.pts.length - 1].x - pts[pts.length - 1].x, l.pts[l.pts.length - 1].y - pts[pts.length - 1].y) < 2);
      this.links.push({ pts, at: same?.at ?? now + 120 });
    }
  }

  busy(now: number) { return this.flare > 0 || this.pieces.some((p) => (now - p.t) / 1000 < p.life) || this.links.some((l) => (now - l.at) / 1000 < LINK_LIFE) || [...this.paths.values()].some((p) => p.length && (now - p[p.length - 1].t) / 1000 < LIFE); }

  paint(g: CanvasRenderingContext2D, now: number, dt: number) {
    if (!this.busy(now)) { this.pieces = []; this.links = []; this.paths.clear(); this.last.clear(); return; }
    this.flare = Math.max(0, this.flare - Math.min(0.05, dt) * 0.6); const th = this.theme, u = this.u; g.save();
    let no = 0; for (const path of this.paths.values()) { const life = th.form === "bolt" ? 0.8 : th.form === "stars" ? 2.4 : 1.5; /* what stays is the line between the dice, not loose ends of the way */ const way: Way[] = path.map((p) => ({ x: p.x, y: p.y, a: clamp(1 - (now - p.t) / 1000 / life) })).filter((p) => p.a > 0); if (th.form !== "props") light(g, th, way, u, now, false, no++); else if (th.furrow) this.rake(g, way); else if (th.trace && th.cord) this.cord(g, th.cord, even(way, 3)); }
    for (const l of this.links) { const q = (now - l.at) / 1000; if (q < 0 || q > LINK_LIFE) continue; const a = clamp((LINK_LIFE - q) / 0.8), way = l.pts.slice(0, Math.max(2, Math.ceil(l.pts.length * ease(q / 0.55)))).map((p) => ({ x: p.x, y: p.y, a })); if (th.form !== "props") light(g, th, way, u, now, true, no++); else this.string(g, l, way, q, a); }
    g.globalCompositeOperation = "source-over"; if (this.img) { this.pieces = this.pieces.filter((p) => (now - p.t) / 1000 < p.life); for (const p of this.pieces) this.draw(g, p, now); }
    if (this.flare > 0.05) for (const p of this.rest) { const R = u * (2.2 + 2.2 * (1 - this.flare)), c = th.form === "props" ? th.glow : th.colors[1]; if (!c) continue; g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.34 * this.flare; g.drawImage(glowOf(c), p.x - R, p.y - R, R * 2, R * 2); }
    g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  }

  private draw(g: CanvasRenderingContext2D, p: Piece, now: number) {
    const q = (now - p.t) / 1000; if (q < 0) return; const th = this.theme; if (th.form !== "props") return; const out = clamp((p.life - q) / 0.5), exit = th.exit, gone = 1 - out;
    const f = clamp(q / 0.38), go = ease((now - p.mt) / 380), z = Math.sin(f * Math.PI) * p.high + (p.hop && now > p.hop && now < p.hop + 420 ? Math.sin(((now - p.hop) / 420) * Math.PI) * this.u * 0.9 : 0) + (exit === "rise" ? gone * this.u * 1.4 : exit === "wind" ? gone * this.u * 0.8 : 0);
    const pop = f < 1 ? 0.35 + 0.65 * go + 0.18 * Math.sin(f * Math.PI) : 1, size = this.u * 1.08 * th.size * (th.small?.[p.row] ?? 1) * p.k * pop * (exit === "fade" ? 1 - 0.25 * gone : 1);
    const x = p.fx + (p.x - p.fx) * go + (exit === "wind" ? gone * gone * this.u * 2.6 : 0), y = p.fy + (p.y - p.fy) * go; this.stamp(g, x, y, z, size, p.row, p.yaw + (exit === "wind" ? Math.floor(gone * 5 * (0.5 + p.seed)) : 0), out, p.seed, now);
  }
  /** Shadow on the board, light of its own if it has any, then the thing. */
  private stamp(g: CanvasRenderingContext2D, x: number, y: number, z: number, size: number, row: number, yaw: number, a: number, seed: number, now: number) {
    const img = this.img!, th = this.theme, tile = img.width / YAWS, glow = th.form === "props" ? th.glow : th.colors[1];
    g.globalAlpha = 0.40 * a * (1 - Math.min(0.75, z / (this.u * 1.6))); const s = size * (1.05 + z / (this.u * 6)); g.drawImage(glowOf("#000000"), x - s / 2 + size * 0.10 + z * 0.18, y - s * 0.42 + size * 0.16 + z * 0.12, s, s * 0.92);
    if (glow && fxTierParams().glow) { const r = size * 0.95; g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.20 * a * (0.8 + 0.2 * Math.sin(now / 300 + seed * 9)); g.drawImage(glowOf(glow), x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = "source-over"; }
    g.globalAlpha = a; g.drawImage(img, (((yaw % YAWS) + YAWS) % YAWS) * tile, row * tile, tile, tile, x - size / 2, y - size / 2 - z, size, size);
    if ((this.kind === "gold" || this.kind === "silver" || this.kind === "frost") && seed > 0.45) { const k = Math.max(0, Math.sin(now / 420 + seed * 40)) ** 12; if (k > 0.05) { g.globalCompositeOperation = "lighter"; glint(g, x + size * 0.12, y - size * 0.18 - z, size * 0.5 * k, "#ffffff", a * k); g.globalCompositeOperation = "source-over"; } }
  }

  private string(g: CanvasRenderingContext2D, l: { pts: Pt[] }, way: Way[], q: number, a: number) {
    const th = this.theme; if (th.form !== "props") return; const c = th.cord, now = performance.now();
    if (th.furrow) this.rake(g, way, 1.45); else if (c) this.cord(g, c, th.crack ? crack(way, this.u) : way);
    if (!this.img || th.bare) return; const main = th.small?.[th.link[0]] ?? 1, size = this.u * 1.12 * th.size * main, full = even(l.pts.map((p) => ({ x: p.x, y: p.y, a: 1 })), size * (c ? 0.98 : 0.86));
    full.forEach((p, i) => { const at = 0.10 + 0.5 * (i / Math.max(1, full.length)), f = clamp((q - at) / 0.26); if (f <= 0) return; if (this.rest.some((r) => Math.hypot(r.x - p.x, r.y - p.y) < this.u * 1.3)) return; const seed = ((i * 0.618 + this.links.indexOf(l as (typeof this.links)[number]) * 0.37) % 1 + 1) % 1, side = c && !c.dash ? (i % 2 ? 1 : -1) * size * 0.20 : 0, hop = this.flare > 0 ? Math.max(0, Math.sin(this.flare * 9 + i * 0.7)) * this.u * 0.35 * this.flare : 0;
      const row = this.rowOf(th.link, i), rel = (th.small?.[row] ?? 1) / main; if ((this.kind === "nautical" && i % 3 !== 1) || (this.kind === "silver" && i % 2)) return; this.stamp(g, p.x + p.nx * side, p.y + p.ny * side, hop + (this.kind === "nautical" ? Math.sin(now / 300 + i) : 0), size * rel * (0.9 + 0.2 * seed) * (f < 1 ? ease(f) * (1 + 0.25 * Math.sin(f * Math.PI)) : 1), row, th.grid || this.kind === "nautical" ? 0 : Math.floor(seed * YAWS), a, seed, now); });
  }
  /** A cord with a shadow, a dark side, a body and a lit side; each stretch fades with its age. */
  private cord(g: CanvasRenderingContext2D, c: NonNullable<PropTheme["cord"]>, way: Way[]) {
    const w = Math.max(1.4, this.u * c.w), n = way.length; if (n < 2) return; g.lineCap = c.dash ? "butt" : "round"; g.lineJoin = "round"; if (c.dash) g.setLineDash(c.dash.map((d) => d * this.u));
    const line = (dx: number, dy: number, col: string, lw: number, al: number) => { g.strokeStyle = col; g.lineWidth = lw; g.globalAlpha = al * clamp(way[n - 1].a * 2); g.beginPath(); way.forEach((p, i) => p.a > 0.12 && g.lineTo(p.x + dx + (c.w > 0.1 ? Math.sin(i * 1.7) * w * 0.35 : 0), p.y + dy)); g.stroke(); };
    if (!c.dash) line(w * 0.6, w * 0.9, "#000000", w * 1.2, 0.3); line(0, 0, c.dark, w * 1.25, 1); line(-w * 0.08, -w * 0.1, c.mid, w * 0.85, 1); line(-w * 0.22, -w * 0.26, c.light, w * 0.28, 0.85); g.setLineDash([]);
  }
  /** Sand drawn with a rake: each tooth leaves a groove with a dark and a lit bank. */
  private rake(g: CanvasRenderingContext2D, way: Way[], strong = 1) {
    const pts = even(way, this.u * 0.25); if (pts.length < 3) return; g.lineCap = "butt"; g.lineJoin = "round";
    for (const o of [-0.45, -0.15, 0.15, 0.45]) for (const [d, col, al] of [[0, "#5a4526", 0.42], [1.3, "#fff6da", 0.60]] as const) for (let b = 0; b < pts.length - 1; b += 3) { g.strokeStyle = col; g.lineWidth = Math.max(1, this.u * 0.065); g.globalAlpha = al * strong * clamp(pts[b].a * 2) * clamp(Math.min(b / 12, (pts.length - 1 - b) / 14) + 0.12); g.beginPath(); for (let i = b; i <= Math.min(pts.length - 1, b + 3); i++) { const p = pts[i]; g.lineTo(p.x + p.nx * o * this.u + d, p.y + p.ny * o * this.u + d); } g.stroke(); }
  }
}
