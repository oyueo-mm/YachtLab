import { describe, expect, it } from "vitest";
import { judge, KNOWN } from "./ui/layout/known";
import { anchorsOf, BUDGETS, budgetFor, canvasSyncViolations, evaluateLayout, screenClass, turnShift, type ControlInfo, type LayoutSnapshot } from "./ui/layout/rules";
import { sequenceOf } from "./ui/layout/run";
import { VIEWPORTS } from "./ui/layout/scenarios";

/** A clean phone-portrait online board (390×844): tray 55 % of the board, nothing empty. */
function snap(patch: Partial<LayoutSnapshot> = {}): LayoutSnapshot {
  return {
    viewport: { w: 390, h: 844, dpr: 2 },
    doc: { scrollW: 390, scrollH: 844 },
    header: { rect: { x: 0, y: 0, w: 390, h: 54 }, scrollW: 390, clientW: 390, items: [{ name: "메뉴", rect: { x: 8, y: 5, w: 44, h: 44 } }, { name: "상점", rect: { x: 154, y: 5, w: 44, h: 44 } }] },
    board: {
      rect: { x: 8, y: 380, w: 374, h: 408 },
      tray: { x: 19, y: 435, w: 352, h: 224 },
      canvas: { css: { x: 19, y: 435, w: 352, h: 224 }, backingW: 704, backingH: 448 },
      roll: { x: 25, y: 700, w: 340, h: 56 },
      quickBar: { x: 19, y: 660, w: 352, h: 44 },
      empty: { ratio: 0.02, rectW: 100, rectH: 12, rectAreaRatio: 0.01 },
    },
    controls: [{ name: "주사위 굴리기", zone: "board", rect: { x: 25, y: 700, w: 340, h: 56 } }],
    texts: [],
    dialogs: [],
    ...patch,
  };
}
const rules = (s: LayoutSnapshot) => evaluateLayout(s).filter((v) => v.severity === "fail").map((v) => v.rule);

describe("layout rules (VISUAL-QA-1)", () => {
  it("a good phone board passes", () => expect(rules(snap())).toEqual([]));

  it("classes the screens", () => {
    expect(screenClass(390, 844)).toBe("phone-portrait");
    expect(screenClass(844, 390)).toBe("phone-landscape");
    expect(screenClass(768, 1024)).toBe("tablet");
    expect(screenClass(1440, 900)).toBe("desktop");
  });

  it("sideways scroll fails", () => expect(rules(snap({ doc: { scrollW: 410, scrollH: 844 } }))).toContain("overflow-x"));

  it("a header item outside the screen, a header wider than itself and overlapping items fail (S21 navigation cut)", () => {
    const h = snap().header!;
    expect(rules(snap({ header: { ...h, items: [...h.items, { name: "프로필 메뉴", rect: { x: 360, y: 5, w: 44, h: 44 } }] } }))).toContain("header-clipped");
    expect(rules(snap({ header: { ...h, scrollW: 420 } }))).toContain("header-overflow");
    expect(rules(snap({ header: { ...h, items: [{ name: "a", rect: { x: 100, y: 5, w: 44, h: 44 } }, { name: "b", rect: { x: 120, y: 5, w: 44, h: 44 } }] } }))).toContain("header-overlap");
  });

  it("the tray share is judged on phone portrait (the reported 36 %), with a lower bar for a short board", () => {
    const b = snap().board!;
    const small = snap({ board: { ...b, tray: { ...b.tray!, h: 147 }, canvas: { css: { ...b.canvas!.css, h: 147 }, backingW: 704, backingH: 294 } } });
    expect(rules(small)).toContain("tray-share");
    // 100 of 320 px = 31 %: fine on a short board (< 330 px, 25 % bar), not on a tall one
    const short = snap({ board: { ...b, rect: { ...b.rect, h: 320 }, tray: { ...b.tray!, h: 100 }, canvas: { css: { ...b.canvas!.css, h: 100 }, backingW: 704, backingH: 200 } } });
    expect(rules(short)).not.toContain("tray-share");
    // desktop has no share bar
    expect(rules({ ...small, viewport: { w: 1440, h: 900, dpr: 1 }, doc: { scrollW: 1440, scrollH: 900 } })).not.toContain("tray-share");
  });

  it("an empty block fails by area and by height", () => {
    const b = snap().board!;
    expect(rules(snap({ board: { ...b, empty: { ratio: 0.2, rectW: 372, rectH: 80, rectAreaRatio: 0.19 } } }))).toContain("empty-area");
    expect(rules(snap({ board: { ...b, empty: { ratio: 0.1, rectW: 372, rectH: 60, rectAreaRatio: 0.1 } } }))).toContain("empty-height");
    // a tall narrow strip is a margin, not a hole
    expect(rules(snap({ board: { ...b, empty: { ratio: 0.03, rectW: 8, rectH: 300, rectAreaRatio: 0.03 } } }))).toEqual([]);
  });

  it("the empty block is judged only where every part is filled (the quick-score strip is reserved on purpose)", () => {
    const b = snap().board!;
    const hole = snap({ board: { ...b, empty: { ratio: 0.2, rectW: 372, rectH: 80, rectAreaRatio: 0.19 } } });
    expect(evaluateLayout(hole, undefined, { judgeEmpty: false }).map((v) => v.rule)).not.toContain("empty-area");
    expect(evaluateLayout(hole).map((v) => v.rule)).toContain("empty-area");
  });

  it("the roll button must be on the first screen unless the board scrolls", () => {
    const b = snap().board!;
    const low = snap({ board: { ...b, roll: { x: 25, y: 820, w: 340, h: 56 } } });
    expect(rules(low)).toContain("roll-off-screen");
    expect(evaluateLayout(low, undefined, { rollOnFirstScreen: false }).map((v) => v.rule)).not.toContain("roll-off-screen");
  });

  it("controls: tap size (fail / warn tiers), covered, overlapping", () => {
    const at = (name: string, zone: "header" | "board" | "page" | "dice", w: number, h: number, x = 0): ControlInfo => ({ name, zone, rect: { x, y: 600, w, h } });
    const run = (c: ControlInfo[]) => evaluateLayout(snap({ controls: c }));
    expect(run([at("작은 헤더", "header", 28, 44)]).filter((v) => v.severity === "fail").map((v) => v.rule)).toEqual(["touch-size"]);
    expect(run([at("헤더", "header", 38, 44)]).map((v) => v.severity)).toEqual(["warn"]);
    expect(run([at("도움말", "page", 20, 20)]).map((v) => v.severity)).toEqual(["warn"]);
    expect(run([at("주사위", "dice", 22, 22)]).map((v) => v.severity)).toEqual(["fail"]);
    expect(run([{ ...at("굴리기", "board", 340, 56), coveredBy: "토스트" }]).map((v) => v.rule)).toContain("covered");
    expect(run([at("기보", "board", 100, 44, 0), at("도움말", "board", 100, 44, 60)]).map((v) => v.rule)).toContain("control-overlap");
    // a button inside another is nesting, not overlap
    expect(run([at("카드", "board", 200, 100, 0), { ...at("안", "board", 60, 44, 10), rect: { x: 10, y: 610, w: 60, h: 44 } }]).map((v) => v.rule)).not.toContain("control-overlap");
  });

  it("labels: short quick reactions stay on one line, punctuation never alone, names do not wrap, clipped text fails", () => {
    const t = (kind: "quick" | "name", text: string, rows: string[], clipped = false) => ({ kind, text, lines: rows.length, rows, clipped });
    expect(rules(snap({ texts: [t("quick", "화이팅!", ["화이", "팅!"])] }))).toContain("label-wrap");
    expect(rules(snap({ texts: [t("quick", "화이팅!", ["화이팅!"])] }))).toEqual([]);
    expect(rules(snap({ texts: [t("quick", "오늘 경기 정말 재미있었어요 고마워요", ["오늘 경기 정말", "재미있었어요", "고마워요", "!"])] }))).toContain("label-orphan-punctuation");
    expect(rules(snap({ texts: [t("name", "AI · 보통", ["AI·", "보통"])] }))).toContain("name-wrap");
    expect(rules(snap({ texts: [t("quick", "안녕하세요!", ["안녕하세요!"], true)] }))).toContain("text-clipped");
  });

  it("popups must fit the screen", () => {
    expect(rules(snap({ dialogs: [{ name: "더보기", rect: { x: 8, y: 300, w: 374, h: 300 } }] }))).toEqual([]);
    expect(rules(snap({ dialogs: [{ name: "경기 결과", rect: { x: 8, y: 100, w: 374, h: 900 } }] }))).toContain("dialog-outside");
  });
});

describe("turn shift and canvas sync", () => {
  it("measures the largest anchor move and counts a vanishing control as a jump", () => {
    const a = anchorsOf(snap());
    expect(turnShift(a, anchorsOf(snap())).max).toBe(0);
    const moved = snap();
    moved.board!.roll = { ...moved.board!.roll!, y: moved.board!.roll!.y + 48 };
    const r = turnShift(a, anchorsOf(moved));
    expect(r.max).toBe(48);
    expect(r.worst).toBe("roll");
    const gone = snap();
    gone.board!.quickBar = null;
    expect(turnShift(a, anchorsOf(gone)).max).toBe(44);
    expect(turnShift(a, anchorsOf(gone), ["quickBar"]).max).toBe(0);
    // scrolling the page moves everything in the viewport but nothing on the page
    const scrolled = snap({ doc: { scrollW: 390, scrollH: 1200, scrollY: 119 } });
    scrolled.board!.rect = { ...scrolled.board!.rect, y: scrolled.board!.rect.y - 119 };
    scrolled.board!.tray = { ...scrolled.board!.tray!, y: scrolled.board!.tray!.y - 119 };
    scrolled.board!.roll = { ...scrolled.board!.roll!, y: scrolled.board!.roll!.y - 119 };
    scrolled.board!.quickBar = { ...scrolled.board!.quickBar!, y: scrolled.board!.quickBar!.y - 119 };
    expect(turnShift(a, anchorsOf(scrolled)).max).toBe(0);
  });

  it("a canvas with a stale size or an oversized backing store fails (rotation)", () => {
    expect(canvasSyncViolations(snap())).toEqual([]);
    const b = snap().board!;
    const stale = snap({ board: { ...b, canvas: { css: { x: 19, y: 435, w: 224, h: 352 }, backingW: 448, backingH: 704 } } });
    expect(canvasSyncViolations(stale).map((v) => v.rule)).toContain("canvas-size");
    const huge = snap({ board: { ...b, canvas: { ...b.canvas!, backingW: 2000, backingH: 1000 } } });
    expect(canvasSyncViolations(huge).map((v) => v.rule)).toContain("canvas-backing");
    // adaptive quality may render below css × dpr
    const low = snap({ board: { ...b, canvas: { ...b.canvas!, backingW: 352, backingH: 224 } } });
    expect(canvasSyncViolations(low)).toEqual([]);
  });
});

describe("budgets and the known-issue ratchet", () => {
  it("every budget says why (a loosened budget needs a reason and measured values in the PR)", () => {
    for (const [name, b] of Object.entries(BUDGETS)) expect(b.reason.length, name).toBeGreaterThan(40);
    expect(budgetFor(390, 844)).toBe(BUDGETS["phone-portrait"]);
  });

  it("judge: a new rule fails, a stale entry fails, a known one is allowed", () => {
    expect(judge(["tray-share"], ["tray-share"])).toEqual({ unexpected: [], stale: [], known: ["tray-share"] });
    expect(judge(["overflow-x"], [])).toMatchObject({ unexpected: ["overflow-x"] });
    expect(judge([], ["tray-share"])).toMatchObject({ stale: ["tray-share"] });
  });

  it("known-issues.json lists only real scenarios and rules that have an owner", () => {
    const sizes = new Set(VIEWPORTS.map((v) => v.name));
    const modes = new Set(["solo-ai", "local-2", "local-4", "online-1v1", "online-3p", "online-4p", "spectate", "nav"]);
    for (const [key, list] of Object.entries(KNOWN.scenarios)) {
      const [modeKey, vp] = key.split("|");
      const mode = modeKey.replace(/\+long$/, "");
      expect(modes.has(mode), key).toBe(true);
      expect(sizes.has(vp), key).toBe(true);
      expect(list.length, key).toBeGreaterThan(0);
      for (const r of list) expect(KNOWN.owners[r], `${key} ${r}`).toBeTruthy();
    }
  });

  it("the viewport matrix covers the sizes the OWNER named", () => {
    const names = VIEWPORTS.map((v) => v.name);
    // 320–430 px phones, a short portrait, S21 family, a long phone, landscape phones, tablets, PCs
    for (const n of ["phone-320x568", "phone-430x932", "phone-360x640", "s21-360x800", "phone-360x860", "land-568x320", "tablet-768x1024", "desktop-1440x900"]) expect(names, n).toContain(n);
    expect(VIEWPORTS.filter((v) => v.tier === "core").length).toBeLessThanOrEqual(6);
  });

  it("turn sequences start from the state a player sees first", () => {
    expect(sequenceOf("online-1v1", false)[0]).toBe("opponent");
    expect(sequenceOf("solo-ai", false)[0]).toBe("myIdle");
    expect(sequenceOf("online-1v1", true).at(-1)).toBe("morePopup");
  });
});
