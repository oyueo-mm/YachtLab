import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  ROW_MAX,
  ROW_MIN,
  SHEET_ROWS,
  SIDE_MAX,
  SIDE_MIN,
  TRAY_MAX_SHARE,
  TRAY_MIN,
  SPLIT_RESET_EVENT,
  clamp,
  forgetSplit,
  layoutOf,
  percentOf,
  readSplit,
  rowAfterDrag,
  sheetWidthAfterDrag,
  writeSplit,
  type SplitMode,
} from "./board-split";
import "./board-split.css";
import { t } from "../i18n";

/**
 * BOARD-SPACE-3: the grey handle between the score sheet and the dice board. Render it as the last child of `.game-grid`.
 *
 * It measures what the screen does (sheet above the board on a phone in portrait, sheet beside the board on a phone in landscape
 * and on a PC) and changes ONE CSS variable on the grid: `--bs-row` (the sheet's row height) or `--bs-sheet-w` (the sheet column's
 * width). The board takes the rest, so the 3D table, its camera and the dice hit areas follow through the ResizeObserver they already
 * have (no WebGL context is created). A size change waits while dice are in flight. Nothing here touches the game, the dice
 * values or the server. Mouse, touch and keyboard; double click / double tap (or Enter) restores the default C layout.
 */

type Geo = { mode: SplitMode; x: number; y: number; w: number; h: number; pillX: number; pillY: number; pct: number; text: string };

const VAR: Record<SplitMode, string> = { v: "--bs-row", side: "--bs-sheet-w", stack: "--bs-tray-h" };
const DOUBLE_MS = 380;
const STEP = { v: 1, side: 12, stack: 12 } as const;

const rectOf = (el: Element | null | undefined) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== "none" ? r : null;
};
/** A throw is in flight: its dice are being drawn against the current table size. */
const rolling = () => !!document.querySelector(".physical-dice .dice-animating");

export function BoardSplitter() {
  const host = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [dragging, setDragging] = useState(false);
  const api = useRef<{
    down: (e: ReactPointerEvent<HTMLDivElement>) => void;
    move: (e: ReactPointerEvent<HTMLDivElement>) => void;
    up: (e: ReactPointerEvent<HTMLDivElement>, cancelled?: boolean) => void;
    key: (e: KeyboardEvent<HTMLDivElement>) => void;
    reset: () => void;
  } | null>(null);

  useEffect(() => {
    const grid = host.current?.parentElement as HTMLElement | null;
    if (!grid) return;
    let mode: SplitMode | null = null;
    let raf = 0;
    let retry = 0;
    let wanted: number | null = null;
    /** Save the size once it has really been applied (it may wait for a throw to land). */
    let savePending = false;
    let live = true;
    let drag: { id: number; start: number; startValue: number; slack: number; moved: boolean } | null = null;
    let lastTap = 0;
    // A narrow sheet that no longer fits its content is a bad size: remember the last width that fitted.
    let narrowest = 0;

    const sheetEl = () => grid.querySelector(":scope > .scoreboard, :scope > .multi-scores");
    const boardEl = () => grid.querySelector(".game-board");
    const multi = () => grid.classList.contains("online-multi") || grid.classList.contains("multi-game-grid");

    const detect = (): SplitMode | null => {
      const s = rectOf(sheetEl());
      const b = rectOf(boardEl());
      if (!s || !b) return null;
      if (s.bottom <= b.top + 3) return "v";
      if (s.left >= b.right - 3) return "side";
      if (s.top >= b.bottom - 3 && boardEl()?.querySelector(".physical-dice")) return "stack";
      return null;
    };
    const key = () => (mode ? layoutOf(mode, { width: innerWidth, height: innerHeight }, multi()) : "");

    const currentRow = () => {
      const th = grid.querySelector("tbody tr[data-category] th");
      return th ? th.getBoundingClientRect().height : 0;
    };
    const slack = () => {
      const b = boardEl();
      if (!b) return 0;
      return Math.max(0, b.getBoundingClientRect().height - (parseFloat(getComputedStyle(b).minHeight) || 0));
    };
    const sideBounds = () => {
      const g = grid.getBoundingClientRect().width;
      const board = rectOf(boardEl());
      const sheet = rectOf(sheetEl());
      const gap = board && sheet ? Math.max(0, sheet.left - board.right) : 10;
      return { min: Math.max(narrowest, g * SIDE_MIN), max: Math.max(g * SIDE_MIN, Math.min(g * SIDE_MAX, g - gap - 300)) };
    };
    const tray = () => boardEl()?.querySelector(".physical-dice")?.getBoundingClientRect().height ?? 0;
    const trayMax = () => Math.max(TRAY_MIN, innerHeight * TRAY_MAX_SHARE);
    const value = () => (mode === "v" ? currentRow() : mode === "side" ? (rectOf(sheetEl())?.width ?? 0) : mode === "stack" ? tray() : 0);

    /** Nothing in the sheet is wider than its cell (a sheet squeezed below its content overlaps names and scores). */
    const fits = () => {
      const box = sheetEl() as HTMLElement | null;
      if (!box) return true;
      if (box.scrollWidth > box.clientWidth + 1) return false;
      for (const cell of box.querySelectorAll<HTMLElement>("thead th, tbody th, .score-half-head td")) if (cell.scrollWidth > cell.clientWidth + 6) return false; // the default sheet itself overflows a cell by up to 4px (the help icon)
      return true;
    };
    const geometry = () => {
      raf = 0;
      if (!live) return;
      const m = detect();
      if (m !== mode) {
        if (mode) grid.style.removeProperty(VAR[mode]);
        mode = m;
        narrowest = 0;
      }
      if (!mode) return setGeo(null);
      for (const el of [sheetEl(), boardEl()]) if (el) ro.observe(el);
      const gr = grid.getBoundingClientRect();
      const s = sheetEl()!.getBoundingClientRect();
      const b = boardEl()!.getBoundingClientRect();
      let next: Geo;
      if (mode === "v") {
        const row = currentRow();
        const max = Math.min(ROW_MAX, row + slack() / SHEET_ROWS);
        const mid = (s.bottom + b.top) / 2;
        next = { mode, x: b.left - gr.left, y: mid - gr.top - 13, w: b.width, h: 26, pillX: b.width / 2, pillY: 13, pct: percentOf(row, ROW_MIN, max), text: t("split.sheet", { pct: percentOf(row, ROW_MIN, max) }) };
      } else if (mode === "stack") {
        const trayH = tray();
        const pct = percentOf(trayH, TRAY_MIN, trayMax());
        next = { mode, x: b.left - gr.left, y: (b.bottom + s.top) / 2 - gr.top - 13, w: b.width, h: 26, pillX: b.width / 2, pillY: 13, pct, text: t("split.board", { pct }) };
      } else {
        const { min, max } = sideBounds();
        const mid = (b.right + s.left) / 2;
        const top = Math.max(b.top, s.top, 0);
        const bottom = Math.min(b.bottom, s.bottom, innerHeight);
        next = {
          mode, x: mid - gr.left - 13, y: top - gr.top, w: 26, h: Math.max(60, bottom - top),
          pillX: 13, pillY: Math.max(30, (bottom - top) / 2), pct: percentOf(s.width, min, max), text: t("split.sheet", { pct: percentOf(s.width, min, max) }),
        };
      }
      setGeo((old) => (old && old.mode === next.mode && Math.abs(old.x - next.x) < 0.5 && Math.abs(old.y - next.y) < 0.5 && Math.abs(old.w - next.w) < 0.5 && Math.abs(old.h - next.h) < 0.5 && old.pct === next.pct ? old : next));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(geometry);
    };

    /** Set the size now, or as soon as no throw is in flight (the table is never resized under a rolling die). */
    const apply = (px: number) => {
      wanted = px;
      if (retry) return;
      const run = () => {
        retry = 0;
        if (!live || wanted === null || !mode) return;
        if (rolling()) {
          retry = window.setTimeout(run, 80);
          return;
        }
        const previous = value();
        grid.style.setProperty(VAR[mode], `${wanted.toFixed(2)}px`);
        if (mode === "side" && !fits()) {
          // Too narrow for the sheet's content: widen until it fits again (never past where it was) and do not go below that.
          let w = wanted;
          while (w < previous && !fits()) {
            w += 6;
            grid.style.setProperty(VAR[mode], `${Math.min(w, previous).toFixed(2)}px`);
          }
          narrowest = Math.max(narrowest, Math.min(w, previous));
        }
        wanted = null;
        if (savePending) {
          savePending = false;
          persist();
        }
        schedule();
      };
      run();
    };
    /** Persist what the user chose, now or as soon as it is applied. */
    const saveSoon = () => {
      if (wanted === null) persist();
      else savePending = true;
    };

    /** Re-apply what is saved for this layout (or the default C layout when nothing is saved or the value is not usable). */
    const restore = () => {
      if (!mode) return;
      if (wanted !== null || drag) return schedule(); // a change of the user's is on its way
      const k = readSplit(key());
      if (k === null) {
        grid.style.removeProperty(VAR[mode]);
        return schedule();
      }
      if (mode === "v") {
        const row = currentRow() || ROW_MIN;
        apply(rowAfterDrag(row, (k * innerHeight - row) * SHEET_ROWS, slack()));
      } else if (mode === "stack") apply(clamp(k * innerHeight, TRAY_MIN, trayMax()));
      else {
        const { min, max } = sideBounds();
        apply(clamp(k * grid.getBoundingClientRect().width, min, max));
      }
    };

    const persist = () => {
      if (!mode) return;
      const v = value();
      if (mode === "v" || mode === "stack") writeSplit(key(), v / innerHeight);
      else writeSplit(key(), v / grid.getBoundingClientRect().width);
    };

    const reset = () => {
      if (!mode) return;
      forgetSplit(key());
      wanted = null; // a size still waiting for the dice to land must not come back after the reset
      savePending = false;
      grid.style.removeProperty(VAR[mode]);
      narrowest = 0;
      schedule();
    };

    const nudge = (steps: number) => {
      if (!mode) return;
      if (mode === "v") apply(rowAfterDrag(currentRow(), steps * SHEET_ROWS * STEP.v, slack()));
      else if (mode === "stack") apply(clamp(tray() + steps * STEP.stack, TRAY_MIN, trayMax()));
      else {
        const b = sideBounds();
        apply(clamp(value() + steps * STEP.side, b.min, b.max));
      }
    };

    api.current = {
      down(e) {
        if (!mode || (e.pointerType === "mouse" && e.button !== 0)) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag = { id: e.pointerId, start: mode === "side" ? e.clientX : e.clientY, startValue: value(), slack: slack(), moved: false };
        document.documentElement.dataset.bsDrag = "1";
        setDragging(true);
      },
      move(e) {
        if (!drag || drag.id !== e.pointerId || !mode) return;
        const d = (mode === "side" ? e.clientX : e.clientY) - drag.start;
        if (Math.abs(d) > 3) drag.moved = true;
        if (!drag.moved) return;
        apply(mode === "v" ? rowAfterDrag(drag.startValue, d, drag.slack) : mode === "stack" ? clamp(drag.startValue + d, TRAY_MIN, trayMax()) : sheetWidthAfterDrag(drag.startValue, d, sideBounds()));
      },
      up(e, cancelled = false) {
        if (!drag || drag.id !== e.pointerId) return;
        const moved = drag.moved;
        drag = null;
        delete document.documentElement.dataset.bsDrag;
        setDragging(false);
        if (moved) return saveSoon();
        if (cancelled) return; // a cancelled touch is not a tap
        const now = performance.now();
        if (now - lastTap < DOUBLE_MS) {
          lastTap = 0;
          reset();
        } else lastTap = now;
      },
      key(e) {
        if (!mode) return;
        const vertical = mode !== "side";
        const back = vertical ? "ArrowUp" : "ArrowRight"; // v / side: toward the sheet = the sheet gets smaller; stack: up = the tray gets smaller
        const fwd = vertical ? "ArrowDown" : "ArrowLeft";
        let handled = true;
        if (e.key === back) nudge(e.shiftKey ? -4 : -1);
        else if (e.key === fwd) nudge(e.shiftKey ? 4 : 1);
        else if (e.key === "Home") nudge(-200);
        else if (e.key === "End") nudge(200);
        else if (e.key === "Enter" || e.key === " ") reset();
        else handled = false;
        if (!handled) return;
        e.preventDefault();
        if (e.key !== "Enter" && e.key !== " ") saveSoon();
      },
      reset,
    };

    const watch = () => {
      restore();
      schedule();
    };
    const ro = new ResizeObserver(() => {
      if (drag) return schedule();
      watch();
    });
    ro.observe(grid);
    const mo = new MutationObserver(() => schedule()); // the sheet or the board was swapped (a new match): geometry() observes the new elements
    mo.observe(grid, { childList: true });
    const onViewport = () => watch();
    const onReset = () => {
      if (mode) grid.style.removeProperty(VAR[mode]);
      narrowest = 0;
      schedule();
    };
    window.addEventListener("resize", onViewport);
    window.addEventListener("orientationchange", onViewport);
    window.addEventListener(SPLIT_RESET_EVENT, onReset);
    watch();
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      clearTimeout(retry);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("orientationchange", onViewport);
      window.removeEventListener(SPLIT_RESET_EVENT, onReset);
      delete document.documentElement.dataset.bsDrag;
      if (mode) grid.style.removeProperty(VAR[mode]);
      api.current = null;
    };
  }, []);

  const g = geo;
  return (
    <div
      ref={host}
      className={"board-split" + (dragging ? " dragging" : "")}
      data-mode={g?.mode}
      hidden={!g}
      role="separator"
      tabIndex={g ? 0 : -1}
      aria-orientation={g?.mode === "side" ? "vertical" : "horizontal"}
      aria-label={t("split.label")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={g?.pct ?? 0}
      aria-valuetext={g?.text}
      title={t("split.title")}
      style={g ? { left: g.x, top: g.y, width: g.w, height: g.h } : undefined}
      onPointerDown={(e) => api.current?.down(e)}
      onPointerMove={(e) => api.current?.move(e)}
      onPointerUp={(e) => api.current?.up(e)}
      onPointerCancel={(e) => api.current?.up(e, true)}
      onDoubleClick={() => api.current?.reset()}
      onKeyDown={(e) => api.current?.key(e)}
    >
      {g && <span className="board-split-grip" style={{ left: g.pillX, top: g.pillY }} aria-hidden="true" />}
    </div>
  );
}
