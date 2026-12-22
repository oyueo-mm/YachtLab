/**
 * DESIGN-REVIEW-1: design candidates the OWNER compares with the live screens in the admin lab (src/lab/DesignLab.tsx).
 *
 * `?design=current` or `?design=home,table` makes this page load one side of the comparison, only while the labs are open (a lab
 * token from the admin console, or a test build). For every other visitor the parameter does nothing: nothing is loaded and no
 * attribute is set. A comparison page has its own storage and never reaches a server (src/design/frame.ts, started by boot.ts).
 *
 * A chosen candidate moves into the normal style sheets screen by screen; nothing here decides that.
 */
import { labOpen } from "../lab/lab-gate";

export const DESIGN_SCREENS = ["home", "table", "result", "shop", "pages", "room", "review"] as const;
export type DesignScreen = (typeof DESIGN_SCREENS)[number];

export function parseDesign(search: string, open: boolean): { frame: boolean; on: DesignScreen[] } {
  const raw = new URLSearchParams(search).get("design");
  if (!open || raw === null) return { frame: false, on: [] };
  const asked = raw.split(",");
  return { frame: true, on: DESIGN_SCREENS.filter((s) => asked.includes(s)) };
}

// Decided once per page load, before boot.ts replaces the storage the lab token lives in.
const state = typeof location === "undefined" ? { frame: false, on: [] as DesignScreen[] } : parseDesign(location.search, labOpen());

/** This page is one side of a design comparison. */
export const DESIGN_FRAME = state.frame;
export const DESIGN_ON: readonly DesignScreen[] = state.on;
export const designOn = (screen: DesignScreen): boolean => state.on.includes(screen);
