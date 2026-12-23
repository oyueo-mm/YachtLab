/**
 * DESIGN-REVIEW-1: design candidates the OWNER compares with the live screens in the admin lab (src/lab/DesignLab.tsx).
 *
 * `?design=current` (A, the live design), `?design=home,table` (B, the improved design) or `?design=c-home` (C, the redesign) makes this
 * page load one side of the comparison, only while the labs are open (a lab token from the admin console, or a test build). For every other visitor the parameter does nothing: nothing is loaded and no
 * attribute is set. A comparison page has its own storage and never reaches a server (src/design/frame.ts, started by boot.ts).
 *
 * A chosen candidate moves into the normal style sheets screen by screen; nothing here decides that.
 */
import { labOpen } from "../lab/lab-gate";

/** `tutorial` and `c-tutorial` belong to the rules lesson (src/play/lesson-design.ts), `guide` to the in-game rules help (src/CategoryHelp.tsx); the others have a sheet in this folder. */
export const DESIGN_SCREENS = ["home", "table", "result", "shop", "pages", "room", "review", "notices", "settings", "tutorial", "guide"] as const;
export const DESIGN_C = ["c-home", "c-table", "c-result", "c-shop", "c-inventory", "c-pages", "c-room", "c-review", "c-notices", "c-settings", "c-tutorial"] as const;
export type DesignScreen = (typeof DESIGN_SCREENS)[number] | (typeof DESIGN_C)[number];

export function parseDesign(search: string, open: boolean): { frame: boolean; on: DesignScreen[] } {
  const raw = new URLSearchParams(search).get("design");
  if (!open || raw === null) return { frame: false, on: [] };
  const asked = raw.split(",");
  return { frame: true, on: [...DESIGN_SCREENS, ...DESIGN_C].filter((s) => asked.includes(s)) };
}

// Decided once per page load, before boot.ts replaces the storage the lab token lives in.
const state = typeof location === "undefined" ? { frame: false, on: [] as DesignScreen[] } : parseDesign(location.search, labOpen());

/** This page is one side of a design comparison. */
export const DESIGN_FRAME = state.frame;
export const DESIGN_ON: readonly DesignScreen[] = state.on;
/** The frames open next to each other keep separate example storage: numbered by the lab (`slot=1..9`), else by side. */
export function designSlot(search: string, on: readonly DesignScreen[]): number {
  const asked = Number(new URLSearchParams(search).get("slot"));
  return Number.isInteger(asked) && asked >= 1 && asked <= 9 ? asked : on.length === 0 ? 1 : on.some((s) => s.startsWith("c-")) ? 3 : 2;
}
export const designOn = (screen: DesignScreen): boolean => state.on.includes(screen);
