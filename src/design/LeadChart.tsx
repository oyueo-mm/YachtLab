import { useId, useState, type PointerEvent } from "react";
import type { ResultInput, ResultSummary } from "../match-result/model";
import { signed } from "../review/view-model";
import { playerName, teamsOf } from "./team";
import { tr } from "../i18n/tm";
import "./lead-chart.css";

const W = 600, H = 120;

/**
 * How far ahead or behind the player was after every round (OWNER 12-22: the lead graph of candidate C, in the tone of B). Two sides, or two
 * teams, face each other across the even line; with three players and more the other side is whoever scored most among the others.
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
  const mine = sides.find((s) => s.ids.includes(me.id))!, others = sides.filter((s) => s !== mine);
  const sum = (ids: string[], totals: Record<string, number>) => ids.reduce((n, id) => n + (totals[id] ?? 0), 0);
  // The match starts even.
  const lead = [0, ...points.map((p) => sum(mine.ids, p.totals) - Math.max(...others.map((s) => sum(s.ids, p.totals))))];
  const span = Math.max(10, ...lead.map(Math.abs));
  const x = (i: number) => (i / (lead.length - 1)) * W;
  const y = (v: number) => H / 2 - (v / span) * (H / 2 - 4);
  const line = lead.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const last = lead.length - 1, at = picked ?? last;
  const round = tr("{p0}라운드", { p0: points[Math.max(1, at) - 1].round });
  const pick = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPicked(Math.min(last, Math.max(1, Math.round(((e.clientX - box.left) / box.width) * last))));
  };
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
        <span className="behind">{others.length === 1 ? others[0].name : tr("다른 플레이어")}</span>
      </div>
    </figure>
  );
}
