import { RULES_ID } from "../identity/records";

/**
 * REC-SYNC (D-263): local multi-player games (several people on one device, "사람 vs 사람"). One record per finished
 * game, kept on this device and — for a signed-in member — copied to the account like the 1인 플레이 records.
 *
 * Trust is explicit: produced by this browser ("client-reported"), personal history only — never a ranking, coins,
 * achievements or an online result. The record id is the game's replay id, so the 기보 is found by the same id.
 */
export type LocalMatchRecord = {
  recordId: string;
  rules: typeof RULES_ID;
  source: "device";
  verification: "client-reported";
  startedAt: number;
  endedAt: number;
  /** Seats in play order: the names typed on this device and their final totals. */
  players: { name: string; score: number }[];
  /** Seat indexes with the best total (several on a tie). */
  winners: number[];
  /** 2:2 team game (4 players: seats 0,2 vs 1,3): `winners` are the seats of the team with the higher team total. */
  team?: true;
  /** This device only: the account signed in when the game was played; absent for guests. */
  owner?: string;
};

export const MAX_LOCAL_MATCH_RECORDS = 1000;
const ID = /^[A-Za-z0-9_-]{4,64}$/;
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Strict shape check (local storage, uploads and downloads). Winners must be the seats with the best total. */
export function sanitizeLocalMatchRecord(raw: unknown, now = Date.now()): LocalMatchRecord | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.recordId !== "string" || !ID.test(r.recordId) || r.rules !== RULES_ID) return null;
  if (!isInt(r.startedAt, 1_600_000_000_000, now + 86_400_000) || !isInt(r.endedAt, r.startedAt as number, now + 86_400_000)) return null;
  if (!Array.isArray(r.players) || r.players.length < 2 || r.players.length > 20) return null;
  const players: LocalMatchRecord["players"] = [];
  for (const p of r.players as unknown[]) {
    if (typeof p !== "object" || p === null) return null;
    const q = p as Record<string, unknown>;
    if (typeof q.name !== "string" || !q.name || q.name.length > 80 || !isInt(q.score, 0, 400)) return null;
    players.push({ name: q.name, score: q.score });
  }
  const team = r.team === true;
  if (team && players.length !== 4) return null;
  const teamSum = [0, 1].map((t) => players.reduce((a, p, i) => a + (i % 2 === t ? p.score : 0), 0));
  const best = Math.max(...players.map((p) => p.score));
  const winners = team
    ? players.flatMap((_, i) => (teamSum[0] === teamSum[1] || teamSum[i % 2] === Math.max(...teamSum) ? [i] : []))
    : players.flatMap((p, i) => (p.score === best ? [i] : []));
  if (!Array.isArray(r.winners) || r.winners.length !== winners.length || winners.some((w, i) => r.winners && (r.winners as unknown[])[i] !== w)) return null;
  const owner = typeof r.owner === "string" && /^u_[A-Za-z0-9_-]{22}$/.test(r.owner) ? r.owner : undefined;
  return { recordId: r.recordId, rules: RULES_ID, source: "device", verification: "client-reported", startedAt: r.startedAt as number, endedAt: r.endedAt as number, players, winners, ...(team ? { team: true as const } : {}), ...(owner ? { owner } : {}) };
}
