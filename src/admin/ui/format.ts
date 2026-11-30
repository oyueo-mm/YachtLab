/**
 * ADMIN-4 formatting contract (D-492). Every number, amount, percentage, date and time in the console goes through
 * these helpers so they read the same everywhere. Missing data is never formatted as 0: `null`/`undefined` → "—"
 * here, and the meaning (미집계 · 집계 전 · 기록 없음) is shown by <DataNote>/<StatCard state> instead.
 *
 * Time: individual instants are shown in KST by default (operator setting: KST | UTC). Server day buckets keep
 * their own timezone — AdminHub activity days are KST, MatchHub counters are UTC — and are labelled as such;
 * a UTC day is never renamed to a KST day.
 */
export type Zone = "kst" | "utc";
const TZ: Record<Zone, string> = { kst: "Asia/Seoul", utc: "UTC" };
export const ZONE_LABEL: Record<Zone, string> = { kst: "KST", utc: "UTC" };
const KST_OFFSET = 9 * 3_600_000;

const nf = new Intl.NumberFormat("ko-KR");
const nf1 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** 12,345 · null → "—" (never NaN/Infinity). */
export function num(n: unknown, empty = "—"): string {
  return isNum(n) ? nf.format(n) : empty;
}
/** Compact for axes and tiles: 1.2만, 3.4억 (Korean units); small values as-is. */
export function compact(n: unknown, empty = "—"): string {
  if (!isNum(n)) return empty;
  const a = Math.abs(n);
  if (a >= 1e8) return nf1.format(n / 1e8) + "억";
  if (a >= 1e4) return nf1.format(n / 1e4) + "만";
  return nf1.format(n);
}
/** A ratio 0..1 → "12.3%". null (no denominator / too few samples) → "—". */
export function pct(r: unknown, digits = 1, empty = "—"): string {
  if (!isNum(r)) return empty;
  return (r * 100).toFixed(digits) + "%";
}
/** a / b, or null when b is below `minN` (default 1) — never NaN, Infinity or a ratio from a 0 denominator. */
export function ratio(a: number | null | undefined, b: number | null | undefined, minN = 1): number | null {
  if (!isNum(a) || !isNum(b) || b < minN || b <= 0) return null;
  return a / b;
}
/** Change vs a previous period, only when both sides exist and the base is meaningful. */
export function delta(cur: number | null | undefined, prev: number | null | undefined, minBase = 1): number | null {
  if (!isNum(cur) || !isNum(prev) || prev < minBase) return null;
  return (cur - prev) / prev;
}
export const coins = (n: unknown) => (isNum(n) ? nf.format(n) + " 코인" : "—");
export const gems = (n: unknown) => (isNum(n) ? nf.format(n) + " 보석" : "—");
export function duration(ms: unknown): string {
  if (!isNum(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}초`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 ${Math.round(s % 60)}초`;
  return `${Math.floor(m / 60)}시간 ${m % 60}분`;
}

const parts = (t: number, zone: Zone) => {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: TZ[zone], year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  return o as Record<"year" | "month" | "day" | "hour" | "minute" | "second", string>;
};
/** 2026-11-30 14:05 (KST by default). */
export function dateTime(t: number | null | undefined, zone: Zone = "kst", seconds = false): string {
  if (!isNum(t) || t <= 0) return "—";
  const p = parts(t, zone);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}${seconds ? ":" + p.second : ""}`;
}
export function date(t: number | null | undefined, zone: Zone = "kst"): string {
  if (!isNum(t) || t <= 0) return "—";
  const p = parts(t, zone);
  return `${p.year}-${p.month}-${p.day}`;
}
/** "3분 전", "어제 14:05" style for recent instants; falls back to dateTime. */
export function relative(t: number | null | undefined, now = Date.now(), zone: Zone = "kst"): string {
  if (!isNum(t) || t <= 0) return "—";
  const d = now - t;
  if (d < 0) return dateTime(t, zone);
  if (d < 60_000) return "방금";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}분 전`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}시간 전`;
  return dateTime(t, zone);
}
/** Far-future sentinels (MAX_SAFE_INTEGER, "never") read as "만료 없음". */
export const never = (t: unknown) => isNum(t) && t >= 8.64e15 - 1;
export function until(t: number | null | undefined, zone: Zone = "kst", none = "만료 없음") {
  return t === null || t === undefined || never(t) ? none : dateTime(t, zone);
}

/** <input type="datetime-local"> value interpreted in the given zone (not the browser's), → epoch ms. */
export function fromLocalInput(v: string, zone: Zone = "kst"): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return undefined;
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return zone === "kst" ? utc - KST_OFFSET : utc;
}
export function toLocalInput(t: number | null | undefined, zone: Zone = "kst"): string {
  if (!isNum(t) || t <= 0 || never(t)) return "";
  return new Date(t + (zone === "kst" ? KST_OFFSET : 0)).toISOString().slice(0, 16);
}

/** "2026-11-30" day keys: today's key in a zone, and a list of the last `days` keys ending today. */
export function dayKey(t: number, zone: Zone): string {
  return new Date(t + (zone === "kst" ? KST_OFFSET : 0)).toISOString().slice(0, 10);
}
export function lastDays(days: number, zone: Zone, now = Date.now()): string[] {
  const end = Date.parse(dayKey(now, zone) + "T00:00:00Z");
  return Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}
/** "11-30" axis label from a day key. */
export const shortDay = (day: string) => day.slice(5);

/** CSV cell: quotes, and a leading ' for values a spreadsheet would run as a formula (= + - @ tab CR). */
export function csvCell(v: unknown): string {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) || s.startsWith("'") ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(cols: string[], rows: unknown[][]): string {
  return "﻿" + [cols, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/** Saves a CSV string (from toCsv) as a file. Only the rows already on screen; no extra requests. */
export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
