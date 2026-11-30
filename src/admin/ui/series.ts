/**
 * ADMIN-4 data-state contract (D-493). A number on screen is one of these, and the UI says which:
 *
 *  ok           집계된 값 (0 included — a counted 0 is drawn as 0)
 *  pre          집계 시작 전 기간 (the counter did not exist yet: drawn as a hatched band, never as 0)
 *  none         해당 기간에 기록 없음 (the counter existed, nothing happened: a real 0)
 *  insufficient 표본 부족 (ratio/percentile with a too-small denominator: "—", never NaN/Infinity)
 *  unsupported  미집계 (the server does not collect it at all → ANALYTICS-1)
 *  error        조회 실패 · loading 불러오는 중 · stale 갱신 지연
 */
import { lastDays, type Zone } from "./format";

export type PointState = "ok" | "pre" | "none";
export type Point = { key: string; value: number | null; state: PointState };
export type BlockState = "loading" | "error" | "unsupported" | "pre" | "insufficient" | "empty" | "stale" | "ok";

export const STATE_TEXT: Record<Exclude<BlockState, "ok" | "loading" | "error">, string> = {
  unsupported: "미집계",
  pre: "집계 시작 전",
  insufficient: "표본 부족",
  empty: "기록 없음",
  stale: "갱신 지연",
};

/**
 * Day series over the selected window. `rows` are the server's day rows (possibly with gaps);
 * `since` is the first day the metric exists (activity `since`, a counter's firstSeen, or the first stored row).
 * Days before `since` are "pre" (null), days at/after it without a row or value are a real 0 ("none").
 */
export function daySeries<R extends { day: string }>(
  days: number,
  zone: Zone,
  rows: R[] | null | undefined,
  pick: (r: R) => number | null | undefined,
  since: string | null | undefined,
  now = Date.now(),
): Point[] {
  const keys = lastDays(days, zone, now);
  const byDay = new Map((rows ?? []).map((r) => [r.day, r]));
  return keys.map((key) => {
    if (!since || key < since) return { key, value: null, state: "pre" as const };
    const r = byDay.get(key);
    const v = r ? pick(r) : undefined;
    if (v === null) return { key, value: null, state: "pre" as const };
    return typeof v === "number" && Number.isFinite(v) ? { key, value: v, state: v === 0 ? "none" : "ok" } : { key, value: 0, state: "none" as const };
  });
}

/** The first day of a set of server day rows (MatchHub only stores days that had events). */
export const firstDay = (rows: { day: string }[] | null | undefined) => (rows?.length ? rows.reduce((a, r) => (r.day < a ? r.day : a), rows[0].day) : null);

/** Whole-series state for a chart: every point pre → "pre", none with data → "empty". */
export function seriesState(points: Point[][]): BlockState {
  const all = points.flat();
  if (!all.length || all.every((p) => p.state === "pre")) return "pre";
  if (all.every((p) => p.state !== "ok")) return "empty";
  return "ok";
}

/** Sum of the measured points (null when nothing measured) — never counts "pre" as 0. */
export function sumPoints(points: Point[]): number | null {
  const m = points.filter((p) => p.state !== "pre");
  return m.length ? m.reduce((a, p) => a + (p.value ?? 0), 0) : null;
}
/** How many days of the window are measured — "최근 30일 중 2일 집계". */
export const measuredDays = (points: Point[]) => points.filter((p) => p.state !== "pre").length;

/** Record<string, number> → sorted label/value list (numeric-aware Korean collation). */
export function entries(o: Record<string, number> | null | undefined, sort: "label" | "value" = "label") {
  if (!o) return null;
  const list = Object.entries(o).map(([label, value]) => ({ label, value }));
  return sort === "value" ? list.sort((a, b) => b.value - a.value) : list.sort((a, b) => a.label.localeCompare(b.label, "ko", { numeric: true }));
}

/**
 * ADMIN-5 (D-624): drop leading "pre" days shared by every series so a window that is mostly 집계 전 does not draw a
 * wide hatched band. Keeps at least `min` days (the band stays visible, just short) and reports how many were cut.
 */
export function trimPre(series: Point[][], min = 7): { series: Point[][]; cut: number } {
  const n = series[0]?.length ?? 0;
  let first = n;
  for (const s of series) { const i = s.findIndex((p) => p.state !== "pre"); if (i >= 0) first = Math.min(first, i); }
  const cut = Math.max(0, Math.min(first, n - min));
  return { series: series.map((s) => s.slice(cut)), cut };
}
