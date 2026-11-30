import { useState } from "react";
import { Button, Segmented } from "../ui/components";
import { useSavedFilter } from "../ui/prefs";
import type { Point } from "../ui/series";

/**
 * ANALYTICS-1 (D-605): the statistics period in KST days. Presets (오늘 · 어제 · 7 · 30 · 90일) or a typed date range;
 * the server sums its hourly counters into those KST days and returns the previous period of the same length.
 * ADMIN-5 may move the control into the shell's common filter — the query (`from`/`to`) stays the same.
 */
export type RangePreset = "today" | "yesterday" | "7" | "30" | "90" | "custom";
export type Range = { preset: RangePreset; from: string; to: string };
const DAY = 86_400_000;
export const kstDate = (t = Date.now()) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
const shift = (iso: string, d: number) => new Date(Date.parse(iso + "T00:00:00Z") + d * DAY).toISOString().slice(0, 10);

export function resolveRange(preset: RangePreset, custom: { from: string; to: string } | null, now = Date.now()): Range {
  const today = kstDate(now);
  if (preset === "today") return { preset, from: today, to: today };
  if (preset === "yesterday") { const y = shift(today, -1); return { preset, from: y, to: y }; }
  if (preset === "custom" && custom && custom.from <= custom.to) return { preset, from: custom.from, to: custom.to > today ? today : custom.to };
  const n = preset === "custom" ? 30 : Number(preset);
  return { preset: preset === "custom" ? "30" : preset, from: shift(today, -(n - 1)), to: today };
}
export const rangeDays = (r: { from: string; to: string }) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / DAY) + 1;
export const rangeLabel = (r: Range) => (r.preset === "today" ? "오늘" : r.preset === "yesterday" ? "어제" : r.preset === "custom" ? `${r.from} ~ ${r.to}` : `최근 ${r.preset}일`);
export const rangeQuery = (r: Range) => `from=${r.from}&to=${r.to}&tz=kst`;

/** Saved per screen (like the old day filter); the custom dates are kept with it. */
export function useStatsRange(id: string): [Range, (p: RangePreset, custom?: { from: string; to: string }) => void] {
  const [preset, setPreset] = useSavedFilter<string>(`${id}.range`, "30");
  const [custom, setCustom] = useSavedFilter<string>(`${id}.custom`, "");
  const parsed = /^(\d{4}-\d{2}-\d{2})~(\d{4}-\d{2}-\d{2})$/.exec(custom);
  const range = resolveRange(preset as RangePreset, parsed ? { from: parsed[1], to: parsed[2] } : null);
  const set = (p: RangePreset, c?: { from: string; to: string }) => {
    if (c) setCustom(`${c.from}~${c.to}`);
    setPreset(p);
  };
  return [range, set];
}

export function RangeControl({ value, onChange }: { value: Range; onChange: (p: RangePreset, custom?: { from: string; to: string }) => void }) {
  const [open, setOpen] = useState(value.preset === "custom");
  const [from, setFrom] = useState(value.from), [to, setTo] = useState(value.to);
  const today = kstDate();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to && rangeDays({ from, to }) <= 400;
  return (
    <div className="ui-row ui-wrap ui-gap-2">
      <Segmented<RangePreset> label="기간(KST)" size="sm" value={open ? "custom" : value.preset}
        onChange={(p) => { if (p === "custom") { setOpen(true); return; } setOpen(false); onChange(p); }}
        options={[{ value: "today", label: "오늘" }, { value: "yesterday", label: "어제" }, { value: "7", label: "7일" }, { value: "30", label: "30일" }, { value: "90", label: "90일" }, { value: "custom", label: "직접" }]} />
      {open && (
        <span className="ui-row ui-gap-2">
          <input type="date" aria-label="시작일(KST)" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
          <span aria-hidden>~</span>
          <input type="date" aria-label="종료일(KST)" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
          <Button size="sm" disabled={!valid} onClick={() => onChange("custom", { from, to })}>적용</Button>
        </span>
      )}
    </div>
  );
}

/**
 * Day series over a KST date range. Rows with `basis: "utc"` are old UTC day rows (shown under their own date,
 * labelled by the caller); days before `since` are "pre"; a missing day at/after it is a real 0.
 */
export function rangeSeries<R extends { day: string }>(range: { from: string; to: string }, rows: R[] | null | undefined, pick: (r: R) => number | null | undefined, since: string | null | undefined): Point[] {
  const n = rangeDays(range);
  const byDay = new Map((rows ?? []).map((r) => [r.day, r]));
  return Array.from({ length: Math.max(0, n) }, (_, i) => {
    const key = shift(range.from, i);
    if (!since || key < since) return { key, value: null, state: "pre" as const };
    const r = byDay.get(key);
    const v = r ? pick(r) : undefined;
    if (v === null) return { key, value: null, state: "pre" as const };
    return typeof v === "number" && Number.isFinite(v) ? { key, value: v, state: v === 0 ? "none" as const : "ok" as const } : { key, value: 0, state: "none" as const };
  });
}

export type Quality = { exactDays: number; partialDays: number; utcDays: number; unknownDays: number; basis: "kst" | "mixed" | "utc" | "none" };
/** One line saying what the day rows of the period are based on. */
export function basisText(q: Quality | null | undefined, hourlySince: string | null | undefined) {
  if (!q) return "KST 일 단위";
  if (q.basis === "kst") return "KST 일 단위(정확)";
  if (q.basis === "none") return "집계 기록 없음";
  const parts = ["KST 일 단위"];
  if (q.partialDays) parts.push(`${hourlySince ? "시간 단위 집계 시작일" : "시작일"}은 일부만`);
  if (q.utcDays) parts.push(`${hourlySince ?? "전환"} 이전 ${q.utcDays}일은 기존 UTC 일 기준`);
  return parts.join(" · ");
}
/** The previous period is comparable when both periods are exact KST days without gaps. */
export const comparable = (cur: Quality | null | undefined, prev: Quality | null | undefined) =>
  !!cur && !!prev && cur.basis === "kst" && prev.basis === "kst" && !cur.unknownDays && !prev.unknownDays;
