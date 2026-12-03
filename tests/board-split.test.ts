import { describe, expect, it } from "vitest";
import { ROW_MAX, ROW_MIN, SHEET_ROWS, SPLIT_KEY, forgetSplit, layoutOf, parseStore, percentOf, readSplit, rowAfterDrag, sheetWidthAfterDrag, writeSplit } from "../src/ui/board-split";

// BOARD-SPACE-3: the splitter's pure rules (which layout, what is saved, how far a drag may go).
class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

describe("board split: layout keys", () => {
  it("keeps phone portrait, phone landscape and desktop apart, and 3+ players apart from 1–2", () => {
    expect(layoutOf("v", { width: 390, height: 844 }, false)).toBe("phone-portrait");
    expect(layoutOf("side", { width: 844, height: 390 }, false)).toBe("phone-landscape");
    expect(layoutOf("side", { width: 1440, height: 900 }, false)).toBe("desktop");
    expect(layoutOf("side", { width: 1024, height: 768 }, true)).toBe("desktop-multi");
    expect(layoutOf("v", { width: 390, height: 844 }, true)).toBe("phone-portrait-multi");
  });
});

describe("board split: storage", () => {
  it("uses one own key that cannot be an auth/session key", () => {
    expect(SPLIT_KEY).toBe("yachtlab.board-split.v1");
    expect(SPLIT_KEY).not.toMatch(/session|auth|login|token|identity/);
  });
  it("round-trips a ratio per layout and never touches other keys", () => {
    const s = new MemoryStorage();
    s.setItem("yachtlab.session.v1", "SECRET");
    writeSplit("phone-portrait", 0.0412, s);
    writeSplit("desktop", 0.31, s);
    expect(readSplit("phone-portrait", s)).toBeCloseTo(0.0412, 4);
    expect(readSplit("desktop", s)).toBeCloseTo(0.31, 4);
    expect(readSplit("phone-landscape", s)).toBeNull();
    expect(s.getItem("yachtlab.session.v1")).toBe("SECRET");
    expect([...s.data.keys()].sort()).toEqual([SPLIT_KEY, "yachtlab.session.v1"].sort());
  });
  it("ignores broken values and falls back to the default (null)", () => {
    for (const raw of ["", "{", "[]", "null", '"x"', '{"desktop":"wide"}', '{"desktop":-1}', '{"desktop":9}', '{"desktop":null}', '{"desktop":NaN}']) {
      const s = new MemoryStorage();
      s.setItem(SPLIT_KEY, raw);
      expect(readSplit("desktop", s), raw).toBeNull();
    }
    expect(parseStore('{"bad key!":0.3,"desktop":0.3}')).toEqual({ desktop: 0.3 });
  });
  it("refuses to save a nonsense ratio and survives blocked storage", () => {
    const s = new MemoryStorage();
    writeSplit("desktop", Number.NaN, s);
    writeSplit("desktop", 5, s);
    expect(s.getItem(SPLIT_KEY)).toBeNull();
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(() => writeSplit("desktop", 0.3, blocked)).not.toThrow();
    expect(readSplit("desktop", blocked)).toBeNull();
    expect(() => forgetSplit(undefined, blocked)).not.toThrow();
  });
  it("forgets one layout or all of them", () => {
    const s = new MemoryStorage();
    writeSplit("desktop", 0.3, s);
    writeSplit("phone-portrait", 0.04, s);
    forgetSplit("desktop", s);
    expect(readSplit("desktop", s)).toBeNull();
    expect(readSplit("phone-portrait", s)).toBeCloseTo(0.04, 4);
    forgetSplit(undefined, s);
    expect(s.getItem(SPLIT_KEY)).toBeNull();
  });
});

describe("board split: drag math", () => {
  it("dragging toward the sheet (up) shrinks the sheet, toward the board grows it, within the readable range", () => {
    expect(rowAfterDrag(36, -14, 200)).toBeCloseTo(36 - 14 / SHEET_ROWS);
    expect(rowAfterDrag(36, 14, 200)).toBeCloseTo(36 + 14 / SHEET_ROWS);
    expect(rowAfterDrag(36, -9999, 200)).toBe(ROW_MIN);
    expect(rowAfterDrag(36, 9999, 9999)).toBe(ROW_MAX);
  });
  it("never takes more than the board can give up (its slack)", () => {
    // 21px of slack lets the sheet grow 21px = 3px per row
    expect(rowAfterDrag(36, 9999, 21)).toBeCloseTo(39);
    expect(rowAfterDrag(36, 9999, 0)).toBe(36);
    expect(rowAfterDrag(30, 9999, -50)).toBe(30);
  });
  it("side by side: dragging toward the sheet (right) narrows it, within bounds", () => {
    const bounds = { min: 330, max: 520 };
    expect(sheetWidthAfterDrag(422, 40, bounds)).toBe(382);
    expect(sheetWidthAfterDrag(422, 999, bounds)).toBe(330);
    expect(sheetWidthAfterDrag(422, -999, bounds)).toBe(520);
  });
  it("reports a 0–100 position for assistive technology", () => {
    expect(percentOf(28, 28, 46)).toBe(0);
    expect(percentOf(46, 28, 46)).toBe(100);
    expect(percentOf(37, 28, 46)).toBe(50);
    expect(percentOf(10, 40, 40)).toBe(0);
  });
});
