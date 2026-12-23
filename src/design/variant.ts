/**
 * DESIGN-REVIEW-1: the pages the admin lab shows in a frame (src/lab/DesignLab.tsx). `?design=current` is the live design with example data;
 * `?design=<word>` turns on a candidate that is still being compared. This works only while the labs are open (a lab token from the admin
 * console, or a test build). For every other visitor the parameter does nothing: nothing is loaded and no attribute is set. Such a page has
 * its own storage and never reaches a server (src/design/frame.ts, started by boot.ts).
 *
 * The final B of every player screen was adopted on 2026-12-23 and lives in the normal sheets; its words are gone from here.
 */
import { labOpen } from "../lab/lab-gate";

/** Candidates being compared: `tutorial` and `c-tutorial` belong to the rules lesson (src/play/lesson-design.ts), `guide` to the category guide. */
export const DESIGN_SCREENS = ["tutorial", "c-tutorial", "guide"] as const;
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
/** The frames open next to each other keep separate example storage: numbered by the lab (`slot=1..9`), else by side. */
export function designSlot(search: string, on: readonly DesignScreen[]): number {
  const asked = Number(new URLSearchParams(search).get("slot"));
  return Number.isInteger(asked) && asked >= 1 && asked <= 9 ? asked : on.length === 0 ? 1 : on.some((s) => s.startsWith("c-")) ? 3 : 2;
}
export const designOn = (screen: DesignScreen): boolean => state.on.includes(screen);
