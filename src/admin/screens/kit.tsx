/**
 * ADMIN-4 migration kit: the pre-ADMIN-4 screen helpers (Head, Tiles, Table, Pager, Msg) re-implemented on the new
 * design system, so moved screens look consistent before their track redesigns them. New code uses ../ui directly;
 * each track deletes its uses of this file, and the file goes when the last screen is migrated.
 */
import type { ReactNode } from "react";
import { DataTable, ErrorState, Loading, PageHeader, Pagination, StatCard, StatGrid } from "../ui/components";
import "./kit.css";

export function Head({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return <PageHeader title={title} description={note} actions={children} />;
}
export function Tiles({ items }: { items: [string, ReactNode, ReactNode?][] }) {
  return <StatGrid dense>{items.map(([k, v, hint]) => <StatCard key={k} label={k} value={v === "미집계" ? null : v} state={v === "미집계" ? "unsupported" : undefined} hint={hint} />)}</StatGrid>;
}
export function Msg({ error, loading, retry }: { error: string; loading: boolean; retry?: () => void }) {
  if (error) return <ErrorState message={error} onRetry={retry} compact />;
  return loading ? <Loading /> : null;
}
export function Table({ cols, rows, empty = "표시할 항목이 없어요." }: { cols: string[]; rows: ReactNode[][]; empty?: string }) {
  return <DataTable columns={cols.map((c, i) => ({ key: String(i), header: c, render: (r: ReactNode[]) => r[i] }))} rows={rows} rowKey={(_, i) => String(i)} empty={empty} />;
}
export function Pager({ page, total, size, go, hasNext }: { page: number; total?: number; size: number; go: (p: number) => void; hasNext?: boolean }) {
  return <Pagination page={page} pageSize={size} total={total} hasNext={hasNext} onPage={go} />;
}

/* ---- legacy formatting helpers (zone-aware; the shell sets the display zone before rendering screens) ---- */
import { useCallback } from "react";
import { BarList, TimeChart } from "../ui/charts";
import { NotCollected, PeriodFilter } from "../ui/components";
import { dateTime, fromLocalInput, toLocalInput, type Zone } from "../ui/format";
import { useAdminAction, type Ctx } from "../core";
let zone: Zone = "kst";
export const setKitZone = (z: Zone) => void (zone = z);
export const fmt = (n: unknown) => (n === null || n === undefined ? "미집계" : typeof n === "number" ? n.toLocaleString("ko-KR") : String(n));
export const pct = (n: number | null | undefined) => (n === null || n === undefined ? "미집계" : (n * 100).toFixed(1) + "%");
export const when = (t: number | null | undefined) => (t ? dateTime(t, zone) : "—");
/** datetime-local text → epoch ms, read in the operator's display zone (KST by default), not the browser's. */
export const toTime = (local: string) => (local ? fromLocalInput(local, zone) : undefined);
export const toLocal = (t: number | null | undefined) => toLocalInput(t, zone);
export const Period = PeriodFilter;
export const dist = (o: Record<string, number> | null | undefined) => (o ? Object.entries(o).sort(([a], [b]) => a.localeCompare(b, "ko", { numeric: true })).map(([label, value]) => ({ label, value })) : []);
export function Unavailable({ items }: { items?: string[] }) {
  return <NotCollected items={items} />;
}
/** Interim adapter for the old single-series bars: "MM-DD" labels → day bars, anything else → horizontal bars. */
export function Bars({ title, data, unit = "" }: { title: string; data: { label: string; value: number | null }[]; unit?: string }) {
  const days = data.length > 0 && data.every((d) => /^\d{4}-\d\d-\d\d$/.test(d.label));
  if (days) return <TimeChart kind="bar" title={title} unit={unit || undefined} series={[{ id: "v", name: title, points: data.map((d) => ({ key: d.label, value: d.value, state: d.value === null ? "pre" : d.value === 0 ? "none" : "ok" })) }]} />;
  return <BarList title={title} unit={unit || undefined} sort={false} items={data.length ? data : null} />;
}
/**
 * Legacy write helper on top of useAdminAction (so every migrated write gets the automatic passkey step-up).
 * Pass the form state as `watch`: if it changes while a passkey prompt is open, the request is not resent.
 */
export function useAct(_ctx: Ctx, watch?: unknown) {
  const a = useAdminAction(watch);
  const { run: go } = a;
  const run = useCallback(async (path: string, body: unknown, ok: (r: any) => string) => (await go(path, body, { success: ok, toastError: false })).ok, [go]);
  return { msg: a.msg, busy: a.busy || a.step === "passkey", run };
}
export { drafted } from "../core";
