import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { t } from "../../i18n";
import { useBgmScene } from "../../audio/useBgm";
import { PlayerTag } from "../../play/Looks";
import { ReviewShareButton, shareFactsOf } from "../share/ReviewShare";
import { AccuracyBar, LuckBar } from "../summary/Summary";
import { TermHelp } from "../edu/TermHelp";
import { luckScale } from "../summary/Summary";
import { metricHelp, signed } from "../view-model";
import type { MultiCurvePoint, MultiReport, MultiReviewMatch } from "./model";
import { useMultiReview } from "./useMultiReview";
import "../review.css";
import "../summary/summary.css";
import "./multi-review.css";

/** One colour + one marker per seat: the chart never relies on colour alone (labels sit at the line ends). */
const seatLook = [
  { color: "#c8372d", marker: "circle" }, { color: "#2563b0", marker: "square" },
  { color: "#1d7a46", marker: "diamond" }, { color: "#7a2a8c", marker: "triangle" },
] as const;

export function rankLabel(scores: readonly number[], seat: number) {
  const above = scores.filter((s) => s > scores[seat]).length;
  const tied = scores.filter((s) => s === scores[seat]).length;
  return t("rm.rank", { shared: tied > 1 ? t("rm.rank.shared") : "", n: above + 1 });
}

export default function MultiReviewPage({ source, close }: { source: MultiReviewMatch; close: () => void; position?: { current: number } }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useBgmScene("review", 2);
  useEffect(() => {
    const previous = document.activeElement;
    const surface = dialog.current;
    surface?.showModal();
    const root = document.documentElement;
    root.classList.add("review-open");
    return () => {
      root.classList.remove("review-open");
      surface?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="review-page multi-review" aria-labelledby="review-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      <main className="review-content">
        <header className="review-heading">
          <button type="button" className="secondary" onClick={close}><ArrowLeft size={18} /> {t("rm.back")}</button>
          <h1 id="review-title">{t("rm.title")}</h1>
        </header>
        <Analysis match={source} />
      </main>
    </dialog>
  );
}

function Analysis({ match }: { match: MultiReviewMatch }) {
  const { status, retry } = useMultiReview(match);
  const report = status.state === "complete" ? status.report : undefined;
  const pending = status.state === "preparing" || status.state === "analyzing";
  const top = Math.max(...match.scores);
  const winners = match.winners.length ? match.winners : match.scores.flatMap((s, i) => (s === top ? [i] : []));
  const outcome = winners.length > 1 ? t("rm.outcome.shared", { names: winners.map((i) => match.players[i]).join(", ") }) : t("rm.outcome.sole", { name: match.players[winners[0]] ?? "" });
  const scale = luckScale(report?.seats.map((s) => s.luck) ?? []);
  const mine = match.me !== undefined ? report?.seats[match.me] : undefined;
  const order = [...match.players.keys()].sort((a, b) => Number(b === match.me) - Number(a === match.me) || match.scores[b] - match.scores[a] || a - b);
  return <>
    <div className={"review-status state-" + status.state} aria-label={t("rm.status.label")}>
      {pending && <span role="status">{status.state === "preparing" ? t("rm.status.preparing") : t("rm.status.analyzing")}</span>}
      {status.state === "complete" && <span className="review-chip" role="status">{t("rm.status.done")}</span>}
      {status.state === "failed" && <><p role="alert">{t("rm.status.failed")}</p>
        <button type="button" className="secondary" onClick={retry}>{t("rm.status.retry")}</button></>}
    </div>
    <section className="review-match multi" aria-label={t("rm.result")}>
      <p className="review-outcome">{outcome}</p>
      {order.map((seat) => {
        const r = report?.seats[seat];
        const missing = pending ? t("rm.status.analyzing") : "—";
        const out = match.forfeited.includes(seat);
        return <div key={seat} className="review-player" style={{ "--tone": seatLook[seat % 4].color } as React.CSSProperties}>
          <div className="review-player-head">
            <div className="review-player-id">
              <PlayerTag name={match.players[seat]} look={match.looks?.[seat]} tone="me" me={seat === match.me} compact />
              <span className="review-role">{rankLabel(match.scores, seat)}{seat === match.me ? t("rm.me") : ""}{out ? t("rm.out") : ""}</span>
            </div>
            <strong className="review-final" aria-label={t("rm.score.label", { n: match.scores[seat] })}>{match.scores[seat]}<small>{t("rm.point")}</small></strong>
          </div>
          <dl className="review-metrics">
            <div className="review-metric">
              <dt>{t("review.accuracy")} <TermHelp term="accuracy" solo={false} /></dt>
              <dd>{!r ? missing : r.accuracy === null ? <span className="review-muted">{t("rm.unassessed")}</span> : <>{r.accuracy.toFixed(1)}<small>/100</small></>}</dd>
              {r?.accuracy != null && <AccuracyBar value={r.accuracy} />}
            </div>
            <div className="review-metric">
              <dt>{t("review.luck")} <TermHelp term="luck" solo={false} /></dt>
              <dd className={r?.luck ? r.luck > 0 ? "luck-plus" : "luck-minus" : undefined}>{!r ? missing : signed(r.luck) + "%p"}</dd>
              {r && <LuckBar value={r.luck} scale={scale} unit="%p" />}
            </div>
          </dl>
          {r && <p className="review-counts">
            <span>{t("rm.decisions")}<b>{r.decisions}</b>{t("rm.times")}</span>
            <span>{t("rm.loss")}<b>{r.loss <= 1e-8 ? "0" : "−" + r.loss.toFixed(2)}%p</b></span>
            {r.automatic > 0 && <span>{t("rm.auto")}<b>{r.automatic}</b>{t("rm.autoNote")}</span>}
          </p>}
        </div>;
      })}
      {match.me !== undefined && <div className="review-share-row"><ReviewShareButton facts={shareFactsOf(mine, false)} /></div>}
      <p className="review-help">{t("rm.help.accuracy")}{metricHelp.accuracy}{t("rm.help.luck")}{metricHelp.luck(false)}</p>
    </section>
    {report && <Curve match={match} points={report.curve} />}
    <ul className="review-notes multi-notes">
      <li>{t("rm.note.basis")}</li>
      {match.simultaneous && <li><b className="review-flag estimate">{t("rm.note.estimate")}</b>{t("rm.note.simultaneous")}</li>}
      {match.forfeited.length > 0 && <li>{t("rm.note.forfeit")}</li>}
    </ul>
  </>;
}

/** AI-baseline win credit at the start of every round (the last point is the real result). */
function Curve({ match, points }: { match: MultiReviewMatch; points: MultiReport["curve"] }) {
  const W = 640, H = 220, L = 38, R = 78, T = 12, B = 26;
  const xs = (round: number) => L + ((round - 1) / 12) * (W - L - R);
  const ys = (v: number) => T + (1 - v) * (H - T - B);
  const n = match.players.length;
  const ends = points.at(-1)!;
  // Direct labels at the right end; nudge apart so near-equal ends stay readable.
  const labelY = (() => {
    const order = [...Array(n).keys()].sort((a, b) => ys(ends.share[a]) - ys(ends.share[b]));
    const out = new Array<number>(n);
    let last = -Infinity;
    for (const seat of order) { out[seat] = Math.max(ys(ends.share[seat]), last + 13); last = out[seat]; }
    return out;
  })();
  return <section className="review-distribution multi-curve" aria-label={t("rm.curve.title")}>
    <h2>{t("rm.curve.title")} <small className="review-muted">{t("rm.curve.basis")}</small></h2>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("rm.curve.alt", { list: match.players.map((name, s) => t("rm.curve.end", { name, pct: (ends.share[s] * 100).toFixed(0) })).join(", ") })}>
      {[0, .25, .5, .75, 1].map((v) => <g key={v}><line x1={L} x2={W - R} y1={ys(v)} y2={ys(v)} className="grid" /><text x={L - 6} y={ys(v) + 4} textAnchor="end">{v * 100}%</text></g>)}
      {[1, 4, 7, 10, 13].map((r) => <text key={r} x={xs(r)} y={H - 8} textAnchor="middle">{r === 13 ? t("rm.curve.result") : `${r}R`}</text>)}
      {match.players.map((name, seat) => {
        const look = seatLook[seat % 4];
        const path = points.map((p: MultiCurvePoint) => `${xs(p.round).toFixed(1)},${ys(p.share[seat]).toFixed(1)}`).join(" ");
        return <g key={seat} style={{ color: look.color }}>
          <polyline points={path} fill="none" stroke="currentColor" strokeWidth={seat === match.me ? 3 : 2} strokeLinejoin="round" />
          <Marker kind={look.marker} x={xs(13)} y={ys(ends.share[seat])} />
          <text x={W - R + 12} y={labelY[seat] + 4} fill="currentColor" className="end-label">{[...name].slice(0, 6).join("")}</text>
        </g>;
      })}
    </svg>
  </section>;
}

function Marker({ kind, x, y }: { kind: (typeof seatLook)[number]["marker"]; x: number; y: number }) {
  const s = 5;
  if (kind === "circle") return <circle cx={x} cy={y} r={s} fill="currentColor" />;
  if (kind === "square") return <rect x={x - s} y={y - s} width={2 * s} height={2 * s} fill="currentColor" />;
  if (kind === "diamond") return <polygon points={`${x},${y - s - 1} ${x + s + 1},${y} ${x},${y + s + 1} ${x - s - 1},${y}`} fill="currentColor" />;
  return <polygon points={`${x},${y - s - 1} ${x + s + 1},${y + s} ${x - s - 1},${y + s}`} fill="currentColor" />;
}
