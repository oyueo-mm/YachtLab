import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { NEXT_LOOK, capsuleColor, classicDraw, craneResult, craneResults, lookOrNull, nextLook, trayResults } from "../src/shell/draw/crane/crane-flow";
import { inTime, makeRevealSkin } from "../src/lab/graphics/reveal-skin";
import { NEXT_DICE_ROLLOUT, nextDieOf } from "../src/dice3d/next/rollout";
import { assetBlob } from "../src/dice3d/next/load-map";
import { ITEMS, lookAt } from "../src/economy/live/catalog";
import { viewHeight } from "../src/lab/graphics/board-place";
import type { DrawReceipt } from "../src/economy/live/draw";

const receipt = (over: Partial<DrawReceipt> = {}): DrawReceipt => ({ requestId: "r1", at: 1, pool: "standard", dice: [2, 2, 4, 1, 6], hand: "pair", itemId: "dice.mint", cost: 250, duplicateCoins: 0, ...over });

describe("claw machine presentation of server receipts", () => {
  it("takes new / duplicate / refund from the receipt, not from the rarity table", () => {
    const fresh = craneResult(receipt())!; expect(fresh.dup).toBe(false); expect(fresh.refund).toBe(0);
    const dup = craneResult(receipt({ duplicateCoins: 37 }))!; expect(dup.dup).toBe(true); expect(dup.refund).toBe(37);
  });
  it("a closed capsule's colour depends only on its place, never on the hand / rarity inside", () => {
    const hands = ["none", "pair", "triple", "full", "yacht"] as const;
    const colours = (hand: (typeof hands)[number]) => craneResults(Array.from({ length: 10 }, (_, i) => receipt({ requestId: "r" + i, hand })))!.map((r) => r.colorIndex).join();
    expect(new Set(hands.map(colours)).size).toBe(1);
  });
  it("items the machine cannot show (not a die or a board, or unknown) make it step aside for the earlier reveal", () => {
    expect(craneResult(receipt({ itemId: "bubble.mint" }))).toBeNull();
    expect(craneResult(receipt({ itemId: "no.such.item" }))).toBeNull();
    expect(craneResults([receipt(), receipt({ itemId: "bubble.mint" })])).toBeNull();
    expect(craneResults([])).toBeNull();
  });
  it("the emergency switch: ?draw=classic or the stored flag", () => {
    expect(classicDraw("", { getItem: () => null })).toBe(false);
    expect(classicDraw("?draw=classic", { getItem: () => null })).toBe(true);
    expect(classicDraw("", { getItem: (k) => (k === "yachtlab.draw.classic" ? "1" : null) })).toBe(true);
  });
});

describe("the capsule keeps its colour from the claw to the opening (GACHA-CRANE-4)", () => {
  it("the delivered capsule's colour wins over the position colour; only a skipped machine falls back", () => {
    expect(capsuleColor(0, 5)).toBe(0); expect(capsuleColor(3, 5)).toBe(3);
    expect(capsuleColor(null, 5)).toBe(5); expect(capsuleColor(undefined, 5)).toBe(5);
  });
  it("in the ten-tray the delivered colour takes the first place and nothing else changes", () => {
    const base = craneResults(Array.from({ length: 10 }, (_, i) => receipt({ requestId: "r" + i })))!;
    const t = trayResults(base, 0);
    expect(t[0].colorIndex).toBe(0); expect(t.slice(1).map((r) => r.colorIndex)).toEqual(base.slice(1).map((r) => r.colorIndex));
    expect(trayResults(base, null)).toEqual(base);
  });
  it("the shop stage passes the engine's caught colour to the opening (the earlier bug forced the position colour, a fixed yellow-ish default)", () => {
    const src = readFileSync(new URL("../src/shell/draw/crane/CraneShopStage.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/capsuleColor\(e\.state\.caught\?\.colorIndex/);
    expect(src).not.toMatch(/colorIndex: r\.colorIndex/);
  });
});

describe("the machine's new look (D-1198)", () => {
  const store = (v: string | null) => ({ getItem: () => v });
  it("is on, and goes back for everyone with one constant or for one device with the address or its key", () => {
    expect(NEXT_LOOK).toBe(true);
    expect(nextLook("", store(null))).toBe(true);
    expect(nextLook("", store(null), false)).toBe(false);
    expect(nextLook("?draw=current", store(null))).toBe(false);
    expect(nextLook("", store("current"))).toBe(false);
    expect(nextLook("", { getItem: () => { throw new Error("blocked"); } })).toBe(true);
  });
  it("opens the machine without it when the files fail, are too slow or cannot even be asked for", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await lookOrNull(async () => 7)).toBe(7);
    expect(await lookOrNull(() => Promise.reject(new Error("404")))).toBeNull();
    expect(await lookOrNull(() => { throw new Error("no import"); })).toBeNull();
    expect(await lookOrNull(() => new Promise(() => {}), 5)).toBeNull();
    warn.mockRestore();
  });
  it("gives heaven the upper part of a tall window, where its picture would be cut off, and every other board the whole screen", () => {
    expect(viewHeight("board.heaven", 344, 620)).toBe(400);
    expect(viewHeight("board.heaven", 1280, 700)).toBeNull();
    expect(viewHeight("board.hell", 344, 620)).toBeNull();
  });
  it("a won die's pictures that take too long give way to the painted die, and are thrown away when they arrive", async () => {
    const gone: string[] = []; let arrive = (_: string) => {};
    expect(await inTime(new Promise<string>((r) => { arrive = r; }), 5, (v) => gone.push(v))).toBeNull();
    expect(gone).toEqual([]); arrive("late"); await new Promise((r) => setTimeout(r, 0)); expect(gone).toEqual(["late"]);
    expect(await inTime(Promise.resolve("here"), 1000, (v) => gone.push(v))).toBe("here");
    await expect(inTime(Promise.reject(new Error("404")), 1000, () => {})).rejects.toThrow("404");
  });
  it("shows a won die the way the game's table draws it: a die the game still paints is painted here too, and so is every die on a software renderer (D-1712)", async () => {
    const die = makeRevealSkin(true).die!;
    const gl = { RENDERER: 1, getExtension: () => null, getParameter: () => "Google SwiftShader" };
    const o = { renderer: { getContext: () => gl, debug: { onShaderError: null } } as never, low: false, level: 1, broken: () => {} };
    for (const i of ITEMS.filter((x) => x.category === "dice")) {
      const ref = nextDieOf(lookAt(i, 1).dice!); expect(!!ref, i.id).toBe(NEXT_DICE_ROLLOUT.has(i.id.slice(5).replace(".", "_")));
      expect(await die(i.id, null as never, o), i.id).toBeNull();
    }
  });
});

describe("bundled art under the site's security policy", () => {
  it("unpacks a file the build packed into the script without asking the network for it (connect-src refuses data: addresses)", async () => {
    const ask = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    try {
      const small = readFileSync("src/lab/graphics/assets/crane/env-out.webp");
      const got = await assetBlob(`data:image/webp;base64,${small.toString("base64")}`);
      expect(got.type).toBe("image/webp"); expect(Buffer.from(await got.arrayBuffer()).equals(small)).toBe(true);
      expect(await (await assetBlob("data:image/svg+xml,%3Csvg/%3E")).text()).toBe("<svg/>");
      expect(ask).not.toHaveBeenCalled();
      await expect(assetBlob("/assets/a.webp")).rejects.toThrow("Failed to fetch"); expect(ask).toHaveBeenCalledOnce();
    } finally { ask.mockRestore(); }
  });
  it("no loader of bundled art fetches its address directly", () => {
    for (const f of ["src/lab/graphics/baked.ts", "src/lab/graphics/crane-skin.ts", "src/lab/graphics/reveal-skin.ts"]) expect(readFileSync(f, "utf8")).not.toMatch(/\bfetch\(/);
  });
});
