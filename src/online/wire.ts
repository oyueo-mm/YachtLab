import { isRecord, isValidId, DICE_COUNT, type MatchStatus, type OnlineAction, type OnlineError } from "./protocol";
import type { PlayerView } from "./server-engine";
import type { PublicLook } from "../economy/live/catalog";
import type { MatchKind } from "../economy/live/config";

/**
 * Socket messages between the online client and a room (Phase 2). Plain JSON text frames.
 * The command payload (`action`) is validated again by the Phase 1 `parseCommand`.
 */
export const WIRE_VERSION = 1 as const;
/** Players per friend room (host chooses at creation) and the time limits a host may pick (ms; null = none). */
export const MAX_PLAYERS = 20;
export const TURN_LIMITS: readonly (number | null)[] = [null, 30_000, 60_000, 90_000, 120_000, 180_000];
export const ROUND_LIMITS: readonly number[] = [60_000, 90_000, 120_000, 180_000];

export type ClientMessage =
  /** First frame on every socket. The token is sent in the body, never in the URL (keeps it out of logs). */
  | { t: "hello"; token: string; since?: number; rules13?: true }
  | { t: "cmd"; id: string; v?: number; action: OnlineAction }
  /**
   * Hold selection of the player whose turn it is, in selection order (shelf order). `n` counts the
   * sender's own hold messages so its echo can be matched. Presentation state: the dice that are
   * actually kept still travel with the next `roll` command and are validated by the engine.
   */
  | { t: "hold"; keep: number[]; n?: number }
  /** Preset chat line or emote, by catalog id only (src/social/catalog.ts). Never free text. */
  | { t: "say"; id: string }
  /** The player changed what they wear: re-read it from the account (never taken from the client). */
  | { t: "look" }
  /** After a match: ask for / take back / turn down a rematch in the same room. */
  /** `m` (ADDENDUM-3): the finished match the page is answering; a request of an older match is refused. */
  | { t: "rematch"; op: RematchOp; m?: string }
  /** Leave a finished room for good (no rematch with this seat any more). */
  | { t: "bye" }
  /** Player: allow or stop spectators for this room (needs every seated player's consent). */
  | { t: "spectate"; allow: boolean; visibility?: "invite" | "public" | "private" }
  /** Spectator: first frame instead of `hello`. The key comes from a player's watch link. */
  | { t: "watch"; key: string; since?: number; /** This page can draw the 13-category table (also on `hello`). */ rules13?: true }
  /** Lobby: any player marks ready / not ready. */
  | { t: "ready"; ready: boolean }
  /** Lobby, host only: how the match is played (turn-by-turn or simultaneous rounds) and its time limit. */
  | { t: "settings"; mode: "turns" | "simultaneous"; timeoutMs: number | null; /** 2:2 팀전(4인 방·순서대로만, D-1580) */ team?: boolean; /** 13칸 규칙(순서대로·팀전 없이) */ rules?: "yahtzee13" }
  /** Host only: hand the host role to another player in the room. */
  | { t: "host"; to: string }
  /** C3.1, friend rooms, waiting room only: play the next match, watch it, or undecided. */
  | { t: "intent"; value: "ready" | "watch" | "idle" }
  /** FRIEND-ROOM-1: the host changes how many players the waiting room takes (friend rooms, lobby only). */
  | { t: "seats"; n: number }
  /** C3.1, host, after a match: bring every member back to the waiting room (choose play / watch again). */
  | { t: "return" }
  | { t: "ping" };
/** "start": larger rooms — the host starts the next match with everyone who asked. */
export type RematchOp = "request" | "cancel" | "decline" | "start";

export type ServerMessage =
  | { t: "welcome"; code: string; playerId: string; view: PlayerView; online: string[]; hold: HoldState | null; rematch?: RematchState; series?: SeriesSummary; spectate?: SpectateState; members?: Record<string, string>; looks?: Record<string, PublicLook>; kind?: MatchKind; ai?: AiSeat | null; lobby?: LobbyState; role?: "player" | "watcher" }
  /** `hold` is present from servers that keep the shared hold order (older servers omit it). */
  | { t: "view"; view: PlayerView; hold?: HoldState | null }
  | { t: "ack"; id: string; ok: true; duplicate: boolean }
  | { t: "ack"; id: string; ok: false; error: OnlineError | { code: string; message: string } }
  | { t: "hold"; playerId: string; keep: number[]; n?: number }
  /** `away`: players whose socket is gone → ms left before their seat is forfeited / freed (D-046). */
  | { t: "presence"; online: string[]; away?: Record<string, number> }
  /** A preset chat line / emote, relayed live only (never stored, never replayed on reconnect). */
  | { t: "said"; from: string; id: string }
  /** Rematch status and this room's running score (sent when either changes). */
  | { t: "rematch"; rematch: RematchState; series: SeriesSummary }
  /** Signed-in seats: playerId → public account id (for "상대 프로필"). Guests are absent. */
  | { t: "members"; members: Record<string, string> }
  /** What each seat shows (server-validated equipped items). Sent on welcome and when a seat changes. */
  | { t: "looks"; looks: Record<string, PublicLook> }
  /** Host, ready flags and match settings (friend rooms). */
  | { t: "lobby"; lobby: LobbyState }
  /** Players only: spectating consent, the watch key (when active) and how many are watching. */
  | { t: "spectate"; spectate: SpectateState }
  /** Spectator welcome: neutral view (`you` is null, no legal moves, no command ids, no tokens). */
  | { t: "watching"; code: string; view: PlayerView; online: string[]; hold: HoldState | null; series: SeriesSummary; spectators: number; looks?: Record<string, PublicLook>; kind?: MatchKind; ai?: AiSeat | null; lobby?: LobbyState }
  /** SPECTATE-2: spectators only — how many are watching now (sent when that number may have changed). */
  | { t: "watchers"; spectators: number }
  /** Social refusals also carry the item and how long until it could be sent (ms). */
  | { t: "error"; code: string; message: string; id?: string; retryMs?: number }
  | { t: "pong" };

/** Held dice of the current turn, in the order they were selected — identical on every screen. */
export type HoldState = { playerId: string; keep: number[]; n: number };

/**
 * Rematch negotiation for the finished match. `requests` are the players who asked (in order);
 * when every seated player has asked, a new match starts in the same room. `departed` players left
 * the room for good; `declinedBy` turned the last request down; `blocked` says why no rematch is
 * possible (daily limit, room too old, match cap) — null when it is.
 */
export type RematchState = { requests: string[]; declinedBy: string | null; departed: string[]; blocked: string | null };
/**
 * Spectating is off until every seated player turns it on. `key` (players only) is the secret part of
 * the watch link; it is replaced whenever spectating is turned off, so old links stop working.
 */
export type SpectateMode = "private" | "invite" | "public";
/**
 * `visibility` is the range in force. Friend rooms (D-095): `hostControl` is set and only `host` may
 * change it; `sid` is the spectate id used in watch links (never the room code). `allow` mirrors the
 * range per seat for older pages. `preferences` was a C3 draft field (never deployed).
 */
export type SpectateState = { allow: Record<string, boolean>; active: boolean; key: string | null; spectators: number; max: number; public?: boolean; visibility?: SpectateMode; hostControl?: boolean; host?: string | null; sid?: string; preferences?: Record<string, SpectateMode> };
/** The server AI seat of an AI match (shown as AI, never as a person). */
export type AiSeat = { playerId: string; level: string };

/** Results of the matches already finished in this room (the running score between the same players). */
export type SeriesSummary = { matchNo: number; games: number; draws: number; wins: Record<string, number> };

/** Public info for an invite link (no tokens, no player ids). */
export type RoomSummary = { code: string; status: MatchStatus; seats: number; players: string[]; mode?: "turns" | "simultaneous" };
/**
 * BUG-ROOM (D-320): `POST /api/rooms/:code/seat` with `{ token, leave? }` (token in the body only). `seat` "gone" = this
 * browser can no longer go back in (left, freed, forfeited, bad token); `left` = the request gave the seat up.
 * A room that no longer exists answers 404 ROOM_NOT_FOUND.
 */
export type SeatCheck = {
  code: string;
  status: MatchStatus;
  seat: "active" | "gone";
  left: boolean;
  /**
   * ROOM-RECOVERY (ADDENDUM-3): should a page holding this seat go straight back in? True for a waiting room, a match
   * this seat still plays, and a finished match where this seat asked for a rematch. Missing (older server) = no.
   */
  resume?: boolean;
};
export type LobbyState = {
  hostId: string | null;
  ready: Record<string, boolean>;
  settings: { mode: "turns" | "simultaneous"; timeoutMs: number | null; team?: boolean; rules?: "yahtzee13" };
  maxPlayers: number;
  /** C3.1 (friend rooms, Worker with `features.lobbyWatch`): each waiting member's choice. */
  intent?: Record<string, "ready" | "watch" | "idle">;
  /** C3.1: members watching (lobby: the next match; during / after a match: this one), id → name. */
  watchers?: Record<string, string>;
  /** C3.1: players needed to start (watchers excluded). */
  minPlayers?: number;
  /** FRIEND-ROOM-1: the host starts without a ready step (connected participants play). Missing (older server) = ready needed. */
  readyFree?: boolean;
  /** FRIEND-ROOM-1: bounds the host may set the room size to in the waiting room (`seats`). Missing = fixed size. */
  capacity?: { min: number; max: number };
};

/** HTTP responses. */
export type JoinResponse = { code: string; playerId: string; token: string };
export type ApiError = { error: { code: string; message: string } };

export const validKeep = (keep: unknown): keep is number[] =>
  Array.isArray(keep) &&
  keep.length <= DICE_COUNT &&
  keep.every((i) => Number.isInteger(i) && i >= 0 && i < DICE_COUNT) &&
  new Set(keep).size === keep.length;

/** Shape check for untrusted frames. Game rules are checked by the engine, not here. */
export function parseClientMessage(data: string): ClientMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isRecord(raw) || typeof raw.t !== "string") return null;
  switch (raw.t) {
    case "ping":
      return { t: "ping" };
    case "hello":
      if (typeof raw.token !== "string") return null;
      if (raw.since !== undefined && (!Number.isSafeInteger(raw.since) || (raw.since as number) < 0)) return null;
      return { t: "hello", token: raw.token, ...(raw.rules13 === true ? { rules13: true as const } : {}), ...(raw.since !== undefined ? { since: raw.since as number } : {}) };
    case "hold":
      // Selection order is kept (it is the shelf order); only distinct positions 0..4 are accepted.
      if (!validKeep(raw.keep)) return null;
      if (raw.n !== undefined && (!Number.isSafeInteger(raw.n) || (raw.n as number) < 0)) return null;
      return { t: "hold", keep: [...raw.keep], ...(raw.n !== undefined ? { n: raw.n as number } : {}) };
    case "say":
      if (typeof raw.id !== "string" || raw.id.length > 40) return null;
      return { t: "say", id: raw.id };
    case "look":
      return { t: "look" };
    case "rematch":
      if (raw.op !== "request" && raw.op !== "cancel" && raw.op !== "decline" && raw.op !== "start") return null;
      if (raw.m !== undefined && (typeof raw.m !== "string" || raw.m.length > 64)) return null;
      return { t: "rematch", op: raw.op, ...(raw.m !== undefined ? { m: raw.m as string } : {}) };
    case "bye":
      return { t: "bye" };
    case "ready":
      if (typeof raw.ready !== "boolean") return null;
      return { t: "ready", ready: raw.ready };
    case "settings":
      if (raw.mode !== "turns" && raw.mode !== "simultaneous") return null;
      if (raw.timeoutMs !== null && !Number.isSafeInteger(raw.timeoutMs)) return null;
      return { t: "settings", mode: raw.mode, timeoutMs: raw.timeoutMs as number | null, ...(raw.team === true ? { team: true } : {}), ...(raw.rules === "yahtzee13" ? { rules: "yahtzee13" as const } : {}) };
    case "seats":
      if (!Number.isSafeInteger(raw.n)) return null;
      return { t: "seats", n: raw.n as number };
    case "intent":
      if (raw.value !== "ready" && raw.value !== "watch" && raw.value !== "idle") return null;
      return { t: "intent", value: raw.value };
    case "return":
      return { t: "return" };
    case "host":
      if (!isValidId(raw.to)) return null;
      return { t: "host", to: raw.to as string };
    case "spectate":
      if (typeof raw.allow !== "boolean") return null;
      if (raw.visibility !== undefined && raw.visibility !== "private" && raw.visibility !== "invite" && raw.visibility !== "public") return null;
      return { t: "spectate", allow: raw.allow, ...(raw.visibility ? { visibility: raw.visibility } : {}) };
    case "watch":
      if (typeof raw.key !== "string" || raw.key.length < 16 || raw.key.length > 64) return null;
      if (raw.since !== undefined && (!Number.isSafeInteger(raw.since) || (raw.since as number) < 0)) return null;
      return { t: "watch", key: raw.key, ...(raw.rules13 === true ? { rules13: true as const } : {}), ...(raw.since !== undefined ? { since: raw.since as number } : {}) };
    case "cmd":
      if (!isValidId(raw.id) || !isRecord(raw.action)) return null;
      if (raw.v !== undefined && (!Number.isSafeInteger(raw.v) || (raw.v as number) < 0)) return null;
      return { t: "cmd", id: raw.id, ...(raw.v !== undefined ? { v: raw.v as number } : {}), action: raw.action as OnlineAction };
    default:
      return null;
  }
}
