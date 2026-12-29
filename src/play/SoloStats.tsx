import { localeTag } from "../i18n/locale";
import type { SoloStats } from "../solo/records";
import { tr } from "../i18n/tm";

const fmt = (v: number | null, digits = 1) => (v === null ? "—" : v.toFixed(digits));

/** Recent scores as a single line (one series, no legend; every point has a hover title). */
export function Trend({ points, best }: { points: SoloStats["recent"]; best: number | null }) {
  if (points.length < 2) return <p className="solo-empty">{tr("두 판 이상 플레이하면 최근 점수 흐름이 보여요.")}</p>;
  const w = 300, h = 96, pad = 8;
  const scores = points.map((p) => p.score);
  const lo = Math.min(...scores) - 10, hi = Math.max(...scores) + 10;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (points.length - 1);
  const y = (v: number) => h - pad - ((v - lo) / (hi - lo || 1)) * (h - pad * 2);
  return (
    <svg className="solo-trend" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={tr("최근 {p0}판 점수 흐름, 마지막 {p1}점", { p0: points.length, p1: scores.at(-1) })}>
      {best !== null && best >= lo && best <= hi && <line className="solo-trend-best" x1={pad} x2={w - pad} y1={y(best)} y2={y(best)} />}
      <polyline points={points.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")} />
      {points.map((p, i) => (
        <g key={i} className="solo-trend-dot">
          <circle cx={x(i)} cy={y(p.score)} r={10} className="hit" />
          <circle cx={x(i)} cy={y(p.score)} r={4} />
          <title>{new Date(p.at).toLocaleDateString(localeTag())} · {p.score}{tr("점")}</title>
        </g>
      ))}
    </svg>
  );
}

export function Distribution({ rows }: { rows: SoloStats["distribution"] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ol className="solo-dist" aria-label={tr("점수 분포")}>
      {rows.map((r) => (
        <li key={r.label} title={tr("{label}점: {count}판", { label: r.label, count: r.count })}>
          <span className="solo-dist-label">{r.label}</span>
          <span className="solo-dist-bar"><i style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="solo-dist-count">{r.count}</span>
        </li>
      ))}
    </ol>
  );
}

/** Personal 1인 플레이 records: real numbers from stored games only (empty states say so). */
export function SoloStatsPanel({ stats, compact = false, folded = false, syncNote }: { stats: SoloStats; compact?: boolean; folded?: boolean; syncNote?: string }) {
  // folded (profile): the three main figures and the line stay open, the rest waits behind 상세 통계.
  const more = <>
    <div><dt>{tr("최근 10판 평균")}</dt><dd>{fmt(stats.recentAverage)}<small>{stats.recentAverage === null ? "" : tr("점")}</small></dd></div>
    <div><dt>{tr("최고 기록 경신")}</dt><dd>{stats.recordBreaks}<small>{tr("회")}</small></dd></div>
    <div><dt>{tr("요트 달성")}</dt><dd>{stats.yachts}<small>{tr("판")}</small></dd></div>
    <div><dt>{tr("상단 보너스")}</dt><dd>{stats.bonusRate === null ? "—" : Math.round(stats.bonusRate * 100)}<small>%</small></dd></div>
  </>;
  return (
    <section className={"panel solo-stats" + (compact ? " compact" : "")} aria-label={tr("1인 플레이 개인 기록")}>
      <h2>{tr("1인 플레이 기록")}</h2>
      {stats.plays === 0 ? (
        <p className="solo-empty">{tr("아직 완료한 1인 플레이가 없어요. 첫 판을 끝내면 최고 점수와 평균이 기록돼요.")}</p>
      ) : (
        <>
          <dl className="solo-kpis">
            <div><dt>{tr("최고")}</dt><dd>{stats.best}<small>{tr("점")}</small></dd></div>
            <div><dt>{tr("평균")}</dt><dd>{fmt(stats.average)}<small>{tr("점")}</small></dd></div>
            <div><dt>{tr("플레이")}</dt><dd>{stats.plays}<small>{tr("판")}</small></dd></div>
            {!compact && !folded && more}
          </dl>
          <h3>{tr("최근 점수")}</h3>
          <Trend points={stats.recent} best={stats.best} />
          {folded && (
            <details className="solo-more">
              <summary>{tr("상세 통계")}</summary>
              <dl className="solo-kpis">{more}</dl>
              <h3>{tr("점수 분포")}</h3>
              <Distribution rows={stats.distribution} />
            </details>
          )}
          {!compact && !folded && <>
            <h3>{tr("점수 분포")}</h3>
            <Distribution rows={stats.distribution} />
          </>}
        </>
      )}
      {syncNote && <p className="solo-sync-note">{syncNote}</p>}
      {/* UI-1: with no games yet the empty line and the storage note already say enough */}
      {stats.plays > 0 && <p className="solo-trust">{tr("이 기기에서 기록한 개인 기록이에요. 공식 랭킹·보상에는 쓰지 않아요.")}</p>}
    </section>
  );
}
