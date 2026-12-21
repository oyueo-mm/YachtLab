/**
 * 2:2 팀전 규칙 계층(플레이테스트 요청). 기존 `multi-engine.ts`의 4인 상태기계를 그대로 쓰고,
 * 좌석→팀 매핑과 팀 합산만 순수 함수로 더한다. 점수 계산·기보·난수는 바꾸지 않는다.
 * 좌석 0,2 = 팀 A, 좌석 1,3 = 팀 B (차례: A1→B1→A2→B2). 아직 UI·온라인에 연결되지 않았다.
 */
import { total } from "../engine";
import type { MultiGame } from "../multi-engine";

export const TEAM_SEATS = 4;
export type TeamId = 0 | 1;
export const teamOf = (seat: number): TeamId => ((seat % 2) as TeamId);
export const teammate = (seat: number) => (seat + 2) % TEAM_SEATS;
export const seatsOf = (team: TeamId): [number, number] => (team === 0 ? [0, 2] : [1, 3]);

export type TeamStanding = { team: TeamId; points: number; members: [number, number]; rank: number };

/** 팀 점수 = 두 팀원 점수 합. 동점은 같은 순위. */
export function teamStandings(state: Pick<MultiGame, "cards">): TeamStanding[] {
  if (state.cards.length !== TEAM_SEATS) throw Error("team mode needs exactly 4 seats");
  const rows = ([0, 1] as TeamId[]).map((team) => {
    const members = seatsOf(team);
    return { team, members, points: members.reduce((s, seat) => s + total(state.cards[seat]), 0), rank: 1 };
  }).sort((a, b) => b.points - a.points || a.team - b.team);
  if (rows[1].points === rows[0].points) rows[1].rank = 1; else rows[1].rank = 2;
  return rows;
}

/** 종료 후 승리 팀 목록(무승부면 두 팀) */
export const winningTeams = (state: MultiGame): TeamId[] =>
  state.done ? teamStandings(state).filter((r) => r.rank === 1).map((r) => r.team) : [];
