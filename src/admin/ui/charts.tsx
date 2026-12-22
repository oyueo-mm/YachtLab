/**
 * ADMIN-4 charts (D-497): hand-written SVG, no chart library (Recharts/ECharts/Chart.js compared in the design doc:
 * +90–1000 KB, inline-style or eval needs vs. the admin CSP, and still custom code for 집계 전/미집계 states).
 *
 * Shared rules: real pixel width (ResizeObserver, no stretched text), labelled axes with units, nice ticks, thinned
 * date labels, hover + touch + keyboard tooltip with the exact value, chart/table toggle and CSV on every chart,
 * one validated categorical order (series never re-colored by rank), legends for ≥ 2 series, a counted 0 drawn as 0
 * (no phantom bar), days before a metric existed drawn as a hatched "집계 전" band (never as 0), and a single point
 * or a tiny sample shown as a value/note rather than a stretched shape.
 */
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { compact, num, pct, shortDay, toCsv, downloadCsv } from "./format";
import { type BlockState, type Point } from "./series";
import { CARD_COLUMNS, DataState, IconButton, Badge } from "./components";

const SERIES = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);
export const seriesColor = (slot: number) => SERIES[slot % SERIES.length];

/**
 * Width of the chart box. Measured in a layout effect so the first paint already uses the real width: with a passive effect
 * the svg drew one frame at the 600 px fallback and pushed a phone page 273 px wider (found by the web-analytics phone test).
 */
function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || fallback);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(160, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w] as const;
}
/** 0-based nice ticks covering max (1-2-5 steps). */
export function niceTicks(max: number, count = 4, integer = true): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = Math.max(integer ? 1 : 0, max / count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = (integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(10));
}

export type TableView = { cols: string[]; rows: (string | number | null)[][] };
/**
 * Frame of every chart: title, unit, legend, notes, state, chart ⇄ table, CSV (aggregates only — never member data).
 */
export function ChartFrame({ title, subtitle, unit, legend, state = "ok", error, onRetry, table, csvName, children, footer, badge }: {
  title: string; subtitle?: ReactNode; unit?: string; legend?: { name: string; slot: number; dashed?: boolean }[]; state?: BlockState; error?: string; onRetry?: () => void;
  table: TableView; csvName?: string; children: ReactNode; footer?: ReactNode; badge?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  const showChart = state === "ok" && !asTable;
  return (
    <figure className="ui-chart" aria-labelledby={id}>
      <figcaption className="ui-chart-head">
        <div>
          <h3 id={id}>{title}{unit && <span className="ui-chart-unit"> · 단위 {unit}</span>} {badge}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="ui-chart-tools">
          {state === "ok" && <IconButton size="sm" icon={asTable ? "chart" : "table"} label={asTable ? "차트로 보기" : "표로 보기"} onClick={() => setAsTable(!asTable)} />}
          {state === "ok" && <IconButton size="sm" icon="download" label="CSV로 내보내기" onClick={() => downloadCsv(`${csvName ?? title}.csv`, toCsv(table.cols, table.rows))} />}
        </div>
      </figcaption>
      {legend && legend.length > 1 && showChart && (
        <ul className="ui-legend">{legend.map((l) => <li key={l.name}><span className={"ui-swatch" + (l.dashed ? " dashed" : "")} style={{ background: seriesColor(l.slot) }} aria-hidden />{l.name}</li>)}</ul>
      )}
      {state !== "ok" ? <DataState state={state} error={error} onRetry={onRetry} compact /> : asTable ? <ChartTable view={table} /> : children}
      {footer && <div className="ui-chart-foot">{footer}</div>}
    </figure>
  );
}
function ChartTable({ view }: { view: TableView }) {
  return (
    <div className="ui-table-wrap" tabIndex={0} role="region" aria-label="차트 데이터 표">
      <table role="table" className={"ui-table ui-table-dense" + (view.cols.length > CARD_COLUMNS ? " ui-table-cards" : "")}>
        <thead role="rowgroup"><tr role="row">{view.cols.map((c, i) => <th key={c} role="columnheader" scope="col" className={i ? "ui-a-right" : undefined}>{c}</th>)}</tr></thead>
        <tbody role="rowgroup">{view.rows.map((r, i) => <tr key={i} role="row">{r.map((c, j) => <td key={j} role="cell" data-label={view.cols[j]} className={j ? "ui-a-right num" : undefined}>{c === null ? "—" : typeof c === "number" ? num(c) : c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

type Tip = { x: number; y: number; title: string; rows: { name: string; slot?: number; value: string }[] } | null;
function TipBox({ tip, width }: { tip: Tip; width: number }) {
  if (!tip) return null;
  const left = Math.min(Math.max(tip.x, 70), width - 70);
  return (
    <div className="ui-chart-tip" role="status" style={{ left, top: tip.y }}>
      <strong>{tip.title}</strong>
      {tip.rows.map((r) => <span key={r.name}>{r.slot !== undefined && <i style={{ background: seriesColor(r.slot) }} aria-hidden />}{r.name} <b className="num">{r.value}</b></span>)}
    </div>
  );
}

export type TimeSeries = { id: string; name: string; slot?: number; points: Point[]; dashed?: boolean };
const PAD = { l: 44, r: 12, t: 10, b: 26 };
/** x-label indexes to print: ~ one per 70px, always first and last. */
function labelIdx(n: number, w: number) {
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 70))));
  const out = new Set<number>();
  for (let i = 0; i < n; i += every) out.add(i);
  out.add(n - 1);
  // The label before the last one goes when the two would touch; the last one itself always stays.
  const before = Math.floor((n - 2) / every) * every;
  if (before > 0 && n - 1 - before < every * 0.75) out.delete(before);
  return out;
}
/** Contiguous "pre" index ranges → hatched bands. */
function preRanges(points: Point[]) {
  const out: [number, number][] = [];
  let s = -1;
  points.forEach((p, i) => {
    if (p.state === "pre" && s < 0) s = i;
    if (p.state !== "pre" && s >= 0) { out.push([s, i - 1]); s = -1; }
  });
  if (s >= 0) out.push([s, points.length - 1]);
  return out;
}
function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="var(--chart-pre)" /><line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-pre-ink)" strokeWidth="2" />
    </pattern>
  );
}
function timeTable(series: TimeSeries[], unit?: string): TableView {
  const keys = series[0]?.points.map((p) => p.key) ?? [];
  return {
    cols: ["날짜", ...series.map((s) => s.name + (unit ? ` (${unit})` : ""))],
    rows: keys.map((k, i) => [k, ...series.map((s) => (s.points[i].state === "pre" ? "집계 전" : s.points[i].value))]),
  };
}

/**
 * Time chart over day points: "line" for levels/trends (DAU·WAU·MAU, holdings), "bar" for counts per day
 * (signups, matches), "stacked" for parts of a whole per day. One y-axis only.
 */
export function TimeChart({ title, subtitle, series, kind = "line", unit, height = 200, state, error, onRetry, csvName, footer, badge }: {
  title: string; subtitle?: ReactNode; series: TimeSeries[]; kind?: "line" | "bar" | "stacked"; unit?: string; height?: number; state?: BlockState; error?: string; onRetry?: () => void; csvName?: string; footer?: ReactNode; badge?: ReactNode;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const hatch = useId().replace(/:/g, "");
  const s = series.map((x, i) => ({ ...x, slot: x.slot ?? i }));
  const n = s[0]?.points.length ?? 0;
  const measured = s.some((x) => x.points.some((p) => p.state !== "pre"));
  const anyValue = s.some((x) => x.points.some((p) => (p.value ?? 0) > 0));
  const computed: BlockState = state ?? (!n || !measured ? "pre" : anyValue ? "ok" : "empty");
  const max = Math.max(0, ...(kind === "stacked" ? Array.from({ length: n }, (_, i) => s.reduce((a, x) => a + (x.points[i].value ?? 0), 0)) : s.flatMap((x) => x.points.map((p) => p.value ?? 0))));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const iw = Math.max(40, width - PAD.l - PAD.r), ih = height - PAD.t - PAD.b;
  const band = iw / Math.max(1, n);
  const xAt = (i: number) => PAD.l + band * i + band / 2;
  const yAt = (v: number) => PAD.t + ih - (v / top) * ih;
  const labels = labelIdx(n, iw);
  const pres = s[0] ? preRanges(s[0].points) : [];
  const measuredN = s[0]?.points.filter((p) => p.state !== "pre").length ?? 0;
  const single = measuredN === 1;
  const tip: Tip = hover === null ? null : {
    x: xAt(hover), y: 4, title: s[0].points[hover].key,
    rows: s.map((x) => ({ name: x.name, slot: s.length > 1 ? x.slot : undefined, value: x.points[hover].state === "pre" ? "집계 전" : num(x.points[hover].value) + (unit ? " " + unit : "") })),
  };
  const move = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect();
    const i = Math.floor((clientX - r.left - PAD.l) / band);
    setHover(i >= 0 && i < n ? i : null);
  };
  return (
    <ChartFrame title={title} subtitle={subtitle} unit={unit} badge={badge} state={computed} error={error} onRetry={onRetry} csvName={csvName} footer={footer}
      legend={s.map((x) => ({ name: x.name, slot: x.slot, dashed: x.dashed }))} table={timeTable(s, unit)}>
      <div className="ui-chart-box" ref={ref}>
        <svg width={width} height={height} role="img" aria-label={`${title}: ${s.map((x) => x.name).join(", ")}, ${n}일`} tabIndex={0}
          onMouseMove={(e) => move(e.clientX, e.currentTarget)} onMouseLeave={() => setHover(null)}
          onTouchStart={(e) => move(e.touches[0].clientX, e.currentTarget)} onTouchMove={(e) => move(e.touches[0].clientX, e.currentTarget)}
          onKeyDown={(e) => { if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1)); else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1)); else if (e.key === "Escape") setHover(null); }}
          onBlur={() => setHover(null)}>
          <defs><Hatch id={hatch} /></defs>
          {pres.map(([a, b]) => (
            <g key={a}>
              <rect x={PAD.l + band * a} y={PAD.t} width={band * (b - a + 1)} height={ih} fill={`url(#${hatch})`} opacity={0.9} />
              {band * (b - a + 1) > 56 && <text x={PAD.l + band * ((a + b + 1) / 2)} y={PAD.t + ih / 2} className="ui-chart-pre" textAnchor="middle">집계 전</text>}
            </g>
          ))}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={PAD.l + iw} y1={yAt(t)} y2={yAt(t)} className={t === 0 ? "ui-axis" : "ui-gridline"} />
              <text x={PAD.l - 6} y={yAt(t) + 4} textAnchor="end" className="ui-tick num">{compact(t)}</text>
            </g>
          ))}
          {[...labels].map((i) => <text key={i} x={xAt(i)} y={height - 8} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} className="ui-tick num">{shortDay(s[0].points[i].key)}</text>)}
          {hover !== null && <line x1={xAt(hover)} x2={xAt(hover)} y1={PAD.t} y2={PAD.t + ih} className="ui-crosshair" />}
          {kind === "line" && s.map((x, xi) => {
            // identical lines (e.g. DAU = WAU = MAU in the first days) would hide each other: draw each group member as
            // interleaved dashes so every colour stays visible (the tooltip and table still list each value)
            const sig = (t: TimeSeries) => t.points.map((p) => (p.state === "pre" ? "p" : String(p.value))).join(",");
            const group = s.map((t, ti) => [t, ti] as const).filter(([t]) => sig(t) === sig(x)).map(([, ti]) => ti);
            const k = group.length, j = group.indexOf(xi);
            const dash = k > 1 ? `6 ${6 * (k - 1)}` : x.dashed ? "5 4" : undefined;
            const offset = k > 1 ? -6 * j : undefined;
            const segs: string[] = [];
            let cur = "";
            x.points.forEach((p, i) => { if (p.state === "pre" || p.value === null) { if (cur) segs.push(cur); cur = ""; } else cur += `${cur ? "L" : "M"}${xAt(i).toFixed(1)},${yAt(p.value).toFixed(1)}`; });
            if (cur) segs.push(cur);
            return (
              <g key={x.id}>
                {segs.map((d) => <path key={d} d={d} fill="none" stroke={seriesColor(x.slot)} strokeWidth={2} strokeDasharray={dash} strokeDashoffset={offset} strokeLinejoin="round" strokeLinecap={k > 1 ? "butt" : "round"} />)}
                {x.points.map((p, i) => (p.state !== "pre" && p.value !== null && (measuredN <= 14 || hover === i) ? <circle key={i} cx={xAt(i)} cy={yAt(p.value)} r={hover === i ? 4.5 : 3} fill={seriesColor(x.slot)} stroke="var(--chart-surface)" strokeWidth={2} /> : null))}
              </g>
            );
          })}
          {kind !== "line" && Array.from({ length: n }, (_, i) => {
            const groups = kind === "stacked" ? 1 : s.length;
            const bw = Math.max(2, Math.min(40, (band - 4) / groups - (groups > 1 ? 2 : 0)));
            let acc = 0;
            return (
              <g key={i} opacity={hover === null || hover === i ? 1 : 0.55}>
                {s.map((x, j) => {
                  const v = x.points[i].value ?? 0;
                  if (x.points[i].state === "pre" || v <= 0) return null; // a counted 0 is no bar (the axis shows 0)
                  const h = Math.max(1.5, (v / top) * ih);
                  const left = kind === "stacked" ? xAt(i) - bw / 2 : xAt(i) - (groups * (bw + 2)) / 2 + j * (bw + 2) + 1;
                  const y = kind === "stacked" ? yAt(acc + v) : yAt(v);
                  acc += v;
                  const r = Math.min(3, bw / 2, h);
                  return <path key={x.id} d={roundTop(left, y, bw, kind === "stacked" ? Math.max(0, h - (j < s.length - 1 && acc > v ? 2 : 0)) : h, kind === "stacked" && j < s.length - 1 ? 0 : r)} fill={seriesColor(x.slot)} />;
                })}
              </g>
            );
          })}
        </svg>
        <TipBox tip={tip} width={width} />
      </div>
      {single && <p className="ui-chart-note">집계된 날이 하루뿐이라 추세는 아직 볼 수 없어요.</p>}
    </ChartFrame>
  );
}
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  r = Math.min(r, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export type Cat = { label: string; value: number | null; hint?: string };
/**
 * Horizontal bars for categories (ranking, distribution, completion): label · bar · exact value. Sorted by value
 * when `sort`. Zeros keep their row with an empty track. `total` prints shares.
 */
export function BarList({ title, subtitle, items, unit, sort = true, limit = 12, state, error, onRetry, total, slot = 0, csvName, labelHeader = "항목", footer, badge }: {
  title: string; subtitle?: ReactNode; items: Cat[] | null | undefined; unit?: string; sort?: boolean; limit?: number; state?: BlockState; error?: string; onRetry?: () => void; total?: number | null; slot?: number; csvName?: string; labelHeader?: string; footer?: ReactNode; badge?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => (items ? (sort ? [...items].sort((a, b) => (b.value ?? -1) - (a.value ?? -1)) : items) : []), [items, sort]);
  const computed: BlockState = state ?? (!items ? "unsupported" : list.length === 0 || list.every((x) => !x.value) ? "empty" : "ok");
  const max = Math.max(1, ...list.map((x) => x.value ?? 0));
  const shown = all ? list : list.slice(0, limit);
  return (
    <ChartFrame title={title} subtitle={subtitle} unit={unit} badge={badge} state={computed} error={error} onRetry={onRetry} csvName={csvName} footer={footer}
      table={{ cols: [labelHeader, "값", ...(total ? ["비율"] : [])], rows: list.map((x) => [x.label, x.value, ...(total ? [pct(x.value === null ? null : x.value / total)] : [])]) }}>
      <ul className="ui-barlist">
        {shown.map((x) => (
          <li key={x.label}>
            <span className="ui-barlist-label" title={x.label}>{x.label}{x.hint && <small>{x.hint}</small>}</span>
            <span className="ui-barlist-track" aria-hidden>{(x.value ?? 0) > 0 && <span style={{ width: `${Math.max(1, ((x.value ?? 0) / max) * 100)}%`, background: seriesColor(slot) }} />}</span>
            <span className="ui-barlist-value num">{x.value === null ? "—" : num(x.value)}{total && x.value !== null ? <small> {pct(x.value / total)}</small> : null}</span>
          </li>
        ))}
      </ul>
      {list.length > limit && <button type="button" className="ui-linkbtn" onClick={() => setAll(!all)}>{all ? "접기" : `전체 ${list.length}개 보기`}</button>}
    </ChartFrame>
  );
}

/**
 * Donut for a part-of-whole with ≤ 6 parts (match kinds, completed vs forfeit, rarity). More parts fold into "기타".
 * Center shows the total; the legend lists every part with its value and share (identity never by color alone).
 */
export function Donut({ title, subtitle, items, unit, state, error, onRetry, csvName, centerLabel = "합계", footer, badge }: {
  title: string; subtitle?: ReactNode; items: Cat[] | null | undefined; unit?: string; state?: BlockState; error?: string; onRetry?: () => void; csvName?: string; centerLabel?: string; footer?: ReactNode; badge?: ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const parts = useMemo(() => {
    const list = (items ?? []).filter((x) => (x.value ?? 0) >= 0);
    if (list.length <= 6) return list;
    const sorted = [...list].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return [...sorted.slice(0, 5), { label: "기타", value: sorted.slice(5).reduce((a, x) => a + (x.value ?? 0), 0) }];
  }, [items]);
  const total = parts.reduce((a, x) => a + (x.value ?? 0), 0);
  const computed: BlockState = state ?? (!items ? "unsupported" : total <= 0 ? "empty" : "ok");
  const R = 64, r = 42, C = 80;
  let a0 = -Math.PI / 2;
  const arcs = parts.map((p, i) => {
    const frac = (p.value ?? 0) / (total || 1);
    const a1 = a0 + frac * Math.PI * 2;
    const d = frac >= 0.9999 ? ring(C, R, r) : frac <= 0 ? "" : arc(C, R, r, a0, a1);
    a0 = a1;
    return { d, i, frac };
  });
  return (
    <ChartFrame title={title} subtitle={subtitle} unit={unit} badge={badge} state={computed} error={error} onRetry={onRetry} csvName={csvName} footer={footer}
      table={{ cols: ["항목", "값", "비율"], rows: parts.map((p) => [p.label, p.value, pct(total ? (p.value ?? 0) / total : null)]) }}>
      <div className="ui-donut">
        <svg width={160} height={160} viewBox="0 0 160 160" role="img" aria-label={`${title}: ${parts.map((p) => `${p.label} ${num(p.value)}`).join(", ")}`}>
          {arcs.map((x) => x.d && <path key={x.i} d={x.d} fill={seriesColor(x.i)} stroke="var(--chart-surface)" strokeWidth={2} opacity={hover === null || hover === x.i ? 1 : 0.45} onMouseEnter={() => setHover(x.i)} onMouseLeave={() => setHover(null)} />)}
          <text x={C} y={C - 2} textAnchor="middle" className="ui-donut-total num">{compact(hover === null ? total : parts[hover].value)}</text>
          <text x={C} y={C + 16} textAnchor="middle" className="ui-tick">{hover === null ? centerLabel : parts[hover].label}</text>
        </svg>
        <ul className="ui-donut-legend">
          {parts.map((p, i) => (
            <li key={p.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className={hover === i ? "is-on" : undefined}>
              <span className="ui-swatch" style={{ background: seriesColor(i) }} aria-hidden />
              <span>{p.label}</span>
              <b className="num">{num(p.value)}</b>
              <small className="num">{pct(total ? (p.value ?? 0) / total : null)}</small>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}
function arc(c: number, R: number, r: number, a0: number, a1: number) {
  const g = Math.min(0.02, (a1 - a0) / 4);
  a0 += g; a1 -= g;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (rad: number, a: number) => `${(c + rad * Math.cos(a)).toFixed(2)},${(c + rad * Math.sin(a)).toFixed(2)}`;
  return `M${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}L${p(r, a1)}A${r},${r} 0 ${large} 0 ${p(r, a0)}Z`;
}
const ring = (c: number, R: number, r: number) => `M${c - R},${c}a${R},${R} 0 1 0 ${2 * R},0a${R},${R} 0 1 0 ${-2 * R},0ZM${c - r},${c}a${r},${r} 0 1 1 ${2 * r},0a${r},${r} 0 1 1 ${-2 * r},0Z`;

/**
 * Heatmap (hour × day demand, cohorts). Sequential single hue; null cells are hatched ("집계 전/미집계"),
 * zero cells are the lightest step with a visible 0 on hover. Legend shows the scale.
 */
export function Heatmap({ title, subtitle, rows, cols, values, unit, state, error, onRetry, csvName, footer, badge }: {
  title: string; subtitle?: ReactNode; rows: string[]; cols: string[]; values: (number | null)[][]; unit?: string; state?: BlockState; error?: string; onRetry?: () => void; csvName?: string; footer?: ReactNode; badge?: ReactNode;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<[number, number] | null>(null);
  const hatch = useId().replace(/:/g, "");
  const flat = values.flat();
  const max = Math.max(0, ...flat.map((v) => v ?? 0));
  const computed: BlockState = state ?? (flat.every((v) => v === null) ? "pre" : max <= 0 ? "empty" : "ok");
  const left = 56, topPad = 18;
  const cw = Math.max(8, (width - left - 4) / Math.max(1, cols.length)), ch = Math.min(28, Math.max(18, cw));
  const h = topPad + ch * rows.length + 4;
  const step = (v: number) => (v <= 0 ? 1 : 2 + Math.min(6, Math.floor((v / (max || 1)) * 6.999)));
  const every = Math.max(1, Math.ceil(cols.length / Math.floor(width / 36)));
  return (
    <ChartFrame title={title} subtitle={subtitle} unit={unit} badge={badge} state={computed} error={error} onRetry={onRetry} csvName={csvName} footer={footer}
      table={{ cols: ["", ...cols], rows: rows.map((r, i) => [r, ...values[i].map((v) => v)]) }}>
      <div className="ui-chart-box" ref={ref}>
        <svg width={width} height={h} role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
          <defs><Hatch id={hatch} /></defs>
          {cols.map((c, j) => (j % every === 0 ? <text key={c} x={left + cw * j + cw / 2} y={12} textAnchor="middle" className="ui-tick num">{c}</text> : null))}
          {rows.map((r, i) => (
            <g key={r}>
              <text x={left - 6} y={topPad + ch * i + ch / 2 + 4} textAnchor="end" className="ui-tick">{r}</text>
              {cols.map((c, j) => {
                const v = values[i][j];
                return <rect key={c} x={left + cw * j + 1} y={topPad + ch * i + 1} width={cw - 2} height={ch - 2} rx={3} fill={v === null ? `url(#${hatch})` : `var(--seq-${step(v)})`}
                  stroke={hover && hover[0] === i && hover[1] === j ? "var(--text)" : "none"} onMouseEnter={() => setHover([i, j])} onTouchStart={() => setHover([i, j])} />;
              })}
            </g>
          ))}
        </svg>
        {hover && <TipBox width={width} tip={{ x: left + cw * hover[1] + cw / 2, y: topPad + ch * hover[0] + ch + 4, title: `${rows[hover[0]]} · ${cols[hover[1]]}`, rows: [{ name: "값", value: values[hover[0]][hover[1]] === null ? "집계 전" : num(values[hover[0]][hover[1]]) + (unit ? " " + unit : "") }] }} />}
      </div>
      <div className="ui-heat-legend" aria-hidden><span>0</span>{[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <i key={s} style={{ background: `var(--seq-${s})` }} />)}<span className="num">{compact(max)}</span><i className="pre" />집계 전</div>
    </ChartFrame>
  );
}

/**
 * Usage against a limit (rooms today, AI rooms, live rooms). ≥ 80 % warn, ≥ 95 % danger, each with a label.
 * Unknown usage or limit → "미집계" (no bar).
 */
export function Meter({ label, used, limit, unit, hint }: { label: string; used: number | null | undefined; limit: number | null | undefined; unit?: string; hint?: ReactNode }) {
  const known = typeof used === "number" && typeof limit === "number" && limit > 0;
  const r = known ? used / limit : null;
  const tone = r === null ? "neutral" : r >= 0.95 ? "danger" : r >= 0.8 ? "warn" : "ok";
  return (
    <div className="ui-meter">
      <div className="ui-meter-head">
        <span>{label}</span>
        {known ? <span className="num"><b>{num(used)}</b> / {num(limit)}{unit ? ` ${unit}` : ""} <span className={`ui-meter-pct ui-text-${tone}`}>{pct(r, 0)}</span></span> : <span className="ui-muted">미집계</span>}
      </div>
      <div className="ui-meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={known ? limit : undefined} aria-valuenow={known ? used : undefined} aria-valuetext={known ? `${num(used)} / ${num(limit)} (${pct(r)})` : "미집계"}>
        {known && <span className={`ui-meter-fill ui-fill-${tone}`} style={{ width: `${Math.min(100, (r ?? 0) * 100)}%` }} />}
      </div>
      {/* ADMIN-5: the usage share sits in the head; the badge line only appears when it says something (주의·한도 임박) or there is a hint */}
      {((known && tone !== "ok") || hint) && (
        <div className="ui-meter-foot">
          {known && tone !== "ok" ? <Badge tone={tone} icon>{tone === "danger" ? "한도 임박" : "주의"} · 사용 {pct(r, 0)}</Badge> : null}
          {hint && <span className="ui-muted">{hint}</span>}
        </div>
      )}
    </div>
  );
}

/** A two-or-three-part ratio bar (성사/취소/이탈, 완료/기권) with labels and shares. `color` is for outcomes: a status token, so a failure is never the calmer color. */
export function RatioBar({ title, parts, unit, state, csvName }: { title: string; parts: (Cat & { color?: string })[]; unit?: string; state?: BlockState; csvName?: string }) {
  const total = parts.reduce((a, p) => a + (p.value ?? 0), 0);
  const computed: BlockState = state ?? (total <= 0 ? "empty" : "ok");
  return (
    <ChartFrame title={title} unit={unit} state={computed} csvName={csvName} table={{ cols: ["항목", "값", "비율"], rows: parts.map((p) => [p.label, p.value, pct(total ? (p.value ?? 0) / total : null)]) }}>
      <div className="ui-ratio" role="img" aria-label={`${title}: ${parts.map((p) => `${p.label} ${pct(total ? (p.value ?? 0) / total : null)}`).join(", ")}`}>
        {parts.map((p, i) => ((p.value ?? 0) > 0 ? <span key={p.label} style={{ flexGrow: p.value ?? 0, background: p.color ?? seriesColor(i) }} /> : null))}
      </div>
      <ul className="ui-legend">{parts.map((p, i) => <li key={p.label}><span className="ui-swatch" style={{ background: p.color ?? seriesColor(i) }} aria-hidden />{p.label} <b className="num">{num(p.value)}</b> <small className="num">{pct(total ? (p.value ?? 0) / total : null)}</small></li>)}</ul>
    </ChartFrame>
  );
}
