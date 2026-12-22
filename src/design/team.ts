import type { ResultInput, ResultSummary, StandingRow } from "../match-result/model";
import { tr } from "../i18n/tm";

/** Two teams of two (candidates B and C): the seats of a team share a total, a rank and the outcome. */
export type Team = { rows: StandingRow[]; points: number; winner: boolean; you: boolean; name: string | null };

export function teamsOf(rows: readonly StandingRow[]): Team[] | null {
  if (rows.length !== 4 || rows.some((r) => r.seat.teamPoints === undefined)) return null;
  const teams: Team[] = [];
  for (const row of rows) {
    const mate = teams.find((t) => t.rows.length < 2 && t.points === row.seat.teamPoints && t.winner === row.winner && t.name === teamName(row));
    if (mate) { mate.rows.push(row); mate.you ||= row.you; }
    else teams.push({ rows: [row], points: row.seat.teamPoints!, winner: row.winner, you: row.you, name: teamName(row) });
  }
  return teams.length === 2 ? teams : null;
}
/** Local team games put the team in front of the name ("A팀 · 이름"). */
const split = (row: StandingRow) => row.seat.name.split(" · ");
const teamName = (row: StandingRow) => (split(row).length > 1 && [tr("A팀"), tr("B팀")].includes(split(row)[0]) ? split(row)[0] : null);
export const playerName = (row: StandingRow) => (teamName(row) ? split(row).slice(1).join(" · ") : row.seat.name);

/** "공동 1위 · 4명 중" says nothing about a team match: the title is the team's win, loss or draw. */
export function withTeamTitle(input: ResultInput, summary: ResultSummary): ResultSummary {
  const teams = teamsOf(summary.standings);
  if (!teams || input.voided || input.seats.find((s) => s.you)?.forfeited) return summary;
  const won = teams.filter((t) => t.winner), mine = teams.find((t) => t.you);
  const title = won.length !== 1 ? tr("무승부") : mine ? tr(mine.winner ? "승리" : "패배") : tr("{name} 승리", { name: won[0].name ?? won[0].rows.map(playerName).join(" · ") });
  return { ...summary, outcome: { ...summary.outcome, kind: won.length !== 1 ? "draw" : summary.outcome.kind, title, subtitle: undefined, tone: won.length !== 1 ? "neutral" : mine && !mine.winner ? "lose" : summary.outcome.tone } };
}
