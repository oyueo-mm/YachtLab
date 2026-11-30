/**
 * DICE-PHYSICS-2: per-die motion quality of the 3D throw, measured over simulated game turns.
 * Rendering/physics only — the shown faces come from the given values (never re-drawn here).
 *
 *   npx tsx scripts/dice-physics/experiment.ts [--games 200] [--profiles impulse,legacy] [--json out.json]
 *
 * One "game turn" = first roll of 5 dice from the player's edge, then two re-rolls from where the dice
 * landed, each with a random held subset (0–4 held; held dice leave the tray as in the game).
 */
import { simulateThrow, topFace, qAngle, THROW_PROFILES, playRate, type Quat, type SimInput, type ThrowProfile } from "../../src/dice3d/physics";

const BOARDS = [
  // W, trayH in die edges, from the measured canvases (size = floor(min(112, w/6.2, h/5.75)), tray = h/size − 1.45)
  { name: "pc-1440", W: 879 / 112, H: 650 / 112 - 1.45 },
  { name: "tablet-1024", W: 595 / 78, H: 452 / 78 - 1.45 },
  { name: "phone-390p", W: 344 / 55, H: 390 / 55 - 1.45 },
  { name: "phone-360p", W: 322 / 51, H: 330 / 51 - 1.45 },
  { name: "phone-844l", W: 366 / 44, H: 258 / 44 - 1.45 },
  { name: "phone-320p", W: 282 / 34, H: 180 / 34 - 1.45 },
];

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const games = Number(arg("--games", "150"));
/** `name` or `label=base{json overrides}` (an ad-hoc candidate, e.g. `B=impulse2{"quality":null}`). */
const profiles = arg("--profiles", "impulse").split(";").map((spec) => {
  const m = /^(\w+)=(\w+)(\{.*\})$/.exec(spec);
  if (!m) return spec as ThrowProfile;
  const over = JSON.parse(m[3]);
  for (const k of Object.keys(over)) if (over[k] === null) over[k] = undefined;
  (THROW_PROFILES as Record<string, unknown>)[m[1]] = { ...THROW_PROFILES[m[2] as ThrowProfile], ...over };
  return m[1] as ThrowProfile;
});
const jsonOut = arg("--json", "");

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type DieM = { v0: number; vy0: number; edge: number; path: number; disp: number; rot: number; flips: number; maxH: number; air: number; floor: number; wall: number; die: number; first: number; settle: number };
type RollM = { kind: "first" | "reroll"; n: number; board: string; dice: DieM[]; attempts: number; ok: boolean; corrected: number; frames: number; ms: number; simMs: number; minFlat: number; inBounds: boolean };

function measure(res: ReturnType<typeof simulateThrow>, kind: RollM["kind"], board: string): RollM {
  const dice: DieM[] = [];
  const end = res.glideStart;
  for (const t of res.tracks) {
    const f = t.frames;
    let path = 0, disp = 0, rot = 0, flips = 0, maxH = 0, air = 0;
    const x0 = f[0], z0 = f[2];
    let lastTop = topFace(Array.from(f.subarray(3, 7)) as Quat).value;
    for (let i = 1; i < end; i++) {
      const o = i * 7, p = (i - 1) * 7;
      path += Math.hypot(f[o] - f[p], f[o + 2] - f[p + 2]);
      disp = Math.max(disp, Math.hypot(f[o] - x0, f[o + 2] - z0));
      rot += (qAngle(Array.from(f.subarray(p + 3, p + 7)) as Quat, Array.from(f.subarray(o + 3, o + 7)) as Quat) * 180) / Math.PI;
      const tf = topFace(Array.from(f.subarray(o + 3, o + 7)) as Quat);
      if (tf.flatness > 0.75 && tf.value !== lastTop) {
        flips++;
        lastTop = tf.value;
      }
      maxH = Math.max(maxH, f[o + 1] - 0.5);
      if (f[o + 1] > 0.75) air++;
    }
    const mine = res.impacts.filter((i) => i.id === t.id);
    // launch speed (frames 9–12: after the re-roll blend) and how far from the tray centre it started
    const a = 9 * 7, b = Math.min(end - 1, 12) * 7;
    const v0 = (Math.hypot(f[b] - f[a], f[b + 2] - f[a + 2]) / 3) * res.fps;
    const vy0 = ((f[a + 1] - f[1]) / 9) * res.fps;
    dice.push({
      v0, vy0, edge: 0,
      path, disp, rot, flips, maxH, air: air / res.fps,
      floor: mine.filter((i) => i.kind === "floor").length, wall: mine.filter((i) => i.kind === "wall").length, die: res.impacts.filter((i) => i.kind === "die" && i.id === t.id).length,
      first: mine.find((i) => i.kind === "floor")?.strength ?? 0,
      settle: t.restFrame / res.fps,
    });
  }
  return { kind, n: res.tracks.length, board, dice, attempts: res.attempts, ok: res.ok, corrected: res.corrected, frames: res.frameCount, ms: (res.frameCount / res.fps / 1) * 1000, simMs: res.stats.simMs, minFlat: res.stats.minFlatness, inBounds: res.stats.inBounds };
}

/** A die that barely moves: hops near where it lay and lands without really rolling. */
export const weak = (d: DieM) => d.path < 1.2 || d.rot < 200;
/** Stricter: almost no travel and under half a tumble (the "hop in place" the owner saw). */
export const hop = (d: DieM) => d.path < 0.9 && d.rot < 150;

function playTurns(profile: ThrowProfile, board: (typeof BOARDS)[number], turns: number, seed0: number): RollM[] {
  const out: RollM[] = [];
  const r = rng(seed0);
  for (let g = 0; g < turns; g++) {
    const values = () => Array.from({ length: 5 }, () => 1 + Math.floor(r() * 6));
    let dir: 1 | -1 = g % 2 ? 1 : -1;
    const base: SimInput = { profile, width: board.W, height: board.H, direction: dir, seed: (r() * 2 ** 32) >>> 0, landing: "free", maxAttempts: 14, dice: [] };
    let v = values();
    let res = simulateThrow({ ...base, dice: v.map((value, id) => ({ id, value, held: false, x: board.W / 2, z: board.H / 2 })) });
    out.push(measure(res, "first", board.name));
    let held = new Set<number>();
    let poses = new Map<number, { x: number; z: number; quat: Quat }>();
    const landPoses = () => {
      const last = (res.frameCount - 1) * 7;
      for (const t of res.tracks) poses.set(t.id, { x: t.frames[last], z: t.frames[last + 2], quat: Array.from(t.frames.subarray(last + 3, last + 7)) as Quat });
    };
    landPoses();
    for (let k = 0; k < 2; k++) {
      // random held subset (0–4), held dice leave the tray (the game passes only moving dice)
      const nHeld = Math.floor(r() * 5);
      const ids = [0, 1, 2, 3, 4].sort(() => r() - 0.5);
      held = new Set(ids.slice(0, nHeld));
      const moving = [0, 1, 2, 3, 4].filter((id) => !held.has(id));
      dir = dir === 1 ? -1 : 1;
      v = values();
      const starts = Object.fromEntries(moving.map((id) => [id, poses.get(id)!]));
      res = simulateThrow({ ...base, direction: dir, seed: (r() * 2 ** 32) >>> 0, starts, dice: moving.map((id) => ({ id, value: v[id], held: false, x: starts[id].x, z: starts[id].z })) });
      out.push(measure(res, "reroll", board.name));
      landPoses();
    }
  }
  return out;
}

const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
/** Wilson 95% interval of a rate. */
const wilson = (k: number, n: number) => {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - h) / d, (c + h) / d];
};

function summarize(rolls: RollM[]) {
  const dice = rolls.flatMap((r) => r.dice);
  const weakN = dice.filter(weak).length;
  const rollsWithWeak = rolls.filter((r) => r.dice.some(weak)).length;
  const ci = wilson(weakN, dice.length);
  const f = (k: keyof DieM) => ({ mean: +mean(dice.map((d) => d[k])).toFixed(2), p1: +q(dice.map((d) => d[k]), 0.01).toFixed(2), p5: +q(dice.map((d) => d[k]), 0.05).toFixed(2), p10: +q(dice.map((d) => d[k]), 0.1).toFixed(2), p50: +q(dice.map((d) => d[k]), 0.5).toFixed(2), p90: +q(dice.map((d) => d[k]), 0.9).toFixed(2) });
  return {
    rolls: rolls.length,
    dice: dice.length,
    hopDie: +(dice.filter(hop).length / Math.max(1, dice.length)).toFixed(4),
    hopDieCI: wilson(dice.filter(hop).length, dice.length).map((x) => +x.toFixed(4)),
    v0: f("v0"),
    weakDie: +(weakN / Math.max(1, dice.length)).toFixed(4),
    weakDieCI: ci.map((x) => +x.toFixed(4)),
    rollWithWeak: +(rollsWithWeak / Math.max(1, rolls.length)).toFixed(4),
    path: f("path"), disp: f("disp"), rot: f("rot"), flips: f("flips"), maxH: f("maxH"), air: f("air"), floor: f("floor"), wall: f("wall"), die: f("die"), first: f("first"), settle: f("settle"),
    okRate: +(rolls.filter((r) => r.ok).length / rolls.length).toFixed(4),
    corrected: +(mean(rolls.map((r) => r.corrected))).toFixed(3),
    attempts: { mean: +mean(rolls.map((r) => r.attempts)).toFixed(2), p95: q(rolls.map((r) => r.attempts), 0.95), max: Math.max(...rolls.map((r) => r.attempts)) },
    animMs: { mean: Math.round(mean(rolls.map((r) => r.ms))), p95: Math.round(q(rolls.map((r) => r.ms), 0.95)), max: Math.round(Math.max(...rolls.map((r) => r.ms))) },
    simMs: { mean: +mean(rolls.map((r) => r.simMs)).toFixed(1), p95: +q(rolls.map((r) => r.simMs), 0.95).toFixed(1) },
    minFlat: +Math.min(...rolls.map((r) => r.minFlat)).toFixed(3),
    outOfBounds: rolls.filter((r) => !r.inBounds).length,
  };
}

const report: Record<string, unknown> = {};
for (const profile of profiles) {
  const all: RollM[] = [];
  for (const [bi, board] of BOARDS.entries()) all.push(...playTurns(profile, board, games, 1000 + bi * 7919));
  // animation time uses the profile's playback rate
  for (const r of all) r.ms /= playRate(profile);
  const by = (pred: (r: RollM) => boolean) => summarize(all.filter(pred));
  const entry = {
    params: THROW_PROFILES[profile],
    all: by(() => true),
    first: by((r) => r.kind === "first"),
    reroll: by((r) => r.kind === "reroll"),
    reroll1to2: by((r) => r.kind === "reroll" && r.n <= 2),
    reroll3to5: by((r) => r.kind === "reroll" && r.n >= 3),
    boards: Object.fromEntries(BOARDS.map((b) => [b.name, { first: summarize(all.filter((r) => r.board === b.name && r.kind === "first")).weakDie, reroll: summarize(all.filter((r) => r.board === b.name && r.kind === "reroll")).weakDie }])),
  };
  report[profile] = entry;
  const line = (k: string, s: ReturnType<typeof summarize>) =>
    `${profile.padEnd(10)} ${k.padEnd(11)} n=${String(s.dice).padStart(5)} weak=${(s.weakDie * 100).toFixed(1)}% [${(s.weakDieCI[0] * 100).toFixed(1)}–${(s.weakDieCI[1] * 100).toFixed(1)}] rollW=${(s.rollWithWeak * 100).toFixed(1)}% hop=${(s.hopDie * 100).toFixed(1)}% v0 p5/p50=${s.v0.p5}/${s.v0.p50} path p5/p50=${s.path.p5}/${s.path.p50} rot p5/p50=${s.rot.p5}/${s.rot.p50} flips p10/p50=${s.flips.p10}/${s.flips.p50} maxH p50=${s.maxH.p50} floor p50=${s.floor.p50} settle p50/p90=${s.settle.p50}/${s.settle.p90} ok=${(s.okRate * 100).toFixed(1)}% att=${s.attempts.mean}/${s.attempts.max} anim=${s.animMs.mean}/${s.animMs.p95}ms sim=${s.simMs.mean}ms oob=${s.outOfBounds}`;
  console.log(line("first", entry.first));
  console.log(line("reroll", entry.reroll));
  console.log(line("reroll1-2", entry.reroll1to2));
  console.log(line("reroll3-5", entry.reroll3to5));
  console.log(`${profile.padEnd(10)} boards ${JSON.stringify(entry.boards)}`);
}
if (args.includes("--dump-weak")) {
  // what the weakest re-roll dice looked like at launch vs the rest
  const prof = profiles[0];
  const all: RollM[] = [];
  for (const [bi, board] of BOARDS.entries()) all.push(...playTurns(prof, board, games, 1000 + bi * 7919));
  const d = all.filter((r) => r.kind === "reroll").flatMap((r) => r.dice);
  const h = d.filter(hop), o = d.filter((x) => !weak(x));
  console.log("hop dice", h.length, "v0 p50", q(h.map((x) => x.v0), 0.5).toFixed(2), "vy0", q(h.map((x) => x.vy0), 0.5).toFixed(2), "| good dice v0 p50", q(o.map((x) => x.v0), 0.5).toFixed(2), "vy0", q(o.map((x) => x.vy0), 0.5).toFixed(2));
  const dh = all.filter((r) => r.kind === "first").flatMap((r) => r.dice);
  console.log("first: hop", dh.filter(hop).length, "v0 p50", q(dh.filter(hop).map((x) => x.v0), 0.5).toFixed(2), "good v0", q(dh.filter((x) => !weak(x)).map((x) => x.v0), 0.5).toFixed(2));
}
if (jsonOut) (await import("node:fs")).writeFileSync(jsonOut, JSON.stringify(report, null, 1));
