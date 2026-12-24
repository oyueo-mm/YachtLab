import type { ResultSummary } from "../match-result/model";
import { unitText, type ReviewStats } from "../match-result/result-review";
import { signed } from "../review/view-model";
import { t } from "../i18n";
import { tr } from "../i18n/tm";
import { playerName, teamsOf } from "./team";

/** Two against two, candidate B: the team totals face each other on the shared stage, each with its two players below. */
export default function TeamResult({ summary, stats, order }: { summary: ResultSummary; stats: ReviewStats; order: string[] }) {
  return (
    <ol className="a3-standings team" aria-label={tr("최종 순위")}>
      {teamsOf(summary.standings)!.map((team) => (
        <li key={team.rows[0].seat.id} className={(team.you ? "you " : "") + (team.winner ? "winner" : "")}>
          {team.name && <b className="tr-name">{team.name}</b>}
          <span className="a3-score"><span>{team.points}</span><small>{tr("점")}</small></span>
          {team.rows.map((row) => {
            const s = stats.state === "ready" ? stats.seats[order.indexOf(row.seat.id)] : undefined;
            return (
              <div key={row.seat.id} className={"tr-player" + (row.you ? " me" : "")}>
                <b>{playerName(row)}</b><strong>{row.total}</strong>
                {s && <small>{s.accuracy !== null && `${t("review.accuracy")} ${s.accuracy.toFixed(1)}`}{s.luck !== null && <><br />{t("review.luck")} {signed(s.luck)}{unitText(stats.unit)}</>}</small>}
              </div>
            );
          })}
        </li>
      ))}
    </ol>
  );
}
