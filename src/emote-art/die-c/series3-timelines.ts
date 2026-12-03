/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * DIE-EMOTE-UNIFY-1 — acting of the 19 general emotes (4 free + 15 shop) redrawn as the Die character ("series 3").
 * Same engine, palette and Lv.1/2/3 rule as the first 14 (timelines.ts) and the 12 of series 2: Lv.1 holds the face the
 * old emoji showed, Lv.2 adds one clear action that belongs to the feeling, Lv.3 is a little scene with its own props.
 * The feeling must read from eyes, mouth, posture and expression alone; props only add to it.
 * A key lists only what changes from the previous key: [seconds, overrides, easing into this key].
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
export type Series3Timelines = Record<string, Record<1 | 2 | 3, [number, any, string][]>>;

export function buildSeries3({ TLB, M, B0, up, mitt, fist, clasp }: Helpers): Series3Timelines {
  const out: Series3Timelines = {};
  const def = (id: string, a: any, b: any, c: any) => { out[id] = { 1: a, 2: b, 3: c }; };
  /** hands in front of the body (relative to the body centre) and hands back at the sides */
  const fh = (x: number, y: number, t = "mitt") => ({ x, y, t, f: 1 });
  const side = (s: -1 | 1, y = 20, t = "mitt") => ({ x: s * 31, y, t, f: 0 });
  const rest = { hL: side(-1), hR: side(1) };
  const gnd = { fL: { x: 39, y: 88, a: -4 }, fR: { x: 61, y: 88, a: 4 } };
  const air = { fL: { x: 41, y: 74, a: -20 }, fR: { x: 59, y: 74, a: 20 } };
  const IDLE = { ...B0, y: 50, h: 42, w: 44, r: 0, x: 50 };
  const UP = { ...B0, ...M.stretch, y: 36, h: 47, w: 40 };
  const LAND = { ...B0, ...M.squash, y: 56, h: 36, w: 51 };
  /** alternate two partial poses: [start, count, step, A, B, ease] */
  const alt = (t0: number, n: number, dt: number, A: any, B: any, ease = "io"): Key[] => Array.from({ length: n }, (_, i) => [t0 + i * dt, i % 2 ? B : A, ease] as Key);
  const wob = (t0: number, n: number, dt: number, r: number, baseY?: number, dy = 0): Key[] =>
    Array.from({ length: n }, (_, i) => [t0 + i * dt, { body: baseY != null && dy ? { r: i % 2 ? -r : r, y: baseY + (i % 2 ? -dy : dy) } : { r: i % 2 ? -r : r } }, "io"] as Key);
  /** a hop: lift, hang, land */
  const hop = (t0: number, h = 1, arms?: any): Key[] => [
    [t0, { body: { ...UP, y: 50 - 14 * h }, ...air, ...(arms || {}) }, "o"],
    [t0 + 0.2, { body: { ...B0, y: 38 - 4 * h, h: 44, w: 42 } }, "io"],
    [t0 + 0.38, { body: LAND, ...gnd }, "i"],
    [t0 + 0.52, { body: IDLE }, "o"],
  ];

  /* ================================================================ 미소 (smile) — free */
  const smileFace = { e: "pip", mt: "curve", mc: 0.95, ck: 1.1, bl: 0.5 };
  def("smile",
    TLB({ body: { y: 50 }, face: smileFace }, [[0.18, { body: { y: 48 } }, "o"], [0.5, { body: { y: 50, r: 2 } }, "io"], [0.95, { body: { r: -2 } }, "io"], [1.4, { body: { r: 0 } }, "io"]]),
    TLB({ face: { ...smileFace, e: "arc", mc: 1.1 } }, [
      [0.2, { body: { r: 4, x: 52 } }, "io"],
      [0.6, { body: { r: -4, x: 48 }, hR: { x: 36, y: -4, t: "open", f: 0 } }, "io"],
      [0.85, { hR: { x: 36, y: -12 } }, "io"],
      [1.1, { hR: { x: 36, y: -4 } }, "io"],
      [1.35, { hR: { x: 36, y: -12 } }, "io"],
      [1.6, { body: { r: 3, x: 51 }, hR: { x: 31, y: 20, t: "mitt" } }, "io"],
      [2.0, { body: { r: 0, x: 50 } }, "io"],
    ]),
    TLB({ face: { ...smileFace, e: "arc", mc: 1.1, bl: 0.9 } }, [
      ...hop(0.2, 0.6),
      [0.9, { body: { r: 4, x: 52 }, hR: { x: 36, y: -4, t: "open", f: 0 } }, "io"],
      [1.15, { hR: { x: 36, y: -12 } }, "io"],
      [1.4, { hR: { x: 36, y: -4 } }, "io"],
      [1.65, { hR: { x: 36, y: -12 } }, "io"],
      [2.0, { body: { r: -3, x: 49 }, hR: side(1) }, "io"],
      [2.6, { body: { r: 0, x: 50 } }, "io"],
    ]),
  );

  /* ================================================================ 축하 (party) — free: a popper */
  const partyFace = { e: "arc", mc: 1.1, mo: 0.6, ck: 1.2 };
  const poppHold = { hR: fist(32, 2) };
  def("party",
    TLB({ body: { y: 49 }, ...poppHold, face: partyFace }, [[0.2, { body: { y: 47 }, hR: fist(32, -4) }, "o"], [0.6, { body: { y: 49 }, hR: fist(32, 2) }, "io"], [1.0, { body: { y: 47 }, hR: fist(32, -4) }, "io"], [1.4, { body: { y: 49 } }, "io"]]),
    TLB({ ...poppHold, face: partyFace }, [
      [0.25, { body: { ...UP, y: 44, h: 45 }, hR: fist(30, -26), fL: { x: 41, y: 80, a: -10 } }, "o"],
      [0.5, { hR: fist(32, -22) }, "io"],
      [0.58, { body: { ...B0, y: 52, h: 38, w: 48, r: -5 }, hR: fist(26, -18), face: { mo: 1 } }, "o"], // pop!
      [0.8, { body: { ...B0, y: 49, h: 43, w: 45, r: 0 }, hR: fist(32, -24) }, "io"],
      [1.1, { body: { ...UP, y: 42, h: 46 }, hL: up(-30, -28), fL: { x: 41, y: 78 } }, "o"],
      [1.5, { body: { ...LAND, y: 54 }, ...gnd }, "i"],
      [1.8, { body: IDLE, hL: side(-1), hR: fist(32, 0) }, "o"],
      [2.3, { body: { y: 49 } }, "io"],
    ]),
    TLB({ hL: fist(-32, 2), ...poppHold, face: partyFace }, [
      [0.25, { body: { ...UP, y: 44, h: 45 }, hR: fist(30, -26), fL: { x: 41, y: 80, a: -10 } }, "o"],
      [0.56, { hR: fist(32, -22) }, "io"],
      [0.62, { body: { ...B0, y: 52, h: 38, w: 48, r: -6 }, hR: fist(26, -18), face: { mo: 1 } }, "o"], // pop #1
      [0.9, { body: { ...B0, y: 49, h: 43, w: 45, r: 0 }, hL: fist(-30, -26) }, "io"],
      [1.2, { hL: fist(-32, -22) }, "io"],
      [1.26, { body: { ...B0, y: 52, h: 38, w: 48, r: 6 }, hL: fist(-26, -18) }, "o"], // pop #2
      [1.5, { body: { ...UP, y: 36 }, hL: up(-32, -34), hR: up(32, -34), ...air }, "o"],
      [1.9, { body: { ...B0, y: 40, h: 44, w: 42, r: -8 } }, "io"],
      [2.2, { body: { ...LAND, y: 55 }, ...gnd }, "i"],
      [2.5, { body: IDLE, hL: up(-34, -8), hR: up(34, -8), face: { mo: 0.8 } }, "o"],
      [3.0, { body: { y: 49 } }, "io"],
    ]),
  );

  /* ================================================================ 박수 (clap) — free */
  const clapFace = { e: "arc", mc: 1, mo: 0.35, ck: 1.2, bl: 0.4 };
  const apart = (y = 10) => ({ hL: fh(-27, y, "open"), hR: fh(27, y, "open") });
  const together = (y = 18) => ({ hL: fh(-6, y, "clasp"), hR: fh(6, y, "clasp") });
  const claps = (t0: number, n: number, dt: number, y = 18): Key[] => Array.from({ length: n * 2 }, (_, i) => [t0 + i * (dt / 2), i % 2 ? { ...together(y), body: { y: 52, h: 40 } } : { ...apart(y - 8), body: { y: 50, h: 42 } }, i % 2 ? "i" : "o"] as Key);
  def("clap",
    TLB({ ...apart(), face: clapFace }, [...claps(0.3, 2, 0.5), [1.6, { ...apart() }, "o"]]),
    TLB({ ...apart(), face: clapFace }, [...claps(0.2, 6, 0.3), [2.1, { ...together(20), body: { y: 50 } }, "io"], [2.5, { ...apart() }, "io"]]),
    TLB({ ...apart(), face: { ...clapFace, mo: 0.7, ck: 1.3 } }, [
      ...claps(0.15, 4, 0.22),
      ...hop(0.95, 0.6, apart(12)),
      ...claps(1.7, 4, 0.2),
      [2.7, { ...apart(), body: { y: 46 } }, "o"],
      [3.1, { body: { y: 50 } }, "io"],
    ]),
  );

  /* ================================================================ 좋아요 (thumbs_up) — free */
  const thumbFace = { e: "arc", mc: 1, mo: 0.3, ck: 1.2, bl: 0.5 };
  def("thumbs_up",
    TLB({ hR: fh(30, -6, "fist"), face: thumbFace }, [[0.25, { body: { y: 48 }, hR: fh(31, -14, "fist") }, "o"], [0.6, { body: { y: 50 } }, "io"], [1.2, { body: { y: 49 } }, "io"]]),
    TLB({ hR: fh(30, 12, "fist"), face: thumbFace }, [
      [0.2, { body: { r: -4, x: 48 }, hR: fh(34, 4, "fist") }, "i"],
      [0.38, { body: { ...B0, y: 48, h: 44, w: 43, r: 3, x: 51 }, hR: fh(36, -20, "fist") }, "o"],
      [0.6, { hR: fh(36, -17, "fist") }, "io"],
      [0.8, { hR: fh(36, -21, "fist"), body: { y: 47 } }, "io"],
      [1.2, { body: { y: 49, r: 0, x: 50 }, face: { mo: 0.2 } }, "io"],
      [1.8, { hR: fh(34, -16, "fist") }, "io"],
    ]),
    TLB({ hL: fh(-30, 12, "fist"), hR: fh(30, 12, "fist"), face: { ...thumbFace, mo: 0.6 } }, [
      [0.2, { body: LAND }, "i"],
      [0.4, { body: { ...UP, y: 38 }, hL: fh(-36, -20, "fist"), hR: fh(36, -20, "fist"), ...air }, "o"],
      [0.7, { body: { ...B0, y: 40, h: 44, w: 42, r: -4 }, hL: fh(-36, -16, "fist") }, "io"],
      [0.95, { body: { ...LAND, y: 55 }, ...gnd }, "i"],
      [1.2, { body: { ...B0, y: 47, h: 44, w: 43, r: 4 }, hL: fh(-36, -22, "fist"), hR: fh(36, -22, "fist") }, "o"],
      [1.6, { body: { r: -4 }, hL: fh(-36, -17, "fist") }, "io"],
      [2.0, { body: { r: 0, y: 48 }, hR: fh(36, -17, "fist") }, "io"],
      [2.6, { body: { y: 50 } }, "io"],
    ]),
  );

  /* ================================================================ 웃음 (laugh) — head thrown back, knee slap, tears flying sideways */
  const laughFace = { e: "arc", mt: "curve", mc: 1.1, mo: 1, mw: 1.05, ck: 1.3, bl: 0.9 };
  const slapUp = { hL: fh(-30, 16, "fist") }, slapDn = { hL: fh(-27, 31, "fist") };
  def("laugh",
    TLB({ body: { y: 50, r: -9, x: 52 }, ...slapUp, face: laughFace }, [...wob(0.14, 6, 0.12, 7).map(([t, p, e]) => [t, { body: { r: p.body.r - 3 } }, e] as Key), [1.0, { body: { r: -9 } }, "io"]]),
    TLB({ body: { y: 50, r: -9, x: 52 }, ...slapUp, face: laughFace }, [
      [0.15, { body: { r: -12, y: 48 } }, "o"],
      [0.3, { ...slapDn, body: { r: -4, y: 54, h: 39, w: 47 } }, "i"],
      [0.42, { ...slapUp, body: { r: -12, y: 48, h: 42, w: 44 } }, "o"],
      [0.6, { ...slapDn, body: { r: -4, y: 54, h: 39, w: 47 } }, "i"],
      [0.72, { ...slapUp, body: { r: -12, y: 48, h: 42, w: 44 } }, "o"],
      [0.9, { ...slapDn, body: { r: -4, y: 54, h: 39, w: 47 } }, "i"],
      [1.02, { ...slapUp, body: { r: -12, y: 48, h: 42, w: 44 } }, "o"],
      [1.2, { ...slapDn, body: { r: -4, y: 54 } }, "i"],
      ...wob(1.35, 6, 0.1, 6, 52, 1.5),
      [2.2, { body: { r: -8, y: 50, h: 42, w: 44 }, ...slapUp, face: { mo: 0.6 } }, "io"],
    ]),
    TLB({ body: { y: 50, r: -9, x: 52 }, ...slapUp, face: laughFace }, [
      [0.15, { body: { r: -12, y: 48 } }, "o"],
      [0.3, { ...slapDn, body: { r: -4, y: 54, h: 39, w: 47 } }, "i"],
      [0.5, { ...slapUp, body: { r: -12, y: 48, h: 42, w: 44 } }, "o"],
      [0.7, { ...slapDn, body: { r: -4, y: 54, h: 39, w: 47 } }, "i"],
      [0.95, { body: { ...B0, ...M.squash, y: 58, h: 35, w: 51, r: 18, x: 48 }, hL: fh(-26, 24, "fist"), hR: { x: 40, y: 8, t: "open", f: 0 }, fL: { x: 36, y: 86, a: -14 }, face: { mo: 1.2, tear: 0.6 } }, "o"],
      ...Array.from({ length: 8 }, (_, i) => [1.15 + i * 0.16, i % 2
        ? { body: { r: 14, y: 59, x: 49 }, hR: { x: 42, y: 4, t: "open", f: 0 } }
        : { body: { r: 22, y: 57, x: 47 }, hR: { x: 40, y: 14, t: "open", f: 0 } }, "io"] as Key),
      [2.6, { body: { r: 8, y: 54, x: 50, h: 40, w: 46 }, hR: { x: 36, y: -2, t: "open", f: 0 }, face: { mo: 0.6 } }, "io"],
      [3.0, { body: { r: 0, y: 51 }, hR: side(1), hL: side(-1), face: { mo: 0.3, tear: 0.3 } }, "io"],
    ]),
  );

  /* ================================================================ 놀람 (wow) — impressed: wide eyes, small round mouth, stretches up, hands out */
  const wowFace = { e: "wide", mt: "o", mo: 0.3, mw: 0.9, ba: 0, by: -3, ck: 1.1, bl: 0.5, es: 1 };
  def("wow",
    TLB({ body: { y: 51 }, face: wowFace }, [[0.14, { body: { ...B0, ...M.stretch, y: 46, h: 46, w: 41 }, face: { mo: 0.55, by: -5 } }, "o"], [0.5, { body: { ...B0, y: 49, h: 44, w: 43 } }, "io"], [1.1, { body: { y: 50 } }, "io"]]),
    TLB({ body: { y: 51 }, face: wowFace }, [
      [0.15, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 50 } }, "i"],
      [0.38, { body: { ...B0, ...M.stretch, y: 42, h: 48, w: 39 }, hL: up(-36, -8), hR: up(36, -8), fL: { x: 41, y: 80, a: -10 }, fR: { x: 59, y: 80, a: 10 }, face: { mo: 0.6, by: -5 } }, "o"],
      [0.9, { body: { ...B0, y: 43, h: 47, w: 40, r: -4 }, hL: up(-38, -12), hR: up(38, -4) }, "io"],
      [1.4, { body: { r: 4 }, hL: up(-38, -4), hR: up(38, -12) }, "io"],
      [1.9, { body: { ...B0, y: 49, h: 43, w: 44, r: 0 }, hL: side(-1), hR: side(1), ...gnd, face: { mo: 0.35 } }, "io"],
      [2.4, { body: { y: 50 } }, "io"],
    ]),
    TLB({ body: { y: 51 }, face: wowFace }, [
      [0.15, { body: { ...B0, ...M.squash, y: 55, h: 37, w: 50 } }, "i"],
      [0.38, { body: { ...UP, y: 34, h: 49 }, hL: fh(-24, -4, "open"), hR: fh(24, -4, "open"), ...air, face: { mo: 0.7, by: -6 } }, "o"],
      [0.8, { body: { ...B0, y: 36, h: 47, w: 40 } }, "io"],
      [1.05, { body: { ...LAND, y: 55 }, ...gnd }, "i"],
      [1.3, { body: { ...UP, y: 33, h: 49 }, hL: up(-30, -34), hR: up(30, -34), ...air }, "o"],
      [1.75, { body: { ...B0, y: 36, h: 47, w: 40, r: 5 } }, "io"],
      [2.1, { body: { ...LAND, y: 55, r: 0 }, hL: up(-38, -8), hR: up(38, -8), ...gnd }, "i"],
      [2.4, { body: { ...B0, y: 46, h: 46, w: 41 }, hL: up(-30, -26), hR: up(30, -26), face: { mo: 0.5, mc: 0.4 } }, "o"],
      [2.9, { body: { y: 49 }, hL: side(-1), hR: side(1) }, "io"],
      [3.3, { body: { y: 50 } }, "io"],
    ]),
  );

  /* ================================================================ 아쉬움 (cry) — "so close": tears streaming, slumped, a die slips away */
  const cryFace = { e: "puppy", tear: 1, ba: -0.9, mt: "wavy", mw: 0.9, mo: 0, ck: 0.6, bl: 0.5 };
  const rubEye = (a = 0) => ({ hR: fh(10 + a, -10, "mitt") });
  def("cry",
    TLB({ body: { y: 54, h: 38, w: 46, r: 3 }, face: cryFace }, [[0.3, { body: { y: 55, r: 5 } }, "io"], [0.9, { body: { y: 54, r: 2 } }, "io"], [1.4, { body: { y: 55, r: 4 } }, "io"]]),
    TLB({ body: { y: 54, h: 38, w: 46, r: 3 }, face: cryFace }, [
      [0.3, { body: { y: 56, r: 6 }, ...rubEye(2) }, "o"],
      [0.55, { ...rubEye(-3), face: { lid: 0.4 } }, "io"],
      [0.8, { ...rubEye(2) }, "io"],
      [1.05, { ...rubEye(-3) }, "io"],
      [1.3, { ...rubEye(2) }, "io"],
      [1.7, { hR: side(1), body: { y: 55, r: 3 }, face: { lid: 0 } }, "io"],
      [2.3, { body: { y: 54, r: 2 } }, "io"],
    ]),
    TLB({ body: { y: 52, h: 40, w: 45, r: 0, x: 44 }, face: { ...cryFace, tear: 0.4, e: "pip", ba: -0.6, mt: "curve", mc: 0.3 } }, [
      [0.4, { face: { e: "wide", tear: 0, ba: -1, mo: 0.5, mt: "o" }, hR: { x: 36, y: -2, t: "open", f: 0 }, body: { r: -4 } }, "io"], // sees the die slipping away
      [1.0, { hR: { x: 44, y: 8, t: "open", f: 0 }, body: { x: 46, r: -8, y: 52 } }, "o"],
      [1.5, { face: { e: "puppy", tear: 1, ba: -0.95, mt: "wavy", mo: 0, mw: 0.9 }, body: { r: 5, x: 48, y: 56, h: 37, w: 48 }, hR: side(1) }, "i"],
      [1.9, { hL: fist(-30, 34), body: { r: 6, y: 57 } }, "o"],
      [2.15, { hL: fist(-30, 24), body: { y: 56 } }, "io"],
      [2.4, { hL: fist(-30, 34), body: { y: 57 } }, "i"],
      [2.65, { hL: fist(-30, 24) }, "io"],
      [2.9, { hL: fist(-30, 34) }, "i"],
      [3.5, { hL: side(-1), body: { y: 55, r: 3, x: 50 }, face: { tear: 0.8 } }, "io"],
    ]),
  );

  /* ================================================================ 멋짐 (cool) — shades, lean-back, arms crossed */
  const coolFace = { e: "pip", mt: "curve", mc: 0.8, mo: 0, ck: 1.1, bl: 0 };
  def("cool",
    TLB({ body: { y: 50, r: -2 }, face: coolFace }, [[0.4, { body: { y: 49, r: -3 } }, "io"], [1.0, { body: { y: 50, r: 0 } }, "io"], [1.4, { body: { r: -2 } }, "io"]]),
    TLB({ body: { y: 50, r: -2 }, face: coolFace }, [
      [0.3, { hR: fh(15, -8, "open"), body: { r: 3, x: 51 } }, "o"], // pushes the shades up the nose
      [0.55, { hR: fh(15, -12, "open") }, "io"],
      [0.8, { hR: fh(20, 0, "open"), body: { r: -5, y: 49, x: 49 }, face: { mc: 1 } }, "io"],
      [1.2, { hR: { x: 36, y: -2, t: "open", f: 0 } }, "io"], // finger-gun point
      [1.6, { hR: { x: 36, y: -6 }, body: { r: -7 } }, "io"],
      [2.2, { hR: side(1), body: { r: -3 } }, "io"],
    ]),
    TLB({ body: { y: 50, r: -2, x: 22 }, face: coolFace }, [
      [0.3, { hL: fh(-8, 18, "fist"), hR: fh(8, 18, "fist"), body: { ...B0, ...M.lean, r: -6, y: 49, h: 44, w: 43, x: 50 }, face: { mc: 1 } }, "o"], // slides in, arms crossed, chest out
      [0.8, { body: { r: -8 } }, "io"],
      [1.4, { body: { r: -4, y: 50 } }, "io"],
      [1.9, { body: { r: -8, x: 52 } }, "io"],
      [2.4, { hL: fh(-8, 18, "fist"), body: { r: -5, y: 49, x: 50, h: 44 }, face: { mc: 1.3 } }, "io"],
      [3.0, { body: { r: -6 } }, "io"],
    ]),
  );

  /* ================================================================ 고민 (think) — hand on the chin, eyes up, bubble */
  const thinkFace = { e: "pip", lx: -1, ly: -1, mt: "wavy", mw: 0.75, mo: 0, ba: 0.12, bz: 0.5, by: 0, ck: 1, bl: 0 };
  def("think",
    TLB({ body: { y: 51, r: 4 }, hR: fh(9, 22, "mitt"), face: thinkFace }, [[0.3, { body: { r: 6 } }, "io"], [0.9, { body: { r: 2 }, face: { lx: -1.2 } }, "io"], [1.5, { body: { r: 5 } }, "io"]]),
    TLB({ body: { y: 51, r: 4 }, hR: fh(9, 22, "mitt"), face: thinkFace }, [
      [0.3, { body: { r: 8, x: 48 }, face: { lx: -1, ly: -1.2 } }, "io"],
      [0.8, { body: { r: 1, x: 52 }, face: { lx: 1, ly: -1.2, ba: 0.2 } }, "io"],
      [1.3, { body: { r: 8, x: 48 }, face: { lx: -1, ly: -1.2, ba: 0.3 } }, "io"],
      [1.8, { body: { r: 2, x: 51 }, hR: fh(9, 19, "mitt") }, "io"],
      [2.4, { body: { r: 5, x: 50 } }, "io"],
    ]),
    TLB({ body: { y: 51, r: 4 }, hR: fh(9, 22, "mitt"), face: thinkFace }, [
      [0.3, { body: { r: 8, x: 46 }, face: { lx: -1.2, ly: -1.2 } }, "io"],
      [0.7, { body: { x: 40, r: 3 }, fL: { x: 33, y: 86, a: -20 }, fR: { x: 50, y: 88 } }, "io"], // paces left
      [1.2, { body: { x: 46, r: 6 }, fL: { x: 39, y: 88 }, fR: { x: 56, y: 86, a: 20 } }, "io"],
      [1.7, { body: { x: 58, r: 4 }, fL: { x: 50, y: 86 }, fR: { x: 68, y: 88 } }, "io"], // paces right
      [2.2, { body: { x: 54, r: 7 }, fL: { x: 46, y: 88 }, fR: { x: 63, y: 86 } }, "io"],
      [2.7, { body: { x: 50, r: 3 }, ...gnd, face: { lx: 1, ly: -1, ba: 0.2 } }, "io"],
      [3.4, { body: { r: 6 }, face: { lx: -1, ly: -1.2, ba: 0.6 } }, "io"],
    ]),
  );

  /* ================================================================ 머쓱 (sweat) — nervous grin, sweat drop, scratching the back of the head */
  const awkFace = { e: "arc", mt: "curve", mc: 0.8, mo: 0.35, mw: 1, ba: -0.5, ck: 1.1, bl: 1, sweat: 0 };
  const scratch = (a: number) => ({ hR: fh(15 + a, -26, "open") });
  def("sweat",
    TLB({ body: { y: 50, r: -2 }, face: awkFace }, [[0.25, { body: { y: 51, r: 2 } }, "io"], [0.8, { body: { r: -2 } }, "io"], [1.3, { body: { r: 1 } }, "io"]]),
    TLB({ body: { y: 50, r: -2 }, ...scratch(0), face: awkFace }, [
      [0.3, { ...scratch(6), body: { r: 3 } }, "io"],
      [0.5, { ...scratch(-1) }, "io"],
      [0.7, { ...scratch(6) }, "io"],
      [0.9, { ...scratch(-1) }, "io"],
      [1.1, { ...scratch(6) }, "io"],
      [1.3, { ...scratch(-1) }, "io"],
      [1.5, { ...scratch(6) }, "io"],
      [1.9, { hR: side(1), body: { r: -2 }, face: { mo: 0.2 } }, "io"],
    ]),
    TLB({ body: { y: 50, r: -2 }, ...scratch(0), face: awkFace }, [
      [0.3, { ...scratch(6), body: { r: 3 } }, "io"],
      [0.5, { ...scratch(-1) }, "io"],
      [0.7, { ...scratch(6) }, "io"],
      [0.9, { ...scratch(-1) }, "io"],
      [1.1, { ...scratch(6) }, "io"],
      [1.3, { ...scratch(-1) }, "io"],
      [1.55, { body: { r: 5, x: 52 }, face: { lx: 1.6, ly: 0.2, mc: 0.4, mo: 0, e: "pip", ba: -0.9 }, ...scratch(3) }, "io"], // looks away, smile freezes
      [2.2, { hR: side(1), body: { r: 0, x: 50 } }, "io"],
      [2.9, { body: { r: 4, y: 51 } }, "io"],
      [3.4, { body: { r: 4 }, face: { lx: 1.6 } }, "io"],
    ]),
  );

  /* ================================================================ 부탁 (please) — repeated small bows, hands pressed together, peeking up */
  const askFace = { e: "arcD", ba: -1.1, mt: "curve", mc: 0.1, mo: 0, mw: 0.7, ck: 1, bl: 0.5 };
  const praying = (y = 12) => ({ hL: fh(-5, y, "clasp"), hR: fh(5, y, "clasp") });
  def("please",
    TLB({ body: { y: 51, r: 0 }, ...praying(), face: askFace }, [[0.3, { body: { r: 14, y: 54, x: 54 } }, "io"], [0.8, { body: { r: 0, y: 51, x: 50 } }, "io"], [1.2, { body: { r: 10, y: 53, x: 53 } }, "io"], [1.6, { body: { r: 0, x: 50, y: 51 } }, "io"]]),
    TLB({ body: { y: 51, r: 0 }, ...praying(), face: askFace }, [
      [0.25, { body: { r: 16, y: 54, x: 55 } }, "o"],
      [0.45, { ...praying(10), body: { r: 4, y: 52, x: 51 } }, "io"],
      [0.65, { ...praying(14), body: { r: 16, y: 54, x: 55 } }, "io"],
      [0.85, { ...praying(10), body: { r: 4, y: 52, x: 51 } }, "io"],
      [1.05, { ...praying(14), body: { r: 16, y: 54, x: 55 } }, "io"],
      [1.35, { body: { r: 0, y: 50, x: 50 }, face: { e: "puppy", tear: 0.3, ba: -1.4, mo: 0 } }, "io"],
      [2.0, { body: { y: 51 } }, "io"],
      [2.5, { body: { y: 50 } }, "io"],
    ]),
    TLB({ body: { y: 51, r: 0 }, ...praying(), face: askFace }, [
      [0.25, { body: { r: 22, y: 56, x: 56 } }, "o"],
      [0.45, { ...praying(10), body: { r: 8, y: 53, x: 52 } }, "io"],
      [0.65, { ...praying(14), body: { r: 22, y: 56, x: 56 } }, "io"],
      [0.85, { ...praying(10), body: { r: 8, y: 53, x: 52 } }, "io"],
      [1.1, { ...praying(16), body: { r: 40, y: 62, x: 60, h: 40, w: 45 }, fL: { x: 36, y: 88, a: -20 }, fR: { x: 56, y: 88, a: 10 } }, "o"],
      [1.7, { body: { r: 36 } }, "io"],
      [2.0, { body: { r: 4, y: 52, x: 51, h: 43 }, ...gnd, face: { e: "puppy", tear: 0.6, ba: -1.5 } }, "o"],
      [2.5, { ...praying(10) }, "io"],
      [2.8, { ...praying(14), body: { y: 51 } }, "io"],
      [3.3, { body: { y: 50 } }, "io"],
    ]),
  );

  /* ================================================================ 졸림 (sleepy) — nightcap, lies down to sleep (no nose bubble: that is 졸려) */
  const sleepFace = { e: "dash", mt: "curve", mc: 0.25, mo: 0, ck: 0.9, bl: 0.5, ba: -0.2 };
  const lying = { body: { ...B0, r: 90, x: 60, y: 74, h: 38, w: 44 }, hL: { x: -6, y: 4, t: "mitt", f: 1 }, hR: { x: 12, y: 6, t: "mitt", f: 1 }, fL: { x: 24, y: 80, a: 70 }, fR: { x: 30, y: 88, a: 80 } };
  def("sleepy",
    TLB({ body: { y: 53, r: 0 }, face: sleepFace }, [[0.5, { body: { y: 54, r: 5 } }, "io"], [1.1, { body: { y: 52, r: -3 } }, "io"], [1.7, { body: { y: 54, r: 5 } }, "io"]]),
    TLB({ body: { y: 53, r: 0 }, face: sleepFace }, [
      [0.3, { body: { y: 51, h: 45, w: 42 }, face: { e: "pip", lid: 0.3, mt: "o", mo: 1, mw: 1 } }, "o"], // a big yawn
      [0.8, { body: { y: 54, h: 40, w: 46, r: 6 }, face: { e: "dash", mt: "curve", mo: 0, mc: 0.2 } }, "io"],
      [1.2, { body: { r: -8, x: 47 } }, "io"],
      [1.6, { body: { r: 14, x: 54, y: 58 } }, "io"],
      [2.0, { body: { r: 30, x: 58, y: 62 }, fL: { x: 32, y: 88, a: -20 } }, "io"],
      [2.6, { ...lying }, "io"],
      [3.1, { body: { y: 73 } }, "io"],
    ]),
    TLB({ body: { y: 53, r: 0 }, face: sleepFace }, [
      [0.3, { body: { y: 51, h: 45, w: 42 }, face: { e: "pip", lid: 0.3, mt: "o", mo: 1, mw: 1 } }, "o"],
      [0.8, { body: { y: 54, h: 40, w: 46, r: 6 }, face: { e: "dash", mt: "curve", mo: 0, mc: 0.2 } }, "io"],
      [1.4, { body: { r: 20, x: 54, y: 59 } }, "io"],
      [2.0, { ...lying }, "io"],
      [2.8, { body: { y: 73, h: 40 } }, "io"],
      [3.5, { body: { y: 74, h: 38 } }, "io"],
      [4.2, { body: { y: 73, h: 40 } }, "io"],
    ]),
  );

  /* ================================================================ 신남 (yay) — party hat and blower, dance */
  const yayFace = { e: "arc", mt: "curve", mc: 0.9, mo: 0.4, mw: 0.8, ck: 1.3, bl: 0.8 };
  const dance = (a: number): any => ({ body: { x: 50 + a * 5, r: a * 7, y: 51 }, hL: a > 0 ? up(-30, -26) : side(-1, 4), hR: a > 0 ? side(1, 4) : up(30, -26), fL: { x: 39 + a * 4, y: a > 0 ? 88 : 80, a: 0 }, fR: { x: 61 + a * 4, y: a > 0 ? 80 : 88, a: 0 } });
  def("yay",
    TLB({ body: { y: 49 }, face: yayFace }, [[0.2, { body: { y: 46 } }, "o"], [0.5, { body: { y: 50 } }, "i"], [0.9, { body: { y: 46 } }, "o"], [1.2, { body: { y: 50 } }, "i"], [1.6, { body: { y: 49 } }, "io"]]),
    TLB({ body: { y: 49 }, face: yayFace }, [
      ...[1, -1, 1, -1, 1, -1].map((a, i) => [0.2 + i * 0.3, dance(a), i ? "io" : "o"] as Key),
      [2.2, { body: IDLE, hL: up(-34, -8), hR: up(34, -8), ...gnd }, "io"],
      [2.6, { body: { y: 49 } }, "io"],
    ]),
    TLB({ body: { y: 49 }, face: yayFace }, [
      ...[1, -1, 1, -1].map((a, i) => [0.2 + i * 0.26, dance(a), i ? "io" : "o"] as Key),
      [1.25, { body: { ...UP, y: 34, h: 49, x: 50, r: 0 }, hL: up(-30, -34), hR: up(30, -34), ...air }, "o"],
      [1.55, { body: { ...B0, y: 30, h: 45, w: 41, r: -180 } }, "l"],
      [1.85, { body: { ...B0, y: 34, h: 46, w: 40, r: -360 } }, "l"],
      [2.15, { body: { ...LAND, y: 55, r: -360 }, ...gnd, hL: up(-38, -6), hR: up(38, -6) }, "i"],
      ...[1, -1, 1].map((a, i) => [2.4 + i * 0.26, { ...dance(a), body: { x: 50 + a * 5, r: -360 + a * 7, y: 51 } }, "io"] as Key),
      [3.3, { body: { r: -360, x: 50, y: 48 }, hL: up(-34, -24), hR: up(34, -24), ...gnd, face: { mo: 0.9 } }, "o"],
      [3.8, { body: { y: 49 } }, "io"],
    ]),
  );

  /* ================================================================ 의욕 (fired_up) — fists pumped, puffing through the nose */
  const fireFace = { e: "pip", lid: 0.15, ba: 0.7, mt: "curve", mc: 0.7, mo: 0, ck: 1.2, red: 0.2 };
  const pumpL = { hL: fist(-34, 8), hR: fist(34, 8) };
  def("fired_up",
    TLB({ body: { y: 51, r: 3, h: 41, w: 46 }, ...pumpL, face: fireFace }, [[0.3, { body: { y: 49, h: 43 }, face: { red: 0.3 } }, "o"], [0.7, { body: { y: 51, h: 41 } }, "i"], [1.0, { body: { y: 49, h: 43 } }, "o"], [1.4, { body: { y: 51, h: 41 } }, "i"]]),
    TLB({ body: { y: 51, r: 3, h: 41, w: 46 }, ...pumpL, face: fireFace }, [
      [0.25, { body: { y: 53, h: 39, w: 48 }, hL: fist(-34, 14), hR: fist(34, 14) }, "i"],
      [0.45, { body: { y: 46, h: 46, w: 41, r: 0 }, hL: fist(-30, -26), hR: fist(30, -26), fL: { x: 41, y: 80 }, fR: { x: 59, y: 80 }, face: { mc: 0.9, red: 0.4, ba: 0.9 } }, "o"],
      [0.7, { body: { y: 53, h: 39, w: 48 }, hL: fist(-34, 14), hR: fist(34, 14), ...gnd }, "i"],
      [0.95, { body: { y: 46, h: 46, w: 41 }, hL: fist(-30, -26), hR: fist(30, -26), fL: { x: 41, y: 80 }, fR: { x: 59, y: 80 } }, "o"],
      [1.2, { body: { y: 53, h: 39, w: 48 }, hL: fist(-34, 14), hR: fist(34, 14), ...gnd }, "i"],
      [1.8, { body: { y: 50, h: 42, w: 45 }, face: { red: 0.2, ba: 0.7 } }, "o"],
      [2.3, { body: { y: 51 } }, "io"],
    ]),
    TLB({ body: { y: 51, r: 3, h: 41, w: 46 }, ...pumpL, face: fireFace }, [
      [0.25, { body: { y: 54, h: 38, w: 49 }, hL: fist(-34, 18), hR: fist(34, 18) }, "i"],
      [0.5, { body: { ...UP, y: 38, h: 47, r: 0 }, hL: fist(-30, -30), hR: fist(30, -30), ...air, face: { mc: 1, mo: 0.6, red: 0.5, ba: 1 } }, "o"],
      [0.85, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52 }, ...gnd, hL: fist(-36, 12), hR: fist(36, 12) }, "i"],
      [1.1, { body: { ...UP, y: 32, h: 49 }, hL: fist(-30, -34), hR: fist(30, -34), ...air }, "o"],
      [1.45, { body: { ...B0, ...M.squash, y: 56, h: 36, w: 52 }, ...gnd, hL: fist(-36, 12), hR: fist(36, 12) }, "i"],
      [1.7, { body: { y: 51, h: 42, w: 45, sh: 1.1 }, face: { red: 0.55 } }, "o"],
      [2.5, { body: { sh: 1.4 }, hL: fist(-34, 2), hR: fist(34, 2) }, "io"],
      [3.0, { body: { sh: 0, y: 49, h: 43 }, face: { red: 0.3 } }, "o"],
      [3.5, { body: { y: 51, h: 41 } }, "io"],
    ]),
  );

  /* ================================================================ 화남 (angry) — cold glare, arms folded, foot tapping */
  const angryFace = { e: "pip", lid: 0.3, ba: 1.3, mt: "curve", mc: -0.9, mo: 0, ck: 1.1, red: 0.7 };
  const folded = { hL: fh(-9, 18, "fist"), hR: fh(9, 18, "fist") };
  def("angry",
    TLB({ body: { y: 51, h: 41, w: 45 }, hL: fist(-33, 16), hR: fist(33, 16), face: angryFace }, [[0.2, { face: { red: 0.85, ba: 1.5 }, body: { y: 52, h: 40 } }, "i"], [0.7, { body: { y: 51 } }, "io"], [1.1, { face: { red: 0.75 } }, "io"], [1.5, { body: { y: 51 } }, "io"]]),
    TLB({ body: { y: 51, h: 41, w: 45 }, hL: fist(-33, 16), hR: fist(33, 16), face: angryFace }, [
      [0.2, { body: { y: 53, h: 39, w: 47 }, fL: { x: 37, y: 80, a: -20 } }, "o"],
      [0.32, { body: { ...B0, ...M.stomp, y: 57, h: 37, w: 51, sh: 1.2 }, fL: { x: 37, y: 88, a: 0 } }, "i"],
      [0.6, { body: { y: 51, h: 41, w: 45, sh: 0 }, fR: { x: 63, y: 80, a: 20 } }, "o"],
      [0.72, { body: { ...B0, ...M.stomp, y: 57, h: 37, w: 51, sh: 1.2 }, fR: { x: 63, y: 88, a: 0 } }, "i"],
      [1.0, { body: { y: 51, h: 41, w: 45, sh: 0 }, fL: { x: 37, y: 80, a: -20 } }, "o"],
      [1.12, { body: { ...B0, ...M.stomp, y: 57, h: 37, w: 51, sh: 1.2 }, fL: { x: 37, y: 88, a: 0 } }, "i"],
      [1.6, { body: { y: 51, h: 41, w: 45, sh: 0 }, ...gnd, face: { red: 0.75 } }, "io"],
      [2.1, { face: { red: 0.7 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 45 }, hL: fist(-33, 16), hR: fist(33, 16), face: angryFace }, [
      [0.3, { ...folded, body: { y: 51, r: -3 } }, "o"], // arms folded
      [0.6, { body: { r: -8, x: 48 }, face: { lx: -1.6, ly: 0.3, red: 0.8, ba: 1.5 } }, "io"], // turns away: hmph
      [0.9, { body: { ...B0, y: 52, h: 40, w: 46, r: -8 }, fR: { x: 63, y: 82, a: 20 } }, "o"],
      [1.0, { fR: { x: 63, y: 88, a: 0 } }, "i"],
      [1.25, { fR: { x: 63, y: 82, a: 20 } }, "o"],
      [1.35, { fR: { x: 63, y: 88, a: 0 } }, "i"],
      [1.6, { fR: { x: 63, y: 82, a: 20 } }, "o"],
      [1.7, { fR: { x: 63, y: 88, a: 0 } }, "i"],
      [2.2, { body: { r: -3, x: 50 }, face: { lx: -0.8, red: 0.85 } }, "io"],
      [2.8, { body: { r: -6, x: 49 }, face: { lx: -1.6 } }, "io"],
      [3.3, { body: { r: -5 }, face: { red: 0.7 } }, "io"],
    ]),
  );

  /* ================================================================ 분노 (rage) — roaring, fists up, stomping, steam */
  const rageFace = { e: "pip", lid: 0.4, ba: 1.6, mt: "grit", mc: -0.2, mo: 0.9, mw: 1.1, ck: 1.2, red: 1 };
  def("rage",
    TLB({ body: { y: 51, h: 41, w: 46, sh: 1.1 }, hL: fist(-34, 10), hR: fist(34, 10), face: rageFace }, [[0.3, { body: { y: 50, h: 43, w: 47, sh: 1.5 } }, "o"], [0.7, { body: { y: 52, h: 40, sh: 1.2 } }, "io"], [1.1, { body: { y: 50, h: 43, sh: 1.6 } }, "io"], [1.5, { body: { y: 51, h: 41, sh: 1.1 } }, "io"]]),
    TLB({ body: { y: 51, h: 41, w: 46, sh: 1.1 }, hL: fist(-34, 10), hR: fist(34, 10), face: rageFace }, [
      [0.2, { body: { ...UP, y: 42, h: 46, sh: 0 }, hL: fist(-32, -28), hR: fist(32, -28), fL: { x: 40, y: 80 }, fR: { x: 60, y: 80 }, face: { mo: 1.2 } }, "o"],
      [0.42, { body: { ...B0, ...M.stomp, y: 55, h: 38, w: 52, sh: 2 }, hL: fist(-36, 8), hR: fist(36, 8), ...gnd }, "i"],
      [0.7, { body: { ...UP, y: 42, h: 46, sh: 0 }, hL: fist(-32, -28), hR: fist(32, -28), fL: { x: 40, y: 80 }, fR: { x: 60, y: 80 } }, "o"],
      [0.92, { body: { ...B0, ...M.stomp, y: 55, h: 38, w: 52, sh: 2 }, hL: fist(-36, 8), hR: fist(36, 8), ...gnd }, "i"],
      [1.2, { body: { ...UP, y: 42, h: 46, sh: 0 }, hL: fist(-32, -28), hR: fist(32, -28), fL: { x: 40, y: 80 }, fR: { x: 60, y: 80 } }, "o"],
      [1.42, { body: { ...B0, ...M.stomp, y: 55, h: 38, w: 52, sh: 2.4 }, hL: fist(-36, 8), hR: fist(36, 8), ...gnd }, "i"],
      [2.0, { body: { y: 51, h: 41, w: 46, sh: 1.2 }, face: { mo: 0.9 } }, "io"],
      [2.5, { body: { sh: 0.6 }, face: { mo: 0.5 } }, "io"],
    ]),
    TLB({ body: { y: 51, h: 41, w: 46, sh: 1.1 }, hL: fist(-34, 10), hR: fist(34, 10), face: rageFace }, [
      [0.2, { body: { ...M.flare, y: 49, h: 44, w: 50, sh: 1.8 }, hL: fist(-34, -10), hR: fist(34, -10), face: { mo: 1.3 } }, "o"],
      [0.5, { body: { ...UP, y: 40, h: 47, sh: 0 }, hL: fist(-32, -32), hR: fist(32, -32), fL: { x: 40, y: 78 }, fR: { x: 60, y: 78 } }, "o"],
      [0.75, { body: { ...B0, ...M.stomp, y: 55, h: 38, w: 53, sh: 2.4 }, hL: fist(-36, 8), hR: fist(36, 8), ...gnd }, "i"],
      [1.0, { body: { ...UP, y: 40, h: 47, sh: 0 }, hL: fist(-32, -32), hR: fist(32, -32), fL: { x: 40, y: 78 }, fR: { x: 60, y: 78 } }, "o"],
      [1.25, { body: { ...B0, ...M.stomp, y: 55, h: 38, w: 53, sh: 2.6 }, hL: fist(-36, 8), hR: fist(36, 8), ...gnd }, "i"],
      [1.6, { body: { ...M.flare, y: 47, h: 46, w: 52, sh: 2 }, hL: up(-36, -30), hR: up(36, -30), face: { mo: 1.4 } }, "o"],
      [2.6, { body: { sh: 2.6 } }, "io"],
      [3.1, { body: { ...B0, y: 51, h: 41, w: 46, sh: 1.2 }, hL: fist(-34, 8), hR: fist(34, 8), face: { mo: 0.9 } }, "io"],
      [3.6, { body: { sh: 0.6 } }, "io"],
    ]),
  );

  /* ================================================================ 비웃음 (smirk) — sidelong sneer, one corner of the mouth up, brushes it off */
  const smirkFace = { e: "pip", lid: 0.38, lx: 1.4, ly: 0.2, ba: 0.3, mt: "curve", mc: 0, mo: 0, mw: 0.04, ck: 1, bl: 0 };
  def("smirk",
    TLB({ body: { y: 50, r: 6, x: 49 }, face: smirkFace }, [[0.3, { body: { r: 8 }, face: { lx: 1.6 } }, "io"], [0.9, { body: { r: 5, x: 50 } }, "io"], [1.4, { body: { r: 8 } }, "io"]]),
    TLB({ body: { y: 50, r: 6, x: 49 }, face: smirkFace }, [
      [0.3, { body: { r: 10, y: 49 }, hR: { x: 36, y: 4, t: "open", f: 0 } }, "o"], // waves it away
      [0.55, { hR: { x: 38, y: 12 } }, "io"],
      [0.8, { hR: { x: 36, y: 2 } }, "io"],
      [1.05, { hR: { x: 38, y: 12 } }, "io"],
      [1.4, { hR: side(1), body: { r: 4, y: 50 }, face: { lx: 1.2 } }, "io"],
      [2.0, { body: { r: 7 }, face: { lx: 1.6 } }, "io"],
    ]),
    TLB({ body: { y: 50, r: 6, x: 49 }, face: smirkFace }, [
      [0.3, { body: { r: 4, y: 49 }, hL: fh(-9, 18, "fist"), hR: fh(9, 18, "fist"), face: { lx: 0 } }, "o"], // arms folded
      [0.7, { face: { lx: 1.5, ly: 0.4, lid: 0.55 }, body: { r: 9, x: 51 } }, "io"],
      [1.2, { hR: fh(26, -4, "open"), hL: fh(-9, 18, "fist"), body: { r: 12, x: 52 } }, "o"], // brushes the shoulder
      [1.45, { hR: fh(28, 8, "open") }, "o"],
      [1.7, { hR: fh(26, -4, "open") }, "io"],
      [1.95, { hR: fh(28, 8, "open") }, "o"],
      [2.5, { hR: fh(9, 18, "fist"), body: { r: 8, x: 50 }, face: { lx: -1.4, ly: 0.2 } }, "io"],
      [3.1, { body: { r: 6 }, face: { lx: 1.6, lid: 0.6 } }, "io"],
    ]),
  );

  /* ================================================================ 자신감 (confident) — chest out, chin up, hands on hips, sunburst */
  const confFace = { e: "arc", mt: "curve", mc: 1.1, mo: 0, ck: 1.2, bl: 0.3, ba: 0.2 };
  const hips = { hL: fist(-34, 10), hR: fist(34, 10) };
  def("confident",
    TLB({ body: { y: 49, r: -3, h: 44, w: 44 }, ...hips, face: confFace }, [[0.4, { body: { y: 48, r: -5 } }, "io"], [1.0, { body: { y: 49, r: -2 } }, "io"], [1.5, { body: { r: -4 } }, "io"]]),
    TLB({ body: { y: 49, r: -3, h: 44, w: 44 }, ...hips, face: confFace }, [
      [0.3, { body: { x: 54, r: 5 }, fL: { x: 41, y: 88 }, fR: { x: 64, y: 88 } }, "io"],
      [0.7, { body: { x: 46, r: -6 }, fL: { x: 36, y: 88 }, fR: { x: 59, y: 88 } }, "io"],
      [1.1, { body: { x: 54, r: 5 }, fL: { x: 41, y: 88 }, fR: { x: 64, y: 88 } }, "io"],
      [1.5, { body: { x: 46, r: -6 }, fL: { x: 36, y: 88 }, fR: { x: 59, y: 88 } }, "io"],
      [2.0, { body: { x: 50, r: -4, y: 48 }, ...gnd }, "io"],
      [2.5, { body: { y: 49 } }, "io"],
    ]),
    TLB({ body: { y: 49, r: -3, h: 44, w: 44 }, ...hips, face: confFace }, [
      [0.3, { body: { x: 54, r: 5 }, fL: { x: 41, y: 88 }, fR: { x: 64, y: 88 } }, "io"],
      [0.7, { body: { x: 46, r: -6 }, fL: { x: 36, y: 88 }, fR: { x: 59, y: 88 } }, "io"],
      [1.1, { body: { ...B0, ...M.squash, x: 50, r: 0, y: 55, h: 37, w: 51 }, ...gnd }, "i"],
      [1.35, { body: { ...UP, y: 37, h: 48, x: 50, r: -4 }, hR: up(34, -34), ...air }, "o"], // victory fist up
      [1.7, { body: { y: 39, r: 3 } }, "io"],
      [2.0, { body: { ...LAND, y: 55, r: 0 }, hR: fist(34, 10), ...gnd }, "i"],
      [2.3, { body: { y: 48, h: 45, w: 43, r: -5, x: 50 }, hR: fist(34, 10), face: { mc: 1.3 } }, "o"],
      [2.9, { body: { r: -3 } }, "io"],
      [3.4, { body: { r: -6, y: 48 } }, "io"],
    ]),
  );

  /* ================================================================ 깜짝 놀람 (gasp) — hands fly to the mouth, jolts back */
  const gaspFace = { e: "wide", mt: "o", mo: 0.6, by: -4, ba: -0.2, ck: 1.1, es: 1.05 };
  const mouthHands = { hL: fh(-5.5, 9, "mitt"), hR: fh(5.5, 9, "mitt") };
  def("gasp",
    TLB({ body: { y: 51 }, ...mouthHands, face: gaspFace }, [[0.1, { body: { x: 45, r: -8, y: 49 } }, "o"], [0.4, { body: { x: 47, r: -5 } }, "io"], [1.0, { body: { x: 48, r: -4, y: 51 } }, "io"]]),
    TLB({ body: { y: 51 }, hL: side(-1), hR: side(1), face: gaspFace }, [
      [0.1, { body: { ...B0, ...M.stretch, x: 44, y: 42, h: 47, w: 40, r: -10 }, ...mouthHands, fL: { x: 40, y: 78, a: -20 }, fR: { x: 58, y: 80, a: 20 }, face: { mo: 0.9, by: -6 } }, "o"],
      [0.4, { body: { x: 46, y: 51, h: 42, w: 44, r: -6 }, ...gnd }, "i"],
      [0.6, { body: { r: -8, sh: 1 } }, "io"],
      [0.9, { body: { ...B0, ...M.stretch, x: 42, y: 42, h: 47, w: 40, r: -12 }, fL: { x: 38, y: 78, a: -20 } }, "o"],
      [1.2, { body: { x: 45, y: 51, h: 42, w: 44, r: -6, sh: 0 } }, "i"],
      [2.0, { body: { x: 48, r: -4 } }, "io"],
    ]),
    TLB({ body: { y: 51 }, hL: side(-1), hR: side(1), face: gaspFace }, [
      [0.1, { body: { ...B0, ...M.stretch, x: 44, y: 38, h: 48, w: 39, r: -12 }, ...mouthHands, ...air, face: { mo: 1, by: -6 } }, "o"],
      [0.45, { body: { x: 44, y: 51, h: 42, w: 44, r: -6 }, ...gnd }, "i"],
      [0.8, { body: { r: -8, sh: 1.6 }, face: { pale: 0.5 } }, "io"],
      [1.5, { body: { r: -6, sh: 1.6 }, face: { pale: 0.7 } }, "io"],
      [1.8, { body: { sh: 0 }, hL: up(-30, -6), hR: up(30, -6), face: { mo: 0.9, pale: 0.3 } }, "o"],
      [2.2, { body: { ...B0, ...M.stretch, x: 56, y: 40, h: 47, w: 40, r: 8 }, hL: up(-34, -14), hR: up(34, -10), ...air }, "o"],
      [2.6, { body: { x: 54, y: 51, h: 42, w: 44, r: 5 }, ...gnd, ...mouthHands, face: { mo: 0.6 } }, "i"],
      [3.2, { body: { x: 50, r: 0 }, face: { pale: 0 } }, "io"],
    ]),
  );

  return out;
}

/** The still frame that best represents each emote in a thumbnail. */
export const SERIES3_STILL_T: Record<string, number> = {
  smile: 0.6, party: 0.6, clap: 0.45, thumbs_up: 0.8, laugh: 0.42, wow: 0.9, cry: 1.05, cool: 0.8, think: 0.8,
  sweat: 0.7, please: 0.65, sleepy: 2.0, yay: 0.5, fired_up: 0.45, angry: 0.72, rage: 0.42, smirk: 0.9, confident: 0.7, gasp: 0.4,
};
