/**
 * ADMIN-5 common period filter (D-621). One period shared by every data screen (서비스 개요, 통계 화면): presets
 * 오늘·어제·7·30·90일 or a custom KST date range. The range is KST calendar days (`from`..`to`, inclusive); the
 * comparison window is the same length right before `from`. Saved in the operator's preferences (non-sensitive).
 *
 * Server contract: ANALYTICS-1 adds `from`/`to` (KST dates) to /api/admin/overview and /api/admin/stats. Until a
 * server understands them it still reads `days`, so `periodQuery` sends both: `days` covers `from` (and, with
 * `compare`, the previous window) up to today, and screens cut the returned day series to the range with `inRange`.
 */
import { useCallback } from "react";
import { dayKey } from "./format";
import { usePrefs } from "./prefs";

export type Preset = "today" | "yesterday" | "7" | "30" | "90" | "custom";
export type Period = { preset: Preset; from: string; to: string };
export const PRESETS: { value: Preset; label: string }[] = [
  { value: "today", label: "오늘" },
  { value: "yesterday", label: "어제" },
  { value: "7", label: "7일" },
  { value: "30", label: "30일" },
  { value: "90", label: "90일" },
  { value: "custom", label: "직접" },
];
/** The server keeps day counters for 120 days; a window (plus its comparison) never asks for more. */
export const MAX_DAYS = 120;
const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const kstToday = (now = Date.now()) => dayKey(now, "kst");
export const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
/** Inclusive day count of a range. */
export const spanDays = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY) + 1;

/** Preset → KST range ending today (yesterday for "어제"). */
export function presetRange(preset: Exclude<Preset, "custom">, now = Date.now()): Period {
  const today = kstToday(now);
  if (preset === "today") return { preset, from: today, to: today };
  if (preset === "yesterday") { const y = addDays(today, -1); return { preset, from: y, to: y }; }
  return { preset, from: addDays(today, -(Number(preset) - 1)), to: today };
}

/**
 * Clamp a custom range: valid dates, from ≤ to, not in the future, and old enough data still on the server
 * (window + comparison within MAX_DAYS of today). Returns null when the input cannot be a range.
 */
export function normalize(from: string, to: string, now = Date.now()): Period | null {
  const real = (d: string) => DATE.test(d) && !Number.isNaN(Date.parse(d)) && new Date(Date.parse(d + "T00:00:00Z")).toISOString().slice(0, 10) === d;
  if (!real(from) || !real(to)) return null;
  const today = kstToday(now);
  let f = from, t = to;
  if (t > today) t = today;
  if (f > t) [f, t] = [t, f];
  const oldest = addDays(today, -(MAX_DAYS - 1));
  if (f < oldest) f = oldest;
  if (t < f) t = f;
  return { preset: "custom", from: f, to: t };
}

/** Restore a saved period: presets are recomputed against today, a custom range is re-clamped. */
export function restore(saved: unknown, now = Date.now()): Period {
  const s = saved as Partial<Period> | undefined;
  if (s && typeof s === "object" && s.preset && PRESETS.some((p) => p.value === s.preset)) {
    if (s.preset !== "custom") return presetRange(s.preset, now);
    const n = typeof s.from === "string" && typeof s.to === "string" ? normalize(s.from, s.to, now) : null;
    if (n) return n;
  }
  return presetRange("30", now);
}

/** Same-length window immediately before the range. */
export function previous(p: Period): { from: string; to: string } {
  const n = spanDays(p.from, p.to);
  return { from: addDays(p.from, -n), to: addDays(p.from, -1) };
}

/**
 * How many trailing days (ending today) a `days=` server must return to cover the range — and, with `compare`, the
 * previous window. Capped at MAX_DAYS; when the cap cuts the previous window, screens simply show no comparison.
 */
export function fetchDays(p: Period, compare = false, now = Date.now()): number {
  const start = compare ? previous(p).from : p.from;
  return Math.min(MAX_DAYS, Math.max(1, spanDays(start, kstToday(now))));
}

/** Query string for the stats endpoints: the KST range (ANALYTICS-1) and the `days` fallback. */
export function periodQuery(p: Period, compare = false, now = Date.now()): string {
  return `days=${fetchDays(p, compare, now)}&from=${p.from}&to=${p.to}${compare ? "&compare=1" : ""}`;
}

/** Keep the points of a day series inside [from, to] (series keys are YYYY-MM-DD). */
export const inRange = <T extends { key: string }>(points: T[], r: { from: string; to: string }) => points.filter((x) => x.key >= r.from && x.key <= r.to);

/** "11-24 ~ 11-30 (7일)" / "11-30 (오늘)". */
export function periodLabel(p: Period): string {
  const n = spanDays(p.from, p.to);
  if (p.preset === "today") return `오늘 (${p.from.slice(5)})`;
  if (p.preset === "yesterday") return `어제 (${p.from.slice(5)})`;
  return n === 1 ? p.from.slice(5) : `${p.from.slice(5)} ~ ${p.to.slice(5)} (${n}일)`;
}

const KEY = "period";
/** The shared period (one value for every data screen). */
export function usePeriod(): [Period, (p: Period) => void] {
  const prefs = usePrefs();
  const value = restore(prefs.filters[KEY]);
  const { setFilter } = prefs;
  const set = useCallback((p: Period) => setFilter(KEY, p), [setFilter]);
  return [value, set];
}
