/* eslint-disable @typescript-eslint/no-explicit-any */
import { EASE, REST, clone, lerpPose, merge, type Pose } from "./engine";
import { SERIES2_STILL_T, buildSeries2 } from "./series2-timelines";
import { SERIES3_STILL_T, buildSeries3 } from "./series3-timelines";

/**
 * Keyframe acting of the 14 Die emotes (DIE-DESIGN-2). Each emote has a timeline per level:
 *  Lv.1  the base expression of the original C: a short pop-in and a held face (no travel).
 *  Lv.2  one clear action that belongs to the feeling.
 *  Lv.3  a fuller sequence (the Lv.2 action plus a payoff), with its own effects and sound.
 * A key lists only what changes from the previous key: [seconds, overrides, easing into this key].
 */
type Key = [number, Pose, string?];
const Z = [0, 0];
const B0 = { tl: Z, tr: Z, br: Z, bl: Z, bu: [0, 0, 0, 0], sh: 0 };
function TLB(start: Pose, keys: Key[]): [number, Pose, string][] {
  let cur = merge(REST, start || {});
  const out: [number, Pose, string][] = [[0, clone(cur), "io"]];
  for (const [t, over, e] of keys) { cur = merge(cur, over); out.push([t, clone(cur), e || "io"]); }
  return out;
}
/** Body deformation presets (kept small: the die must stay recognisable). */
const M = {
  stretch: { tl: [1, -5], tr: [-1, -5], bl: [3, 2], br: [-3, 2] },
  squash: { tl: [-4, 2], tr: [4, 2], bl: [-3, 0], br: [3, 0], bu: [0, 0, -1, 0] },
  flare: { tl: [-5, -1], tr: [5, -1], bl: [2, 0], br: [-2, 0], bu: [1.5, 2, 0, 2] },
  stomp: { tl: [-5, 3], tr: [5, 3], bl: [-4, 0], br: [4, 0] },
  melt: { tl: [3, 2], tr: [-3, 2], bl: [-5, 3], br: [5, 3], bu: [0, 0, 3, 0] },
  spike: { tl: [3, -6], tr: [-3, -6], bl: [-1, 0], br: [1, 0] },
  lean: { tl: [4, 0], tr: [4, 0], bl: [-3, 0], br: [-3, 0] },
};
const up = (x: number, y: number) => ({ x, y, t: "open" });
const mitt = (x: number, y: number) => ({ x, y, t: "mitt" });
const fist = (x: number, y: number) => ({ x, y, t: "fist" });
const clasp = (y: number, x: number) => ({ hL: { x: -x, y, t: "clasp", f: 1 }, hR: { x, y, t: "clasp", f: 1 } });

export type Level = 1 | 2 | 3;
export type Timeline = [number, Pose, string][];
export const TL: Record<string, Record<Level, Timeline>> = {};
const def = (id: string, l1: Timeline, l2: Timeline, l3: Timeline) => { TL[id] = { 1: l1, 2: l2, 3: l3 }; };

/* ================================================================ 만세! (banzai) */
const joyJump: Key[] = [
  [0.16, { body: { ...B0, y: 56, h: 35, w: 50 }, hL: { x: -30, y: 10 }, hR: { x: 30, y: 10 }, face: { e: "arc", mc: 0.8, mo: 0.2 }, fL: { x: 35 }, fR: { x: 65 } }, "o"],
  [0.34, { body: { ...B0, ...M.stretch, y: 36, h: 49, w: 39, r: -3 }, hL: up(-27, -30), hR: up(27, -32), fL: { x: 41, y: 66, a: -30 }, fR: { x: 59, y: 70, a: 20 }, face: { mc: 1, mo: 1, ck: 1.2 } }, "o"],
  [0.62, { body: { ...B0, y: 30, h: 44, w: 42, r: -7 }, hL: up(-34, -34), hR: up(34, -30), fL: { x: 36, y: 63 }, fR: { x: 62, y: 60 } }, "io"],
  [0.92, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52, r: 2 }, hL: up(-38, -6), hR: up(38, -4), fL: { x: 34, y: 88, a: -4 }, fR: { x: 66, y: 88, a: 4 }, face: { mo: 0.6 } }, "i"],
  [1.08, { body: { ...B0, y: 46, h: 46, w: 41, r: 3 }, hL: up(-30, -22), hR: up(30, -24), face: { mo: 1 } }, "o"],
];
def("banzai",
  TLB({ body: { y: 48 }, hL: up(-27, -24), hR: up(27, -26), face: { e: "arc", mc: 1, mo: 1, ck: 1.15 } }, [[0.25, { body: { y: 46 } }, "io"], [0.6, { body: { y: 48 } }, "io"]]),
  TLB({ face: { mc: 0.7 } }, [
    ...joyJump,
    [1.3, { body: { ...B0, y: 41, h: 47, w: 40, r: 0 }, fL: { x: 40, y: 76 }, fR: { x: 60, y: 76 } }, "o"],
    [1.52, { body: { ...B0, y: 54, h: 37, w: 48 }, hL: up(-34, -4), hR: up(34, -4), fL: { x: 36, y: 88 }, fR: { x: 64, y: 88 } }, "i"],
    [1.78, { body: { ...B0, y: 50, h: 42, w: 44 }, hL: mitt(-31, 16), hR: mitt(31, 16), face: { mc: 0.9, mo: 0.4 } }, "io"],
  ]),
  TLB({ face: { mc: 0.7 } }, [
    ...joyJump,
    [1.12, { body: { ...B0, y: 57, h: 34, w: 52, r: 0 }, hL: { x: -30, y: 8 }, hR: { x: 30, y: 8 }, face: { e: "arc", mo: 0.3 } }, "o"],
    [1.34, { body: { ...B0, ...M.stretch, y: 22, h: 50, w: 38, r: -90 }, hL: up(-30, -34), hR: up(30, -34), fL: { x: 42, y: 58, a: -30 }, fR: { x: 58, y: 56 }, face: { mo: 1, ck: 1.3 } }, "o"],
    [1.6, { body: { ...B0, y: 17, h: 46, w: 42, r: -200 } }, "l"],
    [1.86, { body: { ...B0, ...M.squash, y: 54, h: 37, w: 50, r: -360 }, hL: up(-38, -8), hR: up(38, -8), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 } }, "i"],
    [2.04, { body: { ...B0, y: 44, h: 47, w: 41, r: -360 }, hL: up(-32, -26), hR: up(32, -28), face: { mo: 1, ck: 1.3 } }, "o"],
    [2.4, { body: { ...B0, y: 48, h: 43, w: 44, r: -360 }, face: { mo: 0.8 } }, "io"],
    [2.8, { body: { ...B0, y: 49, h: 42, w: 44 }, hL: up(-30, -26), hR: up(30, -26) }, "io"],
  ]),
);

/* ================================================================ 부글부글 (magma_die) */
const boilFace = { e: "pip", lid: 0.3, ba: 0.9, mt: "grit", mc: -0.2, mo: 0.2, ck: 1.2, red: 0.5 };
const boilHands = { hL: fist(-28, 14), hR: fist(28, 14) };
def("magma_die",
  TLB({ body: { y: 53, h: 39, w: 47 }, ...boilHands, face: boilFace }, [[0.35, { body: { ...M.flare, h: 41, sh: 0.8, bu: [3, 0, 0, 0] } }, "io"], [0.8, { body: { ...B0, y: 53, h: 39, w: 47, sh: 0.3 } }, "io"]]),
  TLB({ body: { y: 53, h: 39, w: 47 }, ...boilHands, face: { ...boilFace, red: 0.2, ba: 0.4, lid: 0.15 } }, [
    [0.2, { body: { sh: 0.5 }, face: { red: 0.45, ba: 0.8 } }, "io"],
    [0.45, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 49, sh: 0.9 }, face: { red: 0.6 } }, "i"],
    [0.65, { body: { ...B0, ...M.stretch, y: 50, h: 44, w: 44, bu: [4, 0, 0, 0], sh: 1.1 }, face: { red: 0.7, mo: 0.35 } }, "o"],
    [0.9, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 49, sh: 1.1 }, face: { red: 0.8 } }, "i"],
    [1.1, { body: { ...B0, ...M.stretch, y: 50, h: 45, w: 44, bu: [5, 0, 0, 0], sh: 1.3 }, face: { red: 0.9, mo: 0.4 } }, "o"],
    [1.35, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 50, sh: 1.5 }, hL: fist(-31, 4), hR: fist(31, 4), face: { red: 1 } }, "i"],
    [1.6, { body: { ...B0, ...M.flare, y: 50, h: 44, w: 53, bu: [6, 2, 0, 2], sh: 1.7 }, hL: fist(-33, -4), hR: fist(33, -4), face: { red: 1, mo: 0.5 } }, "o"],
    [2.1, { body: { ...B0, y: 52, h: 40, w: 47, sh: 0.4 }, ...boilHands, face: { red: 0.45, ba: 0.55 } }, "io"],
    [2.5, { body: { sh: 0 }, hL: mitt(-31, 18), hR: mitt(31, 18), face: { red: 0.1, ba: 0.2, mt: "curve", mc: 0, mo: 0, lid: 0 } }, "io"],
  ]),
  TLB({ body: { y: 53, h: 39, w: 47 }, ...boilHands, face: { ...boilFace, red: 0.2, ba: 0.4, lid: 0.15 } }, [
    [0.2, { body: { sh: 0.5 }, face: { red: 0.45, ba: 0.8 } }, "io"],
    [0.45, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 49, sh: 0.9 }, face: { red: 0.6 } }, "i"],
    [0.65, { body: { ...B0, ...M.stretch, y: 50, h: 44, w: 44, bu: [4, 0, 0, 0], sh: 1.1 }, face: { red: 0.7, mo: 0.35 } }, "o"],
    [0.9, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 49, sh: 1.1 }, face: { red: 0.8 } }, "i"],
    [1.1, { body: { ...B0, ...M.stretch, y: 50, h: 45, w: 44, bu: [5, 0, 0, 0], sh: 1.3 }, face: { red: 0.9, mo: 0.4 } }, "o"],
    [1.4, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 51, sh: 1.8 }, hL: fist(-31, 4), hR: fist(31, 4), face: { red: 1 } }, "i"],
    [1.75, { body: { ...B0, ...M.stretch, y: 40, h: 52, w: 41, bu: [8, 0, 0, 0], sh: 1.4 }, hL: up(-34, -6), hR: up(34, -6), fL: { x: 40, y: 80 }, fR: { x: 60, y: 80 }, face: { e: "wide", pr: 0.6, mt: "o", mo: 1, ba: 0.4, red: 1 } }, "o"],
    [2.0, { body: { ...B0, ...M.flare, y: 36, h: 50, w: 48, bu: [10, 3, 0, 3], sh: 1.2 }, face: { red: 1, mo: 1.1 } }, "o"],
    [2.35, { body: { ...B0, ...M.squash, y: 57, h: 35, w: 53, sh: 0.6 }, hL: mitt(-36, 14), hR: mitt(36, 14), fL: { x: 33, y: 88 }, fR: { x: 67, y: 88 }, face: { e: "pip", pr: 1, mt: "o", mo: 0.3, ba: 0.2, red: 0.7, lid: 0.4 } }, "i"],
    [2.8, { body: { ...B0, y: 52, h: 40, w: 47, sh: 0 }, hL: mitt(-31, 18), hR: mitt(31, 18), face: { red: 0.25, ba: 0, mt: "curve", mc: -0.2, mo: 0, lid: 0.4 } }, "io"],
    [3.3, { body: { y: 51 }, face: { red: 0, lid: 0.2 } }, "io"],
  ]),
);

/* ================================================================ 시무룩 (pensive, free: always the Lv.2 look) */
const sulkBase = { body: { y: 54, h: 38, w: 46, r: 5 }, hL: mitt(-29, 24), hR: mitt(29, 22), fL: { x: 41, y: 88, a: 8 }, fR: { x: 59, y: 88, a: -8 }, face: { e: "pip", lx: -1, ly: 1, lid: 0.4, ba: -0.6, mt: "curve", mc: -0.7, ck: 0.9 } };
def("pensive",
  TLB(sulkBase, [[0.6, { body: { y: 55, h: 37 } }, "io"], [1.2, { body: { y: 54, h: 38 } }, "io"]]),
  TLB({ body: { y: 50, h: 42, w: 44 }, face: { mc: 0.1 } }, [
    [0.25, { ...sulkBase, body: { ...sulkBase.body, ...M.melt } }, "o"],
    [0.6, { body: { r: 9, x: 48 }, face: { lx: -1.6 } }, "io"],
    [0.85, { fL: { x: 38, y: 82, a: -28 } }, "o"],
    [1.0, { fL: { x: 44, y: 88, a: 6 } }, "i"],
    [1.2, { fL: { x: 38, y: 82, a: -28 } }, "o"],
    [1.35, { fL: { x: 44, y: 88, a: 6 } }, "i"],
    [1.8, { body: { r: 7, x: 49, y: 55 }, face: { lx: 1, ly: 1.3, lid: 0.5 } }, "io"],
    [2.4, { body: { r: 6, y: 54 }, face: { lx: -1.2 } }, "io"],
  ]),
  TLB({ body: { y: 50, h: 42, w: 44 }, face: { mc: 0.1 } }, [
    [0.25, { ...sulkBase, body: { ...sulkBase.body, ...M.melt } }, "o"],
    [0.6, { body: { r: 9, x: 48 }, face: { lx: -1.6 } }, "io"],
    [0.85, { fL: { x: 38, y: 82, a: -28 } }, "o"],
    [1.0, { fL: { x: 44, y: 88, a: 6 } }, "i"],
    [1.2, { fL: { x: 38, y: 82, a: -28 } }, "o"],
    [1.35, { fL: { x: 44, y: 88, a: 6 } }, "i"],
    [1.8, { body: { r: 7, x: 49, y: 55 }, face: { lx: 1, ly: 1.3, lid: 0.5 } }, "io"],
    [2.4, { body: { r: 6, y: 54 }, face: { lx: -1.2 } }, "io"],
  ]),
);

/* ================================================================ 한숨 (sigh_puff) */
const sighIdle = { body: { y: 52, h: 40, w: 45, r: 2 }, hL: mitt(-30, 22), hR: mitt(30, 22), face: { e: "pip", lid: 0.45, ba: -0.45, mt: "curve", mc: -0.35, lx: 0, ly: 1 } };
def("sigh_puff",
  TLB({ ...sighIdle, face: { ...sighIdle.face, e: "dash", mt: "o", mo: 0.1, lid: 0 } }, [[0.5, { body: { y: 53, h: 39 } }, "io"], [1.1, { body: { y: 52, h: 40 } }, "io"]]),
  TLB(sighIdle, [
    [0.3, { body: { ...M.stretch, y: 49, h: 44, w: 42 }, hL: mitt(-28, 14), hR: mitt(28, 14), face: { e: "dash", lid: 0, mt: "o", mo: 0.05, mw: 0.5, ba: -0.2 } }, "o"],
    [0.85, { body: { ...B0, y: 49, h: 45, w: 42 } }, "io"],
    [1.0, { body: { ...B0, ...M.squash, y: 55, h: 36, w: 49, r: 5 }, hL: mitt(-31, 26), hR: mitt(31, 24), face: { mt: "o", mo: 0.9, mw: 1.1, ba: -0.8 } }, "i"],
    [1.5, { body: { r: 7 }, face: { mo: 0.45 } }, "io"],
    [1.95, { body: { y: 55, h: 37, r: 6 }, face: { e: "pip", lid: 0.55, lx: -1.2, mt: "curve", mc: -0.5, mo: 0 } }, "io"],
    [2.4, { body: { r: 5 } }, "io"],
  ]),
  TLB(sighIdle, [
    [0.3, { body: { ...M.stretch, y: 49, h: 44, w: 42 }, hL: mitt(-28, 14), hR: mitt(28, 14), face: { e: "dash", lid: 0, mt: "o", mo: 0.05, mw: 0.5, ba: -0.2 } }, "o"],
    [0.85, { body: { ...B0, y: 49, h: 45, w: 42 } }, "io"],
    [1.0, { body: { ...B0, ...M.squash, y: 55, h: 36, w: 49, r: 5 }, hL: mitt(-31, 26), hR: mitt(31, 24), face: { mt: "o", mo: 0.9, mw: 1.1, ba: -0.8 } }, "i"],
    [1.4, { body: { r: 7 }, face: { mo: 0.45 } }, "io"],
    [1.7, { body: { ...B0, ...M.stretch, y: 49, h: 44, w: 42, r: 2 }, hL: mitt(-28, 12), hR: mitt(28, 12), face: { mt: "o", mo: 0.05, mw: 0.5 } }, "o"],
    [2.2, { body: { ...B0, ...M.melt, y: 57, h: 34, w: 51, r: 9 }, hL: mitt(-33, 28), hR: mitt(33, 26), fL: { x: 40, y: 88, a: 14 }, fR: { x: 60, y: 88, a: -14 }, face: { mt: "o", mo: 1, mw: 1.2, ba: -1, lid: 0.3 } }, "i"],
    [2.8, { body: { r: 11, x: 48, y: 58, h: 33 }, face: { e: "pip", lid: 0.65, lx: -1.5, mt: "curve", mc: -0.7, mo: 0 } }, "io"],
    [3.4, { body: { r: 10 } }, "io"],
  ]),
);

/* ================================================================ 울먹 (teary) */
const tearFace = { e: "puppy", es: 1, ba: -0.95, by: -1, mt: "wavy", mc: 0, mw: 0.75, bl: 0.7, ck: 0.95, tear: 0.4 };
def("teary",
  TLB({ body: { y: 51, h: 41, r: -2 }, hL: mitt(-30, 22), hR: mitt(30, 22), face: tearFace }, [[0.5, { body: { y: 52 } }, "io"], [1.0, { body: { y: 51 } }, "io"]]),
  TLB({ body: { y: 51, h: 41 }, face: { ...tearFace, tear: 0.1 } }, [
    [0.2, { body: { y: 52, h: 40 }, face: { tear: 0.3 } }, "o"],
    [0.5, { body: { r: -2, y: 51 }, ...clasp(12, 11), face: { tear: 0.6, mt: "wavy", mc: 0.3 } }, "o"],
    [0.65, { body: { y: 50 }, face: { mc: -0.3 } }, "i"],
    [0.8, { body: { y: 52 }, face: { mc: 0.3 } }, "io"],
    [1.0, { body: { y: 50 }, face: { mc: -0.3, tear: 0.8 } }, "i"],
    [1.2, { body: { y: 53 }, face: { mc: 0.3 } }, "io"],
    [1.5, { body: { y: 49, r: 3 }, face: { tear: 1, mc: -0.4 } }, "i"],
    [1.75, { body: { y: 53, r: -3 } }, "io"],
    [2.1, { body: { y: 51, r: 2 } }, "io"],
    [2.6, { body: { y: 52 }, face: { tear: 1 } }, "io"],
  ]),
  TLB({ body: { y: 51, h: 41 }, face: { ...tearFace, tear: 0.1 } }, [
    [0.2, { body: { y: 52, h: 40 }, face: { tear: 0.3 } }, "o"],
    [0.5, { body: { r: -2, y: 51 }, ...clasp(12, 11), face: { tear: 0.6, mt: "wavy", mc: 0.3 } }, "o"],
    [0.65, { body: { y: 50 }, face: { mc: -0.3 } }, "i"],
    [0.8, { body: { y: 52 }, face: { mc: 0.3 } }, "io"],
    [1.0, { body: { y: 50 }, face: { mc: -0.3, tear: 0.8 } }, "i"],
    [1.2, { body: { y: 53 }, face: { mc: 0.3 } }, "io"],
    [1.45, { body: { y: 52, h: 40, w: 46, r: 0 }, hL: mitt(-31, 22), hR: mitt(31, 22), face: { e: "arcD", mt: "o", mo: 0.9, mw: 1.1, tear: 1, ba: -1, bl: 1 } }, "o"],
    [1.7, { body: { ...B0, y: 49, h: 44, w: 44, sh: 0.9 }, hL: up(-30, 8), hR: up(30, 8) }, "o"],
    [1.95, { body: { ...B0, y: 54, h: 38, w: 47, sh: 0.9 } }, "i"],
    [2.2, { body: { ...B0, y: 49, h: 44, w: 44, sh: 0.9 } }, "o"],
    [2.45, { body: { ...B0, y: 54, h: 38, w: 47, sh: 0.9 } }, "i"],
    [2.9, { body: { ...B0, y: 51, h: 41, sh: 0.2 }, hL: { x: -17, y: -2, t: "clasp", f: 1 }, hR: mitt(31, 22), face: { e: "puppy", mt: "wavy", mo: 0, mw: 0.75, tear: 1 } }, "io"],
    [3.4, { body: { y: 52 }, hL: { x: -15, y: -1, t: "clasp", f: 1 }, face: { tear: 0.6, mc: 0.2 } }, "io"],
    [3.8, { body: { y: 51 }, face: { tear: 0.3 } }, "io"],
  ]),
);

/* ================================================================ 메롱 (tongue_out) */
const nyahFace = { e: "arcD", mt: "tongue", mc: 0.8, tg: 1, mw: 1, ck: 1.2, bl: 0.5 };
def("tongue_out",
  TLB({ body: { r: -5, x: 51, y: 49 }, hL: up(-27, -6), hR: mitt(30, 18), face: nyahFace }, [[0.5, { body: { r: 5, x: 49 }, face: { tg: 0.5 } }, "io"], [1.0, { body: { r: -5, x: 51 }, face: { tg: 1 } }, "io"]]),
  TLB({ body: { y: 50 }, face: { mt: "curve", mc: 0.4, e: "arc" } }, [
    [0.15, { body: { y: 53, h: 39 }, face: { e: "arcD", mc: 0.6 } }, "o"],
    [0.32, { body: { ...B0, y: 47, h: 44, w: 43, r: -7, x: 52 }, hL: up(-26, -8), hR: mitt(31, 12), fL: { x: 38, y: 82, a: -14 }, face: { ...nyahFace, tg: 0.4 } }, "o"],
    [0.5, { body: { r: 7, x: 48 }, hL: up(-30, -2), face: { tg: 1 } }, "io"],
    [0.68, { body: { r: -7, x: 52 }, hL: up(-26, -10), face: { tg: 0.5 } }, "io"],
    [0.86, { body: { r: 7, x: 48 }, hL: up(-30, -2), face: { tg: 1 } }, "io"],
    [1.04, { body: { r: -7, x: 52 }, hL: up(-26, -10), face: { tg: 0.5 } }, "io"],
    [1.22, { body: { r: 7, x: 48 }, hL: up(-30, -2), face: { tg: 1 } }, "io"],
    [1.5, { body: { r: -3, x: 50 }, hL: up(-27, -6), face: { tg: 0.8 } }, "io"],
    [2.0, { body: { r: -2 }, face: { tg: 0.9 } }, "io"],
  ]),
  TLB({ body: { y: 50 }, face: { mt: "curve", mc: 0.4, e: "arc" } }, [
    [0.15, { body: { y: 53, h: 39 }, face: { e: "arcD", mc: 0.6 } }, "o"],
    [0.32, { body: { ...B0, y: 47, h: 44, w: 43, r: -7, x: 52 }, hL: up(-26, -8), hR: mitt(31, 12), fL: { x: 38, y: 82, a: -14 }, face: { ...nyahFace, tg: 0.4 } }, "o"],
    [0.5, { body: { r: 8, x: 48 }, hL: up(-30, -2), face: { tg: 1 } }, "io"],
    [0.66, { body: { r: -8, x: 52 }, hL: up(-26, -10), face: { tg: 0.5 } }, "io"],
    [0.82, { body: { r: 8, x: 48 }, hL: up(-30, -2), face: { tg: 1 } }, "io"],
    [1.0, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 50, r: 0 }, hL: up(-36, 6), hR: up(36, 6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 } }, "i"],
    [1.2, { body: { ...B0, ...M.stretch, y: 38, h: 49, w: 40, r: 10, x: 53 }, hL: up(-30, -22), hR: up(30, -26), fL: { x: 40, y: 70, a: -20 }, fR: { x: 60, y: 68, a: 20 }, face: { tg: 1, mc: 1 } }, "o"],
    [1.5, { body: { ...B0, y: 38, h: 47, w: 41, r: -10, x: 47 }, face: { tg: 0.5 } }, "io"],
    [1.78, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 50, r: 0, x: 50 }, hL: up(-36, 6), hR: up(36, 6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 }, face: { tg: 1 } }, "i"],
    [2.1, { body: { ...B0, y: 49, h: 43, w: 44, r: -7, x: 52 }, hL: up(-26, -8), hR: mitt(31, 14), face: { tg: 0.6 } }, "o"],
    [2.4, { body: { r: 7, x: 48 }, hL: up(-30, -2), face: { tg: 1 } }, "io"],
    [2.7, { body: { r: -4, x: 50 }, face: { tg: 0.9 } }, "io"],
    [3.0, { body: { r: -3 } }, "io"],
  ]),
);

/* ================================================================ 턱 빠짐 (jaw_drop) */
const dropFace = { e: "wide", es: 1, pr: 0.5, mt: "o", mo: 1.2, mw: 1.1, by: -5, bz: 1, ba: 0, ck: 0.6 };
const jawBody = { ...B0, y: 45, h: 52, w: 38, bl: [-1, 11], br: [1, 11], bu: [0, 0, 3, 0] };
const cheekHands = { hL: { x: -20, y: 6, t: "open", f: 1 }, hR: { x: 20, y: 6, t: "open", f: 1 } };
def("jaw_drop",
  TLB({ body: { ...jawBody, y: 47, h: 48 }, hL: up(-36, -4), hR: up(36, -6), fL: { x: 40, y: 86, a: -8 }, fR: { x: 61, y: 86, a: 8 }, face: dropFace }, [[0.35, { body: { sh: 0.8 } }, "io"], [0.8, { body: { sh: 0.1 } }, "io"]]),
  TLB({}, [
    [0.1, { face: { e: "wide", pr: 0.6, mt: "curve", mc: 0.2, by: -4, bz: 1 }, body: { y: 51, h: 42 } }, "o"],
    [0.3, { body: { ...jawBody, y: 40, h: 56, w: 36, bl: [-1, 16], br: [1, 16] }, hL: up(-36, -8), hR: up(36, -10), fL: { x: 38, y: 78, a: -14 }, fR: { x: 60, y: 76, a: 14 }, face: { ...dropFace, mo: 1.5 } }, "o"],
    [0.55, { body: { ...jawBody, ...{ bl: [-2, 20], br: [2, 20] }, y: 47, h: 56, w: 36 }, face: { mo: 1.8 } }, "i"],
    [0.68, { body: { y: 49, bl: [-1, 8], br: [1, 8], h: 50 } }, "o"],
    [0.8, { body: { bl: [-2, 18], br: [2, 18], y: 48 } }, "i"],
    [1.1, { body: { ...jawBody, y: 47, h: 50, sh: 0.6 }, ...cheekHands }, "io"],
    [1.6, { body: { sh: 0.2, y: 48 }, face: { mo: 1.3 } }, "io"],
    [2.0, { body: { y: 47 } }, "io"],
  ]),
  TLB({}, [
    [0.1, { face: { e: "wide", pr: 0.6, mt: "curve", mc: 0.2, by: -4, bz: 1 }, body: { y: 51, h: 42 } }, "o"],
    [0.3, { body: { ...jawBody, y: 40, h: 56, w: 36, bl: [-1, 16], br: [1, 16] }, hL: up(-36, -8), hR: up(36, -10), fL: { x: 38, y: 78, a: -14 }, fR: { x: 60, y: 76, a: 14 }, face: { ...dropFace, mo: 1.5 } }, "o"],
    [0.55, { body: { ...jawBody, bl: [-2, 24], br: [2, 24], y: 50, h: 58, w: 35 }, face: { mo: 2 } }, "i"],
    [0.7, { body: { y: 47, bl: [-1, 10], br: [1, 10], h: 52 } }, "o"],
    [0.85, { body: { bl: [-2, 24], br: [2, 24], y: 51, h: 58 } }, "i"],
    [1.0, { body: { ...B0, ...M.squash, y: 58, h: 34, w: 52, bl: [-2, 6], br: [2, 6] }, hL: up(-38, -2), hR: up(38, -2), fL: { x: 32, y: 88 }, fR: { x: 68, y: 88 }, face: { e: "wide", es: 1.15, pr: 0.35, mt: "o", mo: 1.4 } }, "i"],
    [1.3, { body: { ...jawBody, y: 46, h: 53, sh: 1 }, ...cheekHands, face: { es: 1.2, pr: 0.35 } }, "o"],
    [1.8, { body: { sh: 0.5, y: 47 } }, "io"],
    [2.3, { body: { sh: 0.2, y: 46 }, face: { pr: 0.7, mo: 1.2 } }, "io"],
    [2.8, { body: { y: 47 } }, "io"],
  ]),
);

/* ================================================================ 식은땀 (cold_sweat) */
const coldFace = { e: "wide", es: 0.95, pr: 0.45, ba: -0.8, by: -2, bz: 0.6, mt: "wavy", mw: 0.8, ck: 0.7, pale: 0.35, sweat: 1 };
def("cold_sweat",
  TLB({ body: { y: 52, h: 40, w: 42, sh: 0.5 }, hL: mitt(-28, 20), hR: mitt(28, 20), face: coldFace }, [[0.4, { body: { sh: 0.9 } }, "io"], [0.9, { body: { sh: 0.5 } }, "io"]]),
  TLB({ body: { y: 50 } }, [
    [0.15, { body: { y: 53, h: 38 }, face: { e: "wide", es: 1.1, pr: 0.5, mt: "curve", mc: 0.1, by: -3, bz: 1 } }, "o"],
    [0.4, { body: { y: 52, h: 40, w: 42, sh: 0.9 }, hL: up(-27, 4), hR: up(27, 4), fL: { x: 41, y: 88, a: -10 }, fR: { x: 59, y: 88, a: 10 }, face: coldFace }, "o"],
    [0.75, { hL: up(-22, 0), hR: up(22, 2) }, "io"],
    [1.0, { hL: up(-27, 4), hR: up(27, 0) }, "io"],
    [1.25, { hL: up(-22, 0), hR: up(22, 4) }, "io"],
    [1.5, { hL: up(-27, 4), hR: up(27, 0) }, "io"],
    [1.8, { body: { sh: 0.6 }, face: { pale: 0.5 } }, "io"],
    [2.5, { body: { sh: 0.5 }, hL: mitt(-28, 20), hR: mitt(28, 20) }, "io"],
  ]),
  TLB({ body: { y: 50 } }, [
    [0.15, { body: { y: 53, h: 38 }, face: { e: "wide", es: 1.1, pr: 0.5, mt: "curve", mc: 0.1, by: -3, bz: 1 } }, "o"],
    [0.4, { body: { y: 52, h: 40, w: 42, sh: 1.1 }, hL: up(-27, 4), hR: up(27, 4), fL: { x: 41, y: 88, a: -10 }, fR: { x: 59, y: 88, a: 10 }, face: coldFace }, "o"],
    [0.75, { hL: up(-22, 0), hR: up(22, 2) }, "io"],
    [1.0, { hL: up(-27, 4), hR: up(27, 0) }, "io"],
    [1.25, { hL: up(-22, 0), hR: up(22, 4) }, "io"],
    [1.6, { body: { sh: 1.5, w: 40, h: 38, y: 54 }, face: { pale: 0.6, pr: 0.35, es: 1.05 } }, "io"],
    [2.3, { body: { sh: 1.8, y: 56, h: 36, w: 41 }, fL: { x: 42, y: 88, a: -16 }, fR: { x: 58, y: 88, a: 16 }, face: { pale: 0.7, mt: "o", mo: 0.3, mw: 0.7 } }, "io"],
    [3.0, { body: { sh: 0.7, y: 54, h: 38 }, face: { pale: 0.5 } }, "io"],
    [3.5, { body: { sh: 0.5 }, hL: mitt(-28, 20), hR: mitt(28, 20) }, "io"],
  ]),
);

/* ================================================================ 머리 펑! (head_pop) */
const popStart = { body: { y: 52, h: 40, w: 44 }, hL: mitt(-30, 22), hR: mitt(30, 22), face: { e: "wide", es: 0.95, pr: 0.8, mt: "grit", ba: 0.5, mo: 0.1 } };
def("head_pop",
  TLB({ ...popStart, body: { y: 51, h: 42, w: 48, sh: 0.8, bu: [2, 2, 0, 2] }, cracks: 0.7, face: { ...popStart.face, red: 0.8, ba: 0.7 } }, [[0.4, { body: { sh: 1.2 } }, "io"], [0.9, { body: { sh: 0.6 } }, "io"]]),
  TLB(popStart, [
    [0.2, { body: { ...M.flare, y: 51, h: 41, w: 46, sh: 0.5 }, face: { red: 0.3, ba: 0.7 } }, "io"],
    [0.55, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 48, sh: 0.9 }, hL: up(-30, 4), hR: up(30, 4), face: { red: 0.55 }, cracks: 0.35 }, "i"],
    [0.8, { body: { ...B0, ...M.flare, y: 50, h: 43, w: 51, bu: [3, 2, 0, 2], sh: 1.3 }, hL: up(-32, -8), hR: up(32, -8), face: { red: 0.8, ba: 0.9 }, cracks: 0.7 }, "o"],
    [1.1, { body: { ...B0, ...M.flare, y: 48, h: 46, w: 54, bu: [5, 4, 0, 4], sh: 1.9 }, face: { red: 1, mo: 0.4 }, cracks: 1 }, "o"],
    [1.28, { body: { ...B0, ...M.squash, y: 59, h: 31, w: 57, sh: 0, bu: [-3, 0, -1, 0] }, hL: up(-38, 6), hR: up(38, 6), fL: { x: 32, y: 88 }, fR: { x: 68, y: 88 }, face: { e: "swirl", mt: "o", mo: 0.3, ba: 0, by: 0, bz: 0, red: 0.2, pale: 0.5, ck: 0.8 }, cracks: 0 }, "h"],
    [1.55, { body: { ...B0, y: 52, h: 40, w: 44, r: 4 }, hL: mitt(-31, 24), hR: mitt(31, 24), face: { mo: 0.2 } }, "o"],
    [2.0, { body: { r: -4 } }, "io"],
    [2.5, { body: { r: 3 }, face: { pale: 0.35 } }, "io"],
    [3.0, { body: { r: 0 }, face: { e: "pip", mt: "curve", mc: -0.2, mo: 0, lid: 0.3, pale: 0.25 } }, "io"],
  ]),
  TLB(popStart, [
    [0.2, { body: { ...M.flare, y: 51, h: 41, w: 46, sh: 0.5 }, face: { red: 0.3, ba: 0.7 } }, "io"],
    [0.55, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 48, sh: 0.9 }, hL: up(-30, 4), hR: up(30, 4), face: { red: 0.55 }, cracks: 0.35 }, "i"],
    [0.8, { body: { ...B0, ...M.flare, y: 50, h: 43, w: 51, bu: [3, 2, 0, 2], sh: 1.3 }, hL: up(-32, -8), hR: up(32, -8), face: { red: 0.8, ba: 0.9 }, cracks: 0.7 }, "o"],
    [1.1, { body: { ...B0, ...M.flare, y: 48, h: 46, w: 54, bu: [5, 4, 0, 4], sh: 1.9 }, face: { red: 1, mo: 0.4 }, cracks: 1 }, "o"],
    [1.28, { body: { ...B0, ...M.squash, y: 59, h: 31, w: 57, sh: 0, bu: [-3, 0, -1, 0] }, hL: up(-38, 6), hR: up(38, 6), fL: { x: 32, y: 88 }, fR: { x: 68, y: 88 }, face: { e: "swirl", mt: "o", mo: 0.3, ba: 0, by: 0, bz: 0, red: 0.2, pale: 0.5, ck: 0.8 }, cracks: 0 }, "h"],
    [1.55, { body: { ...B0, y: 52, h: 40, w: 44, r: 6 }, hL: mitt(-31, 24), hR: mitt(31, 24), face: { mo: 0.2 } }, "o"],
    [2.0, { body: { r: -6 } }, "io"],
    [2.4, { body: { r: 5, y: 51 } }, "io"],
    [2.8, { body: { r: -3 } }, "io"],
    [3.2, { body: { r: 0, y: 52 }, face: { e: "arcD", mt: "curve", mc: 0.4, pale: 0.3 } }, "io"],
    [3.7, { body: { y: 51 }, hL: up(-30, 8), face: { pale: 0.15 } }, "io"],
  ]),
);

/* ================================================================ 두 손 모아 (hope_hands) */
const pleadFace = { e: "puppy", es: 0.95, ba: -0.95, by: -1, mt: "wavy", mc: 0, mo: 0, mw: 0.7, bl: 0.9, ck: 0.95 };
def("hope_hands",
  TLB({ body: { ...M.lean, y: 48, r: 4, h: 41 }, ...clasp(22, 3), fL: { x: 45, y: 88, a: 18 }, fR: { x: 56, y: 87, a: -10 }, face: pleadFace }, [[0.5, { body: { r: -4, x: 49 } }, "io"], [1.0, { body: { r: 4, x: 51 }, ...clasp(18, 3) }, "io"], [1.5, { body: { r: 3 }, ...clasp(22, 3) }, "io"]]),
  TLB({}, [
    [0.12, { body: { y: 52, h: 40 }, face: { mc: 0.2 } }, "o"],
    [0.3, { body: { ...M.lean, y: 48, r: 4, h: 41 }, ...clasp(22, 3), fL: { x: 45, y: 88, a: 18 }, fR: { x: 56, y: 87, a: -10 }, face: pleadFace }, "b"],
    [0.65, { body: { r: -5, x: 48 }, ...clasp(18, 3), face: { es: 1.02 } }, "io"],
    [0.95, { body: { r: 5, x: 52 }, ...clasp(23, 3) }, "io"],
    [1.15, { ...clasp(17, 3), body: { r: 3 } }, "o"],
    [1.3, { ...clasp(23, 3) }, "i"],
    [1.45, { ...clasp(17, 3) }, "o"],
    [1.6, { ...clasp(23, 3) }, "i"],
    [2.0, { body: { r: 6, x: 51, y: 49 }, face: { es: 1.08, bl: 1 }, ...clasp(21, 3) }, "io"],
    [2.5, { body: { r: 5 } }, "io"],
  ]),
  TLB({}, [
    [0.12, { body: { y: 52, h: 40 }, face: { mc: 0.2 } }, "o"],
    [0.3, { body: { ...M.lean, y: 48, r: 4, h: 41 }, ...clasp(22, 3), fL: { x: 45, y: 88, a: 18 }, fR: { x: 56, y: 87, a: -10 }, face: pleadFace }, "b"],
    [0.65, { body: { r: -5, x: 48 }, ...clasp(18, 3), face: { es: 1.02 } }, "io"],
    [0.95, { body: { r: 5, x: 52 }, ...clasp(23, 3) }, "io"],
    [1.2, { body: { y: 56, h: 37, w: 47, r: 0, x: 50 }, ...clasp(24, 3), fL: { x: 40, y: 86, a: 24 }, fR: { x: 60, y: 86, a: -24 }, face: { es: 1.06 } }, "o"],
    [1.5, { body: { y: 57, h: 36 }, ...clasp(18, 3) }, "io"],
    [1.7, { ...clasp(25, 3) }, "i"],
    [1.9, { ...clasp(17, 3) }, "o"],
    [2.1, { ...clasp(25, 3) }, "i"],
    [2.3, { ...clasp(16, 3), body: { y: 52, h: 41, r: 7 } }, "o"],
    [2.8, { body: { r: 7, y: 53 }, ...clasp(14, 3), face: { es: 1.12, bl: 1 } }, "io"],
    [3.2, { body: { r: 6 }, ...clasp(15, 3) }, "io"],
  ]),
);

/* ================================================================ 영혼 이탈 (ghost_die) */
const lying = { body: { ...B0, x: 56, y: 68, h: 42, w: 44, r: 84 }, hL: mitt(-26, 20), hR: mitt(28, -6), fL: { x: 84, y: 60, a: 20 }, fR: { x: 84, y: 78, a: 40 } };
const soulStart: Key[] = [
  [0.2, { body: { y: 48, h: 45, w: 40 }, face: { e: "wide", mt: "o", mo: 1, ba: 0, by: -4, bz: 1, ck: 0.7 } }, "o"],
  [0.5, { body: { ...B0, ...M.spike, y: 49, h: 46, w: 40, r: -2, sh: 0.5 }, hL: mitt(-30, 26), hR: mitt(30, 26), face: { pale: 0.5 } }, "io"],
  [0.8, { body: { r: 12, x: 52, sh: 0 }, face: { e: "x", pale: 0.7, mo: 1 } }, "i"],
  [1.0, { ...lying, face: { e: "x", pale: 0.85 } }, "i"],
  [1.12, { body: { y: 61, r: 70, x: 55 } }, "o"],
  [1.28, { body: { y: 68, r: 84, x: 56 } }, "i"],
];
def("ghost_die",
  TLB({ body: { y: 50, r: -8, h: 44, w: 40 }, hL: mitt(-30, 24), hR: mitt(30, 24), face: { e: "x", mt: "o", mo: 0.8, pale: 0.4 }, ghost: { a: 1, x: 66, y: 22, s: 0.62, r: 8 } }, [[0.6, { ghost: { y: 18, x: 68 } }, "io"], [1.2, { ghost: { y: 23, x: 65 } }, "io"], [1.8, { ghost: { y: 18 } }, "io"]]),
  TLB({}, [
    ...soulStart,
    [1.34, { ghost: { a: 0, x: 58, y: 58, s: 0.4 } }, "l"],
    [1.5, { ghost: { a: 1, x: 60, y: 46, s: 0.7 } }, "o"],
    [1.9, { ghost: { x: 68, y: 26, s: 1, r: 10 } }, "io"],
    [2.4, { ghost: { x: 62, y: 18, s: 1, r: -8 } }, "io"],
    [2.9, { ghost: { x: 70, y: 14, s: 1, r: 8 } }, "io"],
  ]),
  TLB({}, [
    ...soulStart,
    [1.34, { ghost: { a: 0, x: 58, y: 58, s: 0.4 } }, "l"],
    [1.5, { ghost: { a: 1, x: 60, y: 46, s: 0.7 } }, "o"],
    [1.9, { ghost: { x: 68, y: 26, s: 1, r: 10 } }, "io"],
    [2.4, { ghost: { x: 64, y: 14, s: 1.15, r: -10 } }, "io"],
    [2.9, { ghost: { x: 62, y: 16, s: 1.2, r: 0 } }, "io"],
    [3.08, { ghost: { x: 58, y: 50, s: 0.9, r: 20 } }, "i"],
    [3.2, { ghost: { a: 0, x: 57, y: 62, s: 0.4 }, body: { ...B0, ...M.stretch, x: 50, y: 36, h: 55, w: 36, r: 0, sh: 0.8 }, hL: up(-36, -18), hR: up(36, -20), fL: { x: 38, y: 74, a: -10 }, fR: { x: 60, y: 72, a: 10 }, face: { e: "wide", mt: "o", mo: 1, pale: 0, ba: 0, by: -5, bz: 1, ck: 0.7 } }, "b"],
    [3.52, { body: { ...B0, y: 56, h: 36, w: 50 }, hL: mitt(-34, 10), hR: mitt(34, 10), fL: { x: 35, y: 88, a: -4 }, fR: { x: 65, y: 88, a: 4 } }, "i"],
    [3.9, { body: { ...B0, y: 50, h: 42, w: 44 }, face: { e: "arcD", mt: "curve", mc: 0.8, mo: 0, by: 0, bz: 0, ck: 1 } }, "io"],
    [4.4, { body: { y: 51, h: 41 }, hL: mitt(-31, 20), hR: mitt(31, 20) }, "io"],
  ]),
);

/* ================================================================ 요트! (yacht_row): five dice thrown up, all five show the same face */
const cheerHands = { hL: up(-28, -26), hR: up(28, -26) };
def("yacht_row",
  TLB({ body: { y: 48, h: 44 }, ...cheerHands, face: { e: "arc", mt: "curve", mc: 1, mo: 1, ck: 1.15 } }, [[0.4, { body: { y: 46 } }, "io"], [0.9, { body: { y: 48 } }, "io"]]),
  TLB({ face: { e: "pip", mc: 0.5 } }, [
    [0.14, { body: { y: 56, h: 35, w: 50 }, hL: mitt(-33, 10), hR: mitt(33, 10), fL: { x: 36 }, fR: { x: 64 }, face: { e: "arcD", mc: 0.5 } }, "o"],
    [0.32, { body: { ...B0, ...M.stretch, y: 38, h: 48, w: 40, r: -2 }, hL: up(-26, -26), hR: up(26, -28), fL: { x: 42, y: 68, a: -26 }, fR: { x: 58, y: 70, a: 20 }, face: { e: "pip", mt: "curve", mc: 1, mo: 0.6, ba: 0, es: 1.1 } }, "o"],
    [0.7, { body: { ...B0, y: 41, h: 45, w: 42, r: 0 }, hL: up(-24, -34), hR: up(24, -34), fL: { x: 38, y: 74 }, fR: { x: 60, y: 74 } }, "io"],
    [1.05, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 50 }, hL: up(-36, -4), hR: up(36, -4), fL: { x: 35, y: 88 }, fR: { x: 65, y: 88 }, face: { e: "arc", mc: 1, mo: 0.9 } }, "i"],
    [1.3, { body: { ...B0, y: 45, h: 46, w: 41 }, hL: up(-30, -22), hR: up(30, -22), face: { mo: 1, ck: 1.2 } }, "o"],
    [1.7, { body: { y: 48, h: 44 }, hL: up(-28, -26), hR: up(28, -26) }, "io"],
    [2.2, { body: { y: 47 } }, "io"],
  ]),
  TLB({ face: { e: "pip", mc: 0.5 } }, [
    [0.14, { body: { y: 56, h: 35, w: 50 }, hL: mitt(-33, 10), hR: mitt(33, 10), fL: { x: 36 }, fR: { x: 64 }, face: { e: "arcD", mc: 0.5 } }, "o"],
    [0.32, { body: { ...B0, ...M.stretch, y: 38, h: 48, w: 40, r: -2 }, hL: up(-26, -26), hR: up(26, -28), fL: { x: 42, y: 68, a: -26 }, fR: { x: 58, y: 70, a: 20 }, face: { e: "pip", mt: "curve", mc: 1, mo: 0.6, ba: 0, es: 1.1 } }, "o"],
    [0.7, { body: { ...B0, y: 41, h: 45, w: 42, r: 0 }, hL: up(-24, -34), hR: up(24, -34), fL: { x: 38, y: 74 }, fR: { x: 60, y: 74 } }, "io"],
    [1.05, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 50 }, hL: up(-36, -4), hR: up(36, -4), fL: { x: 35, y: 88 }, fR: { x: 65, y: 88 }, face: { e: "arc", mc: 1, mo: 0.9 } }, "i"],
    [1.3, { body: { ...B0, ...M.stretch, y: 34, h: 50, w: 39, r: 0 }, hL: up(-28, -30), hR: up(28, -30), fL: { x: 41, y: 66, a: -20 }, fR: { x: 59, y: 66, a: 20 }, face: { mo: 1.1, ck: 1.3 } }, "o"],
    [1.6, { body: { ...B0, y: 30, h: 46, w: 41, r: -360 }, hL: up(-34, -26), hR: up(34, -26) }, "l"],
    [1.9, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52, r: -360 }, hL: up(-38, -6), hR: up(38, -6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 } }, "i"],
    [2.15, { body: { ...B0, y: 44, h: 47, w: 41, r: -360 }, hL: fist(-30, -28), hR: fist(30, -28), face: { mo: 1, ck: 1.3 } }, "o"],
    [2.6, { body: { y: 48, h: 44, r: -360 } }, "io"],
    [3.1, { body: { y: 47 } }, "io"],
  ]),
);

/* ================================================================ 대역전 (reversal_bolt): beaten, a bolt strikes, back up fighting */
const beaten = { body: { ...M.melt, y: 55, h: 36, w: 49, r: 7 }, hL: mitt(-28, 26), hR: mitt(28, 22), fL: { x: 41, y: 88, a: 14 }, fR: { x: 58, y: 88, a: -14 }, face: { e: "pip", lx: -1, ly: 1.2, lid: 0.5, ba: -0.8, mt: "curve", mc: -0.8, pale: 0.45, ck: 0.8 } };
const fight = { body: { ...B0, ...M.flare, y: 49, h: 43, w: 52 }, hL: fist(-32, -6), hR: fist(32, -6), fL: { x: 36, y: 88, a: -4 }, fR: { x: 64, y: 88, a: 4 }, face: { e: "pip", lx: 0, ly: 0, lid: 0.2, ba: 1, mt: "grit", mc: 0, mo: 0.4, pale: 0, red: 0.5, ck: 1.2 } };
def("reversal_bolt",
  TLB({ ...fight, body: { ...fight.body, sh: 0.6, y: 50 } }, [[0.5, { body: { sh: 1 } }, "io"], [1.0, { body: { sh: 0.5 } }, "io"]]),
  TLB(beaten, [
    [0.7, { body: { y: 56, h: 35 } }, "io"],
    [0.95, { body: { ...B0, ...M.stretch, y: 46, h: 48, w: 40, r: 0, sh: 2.4 }, hL: up(-34, -14), hR: up(34, -14), fL: { x: 38, y: 80, a: -14 }, fR: { x: 62, y: 80, a: 14 }, face: { e: "x", pale: 0, red: 0.2, mt: "o", mo: 1, ba: 0 } }, "h"],
    [1.25, { body: { sh: 2 } }, "l"],
    [1.45, { ...fight, body: { ...fight.body, y: 46, h: 46, w: 53, sh: 1.2 } }, "b"],
    [1.8, { body: { y: 50, h: 42, w: 51, sh: 0.6 } }, "io"],
    [2.2, { body: { y: 49, h: 43 }, hL: fist(-31, -10), hR: fist(31, -10) }, "io"],
    [2.7, { body: { sh: 0.3 } }, "io"],
  ]),
  TLB(beaten, [
    [0.7, { body: { y: 56, h: 35 } }, "io"],
    [0.95, { body: { ...B0, ...M.stretch, y: 46, h: 48, w: 40, r: 0, sh: 2.4 }, hL: up(-34, -14), hR: up(34, -14), fL: { x: 38, y: 80, a: -14 }, fR: { x: 62, y: 80, a: 14 }, face: { e: "x", pale: 0, red: 0.2, mt: "o", mo: 1, ba: 0 } }, "h"],
    [1.25, { body: { sh: 2 } }, "l"],
    [1.45, { ...fight, body: { ...fight.body, y: 46, h: 46, w: 53, sh: 1.2 } }, "b"],
    [1.75, { body: { y: 50, h: 42, w: 51, sh: 0.6 } }, "io"],
    [1.95, { body: { ...B0, ...M.stretch, y: 40, h: 49, w: 40, sh: 2.2 }, hL: up(-34, -10), hR: up(34, -10), face: { e: "x", pale: 0, mo: 1, ba: 0 } }, "h"],
    [2.25, { ...fight, body: { ...fight.body, y: 44, h: 48, w: 54, sh: 1.5 }, hL: fist(-34, -12), hR: fist(34, -12), face: { red: 0.9, mo: 0.7 } }, "b"],
    [2.6, { body: { ...B0, ...M.stomp, y: 56, h: 36, w: 56, sh: 2 }, fL: { x: 31, y: 88 }, fR: { x: 69, y: 88 } }, "i"],
    [2.85, { body: { ...B0, ...M.flare, y: 48, h: 44, w: 53, sh: 0.8 }, hL: fist(-32, -14), hR: fist(32, -14) }, "o"],
    [3.3, { body: { sh: 0.3, y: 49 } }, "io"],
    [3.8, { body: { sh: 0.1 } }, "io"],
  ]),
);

/* ================================================================ 챔피언 (champion_crown) */
const proud = { body: { y: 48, h: 44, w: 44 }, hL: up(-30, -4), hR: up(30, -4), face: { e: "arc", mt: "curve", mc: 1, mo: 1, ck: 1.2, bl: 0.5 }, crown: { a: 1 } };
def("champion_crown",
  TLB({ ...proud, body: { ...proud.body, y: 49 }, hL: up(-27, -6), hR: up(27, -6) }, [[0.4, { body: { y: 47 } }, "io"], [0.9, { body: { y: 49 } }, "io"]]),
  TLB({ crown: { a: 0, y: -22 }, face: { mc: 0.6 } }, [
    [0.15, { body: { y: 55, h: 36, w: 49 }, hL: mitt(-33, 10), hR: mitt(33, 10), face: { e: "arc", mc: 0.9 } }, "o"],
    [0.4, { body: { ...B0, ...M.stretch, y: 38, h: 48, w: 40 }, hL: up(-28, -24), hR: up(28, -24), fL: { x: 42, y: 68, a: -24 }, fR: { x: 58, y: 70, a: 20 }, crown: { a: 1, y: -20 } }, "o"],
    [0.75, { crown: { a: 1, y: 0, r: -8 }, body: { y: 40 } }, "i"],
    [0.95, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52 }, hL: up(-36, -6), hR: up(36, -6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 }, crown: { a: 1, y: 2, r: 8 }, face: { mo: 0.8 } }, "i"],
    [1.15, { body: { ...B0, y: 49, h: 44, w: 43 }, crown: { a: 1, y: 0, r: -3 }, hL: up(-30, -4), hR: up(30, -4), face: { mo: 1, ck: 1.3 } }, "o"],
    [1.5, { crown: { r: 3 }, body: { y: 47 } }, "io"],
    [1.9, { crown: { r: 0 }, body: { y: 49 } }, "io"],
    [2.6, { body: { y: 48 } }, "io"],
  ]),
  TLB({ crown: { a: 0, y: -22 }, face: { mc: 0.6 } }, [
    [0.15, { body: { y: 55, h: 36, w: 49 }, hL: mitt(-33, 10), hR: mitt(33, 10), face: { e: "arc", mc: 0.9 } }, "o"],
    [0.4, { body: { ...B0, ...M.stretch, y: 38, h: 48, w: 40 }, hL: up(-28, -24), hR: up(28, -24), fL: { x: 42, y: 68, a: -24 }, fR: { x: 58, y: 70, a: 20 }, crown: { a: 1, y: -20 } }, "o"],
    [0.75, { crown: { a: 1, y: 0, r: -8 }, body: { y: 40 } }, "i"],
    [0.95, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52 }, hL: up(-36, -6), hR: up(36, -6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 }, crown: { a: 1, y: 2, r: 8 }, face: { mo: 0.8 } }, "i"],
    [1.2, { body: { ...B0, y: 49, h: 44, w: 43 }, crown: { a: 1, y: 0, r: -3 }, hL: up(-12, -34), hR: up(12, -34), face: { mo: 1, ck: 1.3 } }, "o"],
    [1.6, { body: { y: 46, h: 46 }, hL: up(-10, -38), hR: up(10, -38), crown: { r: 3 } }, "io"],
    [1.95, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 50 }, hL: up(-10, -34), hR: up(10, -34), fL: { x: 36, y: 88 }, fR: { x: 64, y: 88 } }, "i"],
    [2.25, { body: { ...B0, ...M.stretch, y: 42, h: 47, w: 40 }, hL: up(-10, -42), hR: up(10, -42), fL: { x: 42, y: 72 }, fR: { x: 58, y: 72 }, crown: { r: -3 } }, "o"],
    [2.7, { body: { ...B0, y: 48, h: 44, w: 43 }, hL: up(-10, -38), hR: up(10, -38), crown: { r: 0 } }, "io"],
    [3.4, { body: { y: 47 } }, "io"],
  ]),
);

/* DIE-DESIGN-3: the 12 new emotes of series 2 (series2-timelines.ts) */
Object.assign(TL, buildSeries2({ TLB, M, B0, up, mitt, fist, clasp }));
/* DIE-EMOTE-UNIFY-1: the 19 redrawn general emotes (series3-timelines.ts) */
Object.assign(TL, buildSeries3({ TLB, M, B0, up, mitt, fist, clasp }));

/* ================================================================ sampling */
export const DUR: Record<string, Record<Level, number>> = {};
for (const id of Object.keys(TL)) {
  DUR[id] = { 1: 0, 2: 0, 3: 0 };
  for (const l of [1, 2, 3] as Level[]) { const k = TL[id][l]; DUR[id][l] = k[k.length - 1][0] + (l === 1 ? 0.2 : 0.35); }
}
export function sample(id: string, lvl: Level, t: number): Pose {
  const tl = TL[id][lvl];
  if (t <= 0) return clone(tl[0][1]);
  for (let i = 0; i < tl.length - 1; i++) {
    const a = tl[i], b = tl[i + 1];
    if (t < b[0]) { const u = (t - a[0]) / (b[0] - a[0] || 1); return lerpPose(a[1], b[1], EASE[b[2] || "io"](u)); }
  }
  return clone(tl[tl.length - 1][1]);
}
/** The moment that best shows each emote in a still picture (shop thumbnail, quick bar, picker). Lv.1 holds its face. */
export const STILL_T: Record<string, number> = {
  ...SERIES2_STILL_T,
  ...SERIES3_STILL_T,
  banzai: 0.34, magma_die: 1.6, pensive: 1.2, sigh_puff: 1.05, teary: 1.5, tongue_out: 0.5, jaw_drop: 0.9, cold_sweat: 1.0, head_pop: 1.1, hope_hands: 1.2, ghost_die: 1.9, yacht_row: 1.3, reversal_bolt: 1.5, champion_crown: 1.2,
};
