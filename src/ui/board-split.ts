/**
 * BOARD-SPACE-3: the draggable splitter between the score sheet and the dice board.
 *
 * Pure rules (no DOM): which layout the screen is in, how the saved ratio is stored and validated, and the clamping math.
 * The component (BoardSplitter.tsx) measures the screen and applies the result as a CSS variable on `.game-grid`; nothing
 * here touches the game state, the dice, the RNG or the server.
 *
 * Storage: ONE own key, `yachtlab.board-split.v1`, holding `{ [layout]: ratio }`. It never reads or writes another key (a
 * bug once let a stats writer overwrite the login session key; the splitter must not be able to). A bad value is ignored,
 * which restores the default C layout.
 */

/** The layouts a ratio is remembered for (phone portrait, phone landscape, desktop/tablet side by side), each for 1–2 players and for 3+ ("-multi"). */
export type SplitLayout = "phone-portrait" | "phone-landscape" | "desktop" | "tablet";
/** v: sheet above the board (phone portrait) · side: sheet beside the board (phone landscape, PC) · stack: board above the sheet (tablet portrait). */
export type SplitMode = "v" | "side" | "stack";

export const SPLIT_KEY = "yachtlab.board-split.v1";

/** Sheet above the board (phone portrait): the sheet's row height is what the user changes. Seven rows per column scale with it. */
export const SHEET_ROWS = 7;
export const ROW_MIN = 28;
export const ROW_MAX = 46;
/** Board above the sheet (tablet portrait): the dice tray's height in px, between these bounds (the page scrolls to the sheet). */
export const TRAY_MIN = 220;
export const TRAY_MAX_SHARE = 0.85;
/** Side by side: the sheet column's width, as a share of the grid. */
export const SIDE_MIN = 0.22;
export const SIDE_MAX = 0.55;

export function layoutOf(mode: SplitMode, viewport: { width: number; height: number }, multi: boolean): string {
  const base: SplitLayout = mode === "v" ? "phone-portrait" : mode === "stack" ? "tablet" : viewport.width > viewport.height && viewport.height <= 520 ? "phone-landscape" : "desktop";
  return multi ? base + "-multi" : base;
}

export type SplitStore = Record<string, number>;

const clean = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0.005 && value < 1 ? value : null);

export function parseStore(raw: string | null | undefined): SplitStore {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const out: SplitStore = {};
    for (const [key, value] of Object.entries(data)) {
      const v = clean(value);
      if (v !== null && /^[a-z-]{3,40}$/.test(key)) out[key] = v;
    }
    return out;
  } catch {
    return {};
  }
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
const store = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function readSplit(layout: string, storage: Storage | null = store()): number | null {
  try {
    return parseStore(storage?.getItem(SPLIT_KEY))[layout] ?? null;
  } catch {
    return null;
  }
}

export function writeSplit(layout: string, ratio: number, storage: Storage | null = store()): void {
  const value = clean(ratio);
  if (value === null || !storage) return;
  try {
    storage.setItem(SPLIT_KEY, JSON.stringify({ ...parseStore(storage.getItem(SPLIT_KEY)), [layout]: Math.round(value * 10000) / 10000 }));
  } catch {
    // blocked storage: the ratio stays for this session only
  }
}

export function forgetSplit(layout?: string, storage: Storage | null = store()): void {
  try {
    if (!storage) return;
    if (!layout) return storage.removeItem(SPLIT_KEY);
    const rest = parseStore(storage.getItem(SPLIT_KEY));
    delete rest[layout];
    if (Object.keys(rest).length) storage.setItem(SPLIT_KEY, JSON.stringify(rest));
    else storage.removeItem(SPLIT_KEY);
  } catch {
    // ignore
  }
}

/** Fired on `window` when the settings menu restores the default ratio, so every mounted splitter re-applies it. */
export const SPLIT_RESET_EVENT = "yachtlab-board-split-reset";
export function resetAllSplits() {
  forgetSplit();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SPLIT_RESET_EVENT));
}

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Sheet above the board: the row height after dragging `dy` px (down = bigger sheet) from `start`, kept between the smallest
 * readable row and what the board can give up (`slack` = the board's height at the start of the drag minus its minimum, in px; the sheet grows by SHEET_ROWS px per px of row).
 */
export function rowAfterDrag(start: number, dy: number, slack: number): number {
  const max = Math.min(ROW_MAX, start + Math.max(0, slack) / SHEET_ROWS);
  return clamp(start + dy / SHEET_ROWS, ROW_MIN, max);
}

/** Side by side with the sheet on the right: dragging right (toward the sheet) makes the sheet narrower. */
export function sheetWidthAfterDrag(start: number, dx: number, bounds: { min: number; max: number }): number {
  return clamp(start - dx, bounds.min, bounds.max);
}

/** 0 = smallest sheet … 100 = largest, for the separator's aria-valuenow. */
export function percentOf(value: number, min: number, max: number): number {
  return max <= min ? 0 : Math.round(((clamp(value, min, max) - min) / (max - min)) * 100);
}
