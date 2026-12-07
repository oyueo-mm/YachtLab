/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * DIE-DESIGN-3 — acting of the 12 new Die emotes (series 2). Same engine, same palette and the same Lv.1/2/3 rule as
 * the first 14 (timelines.ts): Lv.1 is a held face with a short pop, Lv.2 adds one clear action, Lv.3 is a full
 * little scene with its own props and sound. A key lists only what changes from the previous key.
 */
type Key = [number, any, string?];
type Helpers = {
  TLB: (start: any, keys: Key[]) => [number, any, string][];
  M: Record<string, any>;
  B0: any;
  up: (x: number, y: number) => any;
  mitt: (x: number, y: number) => any;
  fist: (x: number, y: number) => any;
  clasp: (y: number, x: number) => any;
};
export type Series2Timelines = Record<string, Record<1 | 2 | 3, [number, any, string][]>>;

export function buildSeries2({ TLB, M, B0, up, mitt, fist, clasp }: Helpers): Series2Timelines {
  const out: Series2Timelines = {};
  const def = (id: string, a: any, b: any, c: any) => { out[id] = { 1: a, 2: b, 3: c }; };
  /** A run of left/right wobbles of the body: [start, count, step, rotation, bounce around baseY]. */
  const wob = (t0: number, n: number, dt: number, r: number, dy = 0, baseY?: number, ease = "io"): Key[] =>
    Array.from({ length: n }, (_, i) => [t0 + i * dt, { body: baseY != null && dy ? { r: i % 2 ? -r : r, y: baseY + (i % 2 ? -dy : dy) } : { r: i % 2 ? -r : r } }, ease] as Key);

  /* ================================================================ 빵 터짐 (burst_laugh) */
  const laughFace = { e: "arc", mt: "curve", mc: 1, mo: 1, ck: 1.25, bl: 0.9, lid: 0 };
  const belly = clasp(11, 6);
  def("burst_laugh",
    TLB({ body: { y: 51, h: 41, w: 46 }, ...belly, face: laughFace }, [
      ...wob(0.14, 7, 0.1, 3.5), [1.1, { body: { r: 0 } }, "io"],
    ]),
    TLB({ body: { y: 53, h: 38, w: 48, r: 4, x: 49 }, ...belly, face: { ...laughFace, tear: 0.6 }, fL: { x: 38, y: 88, a: -4 }, fR: { x: 62, y: 88, a: 4 } }, [
      ...wob(0.12, 8, 0.1, 5, 1.5, 53),
      [1.0, { body: { ...M.squash, y: 55, h: 35, w: 51, r: 8 }, fL: { x: 36, y: 82, a: -30 }, face: { mo: 0.8 } }, "o"],
      [1.14, { fL: { x: 38, y: 88, a: -4 } }, "i"],
      ...wob(1.24, 6, 0.1, 6, 1.5, 54),
      [2.0, { body: { ...B0, y: 52, h: 40, w: 46, r: 0, x: 50 }, face: { mo: 0.5, tear: 0.2 } }, "io"],
    ]),
    TLB({ body: { y: 53, h: 38, w: 48, r: 4, x: 49 }, ...belly, face: { ...laughFace, tear: 0.7 } }, [
      ...wob(0.12, 7, 0.1, 5, 1.5, 53),
      [0.92, { body: { ...M.squash, y: 55, h: 35, w: 51, r: 14, x: 46 }, fL: { x: 36, y: 82, a: -30 } }, "o"],
      [1.08, { body: { ...B0, y: 59, h: 35, w: 52, r: 8, x: 48 }, hL: fist(-31, 24), hR: fist(31, 14), fL: { x: 32, y: 80, a: -40 }, fR: { x: 66, y: 88, a: 6 }, face: { mo: 1, tear: 1 } }, "o"],
      ...Array.from({ length: 9 }, (_, i) => [1.26 + i * 0.17, i % 2
        ? { body: { r: -9, y: 59, x: 52 }, hL: fist(-31, 14), hR: fist(31, 26), fL: { x: 34, y: 88, a: -4 }, fR: { x: 68, y: 80, a: 40 } }
        : { body: { r: 9, y: 58, x: 48 }, hL: fist(-31, 26), hR: fist(31, 14), fL: { x: 32, y: 80, a: -40 }, fR: { x: 66, y: 88, a: 6 } }, "io"] as Key),
      [2.9, { body: { ...B0, y: 56, h: 38, w: 49, r: 2, x: 50 }, hL: { x: -12, y: -6, t: "mitt", f: 1 }, hR: mitt(31, 20), fL: { x: 39, y: 88, a: -4 }, fR: { x: 61, y: 88, a: 4 }, face: { mo: 0.5, tear: 0.8 } }, "io"],
      [3.3, { body: { y: 52, h: 40, w: 46, r: 0, x: 50 }, hL: { x: -26, y: 12, t: "mitt", f: 1 }, hR: { x: 26, y: 12, t: "mitt", f: 1 }, face: { e: "arc", mc: 0.9, mo: 0.2, tear: 0 } }, "io"],
    ]),
  );

  /* ================================================================ 오열 (wail) */
  const cryFace = { e: "pip", lid: 1, ba: -1, mt: "curve", mc: 0, mo: 1, mw: 1.15, ck: 0.6, bl: 0.7, tear: 1 };
  const rub = (a: number) => ({ hL: { x: -11 + a, y: -7, t: "mitt", f: 1 }, hR: { x: 11 - a, y: -5, t: "mitt", f: 1 } });
  def("wail",
    TLB({ body: { y: 54, h: 38, w: 46 }, ...rub(0), fL: { x: 41, y: 88, a: 8 }, fR: { x: 59, y: 88, a: -8 }, face: cryFace }, [
      ...wob(0.2, 6, 0.14, 2.2), [1.2, { body: { r: 0 } }, "io"],
    ]),
    TLB({ body: { y: 54, h: 38, w: 46 }, ...rub(0), face: cryFace }, [
      [0.2, { body: { ...M.melt, y: 55, h: 37 }, ...rub(2) }, "o"],
      [0.4, { body: { r: -3, y: 52 }, face: { mo: 1.2 }, ...rub(-2) }, "o"],
      [0.6, { body: { r: 3, y: 55 }, ...rub(2) }, "io"],
      [0.8, { body: { r: -3, y: 52 }, ...rub(-2) }, "io"],
      [1.0, { body: { r: 3, y: 55 }, ...rub(2) }, "io"],
      [1.2, { body: { r: -3, y: 52 }, ...rub(-2) }, "io"],
      [1.4, { body: { r: 3, y: 55 }, ...rub(2) }, "io"],
      [1.7, { body: { r: 0, y: 54 }, face: { mo: 0.7 } }, "io"],
      [2.0, { body: { r: 0 } }, "io"],
    ]),
    TLB({ body: { y: 54, h: 38, w: 46 }, ...rub(0), face: cryFace }, [
      [0.25, { body: { ...M.melt, y: 56, h: 36 }, ...rub(2) }, "o"],
      [0.5, { body: { ...B0, y: 50, h: 44, w: 44, r: -5 }, hL: fist(-30, 16), hR: fist(30, 16), face: { mo: 1.3, ba: -1 }, fL: { x: 40, y: 88 }, fR: { x: 60, y: 88 } }, "o"],
      [0.75, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 50, r: 0 }, hL: fist(-32, 8), hR: fist(32, 8) }, "i"],
      [1.0, { body: { ...B0, y: 49, h: 45, w: 43, r: 5 }, face: { mo: 1.35 } }, "o"],
      [1.25, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 50, r: 0 } }, "i"],
      [1.5, { body: { ...B0, y: 49, h: 45, w: 43, r: -5 }, face: { mo: 1.35 } }, "o"],
      [1.75, { body: { ...B0, ...M.squash, y: 57, h: 35, w: 51, r: 0 } }, "i"],
      [2.1, { body: { ...B0, y: 53, h: 40, w: 46, r: 0 }, ...rub(0), face: { mo: 0.9 } }, "io"],
      [2.6, { body: { y: 54, r: 2 }, ...rub(2), face: { mo: 0.7 } }, "io"],
      [3.0, { body: { y: 54, r: 0 }, ...rub(0), face: { mo: 0.4, tear: 0.5 } }, "io"],
    ]),
  );

  /* ================================================================ 억울해 (protest) */
  const protestFace = { e: "pip", lid: 0.12, ba: -1.5, bz: 0.5, mt: "o", mo: 1, mw: 1.1, ck: 1.1, bl: 0.8, red: 0.1, tear: 0.35 };
  const arms = (y: number, x = 38) => ({ hL: up(-x, y), hR: up(x, y) });
  def("protest",
    TLB({ body: { y: 51, h: 41, w: 45 }, ...arms(-2), fL: { x: 37, y: 88, a: -8 }, fR: { x: 63, y: 88, a: 8 }, face: protestFace }, [
      [0.15, { body: { y: 49 }, ...arms(-8) }, "o"],
      [0.4, { body: { y: 51 }, ...arms(-2) }, "io"],
      [0.65, { body: { y: 49 }, ...arms(-8) }, "io"],
      [0.9, { body: { y: 51 }, ...arms(-2) }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 45 }, ...arms(-2), face: protestFace }, [
      [0.12, { body: { ...M.stretch, y: 47, h: 45, w: 42 }, ...arms(-12), fL: { x: 39, y: 80, a: -20 } }, "o"],
      [0.28, { body: { ...B0, ...M.stomp, y: 55, h: 37, w: 49 }, ...arms(2), fL: { x: 36, y: 88, a: 0 } }, "i"],
      [0.5, { body: { ...B0, y: 51, h: 41, w: 45 }, ...arms(-8), fL: { x: 37, y: 88, a: -8 } }, "o"],
      [0.66, { body: { ...B0, ...M.stretch, y: 47, h: 45, w: 42 }, ...arms(-12), fR: { x: 61, y: 80, a: 20 } }, "o"],
      [0.82, { body: { ...B0, ...M.stomp, y: 55, h: 37, w: 49 }, ...arms(2), fR: { x: 64, y: 88, a: 0 } }, "i"],
      [1.04, { body: { ...B0, y: 51, h: 41, w: 45 }, ...arms(-8), fR: { x: 63, y: 88, a: 8 } }, "o"],
      [1.2, { body: { ...B0, ...M.stretch, y: 47, h: 45, w: 42 }, ...arms(-12), fL: { x: 39, y: 80, a: -20 } }, "o"],
      [1.36, { body: { ...B0, ...M.stomp, y: 55, h: 37, w: 49 }, ...arms(2), fL: { x: 36, y: 88, a: 0 } }, "i"],
      [1.9, { body: { ...B0, y: 52, h: 40, w: 46 }, ...arms(8, 33), face: { mo: 0.5, red: 0 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 45 }, ...arms(-2), face: protestFace }, [
      [0.12, { body: { ...M.stretch, y: 47, h: 45, w: 42 }, ...arms(-12), fL: { x: 39, y: 80, a: -20 } }, "o"],
      [0.28, { body: { ...B0, ...M.stomp, y: 55, h: 37, w: 49 }, ...arms(2), fL: { x: 36, y: 88, a: 0 } }, "i"],
      [0.5, { body: { ...B0, y: 51, h: 41, w: 45 }, ...arms(-8), fL: { x: 37, y: 88, a: -8 } }, "o"],
      [0.66, { body: { ...B0, ...M.stretch, y: 47, h: 45, w: 42 }, ...arms(-12), fR: { x: 61, y: 80, a: 20 } }, "o"],
      [0.82, { body: { ...B0, ...M.stomp, y: 55, h: 37, w: 49 }, ...arms(2), fR: { x: 64, y: 88, a: 0 } }, "i"],
      [1.1, { body: { ...B0, y: 49, h: 43, w: 44 }, hL: fist(-34, -14), hR: fist(34, -14), face: { red: 0.7, mo: 1.2 } }, "o"],
      [1.3, { body: { y: 51, r: -4 }, hL: fist(-35, -20), hR: fist(35, -8), face: { red: 0.8 } }, "io"],
      [1.5, { body: { y: 49, r: 4 }, hL: fist(-35, -8), hR: fist(35, -20) }, "io"],
      [1.7, { body: { y: 51, r: -4 }, hL: fist(-35, -20), hR: fist(35, -8) }, "io"],
      [1.9, { body: { ...B0, ...M.stomp, y: 56, h: 36, w: 50, r: 0 }, hL: fist(-32, 6), hR: fist(32, 6), fL: { x: 35, y: 88 }, fR: { x: 65, y: 88 }, face: { red: 0.9, mo: 1.3 } }, "i"],
      [2.2, { body: { ...B0, y: 51, h: 41, w: 45 }, ...arms(-6), face: { red: 0.7 } }, "o"],
      [2.7, { body: { y: 52 }, ...arms(8, 33), face: { mo: 0.5, red: 0.15, tear: 0.7 } }, "io"],
      [3.2, { body: { y: 53, r: 3 }, hL: mitt(-31, 18), hR: mitt(31, 18), face: { mo: 0.3, red: 0, ba: -0.6 } }, "io"],
    ]),
  );

  /* ================================================================ 현타 (blank) */
  const blankFace = { e: "dash", ba: 0, mt: "curve", mc: 0, mo: 0, pale: 0.55, ck: 0.5, lid: 0 };
  const limp = { hL: mitt(-29, 26), hR: mitt(29, 26) };
  const slump = { body: { y: 56, h: 36, w: 48 }, ...limp, fL: { x: 38, y: 88, a: -10 }, fR: { x: 62, y: 88, a: 10 } };
  def("blank",
    TLB({ ...slump, face: blankFace }, [[0.5, { body: { y: 57 } }, "io"], [1.1, { body: { y: 56 } }, "io"]]),
    TLB({ body: { y: 50, h: 42, w: 44 }, hL: mitt(-31, 18), hR: mitt(31, 18), face: { ...blankFace, e: "pip", pale: 0.15, lid: 0.1, mc: 0.4 } }, [
      [0.3, { body: { y: 52 }, face: { mc: 0.2, lid: 0.3 } }, "io"],
      [0.7, { ...slump, body: { ...M.melt, y: 58, h: 33, w: 51 }, face: { e: "dash", pale: 0.5, mc: 0, lid: 0 } }, "i"],
      [0.85, { body: { y: 59, h: 33 } }, "o"],
      [1.5, { body: { y: 58, h: 34 } }, "io"],
      [2.2, { body: { y: 59, h: 33 }, face: { pale: 0.65 } }, "io"],
    ]),
    TLB({ body: { y: 50, h: 42, w: 44 }, hL: mitt(-31, 18), hR: mitt(31, 18), face: { ...blankFace, e: "pip", pale: 0.15, lid: 0.1, mc: 0.4 } }, [
      [0.3, { body: { y: 52 }, face: { mc: 0.2, lid: 0.3 } }, "io"],
      [0.7, { ...slump, body: { ...M.melt, y: 58, h: 33, w: 51 }, face: { e: "dash", pale: 0.5, mc: 0, lid: 0 } }, "i"],
      [0.85, { body: { y: 59, h: 33 } }, "o"],
      [1.6, { body: { y: 58, h: 34 }, face: { e: "pip", lid: 0.9, pale: 0.6 } }, "io"],
      [1.75, { face: { e: "dash", lid: 0 } }, "h"],
      [2.5, { body: { y: 59, h: 33 }, face: { pale: 0.8 } }, "io"],
      [3.0, { body: { y: 58, h: 34 }, face: { pale: 0.8, e: "pip", lid: 0.9 } }, "io"],
      [3.15, { face: { e: "dash", lid: 0 } }, "h"],
      [3.8, { body: { y: 59, h: 33 }, face: { pale: 0.85 } }, "io"],
    ]),
  );

  /* ================================================================ 수상한데? (side_eye) */
  const sideFace = { e: "pip", lid: 0.45, lx: 1.7, ly: 0, ba: 0.6, by: 0, mt: "wavy", mc: 0, mo: 0, mw: 0.9, ck: 0.8, pale: 0 };
  const chin = { hL: mitt(-30, 20), hR: { x: 14, y: 12, t: "mitt", f: 1 } };
  def("side_eye",
    TLB({ body: { y: 51, h: 41, w: 45, r: -7, x: 49 }, ...chin, face: sideFace }, [
      [0.5, { face: { lx: 1.9 } }, "io"], [1.0, { face: { lx: 1.7 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 45, r: -7, x: 49 }, ...chin, face: sideFace }, [
      [0.4, { body: { r: -9 }, face: { lx: -1.8, lid: 0.55 } }, "o"],
      [0.8, { face: { lx: -1.8 } }, "io"],
      [0.95, { body: { r: -5 }, face: { lx: 1.8, lid: 0.45 } }, "o"],
      [1.5, { body: { r: -9 }, face: { lx: -1.8, ba: 0.9 } }, "o"],
      [1.9, { face: { lx: 1.8 } }, "o"],
      [2.5, { body: { r: -7 }, face: { lx: 1.7, ba: 0.6 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 45, r: -7, x: 49 }, ...chin, face: sideFace }, [
      [0.4, { body: { r: -9 }, face: { lx: -1.8, lid: 0.55 } }, "o"],
      [0.8, { face: { lx: -1.8 } }, "io"],
      [0.95, { body: { r: -5 }, face: { lx: 1.8, lid: 0.45 } }, "o"],
      [1.4, { body: { y: 50, r: -12 }, hR: { x: 25, y: -2, t: "fist", f: 1 }, face: { lx: -1.8, ba: 1 } }, "o"],
      [2.0, { body: { y: 52, r: -4, x: 52 }, hR: { x: 26, y: -4, t: "fist", f: 1 }, face: { lx: 1.8, lid: 0.3 } }, "io"],
      [2.6, { body: { y: 51, r: -10, x: 47 }, face: { lx: -1.8, lid: 0.5 } }, "io"],
      [3.1, { body: { y: 49, r: -2, x: 50 }, hR: { x: 14, y: 12, t: "mitt", f: 1 }, face: { e: "wide", lx: 0, ba: 0.4, mt: "o", mo: 0.3 } }, "o"],
      [3.8, { body: { y: 50, r: -4 }, face: { e: "pip", lid: 0.35, lx: 1.6, ba: 0.7, mt: "wavy", mo: 0 } }, "io"],
    ]),
  );

  /* ================================================================ 씩 웃음 (smug_grin) */
  const smugFace = { e: "pip", lid: 0.4, ba: 0.35, mt: "curve", mc: 0.95, mo: 0, mw: 0.8, ck: 1.1, bl: 0.4, lx: 0.4 };
  const hips = { hL: mitt(-25, 6), hR: mitt(25, 6) };
  def("smug_grin",
    TLB({ body: { y: 50, h: 42, w: 45, r: -4 }, ...hips, face: smugFace }, [
      [0.5, { body: { y: 49, r: -5 } }, "io"], [1.1, { body: { y: 50, r: -4 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 45 }, ...hips, face: { ...smugFace, mc: 0.3, lid: 0.15 } }, [
      [0.25, { body: { ...M.lean, y: 50, h: 42, r: -8 }, face: { mc: 1, lid: 0.45, ba: 0.5 } }, "o"],
      [0.7, { body: { y: 49, r: -9 }, fL: { x: 37, y: 88, a: -10 } }, "io"],
      [1.4, { body: { y: 50, r: -7 }, face: { lx: 0.8 } }, "io"],
      [2.0, { body: { y: 49, r: -9 }, face: { lx: -0.2 } }, "io"],
    ]),
    TLB({ body: { x: 8, y: 51, h: 41, w: 45 }, ...hips, face: { ...smugFace, mc: 0.3, lid: 0.15 }, fL: { x: 20, y: 88 }, fR: { x: 38, y: 88 } }, [
      [0.2, { body: { x: 30 }, fL: { x: 30, y: 84, a: -20 }, fR: { x: 50, y: 88 } }, "o"],
      [0.5, { body: { x: 50, ...M.lean, r: -10 }, fL: { x: 40, y: 88, a: -4 }, fR: { x: 62, y: 88, a: 4 } }, "o"],
      [0.62, { body: { ...B0, x: 50, y: 52, h: 40, w: 47, r: -10 } }, "i"],
      [0.9, { body: { y: 49, h: 43, r: -8 }, face: { mc: 1, lid: 0.45, ba: 0.5 } }, "o"],
      [1.6, { body: { y: 50, r: -7 }, face: { lx: 0.8 } }, "io"],
      [2.0, { body: { y: 48, h: 44, r: -4 }, hR: { x: 28, y: -10, t: "open", f: 0 }, face: { lid: 0.3 } }, "o"],
      [2.5, { body: { y: 49, r: -5 }, hR: { x: 28, y: -14, t: "open", f: 0 } }, "io"],
      [3.1, { body: { y: 49, r: -7 }, hR: { x: 25, y: 6, t: "mitt", f: 0 } }, "io"],
    ]),
  );

  /* ================================================================ 졸려 (doze_off) */
  const dozeFace = { e: "pip", lid: 0.8, ba: -0.4, mt: "curve", mc: 0.1, mo: 0, ck: 0.8 };
  const dozeBase = { body: { y: 53, h: 39, w: 46 }, hL: mitt(-29, 22), hR: mitt(29, 22), face: dozeFace };
  def("doze_off",
    TLB(dozeBase, [[0.6, { body: { r: 4, y: 55 }, face: { lid: 0.9 } }, "io"], [1.2, { body: { r: 0, y: 53 }, face: { lid: 0.75 } }, "io"]]),
    TLB(dozeBase, [
      [0.5, { body: { r: 6, y: 55 }, face: { lid: 0.95 } }, "io"],
      [0.8, { body: { r: 10, y: 57 } }, "i"],
      [0.95, { body: { r: -1, y: 52 }, face: { lid: 0.3, e: "pip", mt: "o", mo: 0.3 } }, "o"],
      [1.3, { body: { r: 6, y: 55 }, face: { lid: 0.95, mo: 0 } }, "io"],
      [1.7, { body: { r: 11, y: 57 } }, "i"],
      [1.85, { body: { r: 0, y: 52 }, face: { lid: 0.4, mt: "o", mo: 0.4 } }, "o"],
      [2.4, { body: { r: 4, y: 55 }, face: { lid: 0.9, mo: 0 } }, "io"],
    ]),
    TLB(dozeBase, [
      [0.5, { body: { r: 6, y: 55 }, face: { lid: 0.95 } }, "io"],
      [0.8, { body: { r: 10, y: 57 } }, "i"],
      [0.95, { body: { r: -1, y: 52 }, face: { lid: 0.3, mt: "o", mo: 0.3 } }, "o"],
      [1.3, { body: { r: 7, y: 55 }, face: { lid: 1, mo: 0 } }, "io"],
      [1.9, { body: { r: 4, y: 57, h: 37 }, face: { lid: 1, mt: "o", mo: 0.3 } }, "io"],
      [2.5, { body: { r: 3, y: 57, h: 37 }, face: { lid: 1, mo: 0.5 } }, "io"],
      [3.0, { body: { r: 4, y: 57, h: 37 }, face: { lid: 1, mo: 0.15 } }, "io"],
      [3.3, { body: { ...B0, y: 44, h: 48, w: 42, r: 0 }, hL: up(-30, -14), hR: up(30, -14), fL: { x: 39, y: 78, a: -20 }, fR: { x: 61, y: 78, a: 20 }, face: { e: "wide", lid: 0, ba: 0.4, mt: "o", mo: 1 } }, "o"],
      [3.7, { body: { y: 51, h: 41, w: 45 }, hL: mitt(-31, 18), hR: mitt(31, 18), fL: { x: 39, y: 88 }, fR: { x: 61, y: 88 }, face: { e: "pip", lid: 0.25, ba: -0.2, mt: "curve", mc: 0.2, mo: 0, bl: 0.7 } }, "io"],
      [4.2, { body: { y: 52 } }, "io"],
    ]),
  );

  /* ================================================================ 몰래 보기 (peek_out) — a wall piece is drawn in front by the effects layer (x ≤ 30) */
  const peekFace = { e: "pip", lid: 0, es: 1.15, lx: -1.6, ly: 0, ba: 0, mt: "curve", mc: 0.1, mo: 0, mw: 0.6, ck: 0.5 };
  const peekBody = { x: 42, y: 52, h: 40, w: 44, r: 6 };
  def("peek_out",
    TLB({ body: { ...peekBody, x: 22 }, hL: mitt(-24, 4), hR: mitt(26, 20), fL: { x: 20, y: 88 }, fR: { x: 38, y: 88 }, face: peekFace }, [
      [0.25, { body: { x: 42 } }, "o"],
      [0.7, { face: { lx: -1.2 } }, "io"],
      [1.1, { face: { lx: -1.6 } }, "io"],
    ]),
    TLB({ body: { ...peekBody, x: 22 }, hL: mitt(-24, 4), hR: mitt(26, 20), fL: { x: 20, y: 88 }, fR: { x: 38, y: 88 }, face: peekFace }, [
      [0.25, { body: { x: 42 } }, "o"],
      [0.6, { face: { lx: 1.4, ly: -0.6 } }, "io"],
      [0.9, { face: { lx: -1.6, ly: 0 } }, "io"],
      [1.2, { body: { x: 24 }, face: { lx: -1.2 } }, "i"],
      [1.5, { body: { x: 24 } }, "io"],
      [1.75, { body: { x: 43 }, face: { lx: -1.6, es: 1.25 } }, "o"],
      [2.2, { face: { lx: -1.2, es: 1.15 } }, "io"],
    ]),
    TLB({ body: { ...peekBody, x: 22 }, hL: mitt(-24, 4), hR: mitt(26, 20), fL: { x: 20, y: 88 }, fR: { x: 38, y: 88 }, face: peekFace }, [
      [0.25, { body: { x: 42 } }, "o"],
      [0.6, { face: { lx: 1.4, ly: -0.6 } }, "io"],
      [0.9, { face: { lx: -1.6, ly: 0 } }, "io"],
      [1.15, { body: { x: 24 } }, "i"],
      [1.5, { body: { x: 24 } }, "io"],
      [1.7, { body: { x: 44 }, face: { lx: -1.6, es: 1.3 } }, "o"],
      [2.0, { body: { x: 46 }, face: { e: "wide", es: 1, lx: 0, ba: 0.5, mt: "o", mo: 0.4, bl: 0.7, red: 0.2 } }, "io"],
      [2.5, { body: { x: 50, r: 0 }, hL: up(-34, -12), hR: up(34, -12), fL: { x: 39, y: 88 }, fR: { x: 61, y: 88 } }, "o"],
      [2.7, { body: { x: 50 }, hL: up(-34, -18), hR: up(34, -18), face: { e: "arc", mc: 1, mo: 0.6, ba: 0 } }, "o"],
      [3.2, { body: { x: 50, y: 50, r: 0 }, face: { mo: 0.4 } }, "io"],
    ]),
  );

  /* ================================================================ 이게 되네? (flip_back) */
  const gawk = { e: "wide", pr: 1, ba: 0.6, mt: "o", mo: 0.9, ck: 0.7 };
  def("flip_back",
    TLB({ body: { y: 51, h: 42, w: 44 }, hL: up(-31, 4), hR: up(31, 4), fL: { x: 39, y: 88 }, fR: { x: 61, y: 88 }, face: gawk }, [
      [0.15, { body: { y: 47, h: 44, w: 42, r: -6 }, hL: up(-33, -6), hR: up(33, -6) }, "o"],
      [0.5, { body: { y: 50, r: -3 }, hL: up(-31, 2), hR: up(31, 2) }, "io"],
      [0.9, { body: { y: 51, r: 0 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 42, w: 44 }, hL: up(-31, 4), hR: up(31, 4), face: gawk }, [
      [0.2, { body: { y: 47, h: 44, w: 42, r: -8 }, hL: up(-34, -8), hR: up(34, -8), fL: { x: 39, y: 84 } }, "o"],
      [0.5, { body: { r: -26, x: 54, y: 52 }, fL: { x: 36, y: 78, a: -30 }, fR: { x: 58, y: 88, a: 6 } }, "i"],
      [0.8, { body: { r: -70, x: 60, y: 66 }, fL: { x: 40, y: 66, a: -50 }, fR: { x: 50, y: 70, a: -30 }, hL: up(-30, -14), hR: up(14, -30) }, "i"],
      [0.98, { body: { r: -90, x: 62, y: 72, h: 38, w: 46 }, fL: { x: 38, y: 62 }, fR: { x: 42, y: 74 }, hL: up(-28, -14), hR: { x: 10, y: 28, t: "open", f: 0 } }, "i"],
      [1.1, { body: { y: 73, ...M.squash }, face: { mo: 0.5 } }, "o"],
      [1.5, { body: { y: 72, h: 38 }, fL: { x: 38, y: 60 }, fR: { x: 42, y: 70 }, face: { e: "x", mo: 0.3 } }, "io"],
      [2.2, { body: { y: 72 }, fL: { x: 38, y: 64 }, fR: { x: 42, y: 68 }, face: { e: "pip", lid: 0.2, mo: 0.2 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 42, w: 44 }, hL: up(-31, 4), hR: up(31, 4), face: gawk }, [
      [0.2, { body: { y: 47, h: 44, w: 42, r: -8 }, hL: up(-34, -8), hR: up(34, -8), fL: { x: 39, y: 84 } }, "o"],
      [0.5, { body: { r: -26, x: 54, y: 52 }, fL: { x: 36, y: 78, a: -30 }, fR: { x: 58, y: 88, a: 6 } }, "i"],
      [0.8, { body: { r: -70, x: 60, y: 66 }, fL: { x: 40, y: 66, a: -50 }, fR: { x: 50, y: 70, a: -30 }, hL: up(-30, -14), hR: up(14, -30) }, "i"],
      [0.98, { body: { r: -90, x: 62, y: 72, h: 38, w: 46 }, fL: { x: 38, y: 62 }, fR: { x: 42, y: 74 }, hL: up(-28, -14), hR: { x: 10, y: 28, t: "open", f: 0 } }, "i"],
      [1.1, { body: { y: 73, ...M.squash }, face: { mo: 0.5 } }, "o"],
      [1.5, { body: { y: 72, h: 38 }, fL: { x: 38, y: 60 }, fR: { x: 42, y: 70 }, face: { e: "x", mo: 0.3 } }, "io"],
      [1.9, { body: { y: 72 }, face: { e: "pip", lid: 0.1, mo: 0.2, ba: 0.5 } }, "io"],
      [2.2, { body: { ...B0, r: -40, x: 56, y: 60, h: 42, w: 44 }, hL: up(-30, -20), hR: up(20, -26), fL: { x: 40, y: 78 }, fR: { x: 56, y: 82 }, face: { e: "pip", lid: 0, mo: 0.6, mt: "o" } }, "o"],
      [2.5, { body: { r: 8, x: 52, y: 48, h: 44, w: 42 }, hL: up(-32, -14), hR: up(34, -10), fL: { x: 40, y: 78, a: -18 }, fR: { x: 60, y: 78, a: 18 } }, "o"],
      [2.8, { body: { ...B0, ...M.squash, r: 0, x: 50, y: 56, h: 36, w: 52 }, fL: { x: 35, y: 88 }, fR: { x: 65, y: 88 }, hL: up(-38, -4), hR: up(38, -4) }, "i"],
      [3.05, { body: { ...B0, y: 47, h: 44, w: 42, r: 0, x: 50 }, hL: up(-30, -26), hR: { x: 30, y: -12, t: "fist", f: 0 }, face: { e: "arc", mc: 1, mo: 1, ck: 1.2 } }, "o"],
      [3.6, { body: { y: 50, h: 42, w: 44 }, hL: up(-30, -26), hR: fist(30, -26) }, "io"],
      [4.0, { body: { y: 51 }, face: { mo: 0.6 } }, "io"],
    ]),
  );

  /* ================================================================ 망했다 (crash_flat) */
  def("crash_flat",
    TLB({ body: { y: 61, h: 30, w: 54, r: 0 }, hL: mitt(-34, 18), hR: mitt(34, 18), fL: { x: 36, y: 88, a: -20 }, fR: { x: 64, y: 88, a: 20 }, face: { e: "x", mt: "wavy", mc: 0, mo: 0, pale: 0.6, ck: 0.5 } }, [
      [0.4, { body: { y: 62, h: 29, w: 55 } }, "io"], [1.0, { body: { y: 61, h: 30, w: 54 } }, "io"],
    ]),
    TLB({ body: { y: 50, h: 42, w: 44 }, hL: up(-32, -6), hR: up(32, -6), face: { e: "wide", ba: 0.6, mt: "o", mo: 0.7, pale: 0 } }, [
      [0.2, { body: { r: 4, y: 52 }, face: { e: "x", mt: "wavy", mo: 0, pale: 0.4 } }, "o"],
      [0.5, { body: { r: 20, x: 56, y: 56 }, hL: up(-30, -16), hR: up(30, -10), face: { pale: 0.6 } }, "i"],
      [0.72, { body: { r: 80, x: 64, y: 68, h: 36, w: 48 }, hL: up(-22, -28), hR: mitt(10, 26), fL: { x: 40, y: 80, a: -50 }, fR: { x: 50, y: 78, a: -40 } }, "i"],
      [0.9, { body: { ...B0, r: 90, x: 66, y: 74, h: 30, w: 54 }, fL: { x: 40, y: 70 }, fR: { x: 44, y: 78 } }, "i"],
      [1.1, { body: { y: 75, h: 28, w: 56 } }, "o"],
      [1.8, { body: { y: 74, h: 29 }, hL: up(-20, -30) }, "io"],
      [2.5, { body: { y: 75, h: 28 }, hL: up(-20, -32), face: { pale: 0.7 } }, "io"],
    ]),
    TLB({ body: { y: 50, h: 42, w: 44 }, hL: up(-32, -6), hR: up(32, -6), face: { e: "wide", ba: 0.6, mt: "o", mo: 0.7, pale: 0 } }, [
      [0.2, { body: { r: 4, y: 52 }, face: { e: "x", mt: "wavy", mo: 0, pale: 0.4 } }, "o"],
      [0.5, { body: { r: 20, x: 56, y: 56 }, hL: up(-30, -16), hR: up(30, -10), face: { pale: 0.6 } }, "i"],
      [0.72, { body: { r: 80, x: 64, y: 68, h: 36, w: 48 }, hL: up(-22, -28), hR: mitt(10, 26), fL: { x: 40, y: 80, a: -50 }, fR: { x: 50, y: 78, a: -40 } }, "i"],
      [0.9, { body: { ...B0, r: 90, x: 66, y: 74, h: 30, w: 54 }, fL: { x: 40, y: 70 }, fR: { x: 44, y: 78 }, cracks: 0 }, "i"],
      [1.1, { body: { y: 75, h: 28, w: 56 }, cracks: 1 }, "o"],
      [1.5, { body: { y: 74, h: 29 }, hL: up(-20, -30), cracks: 1 }, "io"],
      [2.0, { body: { y: 75, h: 28 }, hL: up(-20, -36), face: { pale: 0.8 } }, "io"],
      [2.8, { body: { y: 75 }, hL: up(-20, -38) }, "io"],
      [3.4, { body: { y: 75 }, hL: up(-20, -38), face: { pale: 0.9 } }, "io"],
    ]),
  );

  /* ================================================================ 주사위 폭주 (dice_frenzy) */
  const dizzy = { e: "wide", ba: 0.5, mt: "o", mo: 0.7, ck: 0.8 };
  def("dice_frenzy",
    TLB({ body: { y: 51, h: 42, w: 44 }, hL: up(-29, -6), hR: up(29, -6), face: dizzy }, [
      [0.3, { body: { y: 50, r: -2 } }, "io"], [0.6, { body: { y: 52, r: 2 } }, "io"], [1.0, { body: { y: 51, r: 0 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 42, w: 44 }, hL: up(-29, -6), hR: up(29, -6), face: dizzy }, [
      [0.25, { body: { r: -4, x: 48 }, face: { lx: 1, ly: -0.8 } }, "io"],
      [0.5, { body: { r: 4, x: 52 }, face: { lx: -1, ly: 0.8 } }, "io"],
      [0.75, { body: { r: -4, x: 48 }, face: { lx: 1, ly: -0.8 } }, "io"],
      [1.0, { body: { r: 4, x: 52 }, face: { lx: -1, ly: 0.8 }, hL: up(-33, -14), hR: up(33, -10) }, "io"],
      [1.25, { body: { r: -4, x: 48 }, face: { lx: 1, ly: -0.8 } }, "io"],
      [1.5, { body: { r: 4, x: 52 } }, "io"],
      [1.85, { body: { r: 0, x: 50 }, face: { lx: 0, ly: 0 } }, "io"],
      [2.2, { body: { r: 0 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 42, w: 44 }, hL: up(-29, -6), hR: up(29, -6), face: dizzy }, [
      [0.3, { body: { r: -5, x: 47 }, face: { lx: 1, ly: -0.8 } }, "io"],
      [0.6, { body: { r: 5, x: 53 }, face: { lx: -1, ly: 0.8 }, hL: up(-34, -16), hR: up(34, -12) }, "io"],
      [0.9, { body: { r: -5, x: 47 }, face: { lx: 1, ly: -0.8 } }, "io"],
      [1.2, { body: { ...M.stretch, y: 47, h: 45, w: 42, r: 0, x: 50 }, hL: up(-31, -26), hR: up(31, -26), fL: { x: 40, y: 80 }, fR: { x: 60, y: 80 } }, "o"],
      [1.5, { body: { ...B0, r: -180, y: 40 }, face: { e: "swirl", mt: "o", mo: 0.8 } }, "l"],
      [1.8, { body: { r: -360, y: 46 } }, "l"],
      [2.1, { body: { ...B0, ...M.squash, r: -360, y: 56, h: 36, w: 51 }, fL: { x: 35, y: 88 }, fR: { x: 65, y: 88 }, hL: up(-38, -6), hR: up(38, -6) }, "i"],
      [2.4, { body: { ...B0, y: 52, r: -360, h: 41, w: 45 }, face: { e: "swirl", mo: 0.6 } }, "o"],
      [2.8, { body: { r: -352, x: 47, y: 51 }, face: { e: "swirl" } }, "io"],
      [3.2, { body: { r: -368, x: 53 } }, "io"],
      [3.7, { body: { r: -360, x: 50 }, face: { e: "pip", lid: 0.3, mo: 0.3 }, hL: mitt(-31, 18), hR: mitt(31, 18) }, "io"],
    ]),
  );

  /* ================================================================ 행운 폭발 (luck_burst) */
  const cheerFace = { e: "arc", mc: 1, mo: 1, ck: 1.25, bl: 0.7 };
  def("luck_burst",
    TLB({ body: { y: 47, h: 45, w: 42 }, hL: up(-27, -26), hR: up(27, -26), fL: { x: 41, y: 78 }, fR: { x: 59, y: 78 }, face: cheerFace }, [
      [0.25, { body: { y: 45 } }, "io"], [0.6, { body: { y: 48 } }, "io"], [1.1, { body: { y: 47 } }, "io"],
    ]),
    TLB({ body: { y: 52, h: 40, w: 46 }, hL: mitt(-30, 14), hR: mitt(30, 14), face: { e: "wide", mt: "o", mo: 0.6, ba: 0.4 } }, [
      [0.25, { body: { ...M.squash, y: 56, h: 36, w: 50 }, face: { e: "arc", mc: 0.8, mo: 0.4, ba: 0 } }, "i"],
      [0.5, { body: { ...B0, ...M.stretch, y: 34, h: 49, w: 39, r: -3 }, hL: up(-27, -28), hR: up(27, -30), fL: { x: 41, y: 64, a: -30 }, fR: { x: 59, y: 68, a: 20 }, face: { mc: 1, mo: 1, ck: 1.3 } }, "o"],
      [0.9, { body: { ...B0, y: 30, h: 44, w: 42, r: 3 }, hL: up(-33, -34), hR: up(33, -30) }, "io"],
      [1.2, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52, r: 0 }, hL: up(-38, -6), hR: up(38, -6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 } }, "i"],
      [1.45, { body: { ...B0, y: 44, h: 46, w: 41 }, hL: up(-30, -24), hR: up(30, -24), face: { mo: 1 } }, "o"],
      [2.0, { body: { y: 48, h: 44, w: 43 } }, "io"],
      [2.6, { body: { y: 47 } }, "io"],
    ]),
    TLB({ body: { y: 52, h: 40, w: 46 }, hL: mitt(-30, 14), hR: mitt(30, 14), face: { e: "wide", mt: "o", mo: 0.6, ba: 0.4 } }, [
      [0.25, { body: { ...M.squash, y: 56, h: 36, w: 50 }, face: { e: "arc", mc: 0.8, mo: 0.4, ba: 0 } }, "i"],
      [0.5, { body: { ...B0, ...M.stretch, y: 34, h: 49, w: 39, r: -3 }, hL: up(-27, -28), hR: up(27, -30), fL: { x: 41, y: 64, a: -30 }, fR: { x: 59, y: 68, a: 20 }, face: { mc: 1, mo: 1, ck: 1.3 } }, "o"],
      [0.9, { body: { ...B0, y: 30, h: 44, w: 42, r: 3 }, hL: up(-33, -34), hR: up(33, -30) }, "io"],
      [1.2, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52, r: 0 }, hL: up(-38, -6), hR: up(38, -6), fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 } }, "i"],
      [1.45, { body: { ...B0, ...M.stretch, y: 36, h: 49, w: 39, r: 8 }, hL: up(-27, -30), hR: up(27, -32), fL: { x: 42, y: 66 }, fR: { x: 58, y: 68 } }, "o"],
      [1.8, { body: { ...B0, y: 32, h: 44, w: 42, r: -8 } }, "io"],
      [2.1, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52, r: 0 }, fL: { x: 34, y: 88 }, fR: { x: 66, y: 88 }, hL: up(-38, -6), hR: up(38, -6) }, "i"],
      [2.4, { body: { ...B0, y: 45, h: 46, w: 41, r: 0 }, hL: up(-32, -26), hR: up(32, -26), face: { mo: 1, ck: 1.4 } }, "o"],
      [3.0, { body: { y: 48, h: 44, w: 43 } }, "io"],
      [3.7, { body: { y: 47 } }, "io"],
    ]),
  );
  return out;
}

/** The still frame that best represents each new emote in a thumbnail. */
export const SERIES2_STILL_T: Record<string, number> = {
  burst_laugh: 0.34, wail: 0.9, protest: 0.28, blank: 1.1, side_eye: 0.6, smug_grin: 0.9, doze_off: 0.95, peek_out: 0.5, flip_back: 0.98, crash_flat: 1.1, dice_frenzy: 0.5, luck_burst: 0.9,
};
