import { OnlineRoom, ROOM_LIMITS, type JoinResult, type RoomConnection, type RoomRecord, type RoomSettings, type SeatSpec } from "../../src/online/room";
import type { PublicLook } from "../../src/economy/live/catalog";
import type { MatchKind } from "../../src/economy/live/config";
import type { DiceSource } from "../../src/online/dice-source";
import type { HoldState, RoomSummary, ServerMessage } from "../../src/online/wire";
import type { SocialBucket } from "../../src/social/catalog";
import type { OnlineMatchState } from "../../src/online/protocol";
import type { MatchRecord } from "../../src/identity/records";
import type { OnlineConfig } from "./config";

/**
 * The Durable Object's game logic, without any Cloudflare import, so it runs in workerd and in
 * Node tests alike. `YachtRoom` (room-object.ts) is a thin shell that hands it the SQLite storage,
 * the hibernatable sockets and the alarm.
 *
 * Hibernation: the object can be evicted from memory while sockets stay open. Everything needed to
 * continue lives in storage (the room record) or on each socket (its attachment: player id, last
 * delivered seq, rate bucket). On wake, `init()` rebuilds the room from storage — the Phase 1 audit
 * re-executes the log — and re-adopts every open socket.
 */

/** What a hibernatable WebSocket offers (a subset of the Workers `WebSocket`). */
export interface HostSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

/** Storage operations used by the host. In the Durable Object these are SQLite + the alarm API. */
export interface HostStorage {
  /** The room record, or null if this object was never initialised (or was cleaned up). */
  load(): RoomRecord | null;
  /** Replace the record (one SQLite row; atomic). */
  save(record: RoomRecord): void;
  getAlarm(): number | null;
  setAlarm(at: number): void;
  deleteAlarm(): void;
  /** Remove everything this object stores. */
  clear(): void | Promise<void>;
}

/**
 * Per-socket state that survives hibernation. `hold` is a copy of the room's shared hold order
 * (selection order of held dice) with the match version it belongs to: the room saves it to SQLite
 * only together with the next command, so without this copy an eviction between a hold toggle and
 * the next command would forget it. Attachments cost no storage writes.
 */
type Attachment = { playerId: string | null; seenSeq: number; bucket: { tokens: number; at: number }; openedAt: number; hold?: { hold: HoldState; v: number } | null; social?: SocialBucket; spectator?: { key: string }; absent?: Record<string, number> };

export const HELLO_TIMEOUT_MS = 10_000;
/** Socket opens per room per minute (counted in memory; a soft guard against reconnect storms). */
export const CONNECTS_PER_MINUTE = 120; // 20-player rooms: everyone may reconnect at once after a network blip

export type HostEvents = {
  /** The room was cleaned up (idle / max age). The shell tells the directory. */
  onDeleted?: (code: string) => void | Promise<void>;
  /** A rematch wants to start: null = allowed (and counted), otherwise the reason it is not. */
  allowMatch?: (code: string, weight: number, matchNo: number, users: string[]) => Promise<string | null> | string | null;
  releaseMatch?: (code: string, matchNo: number) => void | Promise<void>;
  /** Make a spectate id resolve to this room (the directory). Throws when it cannot be stored. */
  registerSpectate?: (code: string, sid: string) => void | Promise<void>;
  /** A seat's current equipped look, read from its account (never from the client). */
  seatLook?: (seat: { userId?: string; guestId?: string }) => Promise<PublicLook | null>;
  /** Deliver a server-verified result to an account; true when stored (or already there). */
  deliverRecord?: (userId: string, record: MatchRecord) => Promise<boolean>;
  /** Public spectating list: the room's entry (or null to remove it). Best effort. */
  publish?: (code: string, entry: ReturnType<OnlineRoom["publicEntry"]>) => Promise<void> | void;
  /** Signed-in members started (room code) or finished (null) a match — for friends' presence. */
  memberStatus?: (userIds: string[], room: string | null) => Promise<void> | void;
  /** A quick match finished (its players may queue again). */
  matchEnded?: (code: string) => Promise<void> | void;
  /** Operations counters for a finished match (mode, completed or not, duration). No player data. */
  finished?: (info: { matchId: string; at: number; kind: MatchKind; completed: boolean; /** ANALYTICS-1: "completed" or the first forfeit reason. */ end?: string; durationMs: number; members: number; players?: number }) => Promise<void> | void;
  yachts?: (matchId: string, events: { seq: number; at: number }[]) => Promise<void> | void;
  activity?: (code: string, info: { kind: MatchKind; status: OnlineMatchState["status"]; spectators: number; public: boolean } | null) => Promise<void> | void;
};
export type PublicEntry = NonNullable<ReturnType<OnlineRoom["publicEntry"]>>;
export const RECORD_RETRY_MS = 60_000;
/**
 * Room lifecycle (D-046). Server time only (alarms); nothing is decided by a client.
 *  - A player whose socket is gone keeps the seat for `reconnectGraceMs` (network blip, app switch,
 *    reload). After that, during a match the seat is forfeited with reason "left" — only while someone
 *    else is still present to continue (a player or the server AI) — and in a waiting room the seat is
 *    freed after `lobbySeatGraceMs` (the host role passes on as usual).
 *  - Nobody present at all: the room is removed after `emptyPlayingMs` (by match kind) or
 *    `emptyFinishedMs` (a finished room: nobody is left to ask for a rematch). An empty waiting room
 *    empties itself through the seat rule above.
 *  - A waiting room that never starts is removed `unusedLobbyMs` after it was created; a finished
 *    room whose players stay on the result screen without doing anything, after the configured idle time.
 * Who is absent since when is kept in memory and in the remaining sockets' attachments (survives
 * hibernation, costs no storage writes); with no socket left, the last saved activity is used, so a
 * room is cleaned up earlier rather than later after an eviction.
 */
export const LIFECYCLE = {
  reconnectGraceMs: 120_000,
  lobbySeatGraceMs: 10 * 60_000,
  emptyPlayingMs: { friend: 15 * 60_000, random: 5 * 60_000, ai: 5 * 60_000 } as Record<string, number>,
  emptyFinishedMs: 3 * 60_000,
  unusedLobbyMs: 2 * 3600_000,
};
/**
 * Server AI pacing: one action every `stepMs` (players see it roll, hold and score), and an alarm
 * `fallbackMs` later in case the object was evicted between steps (the alarm wakes it and resumes).
 */
export const AI_TIMING = { stepMs: 700, fallbackMs: 5_000 };

export class RoomHost {
  room: OnlineRoom | null = null;
  private conns = new Map<HostSocket, RoomConnection>();
  private turnDeadline: number | null = null;
  private alarmAt: number | null = null;
  private connectTimes: number[] = [];
  private deleted = false;
  /** Sockets whose close event was handled (the runtime may still list them during the handler). */
  private gone = new WeakSet<HostSocket>();
  /** Seats whose player has no socket → since when (D-046). */
  private absent = new Map<string, number>();

  constructor(
    private readonly storage: HostStorage,
    private readonly sockets: () => HostSocket[],
    private readonly config: OnlineConfig,
    private readonly now: () => number = Date.now,
    private readonly dice?: DiceSource,
    private readonly events: HostEvents = {},
  ) {}

  private deps(code?: string) {
    return {
      now: this.now,
      dice: this.dice,
      save: (record: RoomRecord) => this.storage.save(record),
      schedule: (at: number | null) => {
        this.turnDeadline = at;
        this.rearm();
      },
      releaseMatch: (matchNo: number) => this.room ? this.events.releaseMatch?.(this.room.code, matchNo) : undefined,
      allowMatch: (weight: number, matchNo: number, users: string[]) => {
        const room = this.room;
        if (!room) return "방을 찾을 수 없어요.";
        // A rematch needs time to finish before the room's retention limit removes it.
        if (matchNo > 1 && this.now() > room.createdAt + this.config.maxAgeMs - 2 * 3600_000) return "이 방은 곧 정리돼요. 새 방을 만들어 주세요.";
        return this.events.allowMatch?.(room.code, weight, matchNo, users) ?? null;
      },
      seatLook: this.events.seatLook,
      registerSpectate: (sid: string) => {
        const room = code ?? this.room?.code;
        if (!room) throw Error("no room");
        return this.events.registerSpectate?.(room, sid);
      },
    };
  }

  /** Load after construction or wake. Throws if the stored log fails the engine audit. */
  init() {
    this.alarmAt = this.storage.getAlarm();
    const record = this.storage.load();
    if (!record) return;
    this.room = OnlineRoom.restore(record, this.deps());
    // Results that could not be delivered before the eviction are retried soon.
    if (this.room.pendingRecords().length) this.retryAt = this.now() + 5_000;
    const sockets = this.open();
    for (const ws of sockets) {
      this.room.adopt(this.wrap(ws));
      const a = ws.deserializeAttachment() as Attachment | null;
      // The newest hold order any socket still carries (stale ones are rejected by the room).
      this.room.adoptHold(a?.hold);
      for (const [id, since] of Object.entries(a?.absent ?? {})) if (Number.isFinite(since)) this.absent.set(id, Math.max(this.absent.get(id) ?? 0, since));
    }
    // Absent players nobody remembered: with sockets open they left just now (conservative); with no
    // socket at all, since the last saved activity.
    this.syncPresence(sockets.length ? this.now() : this.room.touchedAt);
    this.rearm();
    this.scheduleAi();
  }

  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  /** If it is the server AI's turn, play its next action shortly. */
  private scheduleAi() {
    if (this.deleted || !this.room?.aiToMove || this.aiTimer) return;
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      void this.runAi();
    }, AI_TIMING.stepMs);
  }
  /** One AI action, then the same bookkeeping as after a player's message. */
  async runAi() {
    const room = this.room;
    if (!room || this.deleted || !room.aiToMove) return;
    try {
      await room.aiStep();
    } catch {
      /* storage failure: nothing was applied (fail-closed); the alarm retries */
    }
    await this.flushRecords();
    await this.publishIfChanged();
    for (const s of this.open()) this.remember(s);
    this.rearm();
    this.scheduleAi();
  }

  get code() {
    return this.room?.code ?? null;
  }

  /** First seat of a brand-new room (called once by the Worker after the directory allocated the code). */
  async create(code: string, name: unknown, identity?: { userId: string } | null, look?: PublicLook | null, maxPlayers = 2, settings?: RoomSettings, guestId?: string | null): Promise<JoinResult> {
    if (this.room) return { ok: false, status: 409, error: { code: "ROOM_CLOSED", message: "이미 사용 중인 방 코드입니다." } };
    const room = OnlineRoom.create(code, this.deps(code), { turnTimeoutMs: this.config.turnTimeoutMs, seats: maxPlayers, settings });
    const joined = await room.join(name, identity, look, guestId);
    if (joined.ok) {
      this.room = room;
      this.rearm();
      await this.publishIfChanged();
    }
    return joined;
  }

  join(name: unknown, identity?: { userId: string } | null, look?: PublicLook | null, guestId?: string | null): Promise<JoinResult> | JoinResult {
    if (!this.room || this.deleted) return { ok: false, status: 404, error: { code: "ROOM_CLOSED", message: "방을 찾을 수 없어요. 초대 코드를 확인해 주세요." } };
    if (this.room.kind !== "friend") return { ok: false, status: 409, error: { code: "WRONG_PHASE", message: "초대로 들어갈 수 없는 방이에요." } };
    return this.room.join(name, identity, look, guestId);
  }

  private creation: Promise<Awaited<ReturnType<RoomHost["createMatched"]>>> | null = null;

  /** Quick match / AI match: a room created with its seats already taken and the match started. */
  async createMatched(code: string, seats: SeatSpec[], options: { kind: MatchKind; public: boolean }): Promise<{ ok: true; seats: { playerId: string; token: string }[] } | { ok: false; message: string }> {
    if (this.room) {
      // A retried allocation only succeeds for the same server-generated credentials.
      if (options.kind === "random" && this.room.kind === "random" && seats.every((seat) => seat.token)) {
        const recovered = await Promise.all(seats.map(async ({ token }) => ({ token: token!, playerId: await this.room!.authenticate(token) })));
        if (recovered.every((seat) => seat.playerId !== null)) {
          return { ok: true, seats: recovered.map(({ token, playerId }) => ({ token, playerId: playerId! })) };
        }
      }
      return { ok: false, message: "이미 사용 중인 방 코드입니다." };
    }
    if (this.creation) {
      await this.creation;
      return this.createMatched(code, seats, options);
    }
    const creation = this.createMatchedOnce(code, seats, options);
    this.creation = creation;
    try {
      return await creation;
    } finally {
      if (this.creation === creation) this.creation = null;
    }
  }

  private async createMatchedOnce(code: string, seats: SeatSpec[], options: { kind: MatchKind; public: boolean }) {
    try {
      const made = await OnlineRoom.createMatched(code, this.deps(code), { turnTimeoutMs: this.config.turnTimeoutMs, kind: options.kind, public: options.public }, seats);
      this.room = made.room;
      this.rearm();
      await this.publishIfChanged();
      this.scheduleAi();
      return { ok: true as const, seats: made.seats };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : "경기를 만들지 못했어요." };
    }
  }

  /** Watch key for a viewer coming from the public list (null when the room is not listed / full). */
  publicWatch(sid?: string): string | null {
    if (!this.room || this.deleted || (sid !== undefined && this.room.spectateId !== sid)) return null;
    return this.room.publicWatchKey();
  }

  private published = "";
  private activitySignature = "";
  private lastStatus: string | null = null;
  /** Friend invites (J): whether `userId` sits in this friend room's waiting room and seats are left. */
  /** SOC-1: are both accounts seated in this room right now (friend request from an in-match profile)? */
  sharesRoom(a: string, b: string): boolean {
    const room = this.room;
    if (!room || this.deleted || room.isClosed) return false;
    const ids = Object.values(room.memberAccounts());
    return ids.includes(a) && ids.includes(b);
  }
  /** SEC-1 2차 SOC-3: signed-in member accounts of this friend room (block checks on code joins). */
  memberAccountIds(): string[] {
    const room = this.room;
    if (!room || this.deleted || room.isClosed) return [];
    return [...new Set(Object.values(room.memberAccounts()))];
  }
  inviteState(userId: string): { ok: true; seats: number; players: number } | { ok: false; reason: "not-member" | "started" | "full" | "closed" } {
    const room = this.room;
    if (!room || this.deleted || room.isClosed) return { ok: false, reason: "closed" };
    if (room.kind !== "friend" || !Object.values(room.members()).includes(userId)) return { ok: false, reason: "not-member" };
    if (room.match.status !== "lobby") return { ok: false, reason: "started" };
    if (room.match.players.length >= room.match.seats) return { ok: false, reason: "full" };
    return { ok: true, seats: room.match.seats, players: room.match.players.length };
  }
  private endedSent = false;
  private finishedFor = "";
  private yachtCursor = { matchId: "", size: 0 };
  /** Push the public list entry when it changed (round, scores, spectators) — at most a few times per round. */
  async publishIfChanged() {
    const room = this.room;
    if (!room) return;
    const { matchId, log } = room.match;
    if (this.events.yachts && (this.yachtCursor.matchId !== matchId || this.yachtCursor.size < log.length)) {
      const prior = this.yachtCursor;
      this.yachtCursor = { matchId, size: log.length };
      const current = this.yachtCursor;
      const yachts = log.slice(prior.matchId === matchId ? prior.size : 0)
        .filter((event) => event.type === "categoryScored" && event.category === "yacht" && event.points > 0)
        .map(({ seq, at }) => ({ seq, at }));
      if (yachts.length) await Promise.resolve(this.events.yachts(matchId, yachts)).catch(() => {
        // Replaying the log after a failed notification is safe: the hub deduplicates by seq.
        this.yachtCursor = this.yachtCursor === current ? prior : { matchId: "", size: 0 };
      });
    }
    const info = { kind: room.kind, status: room.match.status, spectators: room.spectateState().spectators, public: room.publicSpectating(), people: room.connectedPeople() };
    const activitySignature = JSON.stringify(info);
    if (this.events.activity && activitySignature !== this.activitySignature) {
      this.activitySignature = activitySignature;
      await Promise.resolve(this.events.activity(room.code, info)).catch(() => {
        if (this.activitySignature === activitySignature) this.activitySignature = "";
      });
    }
    if (room.match.status === "finished" && this.finishedFor !== room.match.matchId && this.events.finished) {
      const matchId = room.match.matchId;
      this.finishedFor = matchId;
      await Promise.resolve(this.events.releaseMatch?.(room.code, room.matchNumber)).catch(() => {
        if (this.finishedFor === matchId) this.finishedFor = "";
      });
      const log = room.match.log;
      const started = log.find((e) => e.type === "matchStarted")?.at ?? log[0]?.at ?? 0;
      const end = log[log.length - 1]?.at ?? started;
      const forfeit = log.find((e) => e.type === "playerForfeited");
      const completed = !forfeit;
      const endReason = forfeit && forfeit.type === "playerForfeited" ? forfeit.reason : "completed";
      await Promise.resolve(this.events.finished({ matchId: room.match.matchId, at: end, kind: room.kind, completed, end: endReason, durationMs: Math.max(0, end - started), members: Object.keys(room.members()).length, players: room.match.players.length })).catch(() => undefined);
    }
    if (room.match.status !== this.lastStatus) {
      const before = this.lastStatus;
      this.lastStatus = room.match.status;
      const members = Object.values(room.members());
      if (members.length && (room.match.status === "playing" || before === "playing")) await Promise.resolve(this.events.memberStatus?.(members, room.match.status === "playing" ? room.code : null)).catch(() => undefined);
    }
    if (room.kind === "random" && room.match.status === "finished" && !this.endedSent) {
      this.endedSent = true;
      await Promise.resolve(this.events.matchEnded?.(room.code)).catch(() => undefined);
    }
    if (room.match.status === "playing") this.endedSent = false;
    if (!this.events.publish) return;
    const entry = this.deleted ? null : room.publicEntry();
    const sig = entry ? JSON.stringify([room.match.matchId, entry.round, entry.players.map((p) => p.score), entry.spectators]) : "";
    if (sig === this.published) return;
    this.published = sig;
    await Promise.resolve(this.events.publish(room.code, entry)).catch(() => {
      if (this.published === sig) this.published = "";
    });
  }

  private delivering = false;
  private retryAt: number | null = null;
  /**
   * Send finished-match results to the players' accounts. Each account store ignores a record it
   * already has (matchId), so retries after a crash or a lost reply never count a match twice.
   */
  async flushRecords() {
    const room = this.room;
    if (!room || this.delivering || !this.events.deliverRecord) return;
    if (this.retryAt !== null && this.now() < this.retryAt) return;
    const pending = room.pendingRecords();
    if (!pending.length) return void (this.retryAt = null);
    this.delivering = true;
    try {
      for (const { userId, record } of pending) {
        const ok = await this.events.deliverRecord(userId, record).catch(() => false);
        if (ok) room.markDelivered(userId, record.recordId);
      }
    } finally {
      this.delivering = false;
    }
    this.retryAt = room.pendingRecords().length ? this.now() + RECORD_RETRY_MS : null;
    this.rearm();
  }

  /** PR118-03: a missing or deleted room holds nobody; otherwise the room decides. */
  holdsAccount(userId: string, matchNo: number): boolean {
    return !!this.room && !this.deleted && this.room.holdsAccount(userId, matchNo);
  }
  summary(): RoomSummary | null {
    return this.room && !this.deleted ? this.room.summary() : null;
  }

  /**
   * BUG-ROOM (D-320): is this saved seat still in the room (and, with `leave`, give it up)? null = no such room.
   * Leaving runs the same follow-up as a socket message: records, public list, presence, cleanup when empty.
   */
  async seat(token: unknown, leave: boolean): Promise<{ seat: "active" | "gone"; status: OnlineMatchState["status"]; left: boolean } | null> {
    const room = this.room;
    if (!room || this.deleted) return null;
    const result = await room.seatCheck(token, leave);
    if (!result.left) return result;
    await this.flushRecords();
    await this.publishIfChanged();
    if (this.room !== room || this.deleted) return result;
    if (room.isClosed) {
      await this.remove();
      return result;
    }
    this.syncPresence();
    for (const s of this.open()) this.remember(s);
    this.rearm();
    this.scheduleAi();
    return result;
  }

  /** Can a new socket be accepted? (checked before `acceptWebSocket`). */
  admit(): { ok: true } | { ok: false; status: number } {
    if (!this.room || this.deleted || this.room.isClosed) return { ok: false, status: 404 };
    const t = this.now();
    this.connectTimes = this.connectTimes.filter((x) => t - x < 60_000);
    if (this.connectTimes.length >= CONNECTS_PER_MINUTE) return { ok: false, status: 429 };
    if (this.open().length >= ROOM_LIMITS.maxConnections) return { ok: false, status: 503 };
    this.connectTimes.push(t);
    return { ok: true };
  }

  /** A socket was just accepted with `acceptWebSocket`. */
  accepted(ws: HostSocket) {
    const t = this.now();
    ws.serializeAttachment({ playerId: null, seenSeq: 0, bucket: { tokens: ROOM_LIMITS.burst, at: t }, openedAt: t } satisfies Attachment);
    const conn = this.wrap(ws);
    if (this.room?.connect(conn)) this.rearm();
  }

  private wrap(ws: HostSocket): RoomConnection {
    const existing = this.conns.get(ws);
    if (existing) return existing;
    const a = (ws.deserializeAttachment() as Attachment | null) ?? { playerId: null, seenSeq: 0, bucket: { tokens: ROOM_LIMITS.burst, at: this.now() }, openedAt: this.now() };
    const conn: RoomConnection & { openedAt: number } = {
      playerId: a.playerId,
      seenSeq: a.seenSeq,
      bucket: { ...a.bucket },
      ...(a.social ? { social: { ...a.social } } : {}),
      ...(a.spectator ? { spectator: { ...a.spectator } } : {}),
      openedAt: a.openedAt,
      send: (message: ServerMessage) => {
        try {
          ws.send(JSON.stringify(message));
        } catch {
          /* socket already closing */
        }
      },
      close: (code, reason) => {
        try {
          ws.close(code, reason);
        } catch {
          /* already closed */
        }
      },
    };
    this.conns.set(ws, conn);
    return conn;
  }

  /** Persist each socket's identity / delivered seq / rate bucket so a hibernation wake can resume it. */
  private remember(ws: HostSocket) {
    const c = this.conns.get(ws) as (RoomConnection & { openedAt: number }) | undefined;
    if (!c) return;
    try {
      ws.serializeAttachment({ playerId: c.playerId, seenSeq: c.seenSeq, bucket: c.bucket, openedAt: c.openedAt, hold: this.room?.holdSnapshot() ?? null, ...(c.social ? { social: c.social } : {}), ...(c.spectator ? { spectator: c.spectator } : {}), ...(this.absent.size ? { absent: Object.fromEntries(this.absent) } : {}) } satisfies Attachment);
    } catch {
      /* closed */
    }
  }

  async message(ws: HostSocket, data: string | ArrayBuffer) {
    const conn = this.wrap(ws);
    if (!this.room || this.deleted) return conn.close(4004, "room closed");
    if (typeof data !== "string") return conn.close(1003, "text only");
    await this.room.message(conn, data);
    await this.flushRecords();
    await this.publishIfChanged();
    // Everyone left the lobby: the room is over, remove its data now.
    if (!this.room || this.deleted) return;
    if (this.room.isClosed) return this.remove();
    this.syncPresence();
    // A message may have advanced other sockets (broadcast): remember all of them.
    for (const s of this.open()) this.remember(s);
    this.rearm();
    this.scheduleAi();
  }

  /** Delete all stored data and free the code (idle / max age / empty lobby). */
  private async remove() {
    const room = this.room;
    if (!room || this.deleted) return;
    await this.flushRecords();
    // Recheck inside the room queue: a rematch can be waiting for its budget or saving its new log.
    const closed = await room.closeIf(() => {
      if (this.room !== room || this.deleted) return false;
      // The room is the durable outbox. Keep it through account-store failures and lost replies.
      if (this.events.deliverRecord && room.pendingRecords().length) {
        this.retryAt ??= this.now() + RECORD_RETRY_MS;
        return false;
      }
      if (!room.isClosed && (this.cleanupAt() ?? Infinity) > this.now()) return false;
      this.deleted = true;
      return true;
    });
    if (!closed) {
      this.rearm();
      return;
    }
    if (this.aiTimer) clearTimeout(this.aiTimer);
    if (this.published) await Promise.resolve(this.events.publish?.(room.code, null)).catch(() => undefined);
    await Promise.resolve(this.events.activity?.(room.code, null)).catch(() => undefined);
    if (room.kind === "random" && !this.endedSent) await Promise.resolve(this.events.matchEnded?.(room.code)).catch(() => undefined);
    this.storage.deleteAlarm();
    await this.storage.clear();
    this.room = null;
    await this.events.onDeleted?.(room.code);
  }

  async closed(ws: HostSocket) {
    const conn = this.conns.get(ws) ?? this.wrap(ws);
    this.conns.delete(ws);
    this.gone.add(ws);
    if (!this.room || this.deleted) return;
    this.room.disconnect(conn);
    // ANALYTICS-1: a player leaving changes the connected-people count too (sent only when the signature changed)
    if (conn.spectator || conn.playerId) await this.publishIfChanged();
    if (conn.playerId) {
      this.syncPresence();
      for (const s of this.open()) this.remember(s);
    }
    // No storage write here: the idle clock (touchedAt) is updated in memory and saved with the next
    // command. After an eviction it falls back to the last saved activity — cleanup may come earlier,
    // never later, and reconnect loops cannot spend SQLite row writes.
    this.rearm();
  }

  private open() {
    return this.sockets().filter((s) => !this.gone.has(s));
  }

  /** Update who is absent (and tell every screen how long their seat is kept). */
  private syncPresence(newSince = this.now()) {
    const room = this.room;
    if (!room || this.deleted) return;
    const present = new Set(room.presentPlayers());
    const seats = room.humanSeats();
    for (const id of seats) {
      if (present.has(id)) this.absent.delete(id);
      else if (!this.absent.has(id)) this.absent.set(id, newSince);
    }
    for (const id of [...this.absent.keys()]) if (!seats.includes(id)) this.absent.delete(id);
    const status = room.match.status;
    const grace = status === "playing" ? LIFECYCLE.reconnectGraceMs : status === "lobby" ? LIFECYCLE.lobbySeatGraceMs : null;
    room.setAway(grace === null ? {} : Object.fromEntries([...this.absent].map(([id, since]) => [id, since + grace])));
  }

  /** Seats due now (forfeit / free) and when the next one is due. */
  private seatDeadlines(): { due: string[]; next: number | null } {
    const room = this.room;
    if (!room) return { due: [], next: null };
    const status = room.match.status;
    if (status === "finished" || !this.absent.size) return { due: [], next: null };
    const present = room.presentPlayers();
    // During a match a seat is only forfeited while somebody else is there to go on.
    if (status === "playing" && !present.length) return { due: [], next: null };
    const grace = status === "playing" ? LIFECYCLE.reconnectGraceMs : LIFECYCLE.lobbySeatGraceMs;
    const t = this.now();
    const due: string[] = [];
    let next: number | null = null;
    for (const [id, since] of this.absent) {
      const at = since + grace;
      if (at <= t) due.push(id);
      else next = Math.min(next ?? Infinity, at);
    }
    return { due, next };
  }

  /** When the room should be removed if nothing else happens. */
  private cleanupAt(): number | null {
    const expiry = this.roomExpiry();
    if (expiry === null || this.retryAt === null || expiry > this.now()) return expiry;
    return Math.max(expiry, this.retryAt);
  }

  private roomExpiry(): number | null {
    const room = this.room;
    if (!room) return null;
    const hardStop = room.createdAt + this.config.maxAgeMs;
    const status = room.match.status;
    const present = room.presentPlayers().filter((id) => id !== room.aiSeat()?.playerId);
    const lastLeft = Math.max(room.touchedAt, ...this.absent.values());
    if (status === "lobby") {
      const unused = Math.min(hardStop, room.createdAt + LIFECYCLE.unusedLobbyMs);
      // Nobody in the waiting room (or nobody ever connected after creating it): the idle setting.
      return present.length ? unused : Math.min(unused, lastLeft + this.config.lobbyIdleMs);
    }
    if (status === "finished") {
      const idle = present.length ? room.touchedAt + this.config.resultIdleMs : lastLeft + LIFECYCLE.emptyFinishedMs;
      return Math.min(hardStop, idle);
    }
    if (!present.length) return Math.min(hardStop, lastLeft + (LIFECYCLE.emptyPlayingMs[room.kind] ?? LIFECYCLE.emptyPlayingMs.friend));
    // BUG-ROOM (D-321): a match nobody has moved in for PLAYING_IDLE_MS (e.g. no turn limit, screens left open) is
    // abandoned, not live: it is removed instead of counting as "진행 중" until the 48-hour hard stop.
    return Math.min(hardStop, room.touchedAt + this.config.playingIdleMs);
  }

  private helloDeadline(): number | null {
    let next: number | null = null;
    for (const s of this.open()) {
      const c = this.conns.get(s) as (RoomConnection & { openedAt: number }) | undefined;
      if (c && !c.playerId && !c.spectator) next = Math.min(next ?? Infinity, c.openedAt + HELLO_TIMEOUT_MS);
    }
    return next;
  }

  /** One alarm per object: the earliest of turn deadline, hello timeout and cleanup. Only rewritten when it changes. */
  /**
   * Each `setAlarm` is one SQLite row write, so the alarm is only ever moved *earlier* (or set when none
   * is pending). An alarm that fires before anything is due simply re-evaluates and re-arms. This keeps
   * socket connect/disconnect cycles from costing row writes.
   */
  private rearm() {
    if (this.deleted) return;
    const aiAt = this.room?.aiToMove ? this.now() + AI_TIMING.fallbackMs : null;
    const candidates = [this.room?.match.status === "playing" ? this.turnDeadline : null, this.helloDeadline(), this.cleanupAt(), this.seatDeadlines().next, this.retryAt, aiAt].filter((x): x is number => x !== null);
    if (!candidates.length) return;
    const next = Math.min(...candidates);
    if (this.alarmAt !== null && this.alarmAt <= next) return;
    this.alarmAt = next;
    this.storage.setAlarm(next);
  }

  /** Alarm handler: turn timeout, stale unauthenticated sockets, retention cleanup. */
  async alarm(): Promise<void> {
    this.alarmAt = null;
    const room = this.room;
    if (!room || this.deleted) return;
    const t = this.now();
    await room.alarm();
    await this.flushRecords();
    await this.publishIfChanged();
    for (const s of this.open()) {
      const c = this.conns.get(s) ?? this.wrap(s);
      if (!c.playerId && !c.spectator && t >= (c as RoomConnection & { openedAt: number }).openedAt + HELLO_TIMEOUT_MS) c.close(4001, "hello timeout");
    }
    // Reconnect grace ran out: forfeit ("left") during a match, free the seat in a waiting room.
    this.syncPresence();
    for (const id of this.seatDeadlines().due) {
      try {
        await room.absentFor(id);
      } catch {
        /* storage failure: nothing applied, the next alarm retries */
      }
      this.absent.delete(id);
    }
    if (room.isClosed) return this.remove();
    await this.flushRecords();
    await this.publishIfChanged();
    this.syncPresence();
    const cleanup = this.cleanupAt();
    if (cleanup !== null && t >= cleanup) return this.remove();
    for (const s of this.open()) this.remember(s);
    this.rearm();
    this.scheduleAi();
  }
}
