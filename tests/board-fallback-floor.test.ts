import { describe, expect, it } from "vitest";
import { FALLBACK_SHAPES, fallbackFloorKey, fallbackShapeFor, hasFallbackFloor, fallbackFloorUrl, fallbackHidesScene } from "../src/play/board-fallback-floor";
import { boardStillKey } from "../src/play/board-stills";
import { stillName } from "../src/dice3d/static-stills";
import { NEXT_BOARD_SCENES } from "../src/play/next-board-rollout";

/** D-1430: the Canvas2D fallback keeps the WebGL2 board's base artwork through build-time stills; names must be unique and tied to board, shape and size. */
describe("board fallback floor", () => {
  it("every WebGL2 board has a still name per tray shape, all distinct and apart from the shop thumbnails", () => {
    const names = NEXT_BOARD_SCENES.flatMap((id) => (Object.keys(FALLBACK_SHAPES) as (keyof typeof FALLBACK_SHAPES)[]).map((s) => stillName(fallbackFloorKey(id, s))));
    const shop = NEXT_BOARD_SCENES.map((id) => stillName(boardStillKey(id)));
    expect(new Set([...names, ...shop]).size).toBe(names.length + shop.length);
    expect(names.length).toBe(NEXT_BOARD_SCENES.length * 2);
  });
  it("the key names the board, the level, the shape and the size", () => {
    expect(fallbackFloorKey("board.cafe", "wide")).toBe("boardfb:board.cafe:lv1:wide720x300:r4");
    expect(fallbackFloorKey("board.cafe", "tall")).toBe("boardfb:board.cafe:lv1:tall540x380:r4");
  });
  it("picks the shape by tray aspect, and only boards with a WebGL2 scene have a floor", () => {
    expect(fallbackShapeFor(879, 337)).toBe("wide");
    expect(fallbackShapeFor(366, 155)).toBe("wide");
    expect(fallbackShapeFor(356, 248)).toBe("tall");
    expect(fallbackShapeFor(0, 0)).toBe("tall");
    expect(hasFallbackFloor("board.ice")).toBe(true);
    expect(hasFallbackFloor("board.felt_default")).toBe(false);
    expect(hasFallbackFloor(null)).toBe(false);
  });
  it("without the stills flag nothing is found (the old floor stays)", async () => {
    expect(await fallbackFloorUrl("board.ice", "wide")).toBeNull();
    expect(await fallbackFloorUrl("board.unknown", "wide")).toBeNull();
  });
});

describe("the Canvas2D scenery over a still", () => {
  it("is left out only for boards that have a still to stand in for it", () => {
    const hidden = NEXT_BOARD_SCENES.filter((id) => fallbackHidesScene(id));
    expect(hidden).toHaveLength(6);
    for (const id of hidden) expect(hasFallbackFloor(id), id).toBe(true);
    expect(fallbackHidesScene("board.heaven")).toBe(false);
    expect(fallbackHidesScene(null)).toBe(false);
  });
});
