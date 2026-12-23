import { useId, useState, type PointerEvent } from "react";
import type { ResultInput, ResultSummary } from "../match-result/model";
import { signed } from "../review/view-model";
import { playerName, teamsOf } from "./team";
import { tr } from "../i18n/tm";
import "./lead-chart.css";

const W = 600, H = 120;
type Round = { round: number; totals: Record<string, number> };
/** The round under the pointer; the start of the match (0) is not one. */
const roundAt = (e: PointerEvent<HTMLElement>, last: number) => {
  const box = e.currentTarget.getBoundingClientRect();
  return Math.min(last, Math.max(1, Math.round(((e.clientX - box.left) / box.width) * last)));
};

/**
 * How far ahead or behind the player was after every round (OWNER 12-22: the lead graph of candidate C, in the tone of B). Two sides, or two
 * teams, face each other across the even line; three players and more get a line each (GapPlot).
 */
export default function LeadChart({ input, summary }: { input: ResultInput; summary: ResultSummary }) {
  const clip = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const { timeline, standings } = summary;
  const points = timeline.status === "ok" ? timeline.points : [];
  if (points.length < 3 || input.seats.length < 2) return null;

  const me = input.seats.find((s) => s.you) ?? input.seats[0];
  const teams = teamsOf(standings);
  const sides = (teams ? teams.map((t) => t.rows) : standings.map((r) => [r])).map((rows) => ({
    ids: rows.map((r) => r.seat.id),
    name: teams?.find((t) => t.rows === rows)?.name ?? rows.map(playerName).join(" · "),
  }));
  if (sides.length > 2) return <GapPlot points={points} order={input.seats.map((s) => s.id)} you={input.seats.find((s) => s.you)?.id} names={Object.fromEntries(sides.map((s) => [s.ids[0], s.name]))} />;
  const mine = sides.find((s) => s.ids.includes(me.id))!, other = sides.find((s) => s !== mine)!;
  const sum = (ids: string[], totals: Record<string, number>) => ids.reduce((n, id) => n + (totals[id] ?? 0), 0);
  // The match starts even.
  const lead = [0, ...points.map((p) => sum(mine.ids, p.totals) - sum(other.ids, p.totals))];
  const span = Math.max(10, ...lead.map(Math.abs));
  const x = (i: number) => (i / (lead.length - 1)) * W;
  const y = (v: number) => H / 2 - (v / span) * (H / 2 - 4);
  const line = lead.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const last = lead.length - 1, at = picked ?? last;
  const round = tr("{p0}라운드", { p0: points[Math.max(1, at) - 1].round });
  const pick = (e: PointerEvent<HTMLElement>) => setPicked(roundAt(e, last));
  return (
    <figure className="lead-chart">
      <figcaption><span>{tr("점수 차이")}</span><output>{round} <b>{signed(lead[at], 0)}</b></output></figcaption>
      <div className="lead-plot" role="img" aria-label={points.map((p, i) => `${tr("{p0}라운드", { p0: p.round })} ${signed(lead[i + 1], 0)}`).join(", ")}
        onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setPicked(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id={clip + "a"}><rect width={W} height={H / 2} /></clipPath>
            <clipPath id={clip + "b"}><rect y={H / 2} width={W} height={H / 2} /></clipPath>
          </defs>
          {["a", "b"].map((side) => (
            <g key={side} className={side === "a" ? "ahead" : "behind"} clipPath={`url(#${clip}${side})`}>
              <polygon points={`0,${H / 2} ${line} ${W},${H / 2}`} /><polyline points={line} />
            </g>
          ))}
          <path className="even" d={`M0 ${H / 2}H${W}`} />
        </svg>
        <i className={lead[at] < 0 ? "behind" : "ahead"} style={{ left: `${(at / last) * 100}%`, top: `${(y(lead[at]) / H) * 100}%` }} />
        <span className="ahead">{mine.name}</span>
        <span className="behind">{other.name}</span>
      </div>
    </figure>
  );
}

/** Label rows of the plot: one line of text needs this share of the height, or the names would print over each other. */
const ROW = 100 / 5.5;

/**
 * Three players and more: everybody's distance to whoever led that round, so the top edge is first place and a crossing is a change of the
 * lead. Each line ends at its own name and gap; colour, dash and label all tell the players apart.
 */
function GapPlot({ points, order, you, names }: { points: readonly Round[]; order: string[]; you?: string; names: Record<string, string> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const last = points.length, at = picked ?? last;
  const best = points.map((p) => Math.max(...order.map((id) => p.totals[id] ?? 0)));
  // Four lines at most: a bigger room shows this player and whoever finished best among the others.
  const end = points[last - 1].totals;
  const others = order.filter((id) => id !== you), kept = [...others].sort((a, b) => (end[b] ?? 0) - (end[a] ?? 0)).slice(0, you ? 3 : 4);
  const ids = [...(you ? [you] : []), ...others.filter((id) => kept.includes(id))];
  const lines = ids.map((id, i) => ({ id, tone: i, gaps: [0, ...points.map((p, r) => (p.totals[id] ?? 0) - best[r])] }));
  const span = Math.max(10, ...lines.flatMap((l) => l.gaps.map(Math.abs)));
  const top = (gap: number) => 5 + (-gap / span) * 90;
  const text = (gap: number) => (gap === 0 ? tr("1위") : signed(gap, 0));
  // Names keep the order of the line ends and are pushed apart, first down, then back up from the bottom edge.
  const rows = [...lines].sort((a, b) => b.gaps[last] - a.gaps[last]).map((line) => ({ line, y: top(line.gaps[last]) }));
  rows.forEach((row, i) => { row.y = Math.max(row.y, i ? rows[i - 1].y + ROW : ROW / 2); });
  for (let i = rows.length - 1; i >= 0; i--) rows[i].y = Math.min(rows[i].y, i === rows.length - 1 ? 100 - ROW / 2 : rows[i + 1].y - ROW);
  return (
    <figure className="lead-chart gaps">
      <figcaption><span>{tr("1위와의 점수 차이")}</span><output>{tr("{p0}라운드", { p0: points[at - 1].round })}</output></figcaption>
      <div className="gap-body" role="img" aria-label={lines.map((l) => `${names[l.id]}: ${points.map((p, i) => `${tr("{p0}라운드", { p0: p.round })} ${text(l.gaps[i + 1])}`).join(", ")}`).join(". ")}>
        <div className="lead-plot" onPointerDown={(e) => setPicked(roundAt(e, last))} onPointerMove={(e) => setPicked(roundAt(e, last))} onPointerLeave={() => setPicked(null)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="even" d={`M0 ${top(0)}H100`} />
            {picked !== null && <path className="even" d={`M${(at / last) * 100} 0V100`} />}
            {[...lines].reverse().map((l) => <polyline key={l.id} data-tone={l.tone} points={l.gaps.map((g, i) => `${(i / last) * 100},${top(g)}`).join(" ")} />)}
          </svg>
          {[...lines].reverse().map((l) => <i key={l.id} data-tone={l.tone} style={{ left: `${(at / last) * 100}%`, top: `${top(l.gaps[at])}%` }} />)}
        </div>
        <div className="gap-names" aria-hidden="true">
          {rows.map(({ line, y }) => <span key={line.id} data-tone={line.tone} style={{ top: `${y}%` }}><em>{names[line.id]}</em><b>{text(line.gaps[at])}</b></span>)}
        </div>
      </div>
    </figure>
  );
}
