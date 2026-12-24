import { afterEach, expect, test, vi } from "vitest";

const painted: string[] = [];
vi.mock("../src/play/nextgfx/creatures/paint1", async (orig) => ({ ...(await orig<object>()), paintSheet: () => { painted.push("v1"); return { width: 4, height: 4 }; } }));
vi.mock("../src/play/nextgfx/creatures/paint", async (orig) => ({ ...(await orig<object>()), paintSheet: () => { painted.push("v2"); return { width: 4, height: 4 }; } }));

const { CreatureLayer } = await import("../src/play/nextgfx/creatures/layer");
const { CREATURE_SETS } = await import("../src/play/nextgfx/creatures/sets");
const { setCreatureVariant } = await import("../src/play/nextgfx/creatures/variant");

afterEach(() => { setCreatureVariant(2); vi.unstubAllGlobals(); });

/** The lab's side by side view builds the candidate with one set and the board in use with another, and sheets are painted only when a creature first shows. */
test("a creature layer keeps the set it was built with when another board changes the set afterwards", () => {
  vi.stubGlobal("document", {});
  const gl = new Proxy({}, { get: (_, k) => (k === "createTexture" ? () => ({}) : typeof k === "string" && /^[A-Z]/.test(k) ? 0 : () => null) });
  const paintsOf = (layer: object) => {
    painted.length = 0;
    Object.assign(layer, { gl });
    (layer as { defsFor(level: number, A: number): unknown }).defsFor(3, 2.4);
    return new Set(painted);
  };
  setCreatureVariant(1);
  const candidate = new CreatureLayer(CREATURE_SETS.meadow);
  setCreatureVariant(2);
  const inUse = new CreatureLayer(CREATURE_SETS.meadow);
  expect(paintsOf(candidate)).toEqual(new Set(["v1"]));
  expect(paintsOf(inUse)).toEqual(new Set(["v2"]));
});
