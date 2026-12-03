import { describe, expect, it } from "vitest";
import { createScene } from "../src/play/board-scene";
import { isArtBoard } from "../src/play/board-art";
import { BOARD_FX } from "../src/board-fx";
import { BOARD_FX_TEXT } from "../src/fx-texts";
import { neonNet } from "../src/play/board-art/neon";

/** BOARD-ART-1: the redrawn legendary / mythic boards (벚꽃길, 심해, 화산, 네온, 황금 테이블, 우주). */
const ART = ["board.sakura", "board.deep_sea", "board.volcano", "board.neon", "board.gold_table", "board.space", "board.aurora", "board.storm"];
describe("redrawn boards", () => {
  it("are registered, have a scene, accent sounds and shop text", () => {
    for (const id of ART) {
      expect(isArtBoard(id), id).toBe(true);
      expect(createScene(id, 1), id).toBeTruthy();
      expect(BOARD_FX[id].react.win.sound, id).toBeTruthy();
      expect(BOARD_FX_TEXT[id].every((t) => t.length > 0), id).toBe(true);
      expect(BOARD_FX[id].lv2).toBe(BOARD_FX_TEXT[id][0]);
      expect(BOARD_FX[id].lv3).toBe(BOARD_FX_TEXT[id][1]);
    }
    expect(isArtBoard("board.felt")).toBe(false);
  });
  it("Lv.1 is a still life: throws and hits start nothing", () => {
    for (const id of ART) {
      const s = createScene(id, 1)!;
      s.level = 1;
      s.layout(420, 260);
      s.roll?.();
      s.hit(200, 120, 1, "impact");
      s.big?.("yacht");
      expect(s.busy(), id).toBe(false);
    }
  });
  it("Lv.2 reacts to a throw without Lv.3 reactions; Lv.3 reacts to a hit and a big moment", () => {
    for (const id of ART.slice(0, 2)) {
      const lv2 = createScene(id, 1)!;
      lv2.level = 2;
      lv2.layout(420, 260);
      lv2.hit(200, 120, 1, "land");
      lv2.big?.("yacht");
      const lv3 = createScene(id, 1)!;
      lv3.level = 3;
      lv3.layout(420, 260);
      expect(lv3.busy(), id).toBe(false);
      lv3.hit(200, 120, 1, "land");
      expect(lv3.busy(), id).toBe(true);
    }
    const w = createScene("board.sakura", 1)!;
    w.level = 3;
    w.layout(420, 260);
    w.big?.("win");
    expect(w.busy()).toBe(true);
  });
  it("works on a phone-sized and a wide tray", () => {
    for (const id of ART) for (const [w, h] of [[320, 180], [900, 300]] as const) {
      const s = createScene(id, 1)!;
      s.level = 3;
      s.layout(w, h);
      s.hit(w / 2, h / 2, 1.2, "impact");
      expect(s.busy(), `${id} ${w}x${h}`).toBe(true);
    }
  });
  it("the neon circuit is deterministic and every pad is wired to a neighbour", () => {
    const a = neonNet(), b = neonNet();
    expect(a.pads.length).toBeGreaterThan(20);
    expect(a.pads.map((p) => [p.x, p.y])).toEqual(b.pads.map((p) => [p.x, p.y]));
    for (const p of a.pads) expect(p.nb.length).toBeGreaterThan(0);
    for (const e of a.edges) expect(e.len).toBeGreaterThan(0);
  });
});
