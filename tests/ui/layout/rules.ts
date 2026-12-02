/**
 * VISUAL-QA-1 (D-855~): layout budgets and the pure rules that judge a measured screen.
 *
 * `measure.ts` reads a screen in a real browser and returns a {@link LayoutSnapshot}; this file only does arithmetic on it
 * (no Playwright, no DOM), so every rule has a Vitest case (tests/layout-rules.test.ts) and a budget change is a reviewed diff.
 *
 * The principle (docs/operations/UI-QUALITY-POLICY.md): a floor such as "the tray keeps 72 px" says nothing about how much of the
 * space the board had was put to use. The rules therefore judge *shares and empty areas* (how much of the board the dice tray
 * got, how large the empty block inside the board is), plus the plain breakages (clipped navigation, sideways scroll, covered
 * buttons, wrapped one-line labels, controls moving when the turn changes, a canvas that kept its old size after a rotation).
 *
 * A budget is never loosened just to make a test pass: change the number here, give the `reason` and the measured values, and
 * say so in the PR. tests/layout-rules.test.ts fails for a budget without a reason.
 */

export type Rect = { x: number; y: number; w: number; h: number };

export type ControlInfo = {
  name: string;
  /** `header`, `board`, `tools` (the row under the board), `dialog` or `page`. */
  zone: "header" | "board" | "tools" | "dice" | "dialog" | "page";
  rect: Rect;
  /** Name of the element on top at this control's centre when that is not the control itself (it is covered). */
  coveredBy?: string;
};

export type TextInfo = {
  /** Which monitored kind: `quick` (a quick-bar reaction label), `name` (a nickname) or `label`. */
  kind: "quick" | "name" | "label";
  text: string;
  lines: number;
  /** The text of each rendered line, top to bottom. */
  rows: string[];
  /** The content does not fit its box and is cut off without an ellipsis. */
  clipped: boolean;
};

export type LayoutSnapshot = {
  viewport: { w: number; h: number; dpr: number };
  doc: { scrollW: number; scrollH: number; /** where the page is scrolled to (anchors are compared in page coordinates) */ scrollX?: number; scrollY?: number };
  header: null | {
    rect: Rect;
    scrollW: number;
    clientW: number;
    items: { name: string; rect: Rect }[];
  };
  board: null | {
    rect: Rect;
    /** The dice area (3D table, or the 2.5D strip) inside the board. */
    tray: Rect | null;
    canvas: null | { css: Rect; backingW: number; backingH: number };
    roll: Rect | null;
    quickBar: Rect | null;
    /** Share of the board that no painted element covers, and the largest empty rectangle (px). */
    empty: { ratio: number; rectW: number; rectH: number; rectAreaRatio: number };
  };
  controls: ControlInfo[];
  texts: TextInfo[];
  /** Open dialogs, sheets and popups (the 더보기 popup, the match-result and rematch popups). */
  dialogs: { name: string; rect: Rect }[];
};

export type Violation = {
  rule: string;
  severity: "fail" | "warn";
  message: string;
};

/** The screen classes the budgets are written for. */
export type ScreenClass = "phone-portrait" | "phone-landscape" | "tablet" | "desktop";

export function screenClass(w: number, h: number): ScreenClass {
  if (w <= 600 && h > w) return "phone-portrait";
  if (h <= 500 && w > h) return "phone-landscape";
  if (w < 1100) return "tablet";
  return "desktop";
}

export type Budget = {
  /** Allowed sideways document scroll (px). */
  overflowX: number;
  /**
   * Smallest side of a control (px). `primary` = header, the board (roll button, quick-bar cells, quick score picks) and the tools
   * row: below `primaryFail` fails, below `primaryWarn` is reported. `other` (score tables, links, help icons) is reported
   * below `otherWarn` and never fails: those controls are dense by design and have their own tests.
   */
  touch: { primaryFail: number; primaryWarn: number; otherWarn: number; diceFail: number; diceWarn: number };
  /** Smallest share of the board's height the dice tray should get (portrait phones only; null = not judged). */
  trayShareMin: number | null;
  /** The same for a short board (under 330 px tall: the fixed controls take about 235 px whatever the board's height, so the share is smaller). */
  trayShareMinShort: number | null;
  /** Largest empty rectangle inside the board: share of the board's area and height in px. */
  emptyRectAreaMax: number;
  emptyRectHeightMax: number;
  /** Largest move of a layout anchor between the two turn states (px). */
  turnShiftMax: number;
  /** Largest gap between the canvas' CSS size and its tray after a rotation (px). */
  canvasSyncTolerance: number;
  /** Why these numbers (shown in the report; a budget without one is a unit-test failure). */
  reason: string;
};

const BASE: Omit<Budget, "reason"> = {
  overflowX: 0,
  touch: { primaryFail: 32, primaryWarn: 44, otherWarn: 24, diceFail: 24, diceWarn: 40 },
  trayShareMin: null,
  trayShareMinShort: null,
  emptyRectAreaMax: 0.2,
  emptyRectHeightMax: 90,
  turnShiftMax: 4,
  canvasSyncTolerance: 2,
};

/**
 * Budgets by screen class. Numbers come from measurements of the 2026-12-02 main (see UI-QUALITY-POLICY §3) and are set so
 * that a layout that wastes the board — the OWNER's online-portrait report (the tray got 36 % of the board and a 56 px empty
 * strip stayed under the roll button) — fails, while the layouts that use the board pass.
 */
export const BUDGETS: Record<ScreenClass, Budget> = {
  "phone-portrait": {
    ...BASE,
    // WCAG 2.2 SC 2.5.8 asks for 24 px, the platform guides for 44 px. The app's header logo is 32 px wide on a 360 px phone and the
    // quick bar uses 38–44 px cells (quick-bar.css, D-784): 32 px fails, below 44 px is reported so the trend stays visible.
    trayShareMin: 0.4,
    trayShareMinShort: 0.25,
    emptyRectAreaMax: 0.12,
    emptyRectHeightMax: 48,
    reason: "Phone portrait: the dice tray is the board's reason to exist, so it must take at least 40 % of the board and no empty block over 48 px / 12 % may remain (a 56 px reserved strip was the reported regression).",
  },
  "phone-landscape": {
    ...BASE,
    touch: { primaryFail: 32, primaryWarn: 40, otherWarn: 24, diceFail: 24, diceWarn: 36 },
    emptyRectAreaMax: 0.22,
    emptyRectHeightMax: 70,
    reason: "Phone landscape: 32 px fails, 40 px is reported (the 44 px header and the short board leave no more); the board is short, so the empty block is judged by area (22 %) and height (70 px).",
  },
  tablet: {
    ...BASE,
    emptyRectAreaMax: 0.22,
    emptyRectHeightMax: 110,
    reason: "Tablet: wider boards keep side margins that are not waste; the empty block budget is looser than on phones.",
  },
  desktop: {
    ...BASE,
    emptyRectAreaMax: 0.25,
    emptyRectHeightMax: 140,
    reason: "Desktop: the board sits in a wider layout; only a large hole is a defect.",
  },
};

export function budgetFor(w: number, h: number): Budget {
  return BUDGETS[screenClass(w, h)];
}

const inside = (r: Rect, w: number) => r.x >= -0.5 && r.x + r.w <= w + 0.5;

/** Judge one snapshot against a budget. Returns every violation (empty = the screen is fine). */
export type EvalOptions = {
  /**
   * Judge the empty-block rules. The quick-score strip under the roll button is reserved on purpose (it keeps the board still when the
   * picks appear, MOBILE-REGRESSION-2), so it is empty before the first roll: the rules run in the state where every part is filled
   * (after the first roll, or a screen without that strip). Default true.
   */
  judgeEmpty?: boolean;
  /** The roll button must be on the first screen (1:1 and solo; the 3–4 player boards scroll). Default true. */
  rollOnFirstScreen?: boolean;
};
export function evaluateLayout(s: LayoutSnapshot, budget: Budget = budgetFor(s.viewport.w, s.viewport.h), options: EvalOptions = {}): Violation[] {
  const out: Violation[] = [];
  const fail = (rule: string, message: string) => out.push({ rule, severity: "fail", message });
  const vw = s.viewport.w;

  // 1. sideways scroll
  const overflow = s.doc.scrollW - vw;
  if (overflow > budget.overflowX) fail("overflow-x", `the page scrolls sideways by ${Math.round(overflow)} px (scrollWidth ${s.doc.scrollW} > viewport ${vw})`);

  // 2. navigation cut off: items outside the viewport or outside the header, or a header that scrolls
  if (s.header) {
    const h = s.header;
    if (h.scrollW > h.clientW + 1) fail("header-overflow", `the header content is wider than the header (${h.scrollW} > ${h.clientW})`);
    for (const it of h.items) {
      if (!inside(it.rect, vw)) fail("header-clipped", `header item "${it.name}" leaves the screen (x ${Math.round(it.rect.x)}–${Math.round(it.rect.x + it.rect.w)} of ${vw})`);
      else if (it.rect.y + it.rect.h > h.rect.y + h.rect.h + 1 || it.rect.y < h.rect.y - 1) fail("header-clipped", `header item "${it.name}" sticks out of the header's height`);
    }
    for (let i = 0; i < h.items.length; i++)
      for (let j = i + 1; j < h.items.length; j++) {
        const o = overlap(h.items[i].rect, h.items[j].rect);
        if (o > 4) fail("header-overlap", `header items "${h.items[i].name}" and "${h.items[j].name}" overlap by ${Math.round(o)} px²`);
      }
  }

  // 3. controls: tap size, covered, overlapping
  const primaryZone = (c: ControlInfo) => c.zone === "header" || c.zone === "board" || c.zone === "tools";
  for (const c of s.controls) {
    const side = Math.min(c.rect.w, c.rect.h);
    const dims = `${Math.round(c.rect.w)}×${Math.round(c.rect.h)} px`;
    if (c.zone === "dice") {
      // the dice are tapped to hold them; the 3D table and the hold slots on a tiny tray make them small (reported with the tray share)
      if (side + 0.5 < budget.touch.diceFail) fail("touch-size", `${c.name} (dice) is ${dims}; the smallest side must be ≥ ${budget.touch.diceFail}`);
      else if (side + 0.5 < budget.touch.diceWarn) out.push({ rule: "touch-size", severity: "warn", message: `${c.name} (dice) is ${dims}; ${budget.touch.diceWarn} is the target` });
    } else if (primaryZone(c)) {
      if (side + 0.5 < budget.touch.primaryFail) fail("touch-size", `"${c.name}" (${c.zone}) is ${dims}; the smallest side must be ≥ ${budget.touch.primaryFail}`);
      else if (side + 0.5 < budget.touch.primaryWarn) out.push({ rule: "touch-size", severity: "warn", message: `"${c.name}" (${c.zone}) is ${dims}; ${budget.touch.primaryWarn} is the target` });
    } else if (side + 0.5 < budget.touch.otherWarn) out.push({ rule: "touch-size", severity: "warn", message: `"${c.name}" (${c.zone}) is ${dims}; ${budget.touch.otherWarn} is the target` });
    if (c.coveredBy) fail("covered", `"${c.name}" is covered by "${c.coveredBy}" at its centre`);
  }
  const live = s.controls.filter((c) => c.zone !== "dialog");
  for (let i = 0; i < live.length; i++)
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i].rect, b = live[j].rect;
      const o = overlap(a, b);
      const small = Math.min(a.w * a.h, b.w * b.h);
      if (o > 16 && o > small * 0.1 && !contains(a, b) && !contains(b, a))
        fail("control-overlap", `"${live[i].name}" and "${live[j].name}" overlap by ${Math.round(o)} px²`);
    }

  // 4. the board: how much of it the dice tray got, how big the empty block is
  if (s.board) {
    const b = s.board;
    const need = b.rect.h < 330 ? budget.trayShareMinShort : budget.trayShareMin;
    if (need !== null && b.tray) {
      const share = b.tray.h / b.rect.h;
      if (share + 1e-9 < need) fail("tray-share", `the dice tray is ${Math.round(share * 100)} % of the board's height (${Math.round(b.tray.h)} of ${Math.round(b.rect.h)} px); at least ${Math.round(need * 100)} % is expected`);
    }
    if (options.judgeEmpty === false) { /* reserved strip: see EvalOptions.judgeEmpty */ }
    else if (b.empty.rectAreaRatio > budget.emptyRectAreaMax) fail("empty-area", `an empty block of ${Math.round(b.empty.rectW)}×${Math.round(b.empty.rectH)} px is ${Math.round(b.empty.rectAreaRatio * 100)} % of the board (limit ${Math.round(budget.emptyRectAreaMax * 100)} %)`);
    else if (b.empty.rectH > budget.emptyRectHeightMax && b.empty.rectW >= b.rect.w * 0.6)
      fail("empty-height", `a ${Math.round(b.empty.rectW)} px wide empty band is ${Math.round(b.empty.rectH)} px tall (limit ${budget.emptyRectHeightMax})`);
    if (b.tray && !(b.tray.x >= b.rect.x - 1 && b.tray.x + b.tray.w <= b.rect.x + b.rect.w + 1 && b.tray.y >= b.rect.y - 1 && b.tray.y + b.tray.h <= b.rect.y + b.rect.h + 1))
      fail("tray-outside-board", `the dice tray leaves the board`);
    if (options.rollOnFirstScreen !== false && b.roll && !(b.roll.y + b.roll.h <= s.viewport.h + 0.5 && b.roll.y >= -0.5 && inside(b.roll, vw)))
      fail("roll-off-screen", `the roll button (${Math.round(b.roll.y)}–${Math.round(b.roll.y + b.roll.h)} px) is not fully on the first screen (height ${s.viewport.h})`);
  }

  // 5. popups stay on the screen
  for (const d of s.dialogs) {
    const r = d.rect;
    if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > vw + 0.5 || r.y + r.h > s.viewport.h + 0.5)
      fail("dialog-outside", `popup "${d.name}" (${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)}×${Math.round(r.h)}) does not fit the ${vw}×${s.viewport.h} screen`);
  }

  // 6. one-line labels that wrap or are cut
  for (const t of s.texts) {
    const punct = t.rows.find((r) => r.trim().length > 0 && /^[\p{P}\p{S}\s]+$/u.test(r));
    if (t.kind === "quick") {
      if (t.lines > 1 && Array.from(t.text.trim()).length <= 6) fail("label-wrap", `quick reaction "${t.text}" (${Array.from(t.text.trim()).length} characters) breaks into ${t.lines} lines: ${t.rows.map((r) => `"${r}"`).join(" / ")}`);
      else if (punct && t.lines > 1) fail("label-orphan-punctuation", `quick reaction "${t.text}" leaves "${punct}" alone on a line`);
    } else if (t.kind === "name" && t.lines > 1) fail("name-wrap", `name "${t.text}" wraps into ${t.lines} lines: ${t.rows.map((r) => `"${r}"`).join(" / ")}`);
    if (t.clipped) fail("text-clipped", `"${t.text}" is cut off (${t.kind})`);
  }
  return out;
}

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
function contains(a: Rect, b: Rect): boolean {
  return b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;
}

/** Where the layout anchors are: the things that must not jump when only the turn changes. */
export type Anchors = Record<string, Rect | null>;

export function anchorsOf(s: LayoutSnapshot): Anchors {
  // page coordinates: scrolling the page (the roll button is scrolled into view) is not a layout shift
  const at = (r: Rect | null | undefined): Rect | null => (r ? { ...r, x: r.x + (s.doc.scrollX ?? 0), y: r.y + (s.doc.scrollY ?? 0) } : null);
  // the header is sticky: it stays where it is in the viewport while the page scrolls
  return { header: s.header?.rect ?? null, board: at(s.board?.rect), tray: at(s.board?.tray), quickBar: at(s.board?.quickBar), roll: at(s.board?.roll) };
}

/**
 * Largest move of any anchor present in both states (px). An anchor present in one state only counts as a full jump of the
 * anchor's height — a control that appears or vanishes with the turn is a layout shift too, unless `allowAppear` lists it
 * (the roll button label changes but the button stays; quick score picks may appear below it).
 */
export function turnShift(a: Anchors, b: Anchors, allowAppear: string[] = []): { max: number; worst: string; detail: string[] } {
  let max = 0, worst = "";
  const detail: string[] = [];
  for (const key of Object.keys(a)) {
    const x = a[key], y = b[key];
    if (!x && !y) continue;
    if (!x || !y) {
      if (allowAppear.includes(key)) continue;
      const jump = (x ?? y)!.h;
      detail.push(`${key}: ${x ? "vanishes" : "appears"} (${Math.round(jump)} px)`);
      if (jump > max) { max = jump; worst = key; }
      continue;
    }
    const d = Math.max(Math.abs(x.x - y.x), Math.abs(x.y - y.y), Math.abs(x.w - y.w), Math.abs(x.h - y.h));
    if (d > 0.5) detail.push(`${key}: moved ${Math.round(d * 10) / 10} px (y ${Math.round(x.y)}→${Math.round(y.y)}, h ${Math.round(x.h)}→${Math.round(y.h)})`);
    if (d > max) { max = d; worst = key; }
  }
  return { max, worst, detail };
}

/** After a rotation: the canvas must have the tray's CSS size and a backing store of about css × dpr (±3 %, never a stale size). */
export function canvasSyncViolations(s: LayoutSnapshot, tolerance = budgetFor(s.viewport.w, s.viewport.h).canvasSyncTolerance): Violation[] {
  const b = s.board;
  if (!b?.canvas || !b.tray) return [];
  const out: Violation[] = [];
  const dw = Math.abs(b.canvas.css.w - b.tray.w), dh = Math.abs(b.canvas.css.h - b.tray.h);
  if (dw > tolerance || dh > tolerance)
    out.push({ rule: "canvas-size", severity: "fail", message: `the canvas is ${Math.round(b.canvas.css.w)}×${Math.round(b.canvas.css.h)} px but its tray is ${Math.round(b.tray.w)}×${Math.round(b.tray.h)} px (stale size after a resize?)` });
  const dpr = s.viewport.dpr;
  const ew = b.canvas.css.w * dpr, eh = b.canvas.css.h * dpr;
  // The 3D stage may render below the device pixel ratio on purpose (adaptive quality), never above it.
  if (b.canvas.backingW > ew * 1.03 + 2 || b.canvas.backingH > eh * 1.03 + 2)
    out.push({ rule: "canvas-backing", severity: "fail", message: `the canvas backing store ${b.canvas.backingW}×${b.canvas.backingH} exceeds css × dpr (${Math.round(ew)}×${Math.round(eh)})` });
  if (b.canvas.backingW < 8 || b.canvas.backingH < 8)
    out.push({ rule: "canvas-backing", severity: "fail", message: `the canvas backing store is ${b.canvas.backingW}×${b.canvas.backingH}` });
  return out;
}

export function formatViolations(vs: Violation[]): string {
  return vs.map((v) => `${v.severity === "fail" ? "✘" : "!"} ${v.rule}: ${v.message}`).join("\n");
}
