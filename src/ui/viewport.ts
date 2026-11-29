/**
 * MOBILE-LAND (D-249): the shared breakpoints, for code that has to measure instead of styling.
 * The same strings are used verbatim in CSS (see src/ui/layout-base.css). Prefer CSS: a viewport
 * check in render code would remount screens on rotation and reset what is on them.
 */
export const MQ = {
  phone: "(max-width: 760px)",
  narrowPhone: "(max-width: 360px)",
  shortLandscape: "(orientation: landscape) and (max-height: 520px)",
  tablet: "(min-width: 761px) and (max-width: 1180px)",
  desktop: "(min-width: 1181px)",
} as const;

export type Breakpoint = keyof typeof MQ;

export function matches(query: string): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

/** A phone in either orientation: portrait phone width, or a short landscape screen. */
export function isCompactViewport(): boolean {
  return matches(MQ.phone) || matches(MQ.shortLandscape);
}
