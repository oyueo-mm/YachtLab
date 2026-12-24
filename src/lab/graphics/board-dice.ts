/**
 * Five dice thrown onto a board that was just won (admin lab): the game's own table draws them and the game's own physics plans the throw, so the place
 * answers them the way it does in a match. Only for show: the faces mean nothing and nothing reads them.
 */
import type { SimInput } from "../../dice3d/physics";
import { boardLightOf } from "../../dice3d/board-light";
import { loadDiceTable } from "../../dice3d-loader";
import { createThrowHitGate, playSfx } from "../../sound";

const FACES = [5, 2, 6, 3, 3], IDS = [0, 1, 2, 3, 4];
/**
 * Per frame shape (up to this width / height): the clear middle above the words ([x, y] of its centre in 0..1), the die's size against the frame's height, the
 * space the throw is planned in (dice edges) and its seed. One throw costs 60 to 160 ms of planning, so each seed was picked beforehand out of 160: the dice end
 * apart from each other, near the middle, and none leans on its edge for long before it drops flat. A changed space needs a new pick. `rest` is where that throw ends (tests/board-dice.test.ts holds the two together),
 * so the scene can leave those spots free before the throw is planned.
 */
export type Shape = { upTo: number; at: [number, number]; die: number; space: [number, number]; seed: number; rest: [number, number][]; /** which x of the throw's space lies on `at` (its middle when absent) */ axis?: number };
export const SHAPES: Shape[] = [
  { upTo: 0.8, at: [0.5, 0.56], die: 1, space: [4.2, 4.7], seed: 47, rest: [[0.57, 3.2], [1.27, 1.11], [1.89, 2.57], [2.78, 1], [3.68, 2.81]] },
  { upTo: 1.5, at: [0.5, 0.47], die: 0.115, space: [5.28, 3.74], seed: 109, rest: [[0.82, 3], [1.5, 0.65], [3.09, 1.39], [4.55, 0.91], [4.53, 2.6]] },
  { upTo: Infinity, at: [0.51, 0.435], die: 0.14, space: [5.3, 3.36], seed: 2, rest: [[1.5, 1.82], [3.02, 1.16], [2.99, 2.68], [4.43, 0.59], [4.72, 2.22]] },
];
/** Boards whose picture has something in the middle no die should stand on: heaven's shaft of light (the throws leave a gap along it), hell's ring of lava (the dice stop inside it). */
const OWN: Record<string, Partial<Shape>[]> = {
  heaven: [
    { space: [4.7, 4.7], seed: 201, axis: 3.03, rest: [[0.66, 1.98], [1.41, 0.68], [1.75, 3.29], [3.94, 1.01], [4.05, 3.02]] },
    { seed: 221, axis: 2.3, rest: [[1.36, 2.37], [0.96, 0.61], [3.27, 1.7], [4.61, 0.72], [4.65, 2.69]] },
    { seed: 79, axis: 2.15, rest: [[1.21, 2.63], [0.77, 0.51], [3.11, 0.67], [3.42, 2.22], [4.6, 1.27]] },
  ],
  hell: [{ at: [0.5, 0.29] }, { at: [0.5, 0.215], die: 0.085 }],
};
export const shapesOf = (theme: string): Shape[] => SHAPES.map((s, i) => ({ ...s, ...OWN[theme]?.[i] }));
const place = (w: number, h: number, theme: string) => {
  const all = shapesOf(theme), sh = all.find((q) => w / h < q.upTo) ?? all[2], die = Math.max(40, Math.min(h * sh.die, w * 0.145, 92));
  return { sh, die, ox: (sh.at[0] * w) / die - (sh.axis ?? sh.space[0] / 2), oz: (sh.at[1] * h) / die - sh.space[1] / 2 };
};
/** Where the dice will lie on a frame of this size, for the scene under them (see `Rt.clear`). */
export const restSpots = (w: number, h: number, theme = ""): [number, number, number][] => { const { sh, die, ox, oz } = place(w, h, theme); return sh.rest.map(([x, z]) => [((ox + x) * die) / h, 1 - ((oz + z) * die) / h, (0.62 * die) / h]); };
export const throwFor = (sh: Shape): SimInput => ({ width: sh.space[0], height: sh.space[1], direction: 1, seed: sh.seed, qualityTries: 1, landing: "free", dice: IDS.map((id) => ({ id, value: FACES[id], held: false, x: sh.space[0] / 2, z: sh.space[1] / 2 })) });
/** Frames over which a die comes in from outside the screen. */
const COME = 20;

export type BoardDice = { roll: () => void; rest: () => void; dispose: () => void };

export async function boardDice(host: HTMLElement, theme: string, low: boolean, sized: (px: number) => void): Promise<BoardDice | null> {
  const mod = await loadDiceTable(); if (!mod || !host.isConnected) return null;
  const t = new mod.DiceTable(host, low ? "3d" : "3d-high", { adaptive: true });
  t.setBoardLight(boardLightOf("bd-" + theme));
  let gone = false, stop: (() => void) | null = null, plan = make();
  function make() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), { sh, die, ox, oz } = place(w, h, theme);
    t.layout(w, h, die); sized(die);
    const sim = mod!.simulateThrow(throwFor(sh));
    // planned inside the clear middle, then set there; the first frames are pulled back along the way in, so the dice arrive from beyond the frame's edge
    const back = ox + 3;
    for (const tr of sim.tracks) for (let i = 0; i < sim.frameCount; i++) { const k = Math.max(0, 1 - i / COME), o = i * 7; tr.frames[o] += ox - back * k * k; tr.frames[o + 1] += 1.6 * k * k; tr.frames[o + 2] += oz + 1.4 * k * k; }
    return sim;
  }
  const rest = () => {
    stop?.(); stop = null; const o = (plan.frameCount - 1) * 7;
    t.setPoses(new Map(plan.tracks.map((tr) => { const f = tr.frames; return [tr.id, { x: f[o], y: 0.5, z: f[o + 2], quat: [f[o + 3], f[o + 4], f[o + 5], f[o + 6]] as [number, number, number, number] }]; })));
  };
  let shown = false;
  const ro = new ResizeObserver(() => { if (gone || (Math.abs(host.clientWidth - size.w) < 2 && Math.abs(host.clientHeight - size.h) < 2)) return; size = { w: host.clientWidth, h: host.clientHeight }; plan = make(); if (shown) rest(); });
  let size = { w: host.clientWidth, h: host.clientHeight }; ro.observe(host);
  return {
    roll() {
      if (gone || shown) return; shown = true; const hit = createThrowHitGate(); playSfx("throw");
      stop = t.play(plan, {
        rate: mod.playRate(),
        onImpact: ({ strength, kind, x }) => { if (hit(performance.now(), strength)) playSfx(kind === "die" ? "clack" : "impact", { intensity: Math.min(1, 0.1 + strength / 9), pan: (x - 0.5) * 1.2 }); },
        onDone: () => { stop = null; playSfx("settle", { intensity: 0.35 }); try { navigator.vibrate?.(12); } catch { /* no haptics */ } },
      });
    },
    rest() { shown = true; if (!gone) rest(); },
    dispose() { gone = true; ro.disconnect(); stop?.(); t.dispose(); },
  };
}
