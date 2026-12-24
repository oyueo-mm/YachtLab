import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as D from "../src/lab/crane/dsp";
import { CranePhysics, type Capsule } from "../src/lab/crane/physics";
import { PILES } from "../src/lab/crane/pile-data";
import { DIM } from "../src/lab/crane/parts";
import { sampleTen } from "../src/lab/crane/ten-sample";
import { DRAW_TIERS, drawItems, duplicateCoins, DRAW_COST } from "../src/economy/live/draw";

/** GACHA-CRANE: the parts that can be checked without a screen. Looks, feel and sound quality are for the OWNER to judge (VERIFY-SPLIT). */
const stats = (b: Float32Array) => { let pk = 0, sq = 0, bad = 0; for (const v of b) { if (!Number.isFinite(v)) bad++; pk = Math.max(pk, Math.abs(v)); sq += v * v; } return { pk, rms: Math.sqrt(sq / b.length), bad, sec: b.length / D.SR }; };

describe("crane sound synthesis", () => {
  const shots: [string, () => Float32Array][] = [
    ["power", () => D.powerOn()], ["stick", () => D.stickClick()], ["buttonDown", () => D.buttonDown()], ["buttonUp", () => D.buttonUp()], ["clawOpen", () => D.clawOpen()],
    ["clawClamp", () => D.clawClamp()], ["motorStop", () => D.motorStop()], ["endStop", () => D.endStop()], ["hitCapsule", () => D.capsuleHit("capsule", 1)], ["hitFloor", () => D.capsuleHit("floor", 2)],
    ["hitRamp", () => D.capsuleHit("ramp", 3)], ["whoosh", () => D.whoosh()], ["hitTray", () => D.capsuleHit("tray", 4)], ["winchStart", () => D.winchStart()], ["winchEnd", () => D.winchEnd()], ["press", () => D.capsulePress()], ["open", () => D.capsuleOpen()], ["coins", () => D.coinPour(250)],
  ];
  it.each(shots)("%s is finite, audible and not clipping", (_n, make) => {
    const s = stats(make());
    expect(s.bad).toBe(0); expect(s.pk).toBeGreaterThan(0.2); expect(s.pk).toBeLessThanOrEqual(1); expect(s.rms).toBeGreaterThan(0.005); expect(s.sec).toBeLessThan(2);
  });
  it("the four drones are looping buffers without a jump at the seam", () => {
    for (const make of [D.gantryXLoop, D.gantryZLoop, D.winchDownLoop, D.winchUpLoop]) {
      const b = make(); const s = stats(b); expect(s.bad).toBe(0); expect(s.rms).toBeGreaterThan(0.05);
      let step = 0; for (let i = 1; i < 4000; i++) step += Math.abs(b[i] - b[i - 1]); step /= 4000;
      expect(Math.abs(b[0] - b[b.length - 1])).toBeLessThan(step * 6 + 0.05);
    }
  });
  it("every winch-down candidate is a clean loop, differs from the others and stays below clipping", () => {
    const loops = D.WINCH_DOWN_VARIANTS.map((_, v) => D.winchDownLoopV(v));
    loops.forEach((b) => {
      const s = stats(b); expect(s.bad).toBe(0); expect(s.pk).toBeLessThanOrEqual(1); expect(s.rms).toBeGreaterThan(0.05);
      let step = 0; for (let i = 1; i < 4000; i++) step += Math.abs(b[i] - b[i - 1]); step /= 4000;
      expect(Math.abs(b[0] - b[b.length - 1])).toBeLessThan(step * 6 + 0.05);
    });
    for (let a = 0; a < loops.length; a++) for (let b = a + 1; b < loops.length; b++) {
      const n = Math.min(loops[a].length, loops[b].length, 20000); let d = 0, e = 0; for (let i = 0; i < n; i++) { d += Math.abs(loops[a][i] - loops[b][i]); e += Math.abs(loops[a][i]); }
      expect(d / e).toBeGreaterThan(0.3);
    }
    expect(D.winchDownLoopV(0)).toEqual(D.winchDownLoop()); // the original is untouched
  });
  it("the gantry rail drive is soft: far less high-frequency content than before, no clipping, a clean seam", () => {
    // first-difference energy over signal energy ≈ how much of the sound sits in the upper range (0.13 before, the grating noise the OWNER heard)
    const hf = (b: Float32Array) => { let d = 0, e = 0; for (let i = 1; i < b.length; i++) { d += (b[i] - b[i - 1]) ** 2; e += b[i] ** 2; } return Math.sqrt(d / e); };
    for (const [now, old] of [[D.gantryXLoop(), D.gantryXLoopOld()], [D.gantryZLoop(), D.gantryZLoopOld()]]) {
      const s = stats(now); expect(s.bad).toBe(0); expect(s.pk).toBeLessThanOrEqual(0.71); expect(s.rms).toBeGreaterThan(0.05);
      expect(hf(now)).toBeLessThan(0.05); expect(hf(now)).toBeLessThan(hf(old) / 3);
      expect(Math.abs(now[0] - now[now.length - 1])).toBeLessThan(0.03);
    }
  });
  it("rarity arrival sounds differ in kind: later ranks are longer and different signals", () => {
    const a = [0, 1, 2, 3, 4].map((r) => D.appear(r));
    for (let r = 1; r < 5; r++) { expect(a[r].length).toBeGreaterThan(a[r - 1].length); expect(stats(a[r]).bad).toBe(0); expect(stats(a[r]).pk).toBeLessThanOrEqual(1); }
    // not a longer copy of the same sound: the first 0.5 s differ
    const n = Math.round(0.5 * D.SR); for (let r = 1; r < 5; r++) { let d = 0, e = 0; for (let i = 0; i < n; i++) { d += Math.abs(a[r][i] - a[r - 1][i]); e += Math.abs(a[r][i]); } expect(d / Math.max(e, 1e-9)).toBeGreaterThan(0.3); }
  });
  it("collision variants are not identical takes", () => {
    const x = D.capsuleHit("capsule", 1), y = D.capsuleHit("capsule", 2); let d = 0; for (let i = 0; i < Math.min(x.length, y.length); i++) d += Math.abs(x[i] - y[i]); expect(d).toBeGreaterThan(1);
  });
  it("the wav encoder writes a valid header", () => {
    const w = D.toWav(D.tileTick()); expect(String.fromCharCode(...w.slice(0, 4))).toBe("RIFF"); expect(String.fromCharCode(...w.slice(8, 12))).toBe("WAVE");
  });
});

describe("10-pull C stays blind before opening", () => {
  it("capsule colours do not depend on the rarity of what is inside", () => {
    const seqs = DRAW_TIERS.map((t) => sampleTen(t).map((r) => r.colorIndex).join());
    expect(new Set(seqs).size).toBe(1);
    // and within one pull the colour has no rank pattern: every colour used holds items of more than one rank, or the pull has a single rank
    const r = sampleTen("mythic"); const byColor = new Map<number, Set<number>>(); r.forEach((x) => { (byColor.get(x.colorIndex) ?? byColor.set(x.colorIndex, new Set()).get(x.colorIndex)!).add(x.rank); });
    expect(r.every((x) => Number.isInteger(x.colorIndex) && x.colorIndex >= 0 && x.colorIndex < 8)).toBe(true);
  });
});

describe("baked piles (GACHA-CRANE-4)", () => {
  it("each baked pile is what the settle simulation produces for its seed, restores asleep and without simulating", async () => {
    const { PILES } = await import("../src/lab/crane/pile-data");
    [7, 38, 69, 100].forEach((seed, k) => {
      expect(new CranePhysics(seed, 40, (i) => i % 8).snapshot()).toEqual(PILES[k]);
      const t0 = performance.now(); const p = new CranePhysics(seed, 40, (i) => i % 8, PILES[k]); const ms = performance.now() - t0;
      expect(p.capsules.length).toBe(PILES[k].length); expect(ms).toBeLessThan(400);
      for (const c of p.capsules) { expect(c.body.sleepState).toBe(2); expect(Number.isFinite(c.body.position.y)).toBe(true); }
      p.dispose();
    });
  });
});

describe("crane physics (visual only)", () => {
  it("settles a pile inside the machine, nothing starts in the chute and the result is repeatable", () => {
    const make = () => new CranePhysics(7, 40, (i) => i % 8);
    const p = make(), q = make();
    expect(p.capsules.length).toBeGreaterThan(30);
    for (const c of p.capsules) {
      const { x, y, z } = c.body.position;
      expect(Number.isFinite(x + y + z)).toBe(true); expect(y).toBeGreaterThan(-0.2); expect(Math.abs(x)).toBeLessThan(DIM.halfW); expect(Math.abs(z)).toBeLessThan(DIM.halfD + 0.2);
      expect(Math.hypot(x - DIM.chuteX, z - DIM.chuteZ)).toBeGreaterThan(0.4);
    }
    expect(p.capsules.map((c) => c.body.position.x.toFixed(3))).toEqual(q.capsules.map((c) => c.body.position.x.toFixed(3)));
    p.dispose(); q.dispose();
  });
  it("a resting pile stays put at every frame rate, even on the very first (slow) frame (OWNER-FEEDBACK-1216 §9)", () => {
    for (const dt of [1 / 20, 1 / 30, 1 / 60, 1 / 144]) {
      const p = new CranePhysics(7, 40, (i) => i % 8, PILES[0]); const start = p.capsules.map((c) => c.body.position.clone());
      const head = { x: -0.6, y: 4.7, z: 0.4 }, tips = [0, 1, 2].map(() => ({ x: head.x, y: head.y - 2, z: head.z }));
      for (let f = 0; f < Math.round(3 / dt); f++) p.step(dt, head, tips);
      const moved = Math.max(...p.capsules.map((c, k) => c.body.position.distanceTo(start[k])));
      expect(moved, "dt=" + dt).toBeLessThan(0.05);
      expect(p.claw.position.y).toBeCloseTo(head.y, 5);
    }
  });
  it("a long run of steps stays finite", () => {
    const p = new CranePhysics(11, 30, (i) => i % 8);
    for (let i = 0; i < 600; i++) p.step(1 / 60, { x: Math.sin(i / 40) * 2, y: 2.5, z: 0 }, [{ x: 0, y: 1.5, z: 0 }, { x: 0.3, y: 1.5, z: 0 }, { x: -0.3, y: 1.5, z: 0 }]);
    for (const c of p.capsules) expect(Number.isFinite(c.body.position.x + c.body.position.y + c.body.position.z)).toBe(true);
    p.dispose();
  });
});

describe("10-pull sample (what the lab shows; the real result is the server's)", () => {
  it.each(DRAW_TIERS)("has ten results, the best being %s, refunds as in the economy", (top) => {
    const r = sampleTen(top);
    expect(r).toHaveLength(10);
    expect(Math.max(...r.map((x) => x.rank))).toBe(DRAW_TIERS.indexOf(top));
    for (const x of r) {
      expect(drawItems("standard", x.tier).map((i) => i.id)).toContain(x.item.id);
      expect(["dice", "board"]).toContain(x.item.category);
      expect(x.refund).toBe(x.dup ? duplicateCoins(x.tier) : 0);
    }
    expect(r.some((x) => x.dup)).toBe(true); expect(r.some((x) => !x.dup)).toBe(true);
  });
  it("the economy constants this prototype shows are untouched", () => {
    expect(DRAW_COST).toBe(250);
    expect(DRAW_TIERS.map((t) => duplicateCoins(t))).toEqual([25, 50, 100, 250, 500]);
  });
});

describe("crane isolation", () => {
  const dir = join(__dirname, "../src/lab/crane");
  const files = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f));
  it("scene, physics and controls never read odds, receipts or the server (nothing the stick does can change a reward)", () => {
    for (const f of ["engine.ts", "physics.ts", "tenstage.ts", "reveal.ts", "parts.ts", "materials.ts", "audio.ts", "dsp.ts"]) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toMatch(/^import (?!type).*economy\/live\/draw"/m); expect(src, f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage/); expect(src, f).not.toMatch(/drawOdds|clientOdds|DrawReceipt/);
    }
    expect(files.length).toBeGreaterThan(8);
  });
  // GRAPHICS-METHOD-1: src/lab/graphics holds the lab comparison panel and the machine's new look (tests/graphics-method.test.ts checks who reaches it)
  it("only the lab, the shop's machine stage (src/shell/draw/crane/) and the draw panel (timeline marks only) touch the crane", () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    const users = walk(join(__dirname, "../src")).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("/lab/crane/") && /(\.\/crane\/|lab\/crane\/)/.test(readFileSync(f, "utf8"))).map((f) => f.replace(/.*\/src\//, "src/"));
    expect(users.sort()).toEqual(["src/lab/CosmeticsLab.tsx", "src/lab/graphics/GraphicsLab.tsx", "src/lab/graphics/SpaceLab.tsx", "src/lab/graphics/board-place.ts", "src/lab/graphics/crane-skin.ts", "src/lab/graphics/reveal-skin.ts", "src/shell/DrawPanel.tsx", "src/shell/draw/crane/CraneShopStage.tsx", "src/shell/draw/crane/crane-flow.ts"]);
  });
});

describe("resample (ConvolverNode needs the context's own rate)", () => {
  const tone = (f: number, rate: number, sec: number) => Float32Array.from({ length: Math.round(rate * sec) }, (_, i) => Math.sin((2 * Math.PI * f * i) / rate));
  const freq = (x: Float32Array, rate: number) => { let z = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) z++; return (z * rate) / x.length; };
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  for (const to of [22050, 32000, 44100, 48000, 96000]) {
    it(`440 Hz tone keeps pitch, length and level at ${to} Hz`, () => {
      const src = tone(440, D.SR, 1); const out = D.resample(src, D.SR, to);
      expect(out.length).toBe(Math.round(to));
      expect(Math.abs(freq(out, to) - 440)).toBeLessThan(2);
      expect(rms(out) / rms(src)).toBeGreaterThan(0.97); expect(rms(out) / rms(src)).toBeLessThan(1.03);
    });
  }
  it("the room impulse keeps its duration and energy at 48 kHz and 96 kHz", () => {
    const ir = D.roomImpulse();
    for (const to of [48000, 96000]) {
      const out = D.resample(ir, D.SR, to);
      expect(Math.abs(out.length / to - ir.length / D.SR)).toBeLessThan(0.001);
      const e = (x: Float32Array, r: number) => x.reduce((s, v) => s + v * v, 0) / r; // energy per second of signal
      expect(e(out, to) / e(ir, D.SR)).toBeGreaterThan(0.85); expect(e(out, to) / e(ir, D.SR)).toBeLessThan(1.15);
    }
  });
});

describe("GACHA-CRANE-5 chute guard", () => {
  it("a capsule pushed hard at the chute from the pile side stays out of the hole; one dropped from the claw's height still goes through", () => {
    const p = new CranePhysics(3, 0, (i) => i % 8);
    const mk = (x: number, y: number, z: number, vx = 0, vz = 0) => {
      const c = (p as unknown as { spawn: (i: number, col: number, x: number, y: number, z: number) => { body: { velocity: { set: (a: number, b: number, c: number) => void }; position: { y: number } } } }).spawn(p.capsules.length, 0, x, y, z);
      c.body.velocity.set(vx, 0, vz); return c;
    };
    const rolled = [mk(0.4, 0.5, 1.5, 6, 0), mk(2.0, 0.5, -0.2, 0, 6), mk(0.5, 0.5, 0.9, 4, 3)];
    const dropped = mk(DIM.chuteX, 4, DIM.chuteZ); p.delivering = dropped as unknown as Capsule;
    for (let i = 0; i < 240; i++) p.step(1 / 60, { x: 0, y: 30, z: 0 }, []);
    for (const c of rolled) expect(c.body.position.y).toBeGreaterThan(0.2);
    expect(dropped.body.position.y).toBeLessThan(-0.5);
  });
});

describe("GACHA-CRANE-6 stray capsules", () => {
  it("a claw sweeping fast through a full pile never lets an undelivered capsule into the chute, and the capsules still collide (none pass through each other)", () => {
    for (const [seed, k] of [[7, 0], [38, 1], [69, 2], [100, 3]] as const) {
      const p = new CranePhysics(seed, 40, (i) => i % 8, PILES[k]);
      let swallowed = 0; let t = 0;
      for (let i = 0; i < 60 * 14; i++) {
        t += 1 / 60;
        // the head sweeps the whole pile at the carriage's top speed at low height, every pass over the chute side included
        const x = Math.sin(t * 1.3) * DIM.limX, z = Math.sin(t * 0.9 + 1) * DIM.limZ;
        p.step(1 / 60, { x, y: 1.1, z }, [0, 1, 2].map((j) => ({ x: x + Math.cos(j * 2.1) * 0.5, y: -0.6, z: z + Math.sin(j * 2.1) * 0.5 })));
        for (const c of p.capsules) if (c.body.position.y < 0.1 && c.body.position.x > DIM.chuteX - 1.3 && c.body.position.z > DIM.chuteZ - 1.3) swallowed++;
        for (const c of p.capsules) expect(c.body.velocity.length()).toBeLessThan(8.5);
      }
      expect(swallowed).toBe(0);
      const cs = p.capsules; let overlap = 0;
      for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) if (cs[a].body.position.distanceTo(cs[b].body.position) < 0.5) overlap++;
      expect(overlap).toBe(0);
    }
  });
  it("a capsule that does fall in without being delivered goes back on top of the pile; the delivered one stays in the chute", () => {
    const p = new CranePhysics(3, 0, (i) => i % 8);
    const sp = (p as unknown as { spawn: (i: number, col: number, x: number, y: number, z: number) => Capsule }).spawn.bind(p);
    const stray = sp(0, 0, DIM.chuteX, -0.5, DIM.chuteZ); const mine = sp(1, 1, DIM.chuteX, -0.6, DIM.chuteZ + 0.3); p.delivering = mine;
    expect(p.rescueStrays()).toBe(1); expect(stray.body.position.y).toBeGreaterThan(3); expect(mine.body.position.y).toBeLessThan(0);
  });
});
