import type { ReportJson, ReportMetric } from "./format";

/**
 * AUDIENCE-1 / REPORT-EXPORT: reshapes the aggregate report for the reader without touching any number.
 *  - view `full`: everything; `summary`: ungrouped (headline) metrics only, no daily series; `changes`: only metrics whose
 *    value moved against the previous period (|change| ≥ CHANGE_MIN or a value that appeared/vanished), no series.
 *  - compact: repeated definition and note texts are stored once (`texts`, referenced as `defRef`/`noteRef`), legends keep only
 *    the words in use, the series become one line per series. Values, units, statuses and bases are never dropped.
 * Pure; the server and the console use the same function, so the console preview is what Claude gets from the API.
 */
export type ReportView = "full" | "summary" | "changes";
export const CHANGE_MIN = 0.1;
export const isReportView = (v: unknown): v is ReportView => v === "full" || v === "summary" || v === "changes";

const moved = (m: ReportMetric) => {
  if (m.previous === undefined) return false;
  if ((m.value === null) !== (m.previous === null)) return true;
  if (m.change === undefined || m.change === null) return false;
  return m.changePct === null || m.changePct === undefined ? m.change !== 0 : Math.abs(m.changePct) >= CHANGE_MIN;
};

export function selectView(r: ReportJson, view: ReportView): ReportJson {
  if (view === "full") return r;
  const metrics = view === "summary" ? r.metrics.filter((m) => !m.group) : r.metrics.filter(moved);
  const groups = new Set(metrics.map((m) => m.group).filter(Boolean));
  return { ...r, metrics, groups: r.groups.filter((g) => groups.has(g.id)), series: {} };
}

export type CompactReport = Omit<ReportJson, "series" | "metrics" | "statusLegend" | "basisLegend" | "references" | "sectionLabels"> & {
  texts: Record<string, string>;
  metrics: (Omit<ReportMetric, "definition" | "note"> & { defRef?: string; noteRef?: string })[];
  series: Record<string, string>;
  statusLegend: Record<string, string>; basisLegend: Record<string, string>;
};
export function compactReport(r: ReportJson): CompactReport {
  const texts: Record<string, string> = {};
  const ids = new Map<string, string>();
  const ref = (t: string) => { let k = ids.get(t); if (!k) { k = "t" + ids.size; ids.set(t, k); texts[k] = t; } return k; };
  const metrics = r.metrics.map(({ definition, note, ...m }) => ({ ...m, ...(definition ? { defRef: ref(definition) } : {}), ...(note ? { noteRef: ref(note) } : {}) }));
  const used = (pick: (m: ReportMetric) => string) => new Set(r.metrics.map(pick));
  const keep = (legend: Record<string, string>, u: Set<string>) => Object.fromEntries(Object.entries(legend).filter(([k]) => u.has(k)));
  const series = Object.fromEntries(Object.entries(r.series).map(([k, pts]) => [k, pts.map((p) => `${p.day.slice(5)}=${p.value === null ? (p.status === "suppressed" ? "hidden" : "-") : p.value}`).join(" ")]));
  const { references: _refs, sectionLabels: _labels, ...rest } = r;
  void _refs; void _labels;
  return { ...rest, metrics, texts, series, statusLegend: keep(r.statusLegend, used((m) => m.status)), basisLegend: keep(r.basisLegend, used((m) => m.basis)) };
}
