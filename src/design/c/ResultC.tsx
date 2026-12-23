import type { CSSProperties, ReactNode } from "react";
import { forfeitLabel, type ResultInput, type ResultSummary, type StandingRow, type Timeline } from "../../match-result/model";
import { unitText, type ReviewStats } from "../../match-result/result-review";
import { signed } from "../../review/view-model";
import { playerName, teamsOf } from "../team";
import { t } from "../../i18n";
import { tr } from "../../i18n/tm";

type Props = { id: string; input: ResultInput; summary: ResultSummary; stats: ReviewStats; animate: boolean; rewards: ReactNode; actions: ReactNode };
type Lane = { key: string; name: string | null; rows: StandingRow[]; points: number; rank: number; you: boolean; winner: boolean };

/**
 * Match result, candidate C: a regatta. One full screen, one flat colour for how it ended, and one lane per player whose length is the
 * score. The same picture works for one, two, three, four and more players, for teams (one lane per team, split by its members), a loss
 * and a draw. Below it the match is drawn round by round. Every number comes from the match record, like in the live popup.
 */
export default function ResultC({ id, input, summary, stats, animate, rewards, actions }: Props) {
  const { outcome, standings, timeline, drama, highlights, duration } = summary;
  const lanes = lanesOf(standings);
  const top = Math.max(1, ...lanes.map((l) => l.points));
  const order = input.seats.map((s) => s.id);
  const ribbon = drama === "grand-comeback" ? tr("대역전승") : drama === "comeback" ? tr("역전승") : drama === "final-turn" ? tr("마지막 차례 역전") : null;
  return (
    <div className="result-c" data-kind={outcome.kind} data-lanes={Math.min(lanes.length, 5)} data-teams={lanes.some((l) => l.rows.length > 1) || undefined} data-long={outcome.title.length > 6 || undefined} data-moving={animate || undefined}>
      <header className="rc-head">
        <h2 id={id}>{outcome.title}</h2>
        <p>{[ribbon, outcome.subtitle, duration].filter(Boolean).join(" · ")}</p>
      </header>
      <ol className="rc-lanes" aria-label={tr("최종 순위")}>
        {lanes.map((lane) => (
          <li key={lane.key} className={(lane.you ? "you " : "") + (lane.winner ? "winner" : "")} style={{ "--len": Math.max(.24, lane.points / top) } as CSSProperties}>
            {lane.name && <p className="rc-who"><b>{lane.name}</b></p>}
            {lane.rows.map((row) => {
              const s = stats.state === "ready" ? stats.seats[order.indexOf(row.seat.id)] : undefined;
              return (
                <p key={row.seat.id} className="rc-who">
                  {lanes.length > 1 && lane.rows.length === 1 && <i>{lane.rank}</i>}
                  <b>{playerName(row)}</b>
                  {lane.rows.length > 1 && <em>{row.total}</em>}
                  {row.seat.forfeited && <em>{forfeitLabel(row.seat.forfeited)}</em>}
                  {s && s.accuracy !== null && <span>{t("review.accuracy")} <b>{s.accuracy.toFixed(1)}</b></span>}
                  {s && s.luck !== null && <span>{t("review.luck")} <b>{signed(s.luck)}{unitText(stats.unit)}</b></span>}
                </p>
              );
            })}
            <div className="rc-lane">
              {lane.rows.length > 1 && lane.rows.map((row) => <i key={row.seat.id} style={{ flexGrow: Math.max(1, row.total) }} />)}
              <strong>{lane.points}</strong>
            </div>
          </li>
        ))}
      </ol>
      <div className="rc-story">
        <Voyage timeline={timeline} input={input} lanes={lanes} />
        {highlights.length > 0 && <ul className="rc-marks">{highlights.map((h) => <li key={h.id}><b>{h.who ? `${h.who} ` : ""}{h.label}</b>{h.detail && <span>{h.detail}</span>}</li>)}</ul>}
        {rewards}
      </div>
      <footer className="rc-actions">{actions}</footer>
    </div>
  );
}

/** Players, or the two teams of a team match. */
function lanesOf(rows: StandingRow[]): Lane[] {
  const teams = teamsOf(rows);
  if (teams) return teams.map((team) => ({ key: team.rows[0].seat.id, name: team.name, rows: team.rows, points: team.points, rank: team.winner ? 1 : 2, you: team.you, winner: team.winner }));
  return rows.map((row) => ({ key: row.seat.id, name: null, rows: [row], points: row.total, rank: row.rank, you: row.you, winner: row.winner }));
}

/** Two players: who was ahead and by how much, round by round. More players: one line each. */
function Voyage({ timeline, input, lanes }: { timeline: Timeline; input: ResultInput; lanes: Lane[] }) {
  const points = "points" in timeline ? timeline.points : [];
  if (points.length < 3 || lanes.length < 2) return null;
  const W = 600, H = 150, x = (i: number) => (i / (points.length - 1)) * W;
  const me = input.seats.find((s) => s.you) ?? input.seats[0];
  if (lanes.length === 2) {
    const mine = lanes.find((l) => l.rows.some((r) => r.seat.id === me.id))!, other = lanes.find((l) => l !== mine)!;
    const sum = (lane: Lane, totals: Record<string, number>) => lane.rows.reduce((n, r) => n + (totals[r.seat.id] ?? 0), 0);
    const lead = points.map((p) => sum(mine, p.totals) - sum(other, p.totals));
    const span = Math.max(10, ...lead.map(Math.abs));
    const y = (v: number) => H / 2 - (v / span) * (H / 2 - 8);
    const line = lead.map((v, i) => `${x(i)},${y(v)}`).join(" ");
    const label = (lane: Lane) => lane.name ?? lane.rows.map(playerName).join(" · ");
    return (
      <figure className="rc-voyage">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id="rc-up"><rect width={W} height={H / 2} /></clipPath><clipPath id="rc-down"><rect y={H / 2} width={W} height={H / 2} /></clipPath></defs>
          <polygon points={`0,${H / 2} ${line} ${W},${H / 2}`} className="ahead" clipPath="url(#rc-up)" />
          <polygon points={`0,${H / 2} ${line} ${W},${H / 2}`} className="behind" clipPath="url(#rc-down)" />
          <path d={`M0 ${H / 2}H${W}`} className="even" />
        </svg>
        <figcaption><span>{label(mine)}</span><span>{label(other)}</span></figcaption>
      </figure>
    );
  }
  const high = Math.max(1, ...points.flatMap((p) => Object.values(p.totals)));
  return (
    <figure className="rc-voyage multi">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {input.seats.map((s) => <polyline key={s.id} className={s === me ? "mine" : undefined} points={points.map((p, i) => `${x(i)},${H - 6 - ((p.totals[s.id] ?? 0) / high) * (H - 12)}`).join(" ")} />)}
      </svg>
    </figure>
  );
}
