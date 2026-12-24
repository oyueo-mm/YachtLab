import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_BOARDS } from "../src/play/nextgfx/scenes";
import { LAB_PROTOTYPE_BOARDS } from "../src/play/nextgfx/scenes/lab-prototypes";
import { NEXT_BOARD_ROLLOUT, NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";
import { MOMENT_VARIANT_IDS } from "../src/play/nextgfx/variants";
import { FLOOR_TOP, HEAVEN, HEAVEN_ISLES, HELL, HELL_CHAINS, HELL_SPIRES, HORIZON, glslConst, halfWidth, hexVec } from "../src/play/nextgfx/scenes/celestial/layout";
import { CELESTIAL_TEXT, CELESTIAL_VARIANT_TEXT } from "../src/lab/nextgfx/celestial-text";
import { affinity, onAffinity } from "../src/play/nextgfx/scenes/celestial/affinity";

/**
 * CELESTIAL-INFERNAL-1 (D-1420): the first-pass heaven and hell boards are admin-lab drafts (".v1") and never reach the game, the shop, the draw pools or the rollout.
 * CELESTIAL-INFERNAL-3 (D-1424): the second pass (A direction) became the product boards "board.heaven" and "board.hell"; their registry, rollout and catalogue
 * entries are checked here, and the lab-only parts (drafts, B directions, the two non-product dice looks) stay out of the game.
 */
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const src = join(__dirname, "../src");
const drafts = ["board.heaven.v1", "board.hell.v1", "board.heaven.v2", "board.hell.v2"]; // ".v2" was the product until D-1694
const products = ["board.heaven", "board.hell"];

describe("the first-pass drafts stay in the lab; the product boards are registered", () => {
  it("drafts are not in the board registry, the rollout, or any catalogue/economy/server file", () => {
    expect(LAB_PROTOTYPE_BOARDS.map((b) => b.id)).toEqual(drafts);
    for (const id of drafts) {
      expect(NEXT_BOARDS.map((b) => b.id)).not.toContain(id);
      expect(NEXT_BOARD_SCENES).not.toContain(id);
      expect(NEXT_BOARD_ROLLOUT.has(id)).toBe(false);
    }
    const allowed = ["src/play/nextgfx/scenes/celestial/", "src/play/nextgfx/scenes/celestial2/", "src/lab/nextgfx/", "src/play/nextgfx/scenes/lab-prototypes.ts", "src/play/nextgfx/variants.ts"];
    const users = walk(src).filter((f) => /\.(ts|tsx|css)$/.test(f) && /board\.(heaven|hell)\.v[12]\b/.test(readFileSync(f, "utf8"))).map((f) => relative(join(src, ".."), f));
    for (const u of users) expect(allowed.some((a) => u.startsWith(a) || u === a), u).toBe(true);
    // the worker (economy, draw pools, shop) never names them either
    const worker = join(__dirname, "../worker/src");
    for (const f of walk(worker).filter((x) => /\.ts$/.test(x))) expect(readFileSync(f, "utf8"), f).not.toMatch(/board\.(heaven|hell)\.v[12]\b/);
  });
  it("the product boards are in the registry and the rollout, each factory builds the scene of its own id, and the lab keeps the two directions", () => {
    for (const id of products) {
      expect(NEXT_BOARDS.map((b) => b.id)).toContain(id);
      expect(NEXT_BOARD_SCENES).toContain(id);
      expect(NEXT_BOARD_ROLLOUT.has(id)).toBe(true);
      expect(NEXT_BOARDS.find((b) => b.id === id)!.factory().id).toBe(id);
      expect(MOMENT_VARIANT_IDS[id]).toBeUndefined(); // one direction, chosen by the OWNER (D-1694)
      expect(CELESTIAL_TEXT[id].name).not.toMatch(/시제품/);
    }
    for (const b of LAB_PROTOTYPE_BOARDS) {
      expect(b.factory().id).toBe(b.id);
      expect(MOMENT_VARIANT_IDS[b.id]).toEqual([0, 1]);
      expect(CELESTIAL_VARIANT_TEXT[b.id]).toHaveLength(2);
      expect(CELESTIAL_TEXT[b.id].name).toMatch(/시제품|이전 상품/);
    }
  });
});

describe("shared layout of the two renderers", () => {
  it("keeps every landmark inside the tray and the colours valid", () => {
    expect(FLOOR_TOP).toBeLessThan(HORIZON);
    for (const i of HEAVEN_ISLES) { expect(Math.abs(i.x)).toBeLessThanOrEqual(1); expect(i.y).toBeGreaterThan(HORIZON); expect(i.y).toBeLessThan(1); expect(i.s).toBeGreaterThan(0.03); }
    for (const s of HELL_SPIRES) { expect(Math.abs(s[0])).toBeLessThanOrEqual(1); expect(s[1]).toBeGreaterThan(0); expect([0, 1, 2]).toContain(s[3]); }
    for (const c of HELL_CHAINS) { expect(c[0]).not.toBe(c[2]); expect(c[5]).toBeGreaterThan(0.03); }
    expect(HELL.seal[1] + HELL.seal[2]).toBeLessThan(FLOOR_TOP);
    for (const p of [...HEAVEN.sky, ...HELL.sky]) for (const hex of Object.values(p)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(hexVec("#ff8000")).toEqual([1, 128 / 255, 0]);
  });
  it("turns rows into a GLSL constant array and scales with the aspect", () => {
    expect(glslConst("A", [[1, 2], [3, 4]])).toBe("const vec2 A[2] = vec2[2](vec2(1.000,2.000),vec2(3.000,4.000));");
    expect(halfWidth(2.4)).toBeCloseTo(1.2);
    expect(halfWidth(1.2)).toBeCloseTo(0.8);
  });
});

describe("dice affinity (lab only)", () => {
  it("defaults to none, accepts the two collections, ignores anything else, and tells scenes to redraw", () => {
    expect(affinity.get()).toBe(0);
    let n = 0;
    const off = onAffinity(() => n++);
    affinity.set(1); expect(affinity.get()).toBe(1);
    affinity.set(2); expect(affinity.get()).toBe(2);
    affinity.set(7); expect(affinity.get()).toBe(0);
    expect(n).toBe(3);
    off();
  });
});

describe("second pass (CELESTIAL-INFERNAL-2) and the prototype dice stay in the lab", () => {
  it("has four prototype dice with a known pattern and a collection each, none of them a catalogue item", async () => {
    const { PROTO_DICE } = await import("../src/lab/nextgfx/celestial-dice");
    const { itemById } = await import("../src/economy/live/catalog");
    expect(PROTO_DICE.map((d) => d.look.pattern)).toEqual(["celestial", "celestial", "infernal", "infernal"]);
    expect(PROTO_DICE.map((d) => d.aff)).toEqual([1, 1, 2, 2]);
    for (const d of PROTO_DICE) {
      expect(d.look.face).toMatch(/^#[0-9a-f]{6}$/);
      expect(itemById(`dice.${d.key}`) ?? null).toBeNull();
    }
    const { diceMaterialSpec } = await import("../src/dice3d/dice-material");
    expect(diceMaterialSpec(PROTO_DICE[0].look).detail).toBe("veins");
    expect(diceMaterialSpec(PROTO_DICE[3].look).selfGlow).toBeGreaterThan(diceMaterialSpec(PROTO_DICE[2].look).selfGlow);
  });
  it("paints every face of the prototype dice without throwing", async () => {
    const { PROTO_DICE } = await import("../src/lab/nextgfx/celestial-dice");
    const { paintFace } = await import("../src/dice3d/face-paint");
    const calls: string[] = [];
    const g = new Proxy({}, { get: (_t, k) => (k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : (...a: unknown[]) => { calls.push(String(k)); return a; }), set: () => true });
    for (const d of PROTO_DICE) for (let v = 1; v <= 6; v++) expect(() => paintFace(g as never, v, 128, d.look)).not.toThrow();
    expect(calls.length).toBeGreaterThan(200);
  });
  it("keeps the first two passes out of the live board chunk (the product scenes, the courts, are in it)", () => {
    const index = readFileSync(join(src, "play/nextgfx/scenes/index.ts"), "utf8");
    expect(index).toMatch(/from "\.\/courts"/);
    expect(index).not.toMatch(/from "\.\/celestial2"/);
    expect(index).not.toMatch(/from "\.\/celestial"/);
    expect(readFileSync(join(src, "play/nextgfx/scenes/lab-prototypes.ts"), "utf8")).toMatch(/from "\.\/celestial"/);
  });
});

describe("the runtime still of the second-pass boards", () => {
  it("is rejected when it is blank, so the painted floor stays under the living layer", async () => {
    const { looksEmpty } = await import("../src/play/nextgfx/scenes/celestial2/still");
    const ctx = (rgba: (i: number) => number[]) => ({ getImageData: (_x: number, _y: number, w: number, h: number) => { const d = new Uint8ClampedArray(w * h * 4); for (let p = 0; p < w * h; p++) d.set(rgba(p), p * 4); return { data: d }; } }) as unknown as CanvasRenderingContext2D;
    expect(looksEmpty(ctx(() => [0, 0, 0, 0]), 64, 64)).toBe(true); // transparent (nothing was drawn)
    expect(looksEmpty(ctx(() => [0, 0, 0, 255]), 64, 64)).toBe(true); // opaque black (cleared buffer)
    expect(looksEmpty(ctx((p) => (p % 2 ? [90, 120, 200, 255] : [20, 10, 30, 255])), 64, 64)).toBe(false); // a lit picture
  });
});
