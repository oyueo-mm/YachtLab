import { categories, total, type Action, type Category } from "../../src/engine";
import { createGameFor, transitionMulti } from "../../src/multi-engine";
import { OFFLINE, type OfflineDifficulty, type OfflineMode } from "../../src/economy/live/offline";
import { economyDay } from "../../src/economy/live/config";
import type { EconSql, EconomyStore, Wallet } from "./economy";
import type { Grant } from "../../src/economy/live/rewards";

/**
 * OFFLINE-I (NEXT-1 owner item 5): "hybrid" verified offline play. The AI keeps running in the browser;
 * the server only (1) issues match tickets — a random 32-bit dice seed per ticket, stored in the wallet's
 * own SQLite object — while the device is online, and (2) later replays the submitted action list with
 * the same rules engine (`src/multi-engine.ts`, the one the local games use) to a finished game.
 *
 * What it proves: the move list is a complete legal game under the ticket's dice, and each ticket pays once.
 * What it does NOT prove: that a person played. A script can always produce such a list instantly (for
 * example "roll, then score the first open box" is legal for every seed — PR #165 re-verification L-A),
 * so the seed only fixes the server-computed score. The real bounds are the ticket budget and the daily
 * cap — the reward is completion-based, the win bonus is 1 coin, and score / dice / win progress is not credited.
 * Budget: at most `OFFLINE.maxOutstanding` unused tickets and `OFFLINE.ticketsPerDay` issued a day, so a
 * script can never earn more than the daily cap. Fully offline play is covered by fetching tickets ahead
 * (valid `OFFLINE.ticketTtlDays`) and submitting when back online; games without a ticket earn nothing.
 */
export type Ticket = { id: string; seed: number; issuedAt: number; expiresAt: number };
/** `seat`: the wallet owner's seat in an AI game (0 or 1; the device picks who starts). Other modes: seat 0. */
/** `difficulty` (OFF-O3): the device's AI difficulty 0–4 of an AI game — a claim, priced as forged (D-331); missing = 0. */
export type OfflineSubmission = { ticketId: unknown; mode: unknown; players: unknown; actions: unknown; seat?: unknown; difficulty?: unknown };
export type VerifiedOffline = { ok: true; ticketId: string; mode: OfflineMode; won: boolean; score: number; endedAt: number; difficulty: OfflineDifficulty } | { ok: false; code: string; message: string };

const TICKET_ID = /^t_[A-Za-z0-9_-]{16,32}$/;
/** Ids one release request may carry (the client batches 20; a wallet holds at most `maxOutstanding` open tickets). */
export const OFFLINE_RELEASE_MAX = 20;
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export class OfflineTickets {
  constructor(private readonly sql: EconSql) {}
  init() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS offline_tickets (id TEXT PRIMARY KEY, seed INTEGER NOT NULL, issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS offline_tickets_open ON offline_tickets (used_at, expires_at)");
  }
  /** Unused, unexpired tickets (the client keeps them for offline play). Expired rows older than a day after expiry are removed. */
  open(now: number): Ticket[] {
    this.sql.exec("DELETE FROM offline_tickets WHERE expires_at < ?", now - 86_400_000);
    return this.sql.exec<{ id: string; seed: number; issued_at: number; expires_at: number }>("SELECT id, seed, issued_at, expires_at FROM offline_tickets WHERE used_at IS NULL AND expires_at > ? ORDER BY issued_at", now).toArray().map((r) => ({ id: r.id, seed: r.seed, issuedAt: r.issued_at, expiresAt: r.expires_at }));
  }
  /** Top up to `maxOutstanding` unused tickets, at most `ticketsPerDay` issued per economy day. */
  issue(now: number, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)), outstanding: number = OFFLINE.maxOutstanding): Ticket[] {
    return this.sql.transaction(() => {
      const have = this.open(now);
      const dayStart = economyDay(now) * 86_400_000 - 9 * 3600_000;
      const today = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM offline_tickets WHERE issued_at >= ?", dayStart).toArray()[0]?.n ?? 0;
      const add = Math.max(0, Math.min(Math.min(outstanding, OFFLINE.maxOutstanding) - have.length, OFFLINE.ticketsPerDay - today));
      for (let i = 0; i < add; i++) {
        const bytes = random(20);
        const seed = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
        const id = "t_" + b64url(bytes.slice(4, 20));
        this.sql.exec("INSERT INTO offline_tickets (id, seed, issued_at, expires_at, used_at) VALUES (?, ?, ?, ?, NULL)", id, seed, now, now + OFFLINE.ticketTtlDays * 86_400_000);
      }
      return this.open(now);
    });
  }
  /** Check and replay without consuming (the caller marks the ticket with `use` after the reward is stored). */
  check(sub: OfflineSubmission, now: number): VerifiedOffline {
    if (typeof sub.ticketId !== "string" || !TICKET_ID.test(sub.ticketId)) return { ok: false, code: "INVALID", message: "경기 정보가 올바르지 않아요." };
    const row = this.sql.exec<{ seed: number; expires_at: number; used_at: number | null }>("SELECT seed, expires_at, used_at FROM offline_tickets WHERE id = ?", sub.ticketId).toArray()[0];
    if (!row) return { ok: false, code: "TICKET", message: "이 기기에서 받은 경기 기록이 아니에요." };
    if (row.used_at !== null) return { ok: false, code: "DUPLICATE", message: "이미 반영한 경기예요." };
    if (row.expires_at <= now) return { ok: false, code: "EXPIRED", message: "보상 기간이 지난 경기예요." };
    const replay = replayOffline(row.seed, sub);
    if (!replay.ok) return replay;
    return { ...replay, ticketId: sub.ticketId, endedAt: now };
  }
  use(ticketId: string, now: number) {
    this.sql.exec("UPDATE offline_tickets SET used_at = ? WHERE id = ? AND used_at IS NULL", now, ticketId);
  }
  /**
   * BUG-SEED (D-310): the device gave these tickets up — their game was left after the first roll, so the
   * seed must never start another game. Each open one is voided (marked used, never paid) and stops counting
   * as outstanding; refills stay inside the daily issuance budget. Unknown, used or malformed ids are ignored.
   */
  release(ids: unknown, now: number): number {
    if (!Array.isArray(ids)) return 0;
    const valid = [...new Set(ids.filter((id): id is string => typeof id === "string" && TICKET_ID.test(id)))].slice(0, OFFLINE_RELEASE_MAX);
    return this.sql.transaction(() => {
      let n = 0;
      for (const id of valid) {
        const open = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM offline_tickets WHERE id = ? AND used_at IS NULL", id).toArray()[0]?.n ?? 0;
        if (!open) continue;
        this.use(id, now);
        n++;
      }
      return n;
    });
  }
  /** Replay and consume (inside the caller's transaction, together with the reward). */
  verifyAndUse(sub: OfflineSubmission, now: number): VerifiedOffline {
    const v = this.check(sub, now);
    if (v.ok) this.use(v.ticketId, now);
    return v;
  }

}

/** Pure replay with the local games' engine. The wallet's player is `seat` in AI mode (the other seat is the AI), seat 0 otherwise. */
export function replayOffline(seed: number, sub: OfflineSubmission): { ok: true; mode: OfflineMode; won: boolean; score: number; difficulty: OfflineDifficulty } | { ok: false; code: string; message: string } {
  const bad = (message = "경기 기록을 확인하지 못했어요.") => ({ ok: false as const, code: "REPLAY", message });
  const mode = sub.mode;
  if (mode !== "ai" && mode !== "solo" && mode !== "local") return bad("경기 종류를 확인해 주세요.");
  const players = mode === "solo" ? 1 : mode === "ai" ? 2 : sub.players;
  if (!Number.isInteger(players) || (players as number) < (mode === "solo" ? 1 : 2) || (players as number) > OFFLINE.maxPlayers) return bad("참가 인원을 확인해 주세요.");
  if (!Array.isArray(sub.actions) || sub.actions.length === 0 || sub.actions.length > OFFLINE.maxActions) return bad();
  const seat = mode === "ai" && sub.seat !== undefined ? sub.seat : 0;
  if (seat !== 0 && seat !== 1) return bad("참가 자리를 확인해 주세요.");
  const difficulty = mode === "ai" && sub.difficulty !== undefined ? sub.difficulty : 0;
  if (!Number.isInteger(difficulty) || (difficulty as number) < 0 || (difficulty as number) > 4) return bad("난이도를 확인해 주세요.");
  let state;
  try {
    state = createGameFor(players as number, seed);
    for (const raw of sub.actions) {
      const a = parseAction(raw);
      if (!a) return bad();
      state = transitionMulti(state, a);
    }
  } catch {
    return bad();
  }
  if (!state.done) return bad("끝나지 않은 경기예요.");
  const won = mode === "ai" && state.winners.length === 1 && state.winners[0] === seat;
  return { ok: true, mode, won, score: total(state.cards[seat]), difficulty: difficulty as OfflineDifficulty };
}

function parseAction(raw: unknown): Action | null {
  if (typeof raw !== "object" || raw === null) return null;
  const a = raw as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) && v.length <= 5 && v.every((x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 4) ? (v as number[]) : null);
  if (a.type === "roll") return { type: "roll" };
  if (a.type === "hold") { const i = ids(a.ids); return i ? { type: "hold", ids: i } : null; }
  if (a.type === "order") { const i = ids(a.ids); return i && i.length === 5 ? { type: "order", ids: i } : null; }
  if (a.type === "score" && typeof a.category === "string" && (categories as readonly string[]).includes(a.category)) return { type: "score", category: a.category as Category };
  return null;
}

export type OfflineResult = { ok: true; ticketId: string; reason: string; grants: Grant[]; wallet: Wallet } | { ok: false; code: string; message: string };
/** Ticket check + replay + reward in ONE transaction of the wallet's object (member account or guest wallet). */
export function submitOffline(sql: EconSql, tickets: OfflineTickets, econ: EconomyStore, ownerId: string, sub: OfflineSubmission, now: number, member = true): OfflineResult {
  return sql.transaction((): OfflineResult => {
    const v = tickets.verifyAndUse(sub, now);
    if (!v.ok) return v;
    const r = econ.applyOffline(ownerId, { matchId: v.ticketId, mode: v.mode, won: v.won, endedAt: v.endedAt, difficulty: v.difficulty }, now, member);
    return { ok: true, ticketId: v.ticketId, reason: r.reason, grants: r.grants, wallet: r.wallet };
  });
}
