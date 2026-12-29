import type { SoloRecord } from "../../src/solo/records";
import type { DrawPool } from "../../src/economy/live/draw";
import type { MatchEconomyResult } from "./economy";
import { DurableObject } from "cloudflare:workers";
import { GUEST_OUTBOX_PREFIX, newRoomCode, normalizeCode, normalizeSpectateId, parseRoomSettings, ROOM_LIMITS, type RoomRecord, type RoomSettings } from "../../src/online/room";
import { readConfig, type ConfigVars, type OnlineConfig } from "./config";
import { RoomHost, type HostSocket, type HostStorage } from "./host";
import { AccountStore, type DeviceSync, type Sql } from "./account";
import { EconomyStore, type EconSql, type GuestMergePayload, type Quote } from "./economy";
import { GUEST_ID, GUEST_WALLET_POLICY, GuestWalletStore, guestIdFromKey } from "./guest-wallet";
import { OfflineTickets, submitOffline, type OfflineSubmission } from "./offline-play";
import type { OfflineDifficulty, OfflineMode } from "../../src/economy/live/offline";
import { APPROVED_SOURCES, RewardGrants, type GrantRecord, type GrantSource } from "./grants";
import { RetentionStore, countableSettlement, type DailyContentActivity } from "./retention";
import { OnboardingStore } from "./onboarding";
import { ReferralStore, driveReferral } from "./referral";
import { REFERRAL, inviterProgress, qualifyingMatch } from "../../src/economy/referral/policy";
import { isMissionId, missionDef, ONBOARDING_EQUIP_SLOTS, type MissionId } from "../../src/economy/onboarding/policy";
import { guestTag, type DailyEvent, type RewardInput } from "../../src/economy/live/rewards";
import { ECONOMY } from "../../src/economy/live/config";
import { DEFAULT_LOADOUT, itemById } from "../../src/economy/live/catalog";

/** Coin balance bucket for the privacy-light balance distribution. */
const bucket = (c: number) => (c < 100 ? "0-99" : c < 500 ? "100-499" : c < 2000 ? "500-1999" : c < 10000 ? "2000-9999" : c < 50000 ? "10k-49k" : "50k+");
import { validateNickname } from "../../src/identity/nickname";
import { ABSENT_ACCOUNT, FriendIndexStore, FriendStore, Presence, type FriendSql } from "./friends";
import { INVITE_ID, challenge, handleFriendRoute, sendInvites, type FriendDeps, type FriendUser, type ResidueMode } from "./friends-api";
import { CLEANUP_PARKED_CHECK_MS, CleanupQueue, EXT_CLEANUP_TABLE, INDEX_TARGET, runCleanup, type CleanupJob, type CleanupRun } from "./account-cleanup";
/** ADMIN-1 / FEEDBACK-1 cleanup targets (account ids start with "u_", so these never collide). */
const ADMIN_TARGET = "@admin";
const BOARD_TARGET = "@board";
import { sameText, seal, unseal } from "./oidc";
import { verifySocketToken } from "./socket-token";
import { SESSION_COOKIE, SUSPENDED_MESSAGE, authConfig, handleAccountRoute, sessionUser, type AccountBackends, type GuestApi, type UserApi } from "./accounts-api";
import type { MatchRecord } from "../../src/identity/records";
import type { SeatSpec } from "../../src/online/room";
import type { PublicLook } from "../../src/economy/live/catalog";
import type { MatchKind } from "../../src/economy/live/config";
import { HubCore, kstDayOf, type HubSql, type QueueSeat } from "./hub";
import { createAlertsCache } from "./ops-alerts";
let isolateOpsAlerts: ReturnType<typeof createAlertsCache> | undefined;
import { PresenceHub, SocialStore, type SocialSql } from "./social";
import { BODY_LIMITS, readJsonObject } from "./limits";
import { clearStaleReservations, migrateReservations, reserve, type ReservationSql } from "./reservations";
import { adminSettings, legacyTokenRoutes } from "./admin/roles";
import { handleLabGate, labAdminRoutes, type LabCrypto } from "./admin/lab-gate";
import { AdminCore, utcDay, type ActivityReport, type AdminSql, type InboxItem } from "./admin/store";
import { MemberOps, type MemberSql } from "./admin/member";
import { GrantRefused, claimAdminItem, deliverAdminItem, redeemAdminItem, revokeAdminItem, type AdminGrantContext } from "./admin/grant-port";
import { handleAdminRoute, handleEngagementRoute, type AdminBackends, type AdminUserApi } from "./admin/api";
import { ADMIN_SELF_PATHS, isAdminSurface, sameOriginRequest, serveAdminUi } from "./admin/origin";
import { ADMIN_UI } from "./admin/ui.generated";
import { passkeyConfig } from "./admin/passkey";
import { MOVE_BLOB, MOVE_ID, MOVE_MAX_BLOB, MOVE_MAX_BODY, MOVE_TTL_MS, migrateMove, saveMove, sweepMove, takeMove } from "./move";
import { BoardCore, type BoardSql } from "./feedback/board";
import { handleGuestBugRoute } from "./feedback/guest-route";
import { DailyBoardCore, DailyPlayStore, dailyClock, dailyExtrasOn, dailySecrets, dayKeyFor, flushPending, entryFrom, rankEligible, verifyState, type DailySql, type BoardKind, type Mode as DailyMode } from "./daily";
import { handleDailyRoute, openPuzzleDay, puzzleById, puzzlesOf, type DailyBoardApi, type DailyUserApi, type PuzzleReward } from "./daily-api";
import { isLoopbackUrl } from "../../src/monetization/config";
import { DAILY_CHALLENGE_REWARDS, DAILY_PUZZLE_REWARDS, DAILY_REWARDS_APPROVED, DAILY_REWARD_POLICY, puzzleRetryMode } from "../../src/daily/contract";
import { LEVEL_LABELS, type PuzzleLevel } from "../../src/daily/puzzles/types";
import { activityFor, reportCompletion, type DailyContentSink } from "./daily-activity";
import { dailyAdminRoutes } from "./daily-admin";
import { DEFAULT_PAGES_URLS, devDashboardRoutes } from "./admin/dev-dashboard";
import { loadSearchConsole, seoRoutes, type SeoDeps } from "./admin/seo-dashboard";
import { loadWebAnalytics, webAnalyticsRoutes } from "./admin/web-analytics";
import { boardName, type BoardEntry, type Visibility } from "../../src/daily/ranking";
import { FOLD_DELAY_MS, PURGE_EVERY_MS, PlayStatsCore, type StatsSql } from "./play-stats";
import { STAT_LIMITS, type StatMetric } from "../../src/analytics/play-stats-contract";
import { DAILY_RULES, closesAt, dayPhase, isDailyDate } from "../../src/daily/calendar";
import type { PuzzleResult } from "../../src/daily/puzzles/types";

/**
 * YachtLab Online — Cloudflare Worker + SQLite-backed Durable Objects (Phase 3).
 *
 *   Worker (stateless)          CORS / Origin check, routing, request size limits
 *   RoomDirectory (1 object)    room codes in use, room count cap, per-client rate limits, sweep
 *   YachtRoom (1 per room)      the Phase 2 OnlineRoom: engine, seats, timer, sockets (Hibernation API)
 *
 * HTTP and WebSocket paths are identical to the local Node server, so the web client is unchanged.
 */

export interface Env extends ConfigVars {
  ROOMS: DurableObjectNamespace<YachtRoom>;
  DIRECTORY: DurableObjectNamespace<RoomDirectory>;
  /** One SQLite object per account (Phase 4). */
  USERS: DurableObjectNamespace<UserStore>;
  /** One tiny object per linked guest id: which account claimed it. */
  GUESTS: DurableObjectNamespace<GuestLink>;
  /** Phase 4.5: one global object — quick-match queue, public spectating list, operations counters. */
  HUB: DurableObjectNamespace<MatchHub>;
  FRIENDS: DurableObjectNamespace<FriendIndex>;
  /** LIVE-1: one ranking object per (rules, date). */
  DAILY_BOARDS: DurableObjectNamespace<DailyBoard>;
  /** LIVE-1 feature flag: "on" opens 오늘의 요트 / 오늘의 퍼즐 (also needs DAILY_SECRET and sign-in). Default off. */
  DAILY?: string;
  /** Worker secret (≥ 32 chars) from which each day's dice key is derived. Never in wrangler.toml. */
  /** DAILY-2 (C안): "on" opens the rankings (first / best board) and two extra attempts. Off = non-competitive (D-141). */
  DAILY_RANKING?: string;
  /** DAILY-NEXT-1: "on" (and DAILY_RANKING "on") re-opens the two extra attempts, the "best" board and their coins. Unset = off. */
  DAILY_EXTRAS?: string;
  /** PUZZLE-AD-RETRY: "mock" = retry a wrong puzzle after a TEST rewarded ad. Unset = off. Never a real ad. */
  DAILY_PUZZLE_RETRY?: string;
  DAILY_SECRET?: string;
  /** Dated rotation (dailySecrets): the former secret, used for dates before DAILY_SECRET_FROM. Worker secret. */
  DAILY_SECRET_PREVIOUS?: string;
  /** YYYY-MM-DD from which DAILY_SECRET applies (set to a future date when rotating). */
  DAILY_SECRET_FROM?: string;
  /** Official participants per day (service cap; default 500). */
  DAILY_PARTICIPANT_LIMIT?: string;
  /** Same-day practice games per member after the official attempt (default 5). */
  DAILY_PRACTICE_PER_DAY?: string;
  /** "on": accounts created on the day itself are ranked too (default off: they play, but rank from the next day). */
  DAILY_NEW_ACCOUNTS_RANKED?: string;
  /** Local tests only (see dailyClock): shifts the daily clock; ignored unless APP_URL is loopback. */
  DAILY_TEST_OFFSET_MS?: string;
  /** "on" enables official coins/gems/quests/achievements/shop (feature flag). */
  ECONOMY?: string;
  /**
   * GUEST-I (NEXT-1 Phase 2): "on" lets guest seats earn into a server-managed guest wallet and use the
   * shop before signing in (needs ECONOMY="on"). Default OFF: new issuance policy + guest-id retention
   * need owner approval (docs/economy/GUEST-WALLET-RESEARCH.md). Turning it off stops earning and
   * spending at once; balances stay and can still be linked to an account.
   */
  GUEST_WALLET?: string;
  /**
   * OFFLINE-I (NEXT-1 owner item 5): "on" pays verified offline play (server-issued ticket + replayed
   * transcript) into the same wallet (needs ECONOMY="on"; guests also GUEST_WALLET="on"). Default OFF
   * pending the owner decision on the issuance structure (docs/economy/OFFLINE-PLAY-REWARDS.md).
   */
  OFFLINE_REWARDS?: string;
  DICE_DRAW?: string;
  /**
   * C5-CORE retention rewards (attendance, activity streak, weekly best streak) and the reward inbox:
   * "on" pays them (needs ECONOMY="on"); anything else — the default — keeps them off. Operational
   * activation is a separate owner approval (docs/economy/C5-RETENTION-RESEARCH.md §11).
   */
  RETENTION?: string;
  /**
   * ONBOARDING-1 rewarded new-player missions (proposal ONB-1, docs/economy/ONBOARDING-MISSIONS-1.md): "on" lets the
   * `onboarding` grant source pay (needs ECONOMY="on" and RETENTION="on"); anything else — the default — keeps the
   * missions listed but unpaid. Activation needs the OWNER-confirmed amounts and the policy approval record.
   */
  ONBOARDING?: string;
  /**
   * REFERRAL-1 friend referral reward (proposal REF-1, docs/economy/REFERRAL-1.md): "on" lets the `referral` grant source pay
   * (needs ECONOMY="on" and RETENTION="on"). Its own emergency switch, apart from ONBOARDING; anything else — the default — pays nothing.
   */
  REFERRAL?: string;
  /**
   * Purchase-like requests (buy / upgrade / slot / draw): "required" refuses requests without the quote
   * fields (CLIENT_UPDATE_REQUIRED); anything else — the default — accepts them (older pages).
   */
  ECONOMY_QUOTE?: string;
  /**
   * C4.2: friend-list residue of accounts deleted before the deletion cleanup existed — "off" (default),
   * "dry-run" (count only) or "on". Operator decision (docs/audits/c4-2026-11-28/C4-2-ACCOUNT-SECURITY.md).
   */
  FRIEND_RESIDUE_CLEANUP?: string;
  /**
   * C4.2: deploy a NEW value (e.g. a date) to have every parked deletion cleanup (16 failed attempts)
   * retried; each parked account checks weekly. No admin endpoint involved.
   */
  ACCOUNT_CLEANUP_RETRY_EPOCH?: string;
  /** Operations metrics endpoint (`GET /api/admin/metrics`), off unless this secret (≥ 32 chars) is set. */
  ADMIN_TOKEN?: string;
  /** ADMIN-1: one global object — admin sessions, audit log, member index, campaigns, codes, notices, reports, sanctions. */
  ADMIN: DurableObjectNamespace<AdminHub>;
  /** FEEDBACK-1: one global object — the service suggestion board. */
  FEEDBACK: DurableObjectNamespace<SuggestionBoard>;
  /** DOMAIN-2 (D-693): the one host name that serves the admin console (passkeys are bound to it). Unset = any host. */
  ADMIN_HOST?: string;
  /** ADMIN-1 Worker SECRET: `u_…:role,…` (viewer | support | operator | owner). Unset = no admin console. */
  ADMIN_ACCOUNTS?: string;
  /** DEV-DASHBOARD-1 (optional Worker SECRET): fine-grained READ-ONLY GitHub token for the admin development screens. Unset = public API with a longer cache. */
  DEV_GITHUB_TOKEN?: string;
  /** SEO-AUTO-4: private snapshot repo and Contents read-only token, configured on the admin Worker. */
  SEO_DATA_REPOSITORY?: string;
  SEO_DATA_READ_TOKEN?: string;
  /** "on" allows admin writes (drafts, approvals, execution). Default off. */
  ADMIN_WRITES?: string;
  /** "self" lets an owner approve their own drafts; default needs a second administrator. */
  ADMIN_APPROVAL?: string;
  /** ADMIN-1: "google" (default) re-authentication for admin sessions; "off" honoured only for a loopback APP_URL (tests). */
  ADMIN_REAUTH?: string;
  /** ADMIN-2 (D-354) Worker SECRET set by the OWNER in the dashboard: one-time admin passkey enrollment / lost-device reset code (≥24 characters). Unset = enrollment closed. */
  ADMIN_PASSKEY_ENROLL?: string;
  /** ADMIN-1: approved reward-amount policy version. Unset = reward/code/adoption-reward drafts refused. */
  ADMIN_REWARD_POLICY?: string;
  /** D-115: legacy ADMIN_TOKEN routes — "metrics,ledger" (default), "metrics", "off". */
  ADMIN_TOKEN_ROUTES?: string;
  /** "on" opens the suggestion board, reports and appeals to members. Default off. */
  FEEDBACK_BOARD?: string;
  /** INT-1: "on" shows the member mailbox (admin messages) entry. Default off. */
  MAILBOX?: string;
  /** INT-1: "on" shows public important notices in the shell. Default off. */
  NOTICES?: string;
  /**
   * INT-1: "on" enables the SOC-1 social v2 features (central presence, privacy settings, showcase pins, sent
   * invites, direct challenge). Anything else = the production main behaviour. Block checks are never gated.
   */
  SOCIAL_V2?: string;
  /** Sign-in (all four must be set, as Worker secrets / vars, or sign-in stays off). */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  AUTH_SECRET?: string;
  APP_URL?: string;
  /** Local end-to-end tests only (see authConfig): ignored unless APP_URL is a loopback http address. */
  TEST_OIDC_ISSUER?: string;
  /** Local tests only: echoed by /healthz so a test talks to its own server process. */
  TEST_INSTANCE?: string;
  /** ANALYTICS-2 (D-610~D-619): one global object — anonymous client-reported daily counters (worker/src/play-stats.ts). */
  STATS?: DurableObjectNamespace<PlayStats>;
  /** ANALYTICS-2: "on" accepts POST /api/stats and reports `playStats` in /api/features. Off (default) until LEGAL-1 + OWNER approval (D-614). */
  PLAY_STATS?: string;
  /** COMMERCIALIZATION-1 (D-1454): "on" reports `ads: true` in /api/features. Unset = off. The client shows no ad unless the server says so, so setting it to "off" (or removing it) stops ads at once. */
  ADS_DISPLAY?: string;
  /** "on" opens the 13-category rules for friend rooms (rule13Online in /api/features). Unset = off. */
  RULE13_ONLINE?: string;
}

const MAX_BODY = 1024;
const PING = '{"t":"ping"}';
const PONG = '{"t":"pong"}';

/* ------------------------------------------------------------------- room ------------------------------------------------------------------- */

export class YachtRoom extends DurableObject<Env> {
  private host: RoomHost;
  private config: OnlineConfig;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.config = readConfig(env);
    const sql = ctx.storage.sql;
    const storage: HostStorage = {
      load() {
        const rows = sql.exec<{ record: string }>("SELECT record FROM room WHERE id = 1").toArray();
        return rows.length ? (JSON.parse(rows[0].record) as RoomRecord) : null;
      },
      // The whole record is one row: one row write per accepted command, atomic by itself.
      save(record) {
        sql.exec("INSERT INTO room (id, record) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET record = excluded.record", JSON.stringify(record));
      },
      getAlarm: () => null,
      setAlarm: (at) => void ctx.storage.setAlarm(at),
      deleteAlarm: () => void ctx.storage.deleteAlarm(),
      clear: () => ctx.storage.deleteAll(),
    };
    this.host = new RoomHost(storage, () => ctx.getWebSockets() as unknown as HostSocket[], this.config, Date.now, undefined, {
      onDeleted: async (code) => {
        await env.DIRECTORY.get(env.DIRECTORY.idFromName("directory")).release(code);
      },
      // Each rematch reuses this room and reserves the daily budget once.
      // GUEST-I: "guest:<guestId>" outbox entries go to that guest's wallet (acknowledged when the flag is off)
      deliverRecord: async (userId, record) =>
        userId.startsWith(GUEST_OUTBOX_PREFIX)
          ? env.GUESTS.get(env.GUESTS.idFromName(userId.slice(GUEST_OUTBOX_PREFIX.length))).recordMatch(userId.slice(GUEST_OUTBOX_PREFIX.length), record)
          : env.USERS.get(env.USERS.idFromName(userId)).recordMatch(record),
      // BUG-CHAT-EQUIP: a seat's look is re-read from its account on reconnect and when the player asks (loadout changed)
      seatLook: async (seat) =>
        seat.userId
          ? env.USERS.get(env.USERS.idFromName(seat.userId)).look()
          : seat.guestId
            ? (env.GUESTS.get(env.GUESTS.idFromName(seat.guestId)) as unknown as { look(id: string): Promise<PublicLook | null> }).look(seat.guestId)
            : null,
      releaseMatch: async (code, matchNo) => env.DIRECTORY.get(env.DIRECTORY.idFromName("directory")).releaseMatch(code, matchNo),
      registerSpectate: async (code, sid) => env.DIRECTORY.get(env.DIRECTORY.idFromName("directory")).registerSpectate(code, sid),
      rule13: () => env.RULE13_ONLINE === "on",
      allowMatch: async (code, weight, matchNo, users) => {
        const verdict = await env.DIRECTORY.get(env.DIRECTORY.idFromName("directory")).allocateMatch(code, matchNo, weight, users);
        return verdict.ok ? null : verdict.message;
      },
      publish: async (code, entry) => {
        const hub = env.HUB.get(env.HUB.idFromName("hub"));
        await (entry ? hub.publish(entry, code) : hub.unpublish(code));
      },
      yachts: async (id, events) => env.HUB.get(env.HUB.idFromName("hub")).yachts(id, events),
      activity: async (code, info) => env.HUB.get(env.HUB.idFromName("hub")).observeRoom(code, info),
      matchEnded: async (code) => env.HUB.get(env.HUB.idFromName("hub")).ended(code),
      // Friends see "경기 중" (memory only on each account object; no storage write).
      memberStatus: async (userIds, room) => {
        // SOC-1: one call to the central presence (SOCIAL_V2 only); the per-account memory mark is kept for older readers.
        if (env.SOCIAL_V2 === "on") await env.FRIENDS.get(env.FRIENDS.idFromName("index")).setPlaying(userIds, room).catch(() => undefined);
        await Promise.all(userIds.map((id) => env.USERS.get(env.USERS.idFromName(id)).setPlaying(room).catch(() => undefined)));
      },
      // ANALYTICS-1 (D-606): one call; the hub counts each match id once (a reloaded room may report it again)
      finished: async (info) => {
        await env.HUB.get(env.HUB.idFromName("hub")).finished(info);
      },
    });
    // Keep-alive pings are answered by the runtime without waking the object (no duration, no request).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    ctx.blockConcurrencyWhile(async () => {
      sql.exec("CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), record TEXT NOT NULL)");
      const alarm = await ctx.storage.getAlarm();
      storage.getAlarm = () => alarm;
      this.host.init();
      storage.getAlarm = () => null;
    });
  }

  /* RPC from the Worker */
  /** `identity` is set only by the Worker after verifying the session (never taken from the client body). */
  async create(code: string, name: unknown, identity?: { userId: string } | null, look?: PublicLook | null, maxPlayers = 2, settings?: RoomSettings, guestId?: string | null, rules13 = false) {
    return this.host.create(code, name, identity, look, maxPlayers, settings, guestId, rules13);
  }
  async join(name: unknown, identity?: { userId: string } | null, look?: PublicLook | null, guestId?: string | null, rules13 = false) {
    return this.host.join(name, identity, look, guestId, rules13);
  }
  /** Quick match / AI match (seats and looks are given by trusted server code, never by a client). */
  async createMatched(code: string, seats: SeatSpec[], options: { kind: MatchKind; public: boolean }) {
    return this.host.createMatched(code, seats, options);
  }
  /** Public-list watch key, only when `sid` is this room's spectate id (the caller never knows the room code). */
  async publicWatch(sid: string) {
    return this.host.publicWatch(sid);
  }
  /** Friend invites: is this account seated in this friend room, and is there a free seat in the waiting room? */
  async inviteState(userId: string) {
    return this.host.inviteState(userId);
  }
  async sharesRoom(a: string, b: string) {
    return this.host.sharesRoom(a, b);
  }
  async memberAccountIds() {
    return this.host.memberAccountIds();
  }
  async summary() {
    return this.host.summary();
  }
  /** BUG-ROOM (D-320): a saved seat's state (token from the request body), optionally leaving. null = no room. */
  async seat(token: unknown, leave: boolean) {
    return this.host.seat(token, leave);
  }
  async holdsAccount(userId: string, matchNo: number) {
    return this.host.holdsAccount(userId, matchNo);
  }

  /** WebSocket upgrade (must be an HTTP request, not RPC). */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const ok = this.host.admit();
    if (!ok.ok) return new Response(null, { status: ok.status });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    // Hibernation API: the object may be evicted while this socket stays open.
    this.ctx.acceptWebSocket(server);
    this.host.accepted(server as unknown as HostSocket);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    await this.host.message(ws as unknown as HostSocket, message);
  }
  async webSocketClose(ws: WebSocket, code: number) {
    await this.host.closed(ws as unknown as HostSocket);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "closed");
    } catch {
      /* already closed */
    }
  }
  async webSocketError(ws: WebSocket) {
    await this.host.closed(ws as unknown as HostSocket);
  }
  async alarm() {
    await this.host.alarm();
  }
}

/* ---------------------------------------------------------------- directory ---------------------------------------------------------------- */

type Verdict = { ok: true } | { ok: false; status: number; code: string; message: string };

/**
 * One object for the whole service: which room codes exist (so codes are unique and guessing a code
 * does not create a Durable Object), the global room cap, and per-client fixed-window rate limits.
 * Client keys are SHA-256 hashes of the connecting IP, never the IP itself.
 */
export class RoomDirectory extends DurableObject<Env> {
  private storage: DurableObjectStorage;
  private config: OnlineConfig;
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.config = readConfig(env);
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec("CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, created_at INTEGER NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS daily (day INTEGER PRIMARY KEY, rooms INTEGER NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS match_allocations (id TEXT PRIMARY KEY, code TEXT NOT NULL)");
      this.sql.exec("CREATE INDEX IF NOT EXISTS match_allocations_code ON match_allocations (code)");
      migrateReservations(this.sql as unknown as ReservationSql);
      // PR118-01: spectate id → room code. Watch links and the public list carry only the id.
      this.sql.exec("CREATE TABLE IF NOT EXISTS spectate_ids (sid TEXT PRIMARY KEY, code TEXT NOT NULL)");
      this.sql.exec("CREATE INDEX IF NOT EXISTS spectate_ids_code ON spectate_ids (code)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS match_budget (code TEXT NOT NULL, match_no INTEGER NOT NULL, units INTEGER NOT NULL, PRIMARY KEY(code, match_no))");
      migrateMove(this.sql); // DOMAIN-2 (D-694): parked encrypted hand-over data, ten minutes
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 6 * 3600_000);
    });
  }

  /**
   * Fixed one-minute windows kept in memory only: rate limiting must never spend SQLite row writes
   * (the account's daily free write budget is shared with other Workers). If the object is evicted the
   * counters restart, which only makes the limit softer for a moment.
   */
  private hits = new Map<string, { window: number; count: number }>();
  private limited(key: string, max: number): boolean {
    const window = Math.floor(Date.now() / 60_000);
    const row = this.hits.get(key);
    const count = row && row.window === window ? row.count + 1 : 1;
    this.hits.set(key, { window, count });
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.window < window) this.hits.delete(k);
    return count > max;
  }

  /** Reserve a fresh code for a new room. */
  async allocate(client: string): Promise<Verdict & { code?: string }> {
    if (this.limited("create:" + client, this.config.createPerMinute)) return { ok: false, status: 429, code: "RATE_LIMITED", message: "방을 너무 자주 만들었어요. 잠시 후 다시 시도해 주세요." };
    // Daily cap (UTC day, persisted): bounds this service's share of the account's free daily usage.
    const day = Math.floor(Date.now() / 86_400_000);
    const today = this.sql.exec<{ rooms: number }>("SELECT rooms FROM daily WHERE day = ?", day).toArray()[0]?.rooms ?? 0;
    if (today >= this.config.dailyRoomLimit) return { ok: false, status: 503, code: "DAILY_LIMIT", message: "오늘은 온라인 방을 더 만들 수 없어요. 내일 다시 시도해 주세요." };
    const count = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM rooms").one().n;
    if (count >= this.config.maxRooms) return { ok: false, status: 503, code: "ROOM_LIMIT", message: "지금은 방을 더 만들 수 없어요. 잠시 후 다시 시도해 주세요." };
    for (let i = 0; i < 20; i++) {
      const code = newRoomCode();
      if (this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) continue;
      this.sql.exec("INSERT INTO rooms (code, created_at) VALUES (?, ?)", code, Date.now());
      this.sql.exec("INSERT INTO daily (day, rooms) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET rooms = rooms + 1", day);
      return { ok: true, code };
    }
    return { ok: false, status: 503, code: "ROOM_LIMIT", message: "방 코드를 만들지 못했어요." };
  }

  /**
   * A room made by the server itself (quick match): same daily and concurrent caps as an invite room,
   * without the per-IP creation limit (the matchmaker paces it). Server AI matches are retired (D-1292).
   */
  async allocateFor(kind: "random", users: string[] = [], assignmentId?: string): Promise<Verdict & { code?: string }> {
    const first = this.allocateForOnce(kind, users, assignmentId);
    if (first.ok || first.code !== "IN_MATCH" || !(await this.clearStaleReservations(users))) return first;
    return this.allocateForOnce(kind, users, assignmentId);
  }

  private allocateForOnce(kind: "random", users: string[], assignmentId?: string): Verdict & { code?: string } {
    return this.storage.transactionSync(() => {
      if (assignmentId) {
        const allocation = this.sql.exec<{ code: string }>("SELECT code FROM match_allocations WHERE id = ?", assignmentId).toArray()[0];
        if (allocation) return { ok: true, code: allocation.code };
      }
      const conflict = this.playingConflict(users);
      if (conflict) return conflict;
      const slot = this.allocateMatchRoom(kind, users);
      if (slot.ok && assignmentId) this.sql.exec("INSERT INTO match_allocations (id, code) VALUES (?, ?)", assignmentId, slot.code!);
      return slot;
    });
  }

  private allocateMatchRoom(kind: "random", users: string[]): Verdict & { code?: string } {
    const day = Math.floor(Date.now() / 86_400_000);
    const today = this.sql.exec<{ rooms: number }>("SELECT rooms FROM daily WHERE day = ?", day).toArray()[0]?.rooms ?? 0;
    if (today >= this.config.dailyRoomLimit) return { ok: false, status: 503, code: "DAILY_LIMIT", message: "오늘은 온라인 경기를 더 만들 수 없어요. 내일 다시 시도해 주세요." };
    // Keep a reserve for matches already in progress to finish with rematches / reconnects.
    if (kind === "random" && today >= Math.floor(this.config.dailyRoomLimit * 0.95)) return { ok: false, status: 503, code: "DAILY_LIMIT", message: "오늘은 빠른 대전을 더 할 수 없어요. 내일 다시 시도해 주세요." };
    const count = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM rooms").one().n;
    if (count >= this.config.maxRooms) return { ok: false, status: 503, code: "ROOM_LIMIT", message: "지금은 경기를 더 만들 수 없어요. 잠시 후 다시 시도해 주세요." };
    for (let i = 0; i < 20; i++) {
      const code = newRoomCode();
      if (this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) continue;
      this.sql.exec("INSERT INTO rooms (code, created_at) VALUES (?, ?)", code, Date.now());
      this.sql.exec("INSERT INTO daily (day, rooms) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET rooms = rooms + 1", day);
      this.reservePlayers(users, code, 1);
      return { ok: true, code };
    }
    return { ok: false, status: 503, code: "ROOM_LIMIT", message: "방 코드를 만들지 못했어요." };
  }

  /** Rate-limited existence check before touching a room (join / invite preview / socket). */
  async check(client: string, code: string, kind: "join" | "peek"): Promise<Verdict> {
    if (this.limited(`${kind}:${client}`, kind === "join" ? this.config.joinPerMinute : this.config.joinPerMinute * 4))
      return { ok: false, status: 429, code: "RATE_LIMITED", message: "잠시 후 다시 시도해 주세요." };
    if (!this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) return { ok: false, status: 404, code: "ROOM_NOT_FOUND", message: "방을 찾을 수 없어요. 초대 코드를 확인해 주세요." };
    return { ok: true };
  }

  private playingConflict(users: string[], code?: string): Extract<Verdict, { ok: false }> | null {
    if (new Set(users).size !== users.length) return { ok: false, status: 409, code: "DUPLICATE", message: "같은 계정은 한 좌석에서만 경기할 수 있어요." };
    for (const id of users) {
      const active = this.sql.exec<{ code: string }>("SELECT code FROM playing_users WHERE user_id = ?", id).toArray()[0];
      if (active && active.code !== code) return { ok: false, status: 409, code: "IN_MATCH", message: "이미 다른 온라인 경기에 참가 중인 계정이 있어요." };
    }
    return null;
  }

  private reservePlayers(users: string[], code: string, matchNo: number) {
    reserve(this.sql as unknown as ReservationSql, users, code, matchNo, Date.now());
  }

  /** PR118-03: before refusing with IN_MATCH, drop reservations their room no longer holds. */
  private clearStaleReservations(users: string[], except?: string): Promise<boolean> {
    return clearStaleReservations(this.sql as unknown as ReservationSql, users, (code, userId, matchNo) => this.env.ROOMS.get(this.env.ROOMS.idFromName(code)).holdsAccount(userId, matchNo), Date.now(), except);
  }

  async releaseMatch(code: string, matchNo: number) {
    this.sql.exec("DELETE FROM playing_users WHERE code = ? AND match_no = ?", code, matchNo);
  }

  /**
   * One more match in an existing room (rematch). Shares the daily cap with room creation, so the
   * daily budget still bounds this service's share of the free plan; no new room code or object.
   */
  async allocateMatch(code: string, matchNo: number, weight: number, users: string[] = []): Promise<Verdict> {
    const first = this.allocateMatchOnce(code, matchNo, weight, users);
    if (first.ok || first.code !== "IN_MATCH" || !(await this.clearStaleReservations(users, code))) return first;
    return this.allocateMatchOnce(code, matchNo, weight, users);
  }

  private allocateMatchOnce(code: string, matchNo: number, weight: number, users: string[]): Verdict {
    const units = Math.max(0, Math.min(10, Math.floor(weight)));
    return this.storage.transactionSync(() => {
      if (!this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length)
        return { ok: false, status: 404, code: "ROOM_NOT_FOUND", message: "방을 찾을 수 없어요." };
      const conflict = this.playingConflict(users, code);
      if (conflict) return conflict;
      const reserved = this.sql.exec<{ units: number }>("SELECT units FROM match_budget WHERE code = ? AND match_no = ?", code, matchNo).toArray()[0]?.units ?? 0;
      // If a retry includes more seats, reserve only the additional units. A smaller roster
      // can still start using the units previously reserved for this logical match.
      const extra = units - reserved;
      if (extra <= 0) {
        this.reservePlayers(users, code, matchNo);
        return { ok: true };
      }
      const day = Math.floor(Date.now() / 86_400_000);
      const today = this.sql.exec<{ rooms: number }>("SELECT rooms FROM daily WHERE day = ?", day).toArray()[0]?.rooms ?? 0;
      if (today + extra > this.config.dailyRoomLimit)
        return { ok: false, status: 503, code: "DAILY_LIMIT", message: "오늘은 온라인 경기를 더 할 수 없어요. 내일 다시 시도해 주세요." };
      this.sql.exec("INSERT INTO daily (day, rooms) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET rooms = rooms + ?", day, extra, extra);
      this.sql.exec("INSERT INTO match_budget (code, match_no, units) VALUES (?, ?, ?) ON CONFLICT(code, match_no) DO UPDATE SET units = excluded.units", code, matchNo, units);
      this.reservePlayers(users, code, matchNo);
      return { ok: true };
    });
  }

  /** Generic in-memory rate limit for account routes (no storage writes). */
  async hit(key: string, perMinute: number): Promise<boolean> {
    return this.limited(key, perMinute);
  }

  /** DOMAIN-2 (D-694): park / take an opaque encrypted blob (ten minutes, once). */
  async moveSave(blob: string, client: string): Promise<string | null> {
    return saveMove(this.sql, blob, Date.now(), client);
  }
  async moveTake(id: string): Promise<string | null> {
    return takeMove(this.sql, id, Date.now());
  }

  /** A room's spectate id (one row per room that ever allowed spectators; removed with the room). */
  async registerSpectate(code: string, sid: string) {
    if (!this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) throw Error("room not found");
    this.sql.exec("INSERT INTO spectate_ids (sid, code) VALUES (?, ?) ON CONFLICT(sid) DO NOTHING", sid, code);
    const row = this.sql.exec<{ code: string }>("SELECT code FROM spectate_ids WHERE sid = ?", sid).toArray()[0];
    if (row?.code !== code) throw Error("spectate id taken");
  }

  /** Rate-limited lookup of a spectate id (watch links, the public list). Never reveals the code to the caller's client. */
  async resolveSpectate(client: string, sid: string): Promise<(Verdict & { code?: string })> {
    if (this.limited(`peek:${client}`, this.config.joinPerMinute * 4)) return { ok: false, status: 429, code: "RATE_LIMITED", message: "잠시 후 다시 시도해 주세요." };
    const row = this.sql.exec<{ code: string }>("SELECT s.code AS code FROM spectate_ids s JOIN rooms r ON r.code = s.code WHERE s.sid = ?", sid).toArray()[0];
    return row ? { ok: true, code: row.code } : { ok: false, status: 404, code: "ROOM_NOT_FOUND", message: "경기를 찾을 수 없어요." };
  }

  async release(code: string) {
    this.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM spectate_ids WHERE code = ?", code);
      this.sql.exec("DELETE FROM match_budget WHERE code = ?", code);
      this.sql.exec("DELETE FROM match_allocations WHERE code = ?", code);
      this.sql.exec("DELETE FROM playing_users WHERE code = ?", code);
      this.sql.exec("DELETE FROM rooms WHERE code = ?", code);
    });
  }

  async liveCodes() {
    return this.sql.exec<{ code: string }>("SELECT code FROM rooms").toArray().map((row) => row.code);
  }

  async count() {
    return this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM rooms").one().n;
  }

  /** Rooms created today (UTC) and the cap — for operations checks. */
  async usage() {
    const day = Math.floor(Date.now() / 86_400_000);
    const today = this.sql.exec<{ rooms: number }>("SELECT rooms FROM daily WHERE day = ?", day).toArray()[0]?.rooms ?? 0;
    return { roomsToday: today, dailyRoomLimit: this.config.dailyRoomLimit, liveRooms: await this.count(), maxRooms: this.config.maxRooms };
  }

  /** Every 6 hours: forget room codes past retention (their rooms delete themselves) and old day counters. */
  async alarm() {
    const now = Date.now();
    this.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM rooms WHERE created_at < ?", now - this.config.maxAgeMs - 3600_000);
      this.sql.exec("DELETE FROM match_budget WHERE code NOT IN (SELECT code FROM rooms)");
      this.sql.exec("DELETE FROM playing_users WHERE code NOT IN (SELECT code FROM rooms)");
      this.sql.exec("DELETE FROM match_allocations WHERE code NOT IN (SELECT code FROM rooms)");
      this.sql.exec("DELETE FROM spectate_ids WHERE code NOT IN (SELECT code FROM rooms)");
    });
    sweepMove(this.sql, now);
    this.sql.exec("DELETE FROM daily WHERE day < ?", Math.floor(now / 86_400_000) - 2);
    await this.ctx.storage.setAlarm(now + 6 * 3600_000);
  }
}


/* ---------------------------------------------------------------- accounts ---------------------------------------------------------------- */

/** What the page sees of a grant (no user id, no fingerprint). */
const publicGrant = (g: GrantRecord) => ({ txId: g.txId, source: g.source, coins: g.coins, gems: g.gems, items: g.items, label: g.label, status: g.status, createdAt: g.createdAt, expiresAt: g.expiresAt });
/** Operations counters of C5 grants (no ids): count and coins / gems per source. */
/** ANALYTICS-1 (D-606): coins / gems / quests / achievements paid by a verified offline game (was: only the count of games). */
function offlineIssueCounts(grants: readonly { kind: string; coins: number; gems: number; key: string }[]): [string, number][] {
  const coins = grants.reduce((a, g) => a + g.coins, 0), gems = grants.reduce((a, g) => a + g.gems, 0);
  return ([
    ["econ.coins", coins], ["econ.gems", gems], ["offline.econ.coins", coins], ["offline.econ.gems", gems],
    ["quest.done", grants.filter((g) => g.kind === "quest").length],
    ["achievement.unlock", grants.filter((g) => g.kind === "achievement").length],
  ] as [string, number][]).filter(([, n]) => n > 0);
}
function grantCounts(grants: readonly GrantRecord[]): [string, number][] {
  const out = new Map<string, number>();
  const add = (k: string, n: number) => n > 0 && out.set(k, (out.get(k) ?? 0) + n);
  for (const g of grants) {
    add(`grant.${g.source}`, 1);
    add(`grant.${g.source}.coins`, g.coins);
    add(`grant.${g.source}.gems`, g.gems);
    add("econ.coins", g.coins);
    add("econ.gems", g.gems);
  }
  return [...out];
}

/** One account (Phase 4): profile, hashed sessions, match records. Addressed by `idFromName(userId)`. */
/** How often a pending referral payout is retried. */
const REFERRAL_RETRY_MS = 15 * 60_000;

export class UserStore extends DurableObject<Env> implements UserApi {
  private store: AccountStore;
  private econ: EconomyStore;
  private grants: RewardGrants;
  private retention: RetentionStore;
  private onboarding: OnboardingStore;
  private referral: ReferralStore;
  private friends: FriendStore;
  private cleanup: CleanupQueue;
  /** SEC-1 2차 INT-7: admin-index / board jobs in a table an older Worker never reads (rollback-safe). */
  private extCleanup: CleanupQueue;
  private member: MemberOps;
  private dailyStore: DailyPlayStore;
  private presenceState = new Presence();
  private socialStore: SocialStore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.socialStore = new SocialStore(ctx.storage.sql as unknown as SocialSql);
    this.store = new AccountStore(ctx.storage.sql as unknown as Sql);
    this.member = new MemberOps(ctx.storage.sql as unknown as MemberSql);
    this.dailyStore = new DailyPlayStore(this.econSql() as unknown as DailySql);
    this.econ = new EconomyStore(this.econSql());
    // C5-CORE + AR-1 sources can pay (operator, suggestion, redeem codes need the admin switches; daily content: off)
    this.grants = new RewardGrants(this.econSql(), this.econ, { enabled: this.grantSources() });
    this.retention = new RetentionStore(this.econSql(), this.grants);
    this.onboarding = new OnboardingStore(this.econSql(), this.grants);
    this.referral = new ReferralStore(this.econSql(), this.grants);
    this.friends = new FriendStore(this.econSql() as unknown as FriendSql);
    this.cleanup = new CleanupQueue(ctx.storage.sql as unknown as Sql);
    this.extCleanup = new CleanupQueue(ctx.storage.sql as unknown as Sql, EXT_CLEANUP_TABLE);
    ctx.blockConcurrencyWhile(async () => {
      this.store.init();
      this.econ.init();
      this.grants.init();
      this.retention.init();
      this.onboarding.init();
      this.referral.init();
      this.friends.init();
      this.cleanup.init();
      this.extCleanup.init();
      this.member.init();
      this.dailyStore.init();
    });
  }
  /* ------------------------------------------------- 오늘의 요트 (LIVE-1): member side ------------------------------------------------- */
  private dailyNow = dailyClock(this.env);
  private dailyBoard(date: string) {
    return this.env.DAILY_BOARDS.get(this.env.DAILY_BOARDS.idFromName(boardName(DAILY_RULES, date)));
  }
  private dailyKey(date: string) {
    const secrets = dailySecrets(this.env);
    if (!secrets.ok) throw Error("daily secret configuration");
    return dayKeyFor(secrets.secretFor(date), date);
  }
  private dailyLimits() {
    // OWNER-FEEDBACK-1216: one official challenge a day, no same-day practice (the DAILY_PRACTICE_PER_DAY variable is no longer read).
    return { practicePerDay: 0, extras: dailyExtrasOn(this.env) ? 2 : 0 };
  }
  /**
   * After a finished official attempt (retried on later calls): 1) the ranking board, 2) the C5
   * continuous-activity report (`dailyContentDone`, present once C5 is merged; a no-op before). Each step
   * is marked done on its own. Practice / archive / puzzles never get here.
   */
  private async dailyFlush() {
    const p = this.store.profile();
    if (!p) return;
    await flushPending(this.dailyStore, {
      // defence in depth: the stored state must be exactly what its own log replays to
      verify: (state, date) => verifyState(state, this.dailyKey(date)),
      onVerifyFailed: () => console.error("DAILY_VERIFY_FAILED"),
      // D-141: no ranking — a finished official attempt only counts toward the day's completion statistics
      // (one counter row; no nickname, score or account id is written to the shared board)
      board: async (a) => {
        const board = this.dailyBoard(a.date);
        const score = Math.max(0, Math.floor(Number(a.score) || 0));
        const rankingOn = this.env.DAILY_RANKING === "on" && a.ranked;
        // DAILY-REWARD-1: flat coins for a finished, server-verified free challenge (a throw keeps it pending; the tx id makes the retry safe)
        await this.payDailyChallenge(a.date, a.mode);
        // DAILY-2: with the ranking on, the official result is the "first" row and every finished attempt can raise the "best" row
        if (a.mode === "official") {
          this.dailyQuestEvent(`dq:${a.date}`, { type: "dy", endedAt: Date.now(), score });
          await board.count("completed");
          await board.count(`score.${Math.floor(score / 25) * 25}`); // anonymous distribution for the operator report
          await board.count("score.sum", score);
          // DAILY-NEXT-1: never write a row to a day that is already closed (no retroactive registration of old records)
          if (rankingOn && dayPhase(a.date, this.dailyNow()) !== "closed") await board.submit(entryFrom(p.userId, p.nickname, a.state, a.finishedAt, this.dailyStore.rangeFor(a.date, a.mode)));
        }
        if (rankingOn && dailyExtrasOn(this.env)) await board.submitBest(entryFrom(p.userId, p.nickname, a.state, a.finishedAt, this.dailyStore.rangeFor(a.date, a.mode)));
      },
      // C5 (#140) adds UserStore.dailyContentDone; until then the sink is absent and this is a no-op
      activity: async (a) => {
        await reportCompletion(this as unknown as Partial<DailyContentSink>, activityFor({ mode: "official", status: "finished", finishedAt: a.finishedAt }, p.userId, a.date, DAILY_RULES, a.score, a.ranked));
      },
    });
  }
  /** Flat coins per finished free challenge, once per (account, date, mode). Never for practice or ad attempts. */
  private async payDailyChallenge(date: string, mode: string) {
    if (!DAILY_REWARDS_APPROVED || !this.retentionOn || !Object.hasOwn(DAILY_CHALLENGE_REWARDS, mode)) return;
    const p = this.store.profile();
    if (!p) return;
    const now = Date.now();
    if (this.member.standing(now).suspended) return;
    this.welcome(now);
    const coins = DAILY_CHALLENGE_REWARDS[mode as keyof typeof DAILY_CHALLENGE_REWARDS];
    const r = this.grants.issue(p.userId, { txId: `daily-challenge:${date}:${mode}`, source: "daily-content", coins, gems: 0, policyVersion: DAILY_REWARD_POLICY, label: mode === "official" ? "오늘의 도전 완료" : "오늘의 도전 추가 완료", actor: "system", delivery: "direct" }, now);
    if (r.ok && !r.duplicate) await Promise.all([...grantCounts([r.record]), [`daily.challenge.reward.${mode}`, 1] as [string, number]].map(([k, n]) => this.hub().count(k, n))).catch(() => undefined);
    if (mode === "official") await this.onboardingEvent("daily");
  }
  async dailyStart(date: string, mode: DailyMode) {
    const p = this.store.profile();
    if (!p) return { ok: false as const, status: 404, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    if (!isDailyDate(date)) return { ok: false as const, status: 400, code: "INVALID_COMMAND", message: "잘못된 날짜예요." };
    const now = this.dailyNow();
    // SEC-1 2차 DLY-3: only an OPEN day admits a new official participant (no board object, no participant row
    // for future, grace or closed dates — the store then answers DAILY_NOT_OPEN / DAILY_CLOSED as before)
    if (mode === "official" && dayPhase(date, now) === "open" && !this.dailyStore.attempt(date, "official", now)) {
      if (this.dailyUsedBeforeRejoin(date, now)) return { ok: false as const, status: 409, code: "DAILY_USED", message: "오늘의 공식 도전은 이미 했어요. 내일 다시 도전해 주세요." };
      const limit = Number(this.env.DAILY_PARTICIPANT_LIMIT ?? 500);
      const admitted = await this.dailyBoard(date).admit(p.userId, Number.isInteger(limit) && limit > 0 ? limit : 500, now);
      if (!admitted.ok) return { ok: false as const, status: 503, code: "DAILY_FULL", message: "오늘의 요트 참가 인원이 가득 찼어요. 내일 다시 도전해 주세요." };
    }
    const ranked = rankEligible(p.createdAt, date, this.env.DAILY_NEW_ACCOUNTS_RANKED === "on");
    const r = this.dailyStore.start(date, mode, this.dailyKey(date), now, { ranked, limits: this.dailyLimits() });
    if (r.ok && r.created && mode === "practice") await this.dailyBoard(date).count("practice").catch(() => undefined);
    if (r.ok && r.created) await this.hub().count(`daily.${mode}.started`).catch(() => undefined);
    return r;
  }
  /** DLY-2: an official challenge of this date was taken before a deletion of this account (still open). */
  private dailyUsedBeforeRejoin(date: string, now: number) {
    if (!this.ctx.storage.sql.exec<{ n: number }>("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'daily_used'").toArray()[0].n) return false;
    return this.ctx.storage.sql.exec("SELECT 1 FROM daily_used WHERE date = ? AND closes_at > ?", date, now).toArray().length > 0;
  }
  async dailyAct(date: string, mode: DailyMode, seq: unknown, step: unknown) {
    if (!this.store.profile()) return { ok: false as const, status: 404, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    if (!isDailyDate(date)) return { ok: false as const, status: 400, code: "INVALID_COMMAND", message: "잘못된 날짜예요." };
    const r = this.dailyStore.act(date, mode, seq, step, this.dailyKey(date), this.dailyNow());
    if (r.ok && r.finished) {
      if (mode === "official") await this.dailyFlush();
      await this.hub().count(`daily.${mode}.completed`).catch(() => undefined);
    }
    return r;
  }
  async dailyAttempt(date: string, mode: DailyMode) {
    await this.dailyFlush();
    return isDailyDate(date) ? this.dailyStore.attempt(date, mode, this.dailyNow()) : null;
  }
  /** SEC-1 2차 INT-5: GET /api/daily/today reads in one call (same answers as the separate RPCs). */
  async dailyToday(date: string, puzzleIds: string[]) {
    await this.dailyFlush();
    const now = this.dailyNow();
    const ok = isDailyDate(date);
    return {
      official: ok ? this.dailyStore.attempt(date, "official", now) : null,
      practice: ok ? this.dailyStore.attempt(date, "practice", now) : null,
      extra1: ok ? this.dailyStore.attempt(date, "extra1", now) : null,
      extra2: ok ? this.dailyStore.attempt(date, "extra2", now) : null,
      practiceLeft: await this.dailyPracticeLeft(date),
      puzzleResults: this.dailyStore.puzzleResults(puzzleIds.slice(0, 10)),
      visibility: this.dailyStore.visibility(),
    };
  }
  async dailyPracticeLeft(date: string) {
    const used = (this.ctx.storage.sql.exec<{ games: number }>("SELECT games FROM daily_practice WHERE date = ?", date).toArray()[0]?.games ?? 0);
    return Math.max(0, this.dailyLimits().practicePerDay - used);
  }
  async dailyHistory() {
    await this.dailyFlush();
    return { ...this.dailyStore.history(this.dailyNow()), puzzles: this.dailyStore.puzzleSummary(), visibility: this.dailyStore.visibility() };
  }
  async dailyVisibility(v?: Visibility) {
    return v ? this.dailyStore.setVisibility(v) : this.dailyStore.visibility();
  }
  /** SEC-1 2차 SOC-3: is any of these accounts blocked by me, or blocking me? (one call, both directions) */
  async blockedWithAny(ids: string[]) {
    if (!this.store.exists() || !ids.length) return false;
    const list = ids.slice(0, 32);
    const marks = list.map(() => "?").join(",");
    return this.ctx.storage.sql.exec(`SELECT 1 FROM fr_blocks WHERE user_id IN (${marks}) UNION SELECT 1 FROM fr_blocked_by WHERE user_id IN (${marks}) LIMIT 1`, ...list, ...list).toArray().length > 0;
  }
  /** Accounts hidden from me in daily lists: those I block and those who block me. Internal ids only. */
  async dailyHidden() {
    return this.ctx.storage.sql.exec<{ user_id: string }>("SELECT user_id FROM fr_blocks UNION SELECT user_id FROM fr_blocked_by").toArray().map((r) => r.user_id);
  }
  async dailyFriendIds() {
    return this.friends.friendIds();
  }
  async dailyPuzzleResults(ids: string[]) {
    return this.dailyStore.puzzleResults(ids.slice(0, 10));
  }
  /** QUEST-ACHIEVE-EXPAND-1: hand a finished official challenge / a correct puzzle answer to the quests and achievements (once per key; never throws). */
  private dailyQuestEvent(key: string, event: DailyEvent) {
    try {
      const p = this.store.profile();
      if (!p || !this.economyOn || this.member.standing(event.endedAt).suspended) return;
      this.welcome(event.endedAt);
      this.econ.applyDailyEvent(p.userId, key, event, Date.now());
    } catch (e) {
      console.error("DAILY_QUEST_EVENT_FAILED", e instanceof Error ? e.message : String(e));
    }
  }
  async dailyRetryInfo(date: string, ids: string[]) {
    return this.dailyStore.retryInfo(date, ids);
  }
  async dailyRetryStart(date: string, puzzleId: string, perDay: number) {
    return this.dailyStore.retryStart(date, puzzleId, crypto.randomUUID(), Date.now(), perDay);
  }
  async dailyRetryForfeit(date: string, puzzleId: string) {
    return this.dailyStore.retryForfeit(date, puzzleId, Date.now());
  }
  async dailyRetryClaim(puzzleId: string, ticket: string, minWatchMs: number) {
    return this.dailyStore.retryClaim(puzzleId, ticket, Date.now(), minWatchMs);
  }
  async dailyAnswer(date: string, result: PuzzleResult): Promise<{ result: PuzzleResult; first: boolean; retried?: boolean; reward: PuzzleReward | null }> {
    // PUZZLE-SEAL-1: this object runs in its own isolate, so it opens the day itself before looking puzzles up
    const seal = dailySecrets(this.env);
    if (seal.ok) await openPuzzleDay(date, seal.secretFor);
    const stored = this.dailyStore.answerPuzzle(date, result);
    if (stored.result.correct && !stored.result.puzzleId.startsWith("rerun:")) {
      const ids = puzzlesOf(date).map((x) => x.id);
      const clear = ids.length > 0 && !ids.some((i) => i.startsWith("rerun:")) && this.dailyStore.puzzleResults(ids).filter((r) => r.correct).length === ids.length;
      this.dailyQuestEvent(`pz:${date}:${stored.result.puzzleId}`, { type: "pz", endedAt: Date.now(), clear });
    }
    // DAILY-REWARD-1: only the FIRST answer of a puzzle is graded for the record, so only a correct first answer can pay
    // (a retry of the same answer re-runs the idempotent grant, so a failed payout heals; a paid one is a duplicate)
    const paid = stored.result.correct ? this.payDailyPuzzle(date, stored.result.puzzleId) : null;
    if (stored.result.correct && !stored.result.puzzleId.startsWith("rerun:")) await this.onboardingEvent("puzzle");
    // OPS counters (no account id): clears and coins per level, all-clears, and the shared `grant.daily-content.*` issuance counters
    if (stored.first) await this.hub().count(`daily.puzzle.${stored.result.correct ? "clear" : "miss"}.${puzzleById(stored.result.puzzleId)?.level ?? "unknown"}`).catch(() => undefined);
    if (stored.retried) await this.hub().count(`daily.puzzle.retry.${stored.result.correct ? "clear" : "miss"}`).catch(() => undefined);
    if (paid?.records.length) await Promise.all([...grantCounts(paid.records), ...(paid.reward.allClear ? [["daily.puzzle.allclear", 1] as [string, number]] : [])].map(([k, n]) => this.hub().count(k, n))).catch(() => undefined);
    return { ...stored, reward: paid ? paid.reward : null };
  }
  /**
   * First-correct coins per (account, date, level) through the one C5 grant writer: a deterministic tx id makes a retry or a
   * second correct answer of the same level (an extra / ad attempt) a duplicate, so nothing is paid twice. Re-run puzzles,
   * suspended accounts and an off economy pay nothing. A failure never loses the answer.
   */
  private payDailyPuzzle(date: string, puzzleId: string): { reward: PuzzleReward; records: GrantRecord[] } | null {
    if (!DAILY_REWARDS_APPROVED || !this.retentionOn || puzzleId.startsWith("rerun:")) return null;
    const p = this.store.profile();
    const pz = puzzleById(puzzleId);
    if (!p || !pz) return null;
    const now = Date.now();
    if (this.member.standing(now).suspended) return null;
    const level = pz.level as PuzzleLevel;
    const records: GrantRecord[] = [];
    const pay = (txId: string, coins: number, label: string) => {
      const r = this.grants.issue(p.userId, { txId, source: "daily-content", coins, gems: 0, policyVersion: DAILY_REWARD_POLICY, label, actor: "system", delivery: "direct" }, now);
      if (r.ok && !r.duplicate) records.push(r.record);
      return r.ok && !r.duplicate ? coins : 0;
    };
    try {
      this.welcome(now);
      const ids = puzzlesOf(date).map((x) => x.id);
      // PUZZLE-4: a second puzzle of the same level pays under its own tx id (`<level>2`); the first keeps the original id, so earlier days never change
      const nth = puzzlesOf(date).filter((x) => x.level === pz.level).findIndex((x) => x.id === puzzleId);
      const coins = pay(`daily-puzzle:${date}:${level}${nth > 0 ? nth + 1 : ""}`, DAILY_PUZZLE_REWARDS[level], `오늘의 퍼즐 ${LEVEL_LABELS[level]} 정답${nth > 0 ? ` ${nth + 1}` : ""}`);
      const all = (ids.length === 3 || ids.length === 4) && !ids.some((i) => i.startsWith("rerun:")) && this.dailyStore.puzzleResults(ids).filter((r) => r.correct).length === ids.length;
      const allClear = all ? pay(`daily-puzzle:${date}:all`, DAILY_PUZZLE_REWARDS.allClear, "오늘의 퍼즐 전체 클리어") : 0;
      return coins || allClear ? { reward: { coins, allClear }, records } : null;
    } catch (e) {
      console.error("DAILY_PUZZLE_REWARD_FAILED", e instanceof Error ? e.message : String(e));
      return null;
    }
  }
  async dailyLog(date: string) {
    return this.dailyStore.log(date, "official");
  }
  /* ---------------------------------------------- friends (I/J): one generic RPC over FriendStore ---------------------------------------------- */
  private static FR_OPS = new Set(["code", "setCode", "spend", "isFriend", "isBlocking", "relation", "friendIds", "peerId", "lists", "canRequest", "recordOutgoing", "addFriend", "removeFriend", "cancelOutgoing", "declineIncoming", "dropIncoming", "incomingPeer", "block", "unblock", "receiveRequest", "outgoingDeclined", "incomingCancelled", "blockedBy", "unblockedBy", "acceptedBy", "forget", "forgetMany", "retiredCodes", "residuePairs", "refresh", "receiveInvite", "invites", "takeInvite", "inboxCount", "friendPeers", "takeInviteFrom", "dropInvite", "namedPeers", "refreshMany"]);
  async fr(op: string, ...args: unknown[]) {
    if (!UserStore.FR_OPS.has(op)) throw Error("unknown op");
    // an account that does not exist (never created, or deleted) answers neutrally and stores nothing
    if (!this.store.exists()) return ABSENT_ACCOUNT[op];
    // SOC-1: forgetting a deleted account (or blocking / being blocked) also drops my sent invites to it.
    if (op === "forget" || op === "block" || op === "blockedBy") this.socialStore.forgetRecipient(op === "block" ? (args[0] as { userId: string }).userId : String(args[0]));
    return (this.friends as unknown as Record<string, (...a: unknown[]) => unknown>)[op](...args);
  }
  async nickname() {
    return this.store.profile()?.nickname ?? null;
  }
  /* ------------------------------------------- SOC-1: settings, pins, sent invites (SocialStore) ------------------------------------------- */
  private static SOC_OPS = new Set(["settings", "setSettings", "pins", "setPins", "recordSent", "answerSent", "cancelSent", "pendingChallenge", "sent"]);
  private static SOC_ABSENT: Record<string, unknown> = { settings: { presence: "friends", pinsVisibility: "public" }, setSettings: { ok: false, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." }, pins: [], setPins: { ok: false, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." }, cancelSent: null, pendingChallenge: null, sent: [] };
  async social(op: string, ...args: unknown[]) {
    if (!UserStore.SOC_OPS.has(op)) throw Error("unknown op");
    if (!this.store.exists()) return UserStore.SOC_ABSENT[op];
    return (this.socialStore as unknown as Record<string, (...a: unknown[]) => unknown>)[op](...args);
  }
  /** Achievements this account earned (server economy state; empty when the economy is off). */
  async earned(): Promise<string[]> {
    const p = this.store.profile();
    if (!p) return [];
    try {
      return [...this.econ.snapshot(p.userId, Date.now(), 1).state.achievements];
    } catch {
      return [];
    }
  }
  /** Pins this viewer may see: visibility setting, blocks (a blocked viewer sees none), earned only. */
  async showcase(viewer: string | null): Promise<string[]> {
    if (!this.store.exists()) return [];
    if (viewer && this.friends.isBlocking(viewer)) return [];
    const vis = this.socialStore.settings().pinsVisibility;
    if (vis === "private" && viewer !== this.store.profile()?.userId) return [];
    if (vis === "friends" && (!viewer || (!this.friends.isFriend(viewer) && viewer !== this.store.profile()?.userId))) return [];
    return this.socialStore.pins(await this.earned());
  }
  async versus(userId: string) {
    return this.store.exists() ? this.store.versus(userId) : { games: 0, wins: 0, losses: 0, draws: 0 };
  }
  async playedWith(userId: string) {
    return this.store.playedWith(userId);
  }
  /** Friend code at sign-in (SOC-1): new accounts are findable by code at once; existing ones on their next sign-in. */
  private async ensureFriendCode() {
    const p = this.store.profile();
    if (!p || this.friends.code()) return;
    try {
      const code = await this.env.FRIENDS.get(this.env.FRIENDS.idFromName("index")).register(p.userId, p.nickname ?? "이름 없음", this.friends.retiredCodes());
      this.friends.setCode(code);
    } catch {
      /* the friend page registers it later */
    }
  }
  /** Friends' view of this account (memory only, never stored) — only for a viewer this account lists as a friend. */
  async presence(viewer?: string) {
    if (viewer !== undefined && (!this.store.exists() || !this.friends.isFriend(viewer))) return "offline" as const;
    // RA-SO-3: a member who chose "hidden" (while SOCIAL_V2 was on) stays hidden on this per-account path too,
    // which serves friend lists while SOCIAL_V2 is off. (A rollback to the pre-INT-1 Worker cannot honour it.)
    if (viewer !== undefined && this.socialStore.storedHidden()) return "offline" as const;
    return this.presenceState.status(Date.now());
  }
  async ping() {
    this.presenceState.ping(Date.now());
  }
  /**
   * INT-1 (Workers Free): the inbox heartbeat in ONE call — ping + request count + invites + sent invites
   * (was four separate calls to this object per tab per minute). Same answers as the separate operations.
   */
  async inboxBeat(now: number) {
    this.presenceState.ping(now);
    const [box, invites, sent, settings] = await Promise.all([this.fr("inboxCount", now), this.fr("invites", now), this.social("sent", now), this.social("settings")]);
    // RA-SO-2: the stored presence setting travels with the heartbeat to the central presence
    return { box: box as { requests: number; invites: number }, invites: invites as unknown[], sent: sent as unknown[], hidden: (settings as { presence?: string } | null)?.presence === "hidden" };
  }
  async setPlaying(room: string | null) {
    this.presenceState.setPlaying(room, Date.now());
  }
  /** SQLite of this account with an atomic transaction (all of an economy action, or none of it). */
  private depth = 0;
  private econSql(): EconSql {
    const sql = this.ctx.storage.sql;
    return {
      exec: (q: string, ...p: unknown[]) => sql.exec(q, ...(p as SqlStorageValue[])) as unknown as { toArray(): never[] },
      // Re-entrant: an economy action inside the match-record transaction joins it.
      transaction: <T>(fn: () => T) => {
        if (this.depth > 0) return fn();
        this.depth++;
        try {
          return this.ctx.storage.transactionSync(fn);
        } finally {
          this.depth--;
        }
      },
    } as EconSql;
  }
  private get economyOn() {
    return this.env.ECONOMY === "on";
  }
  /** The grant sources this account object may pay: the approved ones, plus `onboarding` only with ONBOARDING=on (ONB-1). */
  private grantSources(): ReadonlySet<GrantSource> {
    const extra: GrantSource[] = [];
    if (this.env.ONBOARDING === "on") extra.push("onboarding");
    if (this.env.REFERRAL === "on") extra.push("referral");
    return extra.length ? new Set([...APPROVED_SOURCES, ...extra]) : APPROVED_SOURCES;
  }
  private get retentionOn() {
    return this.economyOn && this.env.RETENTION === "on";
  }
  private hub() {
    return this.env.HUB.get(this.env.HUB.idFromName("hub"));
  }
  /** Re-joining within 30 days of a deletion: no second new-member grant (only a timestamp is kept). */
  private rejoinBlockedUntil(): number | null {
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS tomb (id INTEGER PRIMARY KEY CHECK (id = 1), deleted_at INTEGER NOT NULL)");
    const row = this.ctx.storage.sql.exec<{ deleted_at: number }>("SELECT deleted_at FROM tomb WHERE id = 1").toArray()[0];
    return row ? row.deleted_at + ECONOMY.rejoinWelcomeCooldownMs : null;
  }
  private welcome(now: number) {
    const p = this.store.profile();
    if (!p || !this.economyOn) return [];
    const g = this.econ.welcome(p.userId, now, this.rejoinBlockedUntil());
    // ANALYTICS-1 (D-606): the new-member grant is paid by whichever call comes first (economy read, a match,
    // a purchase …); it was counted only on the economy read and its coins never reached econ.coins.
    if (g.length) this.ctx.waitUntil(this.hub().countMany([["econ.welcome", 1], ["grant.welcome", 1], ["econ.coins", g.reduce((a, x) => a + x.coins, 0)], ["econ.gems", g.reduce((a, x) => a + x.gems, 0)], ["grant.welcome.coins", g.reduce((a, x) => a + x.coins, 0)], ["grant.welcome.gems", g.reduce((a, x) => a + x.gems, 0)]].filter(([, n]) => (n as number) > 0) as [string, number][]).catch(() => undefined));
    return g;
  }
  /** Economy snapshot (grants the new-member reward on first use). */
  async economy(ledgerLimit?: number) {
    if (!this.economyOn) return { ok: false as const, code: "ECONOMY_OFF", message: "재화 기능은 아직 준비 중이에요." };
    const p = this.store.profile();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    this.welcome(Date.now());
    // ACHIEVE-2 (D-421): one backfill batch per snapshot read until this account's stored records are counted
    if (this.econ.hasEconomy()) this.econ.a2Backfill(p.userId, Date.now());
    return { ok: true as const, snapshot: this.econ.snapshot(p.userId, Date.now(), ledgerLimit) };
  }
  private async econAction<T extends { ok: true; duplicate?: boolean; snapshot: unknown } | { ok: false; code: string; message: string }>(kind: string, fn: (userId: string, now: number) => T, metric?: (r: T & { ok: true; duplicate?: boolean }) => string | (string | [string, number])[] | null) {
    if (!this.economyOn) return { ok: false as const, code: "ECONOMY_OFF", message: "재화 기능은 아직 준비 중이에요." };
    const p = this.store.profile();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    this.welcome(Date.now());
    const before = this.econ.balance();
    const r = fn(p.userId, Date.now());
    if (r.ok && !r.duplicate) {
      const m = metric?.(r as T & { ok: true });
      // ADMIN-1: spending is counted as the balance drop of the action (no ids, privacy-light)
      const after = this.econ.balance();
      const counts: [string, number][] = [...(m === null || m === undefined ? [] : Array.isArray(m) ? m : [m]).map((x): [string, number] => (typeof x === "string" ? [x, 1] : x)),
        ["spend.coins", Math.max(0, before.coins - after.coins)], ["spend.gems", Math.max(0, before.gems - after.gems)]];
      const hub = this.hub();
      await Promise.all(counts.filter(([, n]) => n > 0).map(([k, n]) => hub.count(k, n))).catch(() => undefined);
    }
    void kind;
    return r;
  }
  /** GUEST-I: take one guest wallet (idempotent by guest id; one guest per account for life). */
  async absorbGuest(guestId: string, payload: GuestMergePayload) {
    if (!this.economyOn) return { ok: false as const, code: "ECONOMY_OFF", message: "재화 기능은 아직 준비 중이에요." };
    const p = this.store.profile();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    const r = this.econ.absorbGuest(p.userId, guestId, payload, Date.now());
    // the guest object is released with this account on deletion (same list as /api/me/import)
    if (r.ok) this.store.linkGuest(guestId, Date.now());
    if (r.ok && !r.duplicate) await this.hub().count("guest.merge").catch(() => undefined);
    return r.ok ? { ok: true as const, snapshot: r.snapshot, duplicate: r.duplicate } : r;
  }
  /** OFFLINE-I: tickets for offline play (members). */
  async offlineTickets() {
    if (!this.economyOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    const p = this.store.profile();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    const t = new OfflineTickets(this.econSql());
    t.init();
    return { ok: true as const, tickets: t.issue(Date.now()) };
  }
  async submitOffline(sub: OfflineSubmission) {
    if (!this.economyOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    const p = this.store.profile();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    if (this.member.standing(Date.now()).suspended) return { ok: false as const, code: "SUSPENDED", message: SUSPENDED_MESSAGE };
    this.welcome(Date.now());
    const t = new OfflineTickets(this.econSql());
    t.init();
    const r = submitOffline(this.econSql(), t, this.econ, p.userId, sub, Date.now());
    if (r.ok) await this.hub().countMany([[`offline.${r.reason}`, 1], ...offlineIssueCounts(r.grants)]).catch(() => undefined);
    return r;
  }
  /** BUG-SEED (D-310): void tickets of this account whose game was abandoned on the device (never paid). */
  async releaseOffline(ids: unknown) {
    if (!this.economyOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    if (!this.store.profile()) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    const t = new OfflineTickets(this.econSql());
    t.init();
    return { ok: true as const, released: t.release(ids, Date.now()) };
  }
  /** PR #170 L-E: a verified offline game of the guest wallet this account absorbed (checked and replayed by that guest object). */
  async creditGuestOffline(guestId: string, v: { ticketId: string; mode: OfflineMode; won: boolean; endedAt: number; difficulty?: OfflineDifficulty }) {
    if (!this.economyOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    const p = this.store.profile();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    if (this.econ.absorbedGuest() !== guestId) return { ok: false as const, code: "GUEST_LINKED", message: "이 기기의 게스트 재화는 다른 계정으로 옮겨졌어요." };
    if (this.member.standing(Date.now()).suspended) return { ok: false as const, code: "SUSPENDED", message: SUSPENDED_MESSAGE };
    this.welcome(Date.now());
    const r = this.econ.applyOffline(p.userId, { matchId: v.ticketId, mode: v.mode, won: v.won, endedAt: v.endedAt, difficulty: v.difficulty }, Date.now());
    await this.hub().countMany(offlineIssueCounts(r.grants)).catch(() => undefined);
    return { ok: true as const, ticketId: v.ticketId, reason: r.reason, grants: r.grants, wallet: r.wallet };
  }
  /** Which guest wallet this account absorbed (null = none, also for a deleted account). */
  async absorbedGuestId(): Promise<string | null> {
    return this.economyOn && this.store.profile() ? this.econ.absorbedGuest() : null;
  }
  async canAbsorbGuest(guestId: string) {
    const other = this.econ.absorbedGuest();
    return other === null || other === guestId;
  }
  async buy(itemId: unknown, currency: unknown, requestId: string, quote: Quote = {}) {
    const tier = itemById(itemId)?.tier ?? "unknown";
    return this.econAction("buy", (u, n) => this.econ.buy(u, itemId, currency, requestId, n, quote), () => [`buy.${tier}.${currency === "gems" ? "gems" : "coins"}`, ...(itemById(itemId) ? [`item.${itemById(itemId)!.id}`] : [])]);
  }
  async claimStarter(itemId: unknown) {
    const r = await this.econAction("starter", (u, n) => this.econ.claimStarter(u, itemId, n), () => ["shop.starter"]);
    if (r.ok) await this.onboardingEvent("starter");
    return r;
  }
  async upgrade(itemId: unknown, requestId: string, quote: Quote = {}) {
    return this.econAction("upgrade", (u, n) => this.econ.upgrade(u, itemId, requestId, n, quote), () => {
      const level = itemById(itemId) ? this.econ.owned().get(itemById(itemId)!.id) : undefined;
      return ["upgrade", ...(level ? [`upgrade.level.${level}`] : [])];
    });
  }
  async buySlot(kind: unknown, currency: unknown, requestId: string, quote: Quote = {}) {
    return this.econAction("slot", (u, n) => this.econ.buySlot(u, kind, currency, requestId, n, quote), () => `slot.${kind === "chat" ? "chat" : "emote"}`);
  }
  async setLoadout(loadout: unknown) {
    const r = await this.econAction("loadout", (u, n) => this.econ.setLoadout(u, loadout, n));
    // ONBOARDING-1: any cosmetic slot that differs from the default look counts as "equipped something"
    if (r.ok) {
      const l = r.snapshot.loadout as Record<string, unknown>;
      if (ONBOARDING_EQUIP_SLOTS.some((k) => l[k] !== (DEFAULT_LOADOUT as Record<string, unknown>)[k])) await this.onboardingEvent("equip");
    }
    return r;
  }
  async rerollQuest(index: number | "all", period: "daily" | "weekly" = "daily", expected?: number) {
    return this.econAction("reroll", (u, n) => this.econ.rerollQuest(u, index, n, period, expected), () => "quest.reroll");
  }
  async drawStatus() {
    if (this.env.DICE_DRAW !== "on") return { ok: false as const, code: "ECONOMY_OFF", message: "뽑기는 아직 준비 중이에요." };
    return this.econAction("drawStatus", (userId, now) => ({
      ok: true as const, snapshot: this.econ.snapshot(userId, now), draw: this.econ.drawStatus(now),
    }));
  }
  async draw(pool: DrawPool, requestId: string, quote: Quote = {}) {
    if (this.env.DICE_DRAW !== "on") return { ok: false as const, code: "ECONOMY_OFF", message: "뽑기는 아직 준비 중이에요." };
    return this.econAction("draw", (u, n) => this.econ.draw(u, pool, requestId, n, quote), (r) => {
      const receipt = (r as { receipt?: { hand: string; duplicateCoins: number } }).receipt;
      return ["shop.draw", ...(receipt ? [`draw.hand.${receipt.hand}`, ...(receipt.duplicateCoins ? ["draw.duplicate"] : [])] : [])];
    });
  }
  /** Ledger ↔ balance check (administrator), including the grant records (C5). */
  async verifyLedger() {
    const ledger = this.econ.verify();
    const grants = this.grants.verify();
    return { ...ledger, ok: ledger.ok && grants.ok, grants: grants.grants, problems: [...ledger.problems, ...grants.problems] };
  }

  /* --------------------------------------------- C5 rewards: attendance, streaks, inbox, codes --------------------------------------------- */

  /** `snapshot` on changes only, so the page's wallet updates through the usual economy event. */
  private rewardsView(userId: string, now: number, changed = false) {
    return {
      status: this.retention.status(now),
      inbox: this.grants.inbox(now).map(publicGrant),
      history: this.grants.history(20).map(publicGrant),
      // SEC-1 2차 ECO-2: the reward page coupon form opens only when redeem-code grants may pay (owner approval)
      // AR-1: the source is approved; the form opens only while admin writes and the admin reward policy are both on
      redeem: this.grants.isEnabled("redeem-code") && this.env.ADMIN_WRITES === "on" && !!(this.env.ADMIN_REWARD_POLICY ?? "").trim(),
      wallet: this.econ.balance(),
      ...(changed ? { snapshot: this.econ.snapshot(userId, now) } : {}),
    };
  }
  /** One server-seen mission event: pays what it earns (ONB-1) and counts it (no ids). Never throws into the caller's flow. */
  private async onboardingEvent(id: MissionId): Promise<void> {
    try {
      if (!this.retentionOn || !this.onboarding.enabled) return;
      const p = this.store.profile();
      if (!p) return;
      const now = Date.now();
      if (this.member.standing(now).suspended) return;
      // a deleted-and-rejoined account is inside the re-join cooldown (like the welcome grant): no mission payout until it ends
      if ((this.rejoinBlockedUntil() ?? 0) > now) return;
      this.welcome(now);
      const paid = this.onboarding.event(p.userId, p.createdAt, id, now);
      if (paid.length) await Promise.all([...grantCounts(paid), [`onboarding.mission.${id}`, 1] as [string, number]].map(([k, n]) => this.hub().count(k, n))).catch(() => undefined);
    } catch (e) {
      console.error("ONBOARDING_EVENT_FAILED", id, e instanceof Error ? e.message : String(e));
    }
  }
  /** GET /api/me/onboarding — the checklist (listed even while payouts are off; `enabled` says whether it pays). */
  async onboardingStatus() {
    const gate = this.retentionGate();
    if (gate) return gate;
    const p = this.store.profile()!;
    return { ok: true as const, onboarding: this.onboarding.view(p.createdAt, Date.now()) };
  }
  /** POST /api/me/onboarding/report — a client-side experience (tutorial, shop preview, review). Once per account, inside the 14-day window. */
  async reportOnboarding(id: unknown) {
    const gate = this.retentionGate();
    if (gate) return gate;
    if (!isMissionId(id) || missionDef(id).kind !== "client") return { ok: false as const, code: "INVALID", message: "Unknown mission." };
    const p = this.store.profile()!;
    await this.onboardingEvent(id);
    return { ok: true as const, onboarding: this.onboarding.view(p.createdAt, Date.now()), snapshot: this.econ.snapshot(p.userId, Date.now()) };
  }
  /** The server-held facts about this account the referral rules use. */
  private referralFacts() {
    const p = this.store.profile();
    const completed = this.ctx.storage.sql.exec<{ n: number }>("SELECT count(*) AS n FROM matches WHERE verification = 'server-verified' AND source = 'server'").toArray()[0]?.n ?? 0;
    return { p, completed };
  }
  /** Drive this account's referral link (idempotent; a failure leaves it pending for the alarm). Never throws into the caller's flow. */
  private async driveReferral(): Promise<void> {
    try {
      const p = this.store.profile();
      if (!p || this.member.standing(Date.now()).suspended) return;
      const state = await driveReferral(this.referral, p.userId, Date.now(), async (inviterId) => {
        const r = await (this.env.USERS.get(this.env.USERS.idFromName(inviterId)) as unknown as { referralPay(inviteeId: string): Promise<{ ok: true; amount: number } | { ok: false; code: string }> }).referralPay(p.userId);
        return r;
      });
      if (state) await this.hub().count(`referral.link.${state}`, 1).catch(() => undefined);
    } catch (e) {
      console.error("REFERRAL_DRIVE_FAILED", e instanceof Error ? e.message : String(e));
    }
  }
  /** Inviter side (RPC from the invitee's object): decide and pay once. Eligibility is judged here, with this account's own facts. */
  async referralPay(inviteeId: string): Promise<{ ok: true; amount: number } | { ok: false; code: string }> {
    const { p, completed } = this.referralFacts();
    if (!p) return { ok: false, code: "NO_ACCOUNT" };
    const now = Date.now();
    this.welcome(now);
    const eligible = !this.member.standing(now).suspended && !((this.rejoinBlockedUntil() ?? 0) > now) && inviterProgress(p.createdAt, completed, now).eligible;
    const r = this.referral.payInviter(p.userId, inviteeId, { eligible }, now);
    if (r.ok && !r.duplicate && r.amount > 0) await this.hub().count("referral.inviter.paid", 1).catch(() => undefined);
    return r.ok ? { ok: true, amount: r.amount } : r;
  }
  /** POST /api/me/referral/claim — attach to an inviter (the Worker already verified the code). */
  async claimReferral(inviterId: string) {
    const gate = this.retentionGate();
    if (gate) return gate;
    const { p, completed } = this.referralFacts();
    if (!p) return { ok: false as const, code: "NO_ACCOUNT", message: "No account." };
    if (this.member.standing(Date.now()).suspended) return { ok: false as const, code: "SUSPENDED", message: SUSPENDED_MESSAGE };
    const r = this.referral.attach(p.userId, inviterId, { createdAt: p.createdAt, completedMatches: completed, rejoinBlockedUntil: this.rejoinBlockedUntil() }, Date.now());
    return r.ok ? { ok: true as const, linked: true } : { ok: false as const, code: r.code, message: "Referral not available." };
  }
  /** GET /api/me/referral — this account's own numbers (an invite code is issued by the API layer). */
  async referralStatus() {
    const gate = this.retentionGate();
    if (gate) return gate;
    const { p, completed } = this.referralFacts();
    const now = Date.now();
    const l = this.referral.link(p!.userId);
    // REFERRAL-2: what the screen needs to say when a reward is waiting: my own progress as an inviter, and why my invitee link waits
    const progress = inviterProgress(p!.createdAt, completed, now);
    const wait = l && l.inviter_state === "pending" && l.wait_code ? (l.wait_code === "INVITER_INELIGIBLE" ? "inviter-eligibility" : l.wait_code === "DAILY_LIMIT" ? "inviter-daily-limit" : "retrying") : null;
    return { ok: true as const, enabled: this.referral.enabled, inviteeCoins: REFERRAL.inviteeCoins, stats: this.referral.stats(now), eligibility: progress, link: l ? { state: l.inviter_state, ...(wait ? { wait } : {}) } : null };
  }
  private retentionGate(): { ok: false; code: string; message: string } | null {
    if (!this.retentionOn) return { ok: false, code: "RETENTION_OFF", message: "출석·연속 활동 보상은 아직 준비 중이에요." };
    return this.store.profile() ? null : { ok: false, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
  }
  /** GET /api/me/rewards — status of attendance, activity and weekly streak, the inbox and recent grants. */
  async rewards() {
    const gate = this.retentionGate();
    if (gate) return gate;
    const p = this.store.profile()!;
    const now = Date.now();
    this.welcome(now);
    this.grants.expire(now);
    return { ok: true as const, ...this.rewardsView(p.userId, now) };
  }
  /** POST /api/me/rewards/attendance — once per KST day. */
  async claimAttendance() {
    const gate = this.retentionGate();
    if (gate) return gate;
    const p = this.store.profile()!;
    const now = Date.now();
    this.welcome(now);
    const r = this.retention.claimAttendance(p.userId, now);
    if (!r.ok) return r;
    await Promise.all(grantCounts(r.granted).map(([k, n]) => this.hub().count(k, n))).catch(() => undefined);
    return { ok: true as const, granted: r.granted.map(publicGrant), ...this.rewardsView(p.userId, now, true) };
  }
  /** POST /api/me/rewards/claim — one inbox entry or "all". */
  async claimReward(txId: string | "all") {
    const gate = this.retentionGate();
    if (gate) return gate;
    const p = this.store.profile()!;
    const now = Date.now();
    let claimed: GrantRecord[];
    if (txId === "all") claimed = this.grants.claimAll(now).claimed;
    else {
      const r = this.grants.claim(txId, now);
      if (!r.ok) return r;
      claimed = r.duplicate ? [] : [r.record];
    }
    await Promise.all(grantCounts(claimed).map(([k, n]) => this.hub().count(k, n))).catch(() => undefined);
    return { ok: true as const, granted: claimed.map(publicGrant), ...this.rewardsView(p.userId, now, true) };
  }
  /**
   * POST /api/me/rewards/redeem — redeem codes need the global code directory of ADMIN-1 (#141) and an
   * approved amount; until both exist the route answers REDEEM_OFF and never pays.
   */
  async redeemCode(_code: string) {
    const gate = this.retentionGate();
    if (gate) return gate;
    return { ok: false as const, code: "REDEEM_OFF", message: "교환 코드는 아직 준비 중이에요." };
  }
  /** LIVE-1 (#142) hook: an approved daily content completion counts as an active day (no daily-content coins). */
  async dailyContentDone(activity: DailyContentActivity) {
    if (!this.retentionOn) return [];
    const p = this.store.profile();
    if (!p) return [];
    const now = Date.now();
    // INT-1: a suspended account earns no activity day (the daily API also refuses its writes)
    if (this.member.standing(now).suspended) return [];
    this.welcome(now);
    return this.retention.onDailyContent(p.userId, activity, now).map(publicGrant);
  }
  async ensureAndCode(userId: string, provider: string, clientStateHash: string) {
    const isNew = !this.store.exists();
    if (isNew) {
      // SEC-1 2차 INT-6: sanctions still in force follow a re-join (D-113). Read them BEFORE the account exists
      // and fail closed: if the admin index cannot answer, no account and no login code are created (the user
      // retries), so a re-join during an outage never starts without its suspension.
      // INT-6 (residual): the lookup is read-only (a hub that cannot write still answers it); the sign-up
      // counter is counted only once the account exists, best effort.
      const carried = this.env.ADMIN ? ((await this.admin().op("carriedSanctions", userId, Date.now())) as { id: string; kind: "restrict" | "suspend"; reason: string; until: number | null }[]) : [];
      this.ctx.storage.transactionSync(() => {
        this.store.ensureUser(userId, provider, Date.now());
        for (const c of carried) this.member.applySanction(c, Date.now());
      });
      if (this.env.ADMIN) await this.admin().op("signup", userId, Date.now()).catch(() => undefined);
    } else this.store.ensureUser(userId, provider, Date.now());
    return this.store.createLoginCode(clientStateHash, Date.now());
  }
  async exchange(code: string, clientState: string) {
    const session = await this.store.exchange(code, clientState, Date.now());
    // the alarm removes the session once expired, even if the account never comes back (SEC-04)
    if (session) await this.scheduleAlarm();
    if (session) await this.ensureFriendCode();
    return session;
  }
  // release-guard:auth begin — D-307: any change between these markers is a manual Worker release
  async authenticate(session: string) {
    const ok = await this.store.authenticate(session, Date.now());
    if (ok) this.reportActivity();
    return ok;
  }
  /** ADMIN-1: authentication and sanction standing in one call (enforced by the Worker routes). */
  async authenticateStanding(session: string) {
    const ok = await this.authenticate(session);
    const s = this.member.standing(Date.now());
    return { ok, suspended: s.suspended, restricted: s.restricted, until: s.suspendedUntil ?? s.restrictedUntil };
  }
  // release-guard:auth end
  private admin(): { op(name: string, ...args: unknown[]): Promise<unknown> } {
    return this.env.ADMIN.get(this.env.ADMIN.idFromName("admin")) as unknown as { op(name: string, ...args: unknown[]): Promise<unknown> };
  }
  /**
   * First authenticated request of a KST day queues an activity report; the whole unacknowledged queue
   * (oldest first, one call, one at a time) goes to the admin index and is removed only on success, so a
   * failure is retried at a later request (at most once a minute). The index counts each day once.
   */
  private activitySending = false;
  private activityTriedAt = 0;
  private reportActivity() {
    const p = this.store.profile();
    if (!p || !this.env.ADMIN) return;
    const fresh = this.member.activity(p, Date.now());
    if (this.activitySending || (!fresh && Date.now() - this.activityTriedAt < 60_000)) return;
    const queue = this.member.outbox();
    if (!queue.length) return;
    this.activitySending = true;
    this.activityTriedAt = Date.now();
    this.ctx.waitUntil(this.admin().op("activityBatch", queue satisfies ActivityReport[])
      .then(() => this.member.ack(queue.map((r) => r.day)))
      .catch(() => undefined)
      .finally(() => (this.activitySending = false)));
  }
  /* ------------------------------------------------------------- ADMIN-1 (admin console RPC) ------------------------------------------------------------- */
  /** ANALYTICS-1 (D-607): ledger totals by KST day and kind for the operator's ledger reconciliation (null = no account). */
  async ledgerSummary() {
    if (!this.store.profile()) return null;
    return this.econ.ledgerSummary();
  }
  async adminView() {
    const account = this.store.adminSummary();
    if (!account) return null;
    const now = Date.now();
    const snap = this.econ.snapshot(account.userId, now, 20);
    return {
      account,
      lastActiveDay: this.member.lastActiveDay() === null ? null : new Date(this.member.lastActiveDay()! * 86_400_000).toISOString().slice(0, 10),
      economy: { enabled: this.economyOn, wallet: snap.wallet, items: snap.inventory.length, topItems: [...snap.inventory].sort((a, b) => b.level - a.level).slice(0, 10), achievements: Object.keys(snap.state.achievements ?? {}).length, slots: snap.slots, loadout: snap.loadout, recentLedger: snap.ledger },
      ledger: this.econ.verify(),
      standing: this.member.standing(now),
      sanctions: this.member.sanctions(),
      inbox: this.member.inbox(now, 20),
    };
  }
  async adminRecord(matchId: string) {
    return this.store.exists() ? this.store.adminRecord(matchId) : null;
  }
  /** INT-1: the admin delivery paths on this account (C5 RewardGrants is the only crediting path). */
  private adminGrants(): AdminGrantContext | null {
    const p = this.store.profile();
    return p ? { userId: p.userId, grants: this.grants, member: this.member, transaction: (fn) => this.econSql().transaction(fn), rewardsOn: this.retentionOn } : null;
  }
  async deliver(item: InboxItem) {
    const c = this.adminGrants();
    if (!c) return "absent" as const;
    // a reward needs the economy; a refused grant throws (the admin action fails, nothing is delivered)
    const now = Date.now();
    if (item.coins > 0 || item.gems > 0) {
      if (!this.economyOn) throw new GrantRefused("ECONOMY_OFF", "재화 기능이 꺼져 있어요.");
      this.welcome(now); // a C5 grant needs the account's economy row (same as claim / redeem)
    }
    return deliverAdminItem(c, item, now);
  }
  async revokeItem(id: string, actor?: string) {
    const c = this.adminGrants();
    if (!c) return false;
    // a reward lives in the C5 inbox (txId = mailbox id); a message is hidden in the mailbox
    return revokeAdminItem(c, id, actor && /^u_[A-Za-z0-9_-]{22}$/.test(actor) ? "admin:" + actor : "admin:console", Date.now()); // ECO-5: the revoking administrator
  }
  async applySanction(s: { id: string; kind: "warning" | "nickname_reset" | "restrict" | "suspend"; reason: string; until: number | null }) {
    const p = this.store.profile();
    if (!p) return "absent" as const;
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      if (this.member.applySanction(s, now) && s.kind === "nickname_reset") this.store.resetNickname(now);
    });
    if (s.kind === "nickname_reset") {
      await this.admin().op("nicknameChanged", p.userId, null).catch(() => undefined);
      // FRIEND-SYNC-1: friends' lists and the nickname search stop showing the reset name.
      if (this.friends.code()) await this.env.FRIENDS.get(this.env.FRIENDS.idFromName("index")).rename(p.userId, null).catch(() => undefined);
    }
    return "ok" as const;
  }
  async liftSanction(id: string) {
    return this.store.exists() && this.member.liftSanction(id, Date.now());
  }
  async inbox() {
    const now = Date.now();
    // INT-1: claimable rewards live in the C5 reward inbox (single source); the mailbox lists messages
    return this.store.exists() ? { items: this.member.inbox(now), unclaimed: this.grants.inbox(now).length, read: this.member.readIds() } : { items: [], unclaimed: 0, read: [] };
  }
  /** UI-3: mailbox read state (member state, idempotent). */
  async markRead(ids: unknown) {
    return this.store.exists() ? this.member.markRead(ids, Date.now()) : 0;
  }
  async mySanctions() {
    return this.store.exists() ? this.member.sanctions() : [];
  }
  /** Mailbox claim (compatibility route) = C5 claim of the same txId — one crediting path, never twice. */
  async claim(id: string) {
    const c = this.adminGrants();
    if (!c) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    if (!this.economyOn) return { ok: false as const, code: "ECONOMY_OFF", message: "재화 기능은 아직 준비 중이에요." };
    const now = Date.now();
    this.welcome(now);
    const r = claimAdminItem(c, id, now);
    // ANALYTICS-1 (D-606): this compatibility route credited without counting (the C5 claim route counts)
    if (r.ok && r.fresh) await this.hub().countMany(grantCounts([r.fresh])).catch(() => undefined);
    if (!r.ok) return r;
    const { fresh: _f, ...out } = r;
    return { ...out, snapshot: this.econ.snapshot(c.userId, now) };
  }
  /** Redeem code: a direct C5 grant keyed by the redemption id (`code:<id>[:<n>]`) — a retry never credits twice. */
  async redeemGrant(item: InboxItem) {
    const c = this.adminGrants();
    if (!c) return { ok: false as const, code: "NO_ACCOUNT", message: "계정을 찾을 수 없어요." };
    if (!this.economyOn) return { ok: false as const, code: "ECONOMY_OFF", message: "재화 기능은 아직 준비 중이에요." };
    const now = Date.now();
    this.welcome(now);
    const r = redeemAdminItem(c, item, now);
    if (r.ok && r.fresh) await this.hub().countMany(grantCounts([r.fresh])).catch(() => undefined);
    if (!r.ok) return r;
    const { fresh: _f, ...out } = r;
    return out;
  }
  async me() {
    return this.store.profile();
  }
  async matchReview(matchId: string) {
    return this.store.matchReview(matchId);
  }
  async matchReward(matchId: string) {
    return this.store.matchReward(matchId);
  }
  async records(limit: number) {
    return this.store.records(limit);
  }
  async setNickname(nickname: unknown) {
    const r = this.store.setNickname(nickname, Date.now());
    if (r.ok && this.store.profile()) await this.admin().op("nicknameChanged", this.store.profile()!.userId, r.nickname).catch(() => undefined);
    // Keep the friend search index in step (only for accounts that already have a friend code).
    const p = this.store.profile();
    // `keep`: if the index lost this account's entry, it is restored with the SAME code (never a new one).
    const code = this.friends.code();
    if (r.ok && p && code) await this.env.FRIENDS.get(this.env.FRIENDS.idFromName("index")).register(p.userId, r.nickname, [], code).catch(() => undefined);
    return r;
  }
  async soloRecords(limit: number) {
    return this.store.soloRecords(limit);
  }
  async importSolo(records: SoloRecord[]) {
    return this.store.importSolo(records, Date.now());
  }
  /** REC-SYNC (D-263): one device sync — records, 1인 플레이, local multi-player and kibos in one call. */
  async syncDevice(input: DeviceSync) {
    return this.store.syncDevice(input, Date.now());
  }
  async localRecords(limit: number) {
    return this.store.localRecords(limit);
  }
  async kibo(recordId: string) {
    return this.store.kibo(recordId);
  }
  async importRecords(records: MatchRecord[], source: "device" | "guest-import", guestId: string | null) {
    const result = this.store.importRecords(records, source, Date.now());
    if (guestId && !("error" in result)) this.store.linkGuest(guestId, Date.now());
    return result;
  }
  async logout(session: string) {
    await this.store.logout(session);
  }
  async logoutAll() {
    this.store.logoutAll();
  }
  /**
   * Delete everything this account stores; returns linked guest ids so their claims can be released.
   *
   * C4.2 (SEC-03): in ONE transaction (nothing else can run on this object in between) the account's
   * tables are dropped and a cleanup queue is written: every account holding a row about this one
   * (friends, requests both ways, blocks either way) is told to forget this generation, and the global
   * friend-code index drops its code. The queue is worked through at once and retried from the alarm.
   * Kept afterwards: the deletion time (30-day re-join grant cooldown), the retired friend code (so a
   * re-join is never handed it again) and the pending queue — no nickname, record, session or relation.
   */
  async deleteAccount() {
    const guests = this.store.exists() ? this.store.guests() : [];
    // LIVE-1: the member's daily results leave every board they are on (best effort, before the tables go)
    const dailyDates = this.store.exists() ? (this.dailyStore.history(Date.now(), 400).records.map((r) => r.date)) : [];
    const dailyOwner = this.store.profile()?.userId;
    if (dailyOwner) await Promise.all(dailyDates.map((d) => this.dailyBoard(d).remove(dailyOwner).catch(() => undefined)));
    // SEC-1 2차 DLY-2: dates whose official challenge was already taken and that are still open — a re-join on
    // the same day must not get a second official attempt with dice already seen. Dates only, in the deletion
    // record this object already keeps (no id, score or log), and useless once the day closes.
    const usedDays = this.store.exists() ? this.ctx.storage.sql.exec<{ date: string }>("SELECT DISTINCT date FROM daily_attempts WHERE mode = 'official'").toArray().map((r) => r.date).filter((d) => closesAt(d) > this.dailyNow()) : [];
    const owner = this.store.profile()?.userId ?? null;
    const plan = owner ? this.friends.deletionPlan() : { code: null, peers: [] };
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    const keep = new Set(["tomb", "acct_cleanup", EXT_CLEANUP_TABLE, "fr_retired", "daily_used"]);
    this.ctx.storage.transactionSync(() => {
      const tables = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").toArray().map((r) => r.name);
      for (const t of tables) if (!keep.has(t) && !t.startsWith("_cf_") && !t.startsWith("sqlite_")) sql.exec(`DROP TABLE IF EXISTS "${t.replace(/"/g, '""')}"`);
      sql.exec("CREATE TABLE IF NOT EXISTS tomb (id INTEGER PRIMARY KEY CHECK (id = 1), deleted_at INTEGER NOT NULL)");
      sql.exec("INSERT OR REPLACE INTO tomb (id, deleted_at) VALUES (1, ?)", now);
      sql.exec("CREATE TABLE IF NOT EXISTS fr_retired (code TEXT PRIMARY KEY, at INTEGER NOT NULL)");
      if (plan.code) sql.exec("INSERT OR IGNORE INTO fr_retired (code, at) VALUES (?, ?)", plan.code, now);
      sql.exec("CREATE TABLE IF NOT EXISTS daily_used (date TEXT PRIMARY KEY, closes_at INTEGER NOT NULL)");
      sql.exec("DELETE FROM daily_used WHERE closes_at <= ?", this.dailyNow());
      for (const d of usedDays) sql.exec("INSERT OR IGNORE INTO daily_used (date, closes_at) VALUES (?, ?)", d, closesAt(d));
      this.cleanup.init();
      this.extCleanup.init();
      // ADMIN-1/FEEDBACK-1 (D-114): the admin index and the board are cleanup targets too — durable, retried,
      // generation-safe (they act only on data from before `now`). SEC-1 2차 INT-7: they go to their own queue
      // table, because the pre-INT-1 Worker (a rollback target) would treat "@admin"/"@board" as account ids,
      // get a neutral answer from a non-existent account and mark the job done without doing it.
      if (owner) {
        if (plan.code || plan.peers.length) this.cleanup.enqueue(owner, [INDEX_TARGET, ...plan.peers], plan.code, now);
        this.extCleanup.enqueue(owner, [ADMIN_TARGET, BOARD_TARGET], plan.code, now);
      }
    });
    // Fresh, empty objects over the (re-created) empty tables; presence is forgotten too.
    this.store = new AccountStore(sql as unknown as Sql);
    this.store.init();
    this.econ = new EconomyStore(this.econSql());
    this.econ.init();
    // SEC-1 2차 ECO-1: the C5 stores too (their tables were dropped, and they hold the old EconomyStore)
    this.grants = new RewardGrants(this.econSql(), this.econ, { enabled: this.grantSources() });
    this.grants.init();
    this.retention = new RetentionStore(this.econSql(), this.grants);
    this.retention.init();
    this.onboarding = new OnboardingStore(this.econSql(), this.grants);
    this.onboarding.init();
    this.referral = new ReferralStore(this.econSql(), this.grants);
    this.referral.init();
    this.friends = new FriendStore(this.econSql() as unknown as FriendSql);
    this.friends.init();
    this.socialStore.reset();
    this.presenceState = new Presence();
    this.member = new MemberOps(sql as unknown as MemberSql);
    this.member.init();
    this.dailyStore = new DailyPlayStore(this.econSql() as unknown as DailySql);
    this.dailyStore.init();
    // friends stop seeing this account at once (memory + stored playing / hidden rows)
    await this.env.FRIENDS.get(this.env.FRIENDS.idFromName("index")).forgetPresence(owner ?? "").catch(() => undefined);
    await this.runCleanup();
    await this.scheduleAlarm();
    return guests;
  }
  private async runCleanup() {
    const send = async (job: CleanupJob, userId: string) => {
      if (job.target === INDEX_TARGET) await this.env.FRIENDS.get(this.env.FRIENDS.idFromName("index")).removeCode(userId, job.code);
      else if (job.target === ADMIN_TARGET || job.target === BOARD_TARGET) {
        // generation bound: the deletion time of THIS deletion record (a later re-join is never touched)
        const deletedAt = this.ctx.storage.sql.exec<{ deleted_at: number }>("SELECT deleted_at FROM tomb WHERE id = 1").toArray()[0]?.deleted_at;
        if (deletedAt === undefined) return; // record already ended: nothing left to bound the cleanup → done
        if (job.target === ADMIN_TARGET) await this.admin().op("deleted", userId, deletedAt);
        else await (this.env.FEEDBACK.get(this.env.FEEDBACK.idFromName("board")) as unknown as { op(n: string, ...a: unknown[]): Promise<unknown> }).op("forget", userId, deletedAt);
      }
      else await (this.env.USERS.get(this.env.USERS.idFromName(job.target)) as unknown as FriendUser).fr("forget", userId, job.code);
    };
    const runs: CleanupRun[] = [];
    for (const q of [this.cleanup, this.extCleanup]) if (q.pending()) runs.push(await runCleanup(q, send, Date.now));
    const run = runs.reduce((a, r) => ({ done: a.done + r.done, failed: a.failed + r.failed, gaveUp: a.gaveUp + r.gaveUp, remaining: a.remaining + r.remaining }), { done: 0, failed: 0, gaveUp: 0, remaining: 0 });
    if (run.failed || run.gaveUp) await this.cleanupReport({ retry: run.failed, gaveUp: run.gaveUp, remaining: run.remaining });
    return run;
  }
  /**
   * Cleanup counters (no ids): Hub metrics for `/api/admin/metrics`, and the same numbers as an
   * application log line, readable in Workers Logs / `wrangler tail` even without ADMIN_TOKEN.
   */
  private async cleanupReport(c: Record<string, number>) {
    console.warn("ACCOUNT_CLEANUP", JSON.stringify(c));
    const hub = this.hub();
    await Promise.all(Object.entries(c).filter(([k, n]) => n > 0 && k !== "remaining").map(([k, n]) => hub.count("account.cleanup." + k, n))).catch(() => undefined);
  }
  /** One alarm per object: next session expiry, next cleanup retry, end of the re-join cooldown. */
  private async scheduleAlarm() {
    const until = this.rejoinBlockedUntil();
    const expiry = this.store.exists() ? this.store.nextSessionExpiry() : null;
    // parked cleanup: look for an operator retry request weekly, until the deletion record ends
    const parkedCheck = this.cleanup.parked() + this.extCleanup.parked() ? Date.now() + CLEANUP_PARKED_CHECK_MS : null;
    const nextRetry = [this.cleanup.nextAt(), this.extCleanup.nextAt()].filter((t): t is number => t !== null);
    const retryAt = nextRetry.length ? Math.min(...nextRetry) : null;
    // a deletion record already past its end waits for the active retries (handled in the same alarm run
    // as the last one), so it never schedules on its own — otherwise the alarm would fire every second
    const end = until === null ? null : until + 60_000 > Date.now() || retryAt === null ? until + 60_000 : null;
    const referralRetry = this.store.exists() && this.referral.pendingCount() ? Date.now() + REFERRAL_RETRY_MS : null;
    const times = [expiry === null ? null : expiry + 60_000, retryAt, parkedCheck, end, referralRetry].filter((t): t is number => t !== null);
    if (!times.length) return;
    const want = Math.max(Math.min(...times), Date.now() + 1000);
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > want) await this.ctx.storage.setAlarm(want);
  }
  /**
   * Public profile. With `viewer` (SOC-1): null for a viewer this account blocks (B-26), pins shown per
   * the pins visibility. Called without arguments (friend routes, older callers) it is the plain profile.
   */
  async publicProfile(viewer?: string | null) {
    const p = this.store.publicProfile();
    if (!p || viewer === undefined) return p;
    if (viewer && this.friends.isBlocking(viewer)) return null;
    const pins = await this.showcase(viewer);
    return { ...p, pins };
  }
  /** What other players see of this account in a match (validated equipped items; null = default look). */
  async look(): Promise<PublicLook | null> {
    return this.econ.look();
  }
  /** A signed-in seat: the account nickname (the one shown in every match) and the validated look. */
  async seat(): Promise<{ nickname: string | null; look: PublicLook | null }> {
    return { nickname: this.store.profile()?.nickname ?? null, look: this.econ.look() };
  }
  /** EA-1: tags of the guest keys linked to this account (absorbed wallet, imported device records). */
  private ownGuestTags(): string[] {
    const ids = new Set(this.store.guests());
    const absorbed = this.econ.absorbedGuest();
    if (absorbed) ids.add(absorbed);
    return [...ids].map(guestTag);
  }
  /** From a room: a server-verified result (idempotent by matchId). */
  async recordMatch(record: MatchRecord) {
    const p = this.store.profile();
    const now = Date.now();
    // The record and its rewards are stored in ONE transaction, keyed by the match id: a repeated
    // delivery finds the record and grants nothing; a crash leaves neither.
    const settlement: { current: MatchEconomyResult | null; retention?: GrantRecord[] } = { current: null };
    this.econSql().transaction(() => this.store.recordMatch(record, () => {
      if (!p || !this.economyOn) return undefined;
      this.welcome(now);
      // EA-1: a guest seat is capped by its key tag; one of this account's own linked guest keys is self-play
      const tag = record.opponent.guestTag;
      const own = this.ownGuestTags();
      const co = record.field?.co;
      const selfPlay = (!!tag && own.includes(tag)) || record.opponent.userId === p.userId || !!co?.guests.some((g) => own.includes(g)) || !!co?.users.includes(p.userId); // the second: a linked guest's own match forwarded to this account
      const input: RewardInput = { matchId: record.recordId, kind: record.kind ?? "friend", outcome: record.outcome, endReason: record.endReason, score: record.score, card: record.card, opponentUserId: record.opponent.userId, ...(tag ? { opponentGuest: tag } : {}), ...(record.opponent.kind === "guest" && !record.field ? { vsGuest: true } : {}), ...(selfPlay ? { selfPlay } : {}), stats: record.stats, ...(record.field ? { field: { players: record.field.players, rank: record.field.rank, mode: record.field.mode }, ...(co ? { co } : {}) } : { opponentScore: record.opponent.score }), endedAt: record.endedAt, ...(record.rules ? { rules: record.rules } : {}) };
      settlement.current = this.econ.applyMatch(p.userId, p.createdAt, input, now);
      const receipt = settlement.current.receipt;
      // C5-CORE: activity streak + weekly best streak, same transaction (server-verified records only)
      // SEC-1 2차 ECO-8: a suspended account earns no activity / streak grant from a match (same rule as daily content)
      if (this.retentionOn && !this.member.standing(now).suspended) {
        const countable = countableSettlement(settlement.current.reason);
        const paid = this.retention.onMatch(p.userId, record, input, { countable, reason: settlement.current.reason }, now);
        if (paid.length) {
          receipt.grants.push(...paid.map((g) => ({ kind: g.source, label: g.label, coins: g.coins, gems: g.gems })));
          receipt.after = this.econ.balance();
          settlement.retention = paid;
        }
      }
      return receipt.quests.length || receipt.grants.length || receipt.achievements?.length || receipt.limit ? receipt : undefined;
    }));
    const result = settlement.current;
    // ONBOARDING-1: a rewarded, server-verified match ticks "first match", and a friend match "friend" (self-play and capped matches are never reason "ok")
    if (result?.reason === "ok" && record.source === "server" && record.verification === "server-verified") {
      await this.onboardingEvent("match");
      if (record.kind === "friend") await this.onboardingEvent("friend");
    }
    // REFERRAL-1: the invitee's first qualifying match settles their link (pays them, then asks the inviter's object to pay)
    if (result && this.referral.enabled && this.retentionOn && qualifyingMatch({ ...record, startedAt: record.startedAt, endedAt: record.endedAt }, result.reason)) await this.driveReferral();
    if (result) {
      // Privacy-light operations counters (no ids): issuance, quests, achievements, daily actives.
      const coins = result.grants.reduce((a, g) => a + g.coins, 0);
      const gems = result.grants.reduce((a, g) => a + g.gems, 0);
      const hub = this.hub();
      const counts: [string, number][] = [
        ["econ.coins", coins],
        ["econ.gems", gems],
        [`reward.${record.kind ?? "friend"}.${result.reason}`, 1],
        ["quest.done", result.grants.filter((g) => g.kind === "quest").length],
        ["quest.allDaily", result.grants.filter((g) => g.key.startsWith("qb:daily")).length],
        ["achievement.unlock", result.grants.filter((g) => g.kind === "achievement").length],
        ["dau.members", result.firstToday ? 1 : 0],
        ...grantCounts(settlement.retention ?? []),
        ...result.grants.filter((g) => g.kind === "quest").map((g): [string, number] => [`quest.id.${g.key.split(":")[3] ?? "unknown"}`, 1]),
        ...result.grants.filter((g) => g.kind === "achievement").map((g): [string, number] => [`achievement.id.${g.key.slice(2)}`, 1]),
      ];
      await Promise.all(counts.filter(([, n]) => n > 0).map(([k, n]) => hub.count(k, n))).catch(() => undefined);
      if (result.firstToday && result.wallet) await hub.count("balance." + bucket(result.wallet.coins)).catch(() => undefined);
      await hub.peak("econ.maxCoinsOneAccount", this.econ.earnedToday(now).coins).catch(() => undefined);
    }
    return true;
  }
  async alarm() {
    const now = Date.now();
    // Expired sessions / login codes go even if the account never signs in again (SEC-04).
    if (this.store.exists()) this.store.pruneSessions(now);
    // Deletion cleanup retries (SEC-03); parked jobs restart when the operator deploys a new retry epoch.
    const epoch = this.env.ACCOUNT_CLEANUP_RETRY_EPOCH ?? "";
    const requeued = this.cleanup.requeue(epoch, now) + this.extCleanup.requeue(epoch, now);
    if (requeued) await this.cleanupReport({ requeued });
    if (this.cleanup.pending() || this.extCleanup.pending()) await this.runCleanup();
    // REFERRAL-1: a link whose inviter payout has not landed yet is retried (closed after the retry window)
    if (this.store.exists() && this.referral.pendingCount()) await this.driveReferral();
    // Forget the deletion timestamp once the re-join cooldown is over (and the cleanup has finished;
    // jobs still parked then are dropped — the peer-side residue check is the remaining path).
    const until = this.rejoinBlockedUntil();
    if (until !== null && now >= until && this.cleanup.parked() === this.cleanup.pending() && this.extCleanup.parked() === this.extCleanup.pending()) {
      const expired = this.cleanup.expireParked() + this.extCleanup.expireParked();
      if (expired) await this.cleanupReport({ expired });
      if (!this.store.exists()) {
        await this.ctx.storage.deleteAll();
        return;
      }
      this.ctx.storage.sql.exec("DELETE FROM tomb WHERE id = 1");
      this.ctx.storage.sql.exec("DELETE FROM fr_retired");
      this.ctx.storage.sql.exec("DROP TABLE IF EXISTS daily_used");
    }
    await this.scheduleAlarm();
  }
}

/** Which account linked a guest's device records (first claim wins). Addressed by `idFromName(guestId)`. */
/** Friend code → account, exact nickname → accounts (one small SQLite object; never exposed directly). */
/* ---------------------------------------------------------------- daily board ---------------------------------------------------------------- */

/** LIVE-1: one object per (rules, date) — first official results, participation counters, puzzle statistics. */
export class DailyBoard extends DurableObject<Env> implements DailyBoardApi {
  private core: DailyBoardCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.core = new DailyBoardCore({
      exec: (q: string, ...p: unknown[]) => sql.exec(q, ...(p as SqlStorageValue[])) as unknown as { toArray(): never[] },
      transaction: <T>(fn: () => T) => ctx.storage.transactionSync(fn),
    } as DailySql);
    ctx.blockConcurrencyWhile(async () => this.core.init());
  }
  async admit(userId: string, limit: number, now: number) {
    return this.core.admit(userId, limit, now);
  }
  async submit(entry: BoardEntry) {
    return this.core.submit(entry);
  }
  async submitBest(entry: BoardEntry) {
    return this.core.submitBest(entry);
  }
  async count(name: string, by = 1) {
    this.core.count(name, Math.max(0, Math.min(400, Math.floor(by) || 0)));
  }
  async remove(userId: string) {
    this.core.remove(userId);
  }
  async page(offset: number, limit: number, kind: BoardKind = "first") {
    return this.core.page(offset, limit, kind);
  }
  async entriesFor(ids: string[], kind: BoardKind = "first") {
    return this.core.entriesFor(ids, kind);
  }
  async total(kind: BoardKind = "first") {
    return this.core.total(kind);
  }
  async stats() {
    return this.core.stats();
  }
  async puzzleAnswered(id: string, correct: boolean) {
    this.core.puzzleAnswered(id, correct);
  }
  async puzzleFlags() {
    return this.core.puzzleFlags();
  }
  async setPuzzleFlag(id: string, disabled: boolean) {
    this.core.setPuzzleFlag(id, disabled);
  }
  async setVisibility(userId: string, v: Visibility) {
    this.core.setVisibility(userId, v);
  }
}

export class FriendIndex extends DurableObject<Env> {
  private core: FriendIndexStore;
  /** SOC-1: central friend presence (online in memory; playing / hidden stored, rarely written). */
  private presence: PresenceHub;
  private sweptAt = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new FriendIndexStore(ctx.storage.sql as unknown as FriendSql);
    this.presence = new PresenceHub(ctx.storage.sql as unknown as SocialSql, Date.now());
    ctx.blockConcurrencyWhile(async () => {
      this.core.init();
      this.presence.init(Date.now());
    });
  }
  private tidy(now: number) {
    if (now - this.sweptAt < 60_000) return;
    this.sweptAt = now;
    this.presence.sweep(now);
  }
  async statuses(userIds: string[]) {
    const now = Date.now();
    this.tidy(now);
    return this.presence.statuses(userIds, now);
  }
  async beat(userId: string, device: string, state: "online" | "offline" = "online", hidden?: boolean) {
    this.presence.beat(userId, device, Date.now(), state, hidden);
  }
  async setHidden(userId: string, hidden: boolean) {
    this.presence.setHidden(userId, hidden);
  }
  async setPlaying(userIds: string[], room: string | null) {
    this.presence.setPlaying(userIds, room, Date.now());
  }
  async forgetPresence(userId: string) {
    if (userId) this.presence.forget(userId, Date.now());
  }
  async register(userId: string, nickname: string, avoid?: string[], keep?: string | null) {
    return this.core.register(userId, nickname, avoid ?? [], keep ?? null);
  }
  async removeCode(userId: string, code: string | null) {
    this.core.removeCode(userId, code);
  }
  async live(pairs: { userId: string; code: string }[]) {
    return this.core.live(pairs);
  }
  async lookup(code: string) {
    return this.core.lookup(code);
  }
  async search(nickname: string) {
    return this.core.search(nickname);
  }
  async names(userIds: string[]) {
    return this.core.names(Array.isArray(userIds) ? userIds : []);
  }
  async rename(userId: string, nickname: string | null) {
    this.core.rename(userId, nickname);
  }
  async remove(userId: string) {
    this.core.remove(userId);
  }
}

export class GuestLink extends DurableObject<Env> implements GuestApi {
  private sql: SqlStorage;
  private depth = 0;
  /** GUEST-I: the guest wallet in this same object (tables are created on first wallet use only). */
  private walletStore: GuestWalletStore | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
  }
  /** Tables are created on the first write only: a read for an unknown key leaves no storage (verification N-1 / M-3). */
  private claimTable() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS claim (id INTEGER PRIMARY KEY CHECK (id = 1), user_id TEXT NOT NULL, at INTEGER NOT NULL)");
  }
  private hasTable(name: string) {
    return this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", name).toArray().length > 0;
  }
  async claim(userId: string): Promise<"ok" | "taken"> {
    this.claimTable();
    const row = this.sql.exec<{ user_id: string }>("SELECT user_id FROM claim WHERE id = 1").toArray()[0];
    if (row) return row.user_id === userId ? "ok" : "taken";
    this.sql.exec("INSERT INTO claim (id, user_id, at) VALUES (1, ?, ?)", userId, Date.now());
    return "ok";
  }
  /** REC-SYNC: who holds this guest's link (read only; no table is created for an unknown key). */
  async claimedBy(): Promise<string | null> {
    if (!this.hasTable("claim")) return null;
    return this.sql.exec<{ user_id: string }>("SELECT user_id FROM claim WHERE id = 1").toArray()[0]?.user_id ?? null;
  }
  async release(userId: string) {
    if (!this.hasTable("claim")) return;
    const row = this.sql.exec<{ user_id: string }>("SELECT user_id FROM claim WHERE id = 1").toArray()[0];
    if (row?.user_id !== userId) return;
    // GUEST-I: an open (never merged) guest wallet still belongs to the device — only the claim goes
    const w = this.hasWallet() ? this.sql.exec<{ state: string }>("SELECT state FROM guest_wallet WHERE id = 1").toArray()[0] ?? null : null;
    if (w && w.state === "open") this.sql.exec("DELETE FROM claim WHERE id = 1");
    else {
      await this.ctx.storage.deleteAll();
      // the object can stay in memory: start again from an empty claim table and no cached wallet
      this.walletStore = null;
    }
  }

  /* ------------------------------------------------ GUEST-I wallet ------------------------------------------------ */
  private get walletOn() {
    return this.env.ECONOMY === "on" && this.env.GUEST_WALLET === "on";
  }
  private hasWallet() {
    return this.hasTable("guest_wallet");
  }
  /** The guest id is the object's name (`idFromName(guestId)`); the Worker passes it with every call. */
  private wallet(id: string): GuestWalletStore {
    if (!GUEST_ID.test(id)) throw Error("bad guest id");
    if (this.walletStore) return this.walletStore;
    const econSql: EconSql = {
      exec: (q: string, ...p: unknown[]) => this.sql.exec(q, ...(p as SqlStorageValue[])) as unknown as { toArray(): never[] },
      transaction: <T>(fn: () => T) => {
        if (this.depth > 0) return fn();
        this.depth++;
        try {
          return this.ctx.storage.transactionSync(fn);
        } finally {
          this.depth--;
        }
      },
    };
    this.walletStore = new GuestWalletStore(econSql, id);
    this.walletStore.init();
    return this.walletStore;
  }
  /** From a room: a server-verified result of this guest's seat (idempotent by match id). */
  async recordMatch(guestId: string, record: MatchRecord) {
    if (!this.walletOn || !GUEST_ID.test(guestId)) return true; // acknowledged, nothing stored
    // a match that ends while the wallet is being linked waits (the room retries) — but never forever (L-C)
    const info = await this.settleMerge(guestId);
    if (info?.state === "merging") return false;
    // once linked the match belongs to the account; another guest's id is not part of an account's history (L-B)
    if (info?.state === "merged" && info.userId) {
      const { guestId: _other, ...opponent } = record.opponent;
      return this.env.USERS.get(this.env.USERS.idFromName(info.userId)).recordMatch({ ...record, opponent }).then(() => true);
    }
    const r = this.wallet(guestId).recordMatch(record, Date.now());
    if (r.applied) await this.scheduleExpiry();
    if (r.applied) {
      const coins = r.result.grants.reduce((a, g) => a + g.coins, 0);
      const hub = this.env.HUB.get(this.env.HUB.idFromName("hub"));
      await Promise.all(([["guest.econ.coins", coins], ["guest.econ.gems", r.result.grants.reduce((a, g) => a + g.gems, 0)], [`guest.reward.${record.kind ?? "friend"}.${r.result.reason}`, 1]] as [string, number][]).filter(([, n]) => n > 0).map(([k, n]) => hub.count(k, n))).catch(() => undefined);
    }
    return true;
  }
  /**
   * D-192 (OWNER approved 2026-11-29): an unlinked guest wallet is deleted 180 days after its last earning / spending.
   * One alarm per wallet object, set after activity; when it fires early (activity moved the date) it is set again.
   * The device-records claim (`claim`, guest-import) is kept; a wallet being linked is never deleted.
   */
  private async scheduleExpiry() {
    if (!this.hasWallet()) return;
    const w = this.sql.exec<{ state: string; active_at: number }>("SELECT state, active_at FROM guest_wallet WHERE id = 1").toArray()[0];
    if (!w || w.state !== "open") return;
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(w.active_at + GUEST_WALLET_POLICY.retentionDays * 86_400_000 + 3600_000);
  }
  async alarm() {
    if (!this.hasWallet()) return;
    const w = this.sql.exec<{ state: string; active_at: number }>("SELECT state, active_at FROM guest_wallet WHERE id = 1").toArray()[0];
    if (!w || w.state !== "open") return; // linking (never deleted here) or linked (deleted with the account)
    const due = w.active_at + GUEST_WALLET_POLICY.retentionDays * 86_400_000;
    if (Date.now() < due) return void (await this.ctx.storage.setAlarm(due + 3600_000));
    const claim = this.hasTable("claim") ? this.sql.exec<{ user_id: string; at: number }>("SELECT user_id, at FROM claim WHERE id = 1").toArray()[0] : undefined;
    await this.ctx.storage.deleteAll();
    this.walletStore = null;
    if (claim) {
      this.claimTable();
      this.sql.exec("INSERT INTO claim (id, user_id, at) VALUES (1, ?, ?)", claim.user_id, claim.at);
    }
    await this.env.HUB.get(this.env.HUB.idFromName("hub")).count("guest.wallet.expired").catch(() => undefined);
  }
  /**
   * A merge left frozen longer than `mergeStaleMs` (crash, deleted account) is settled on the next use of the wallet —
   * a match delivery, a shop action or a ticket request (re-verification L-C, PR #170 L-F): the account says whether
   * it absorbed this wallet; finish or reopen accordingly. An unreachable account leaves it frozen (retry later).
   */
  private async settleMerge(guestId: string) {
    if (!this.hasWallet()) return null;
    const w = this.wallet(guestId);
    const info = w.info();
    if (info?.state !== "merging" || !info.userId || Date.now() - (w.mergingSince() ?? 0) < GUEST_WALLET_POLICY.mergeStaleMs) return info;
    const absorbed = await this.env.USERS.get(this.env.USERS.idFromName(info.userId)).absorbedGuestId().catch(() => undefined);
    if (absorbed === undefined) return info;
    if (absorbed === guestId) w.finishMerge(info.userId, Date.now());
    else w.cancelMerge(info.userId);
    return w.info();
  }
  /** The guest wallet as the shop page reads it (all zeros before the first reward). */
  async walletSnapshot(guestId: string, ledgerLimit?: number) {
    if (!this.walletOn) return { ok: false as const, code: "ECONOMY_OFF", message: "게스트 재화는 아직 준비 중이에요." };
    const w = this.hasWallet() ? this.wallet(guestId) : null;
    const info = w?.info() ?? null;
    // QUEST-WALLET (D-273): the wallet sheet's longer history (read only; an empty wallet below has no rows anyway)
    if (w && ledgerLimit) return { ok: true as const, snapshot: { ...w.econ.snapshot(guestId, Date.now(), ledgerLimit), guest: { state: info?.state ?? "open", retentionDays: GUEST_WALLET_POLICY.retentionDays } } };
    return { ok: true as const, snapshot: { ...(w ? w.econ.snapshot(guestId, Date.now()) : new EconomyStore(this.noSql()).snapshot(guestId, Date.now())), guest: { state: info?.state ?? "open", retentionDays: GUEST_WALLET_POLICY.retentionDays } } };
  }
  private noSql(): EconSql {
    return { exec: () => ({ toArray: () => [] as never[] }), transaction: (fn) => fn() };
  }
  /** Shop / loadout / quest actions of the guest (only while the wallet is open). */
  async walletAction(guestId: string, op: "buy" | "upgrade" | "slot" | "loadout" | "reroll", args: unknown[], requestId: string | null, quote: Quote) {
    if (!this.walletOn) return { ok: false as const, code: "ECONOMY_OFF", message: "게스트 재화는 아직 준비 중이에요." };
    // no storage is created for a key that never earned anything
    if (!this.hasWallet() || !this.wallet(guestId).info()) return { ok: false as const, code: "EMPTY", message: "아직 모은 게스트 재화가 없어요. 온라인 경기를 하면 쌓여요." };
    await this.settleMerge(guestId);
    const w = this.wallet(guestId);
    if (!w.writable()) return { ok: false as const, code: "GUEST_LINKED", message: "이 기기의 게스트 재화는 계정으로 옮겨졌어요. 로그인해서 이용해 주세요." };
    const now = Date.now(), g = guestId;
    const r =
      op === "buy" ? w.econ.buy(g, args[0], args[1], requestId!, now, quote)
      : op === "upgrade" ? w.econ.upgrade(g, args[0], requestId!, now, quote)
      : op === "slot" ? w.econ.buySlot(g, args[0], args[1], requestId!, now, quote)
      : op === "loadout" ? w.econ.setLoadout(g, args[0], now)
      : args[0] === "all" ? w.econ.rerollQuest(g, "all", now, args[1] as "daily" | "weekly", args[2] as number) : w.econ.rerollQuest(g, args[0] as number, now, "daily", args[2] as number | undefined);
    if (r.ok) {
      w.used(now);
      await this.scheduleExpiry();
    }
    return r;
  }
  /** Validated look of an open guest wallet for a room seat (null = default look). */
  async look(guestId: string) {
    if (!this.walletOn || !this.hasWallet() || !this.wallet(guestId).writable()) return null;
    return this.wallet(guestId).econ.look();
  }
  /** OFFLINE-I: tickets / verified offline matches of the guest wallet. */
  async offlineTickets(guestId: string, allowNew = false) {
    if (!this.walletOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    // a key with no wallet yet: the Worker checks the new-wallet budget first (re-verification N-1), nothing is stored here
    if (!allowNew && !(this.hasWallet() && this.wallet(guestId).exists())) return { ok: false as const, code: "NEW_WALLET", message: "잠시 후 다시 시도해 주세요." };
    await this.settleMerge(guestId);
    const tickets = this.wallet(guestId).offlineTickets(Date.now());
    await this.scheduleExpiry();
    return { ok: true as const, tickets };
  }
  /** BUG-SEED (D-310): void abandoned tickets of the guest wallet (a key without a wallet stores nothing). */
  async releaseOffline(guestId: string, ids: unknown) {
    if (!this.walletOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    if (!(this.hasWallet() && this.wallet(guestId).exists())) return { ok: true as const, released: 0 };
    return { ok: true as const, released: this.wallet(guestId).releaseOffline(ids, Date.now()) };
  }
  async submitOffline(guestId: string, sub: OfflineSubmission) {
    if (!this.walletOn || this.env.OFFLINE_REWARDS !== "on") return { ok: false as const, code: "OFFLINE_OFF", message: "오프라인 보상은 아직 준비 중이에요." };
    const info = await this.settleMerge(guestId);
    // PR #170 L-E: a game played on a ticket fetched before the link is not lost — while frozen it waits (ticket kept);
    // once linked the guest object checks and replays it, the linked account credits it once (ledger `o:<ticket>`)
    if (info?.state === "merging") return { ok: false as const, code: "GUEST_MERGING", message: "계정으로 옮기는 중이에요. 잠시 후 다시 보내 주세요." };
    if (info?.state === "merged" && info.userId) {
      const w = this.wallet(guestId);
      const v = w.tickets.check(sub, Date.now());
      if (!v.ok) return v;
      const credited = await this.env.USERS.get(this.env.USERS.idFromName(info.userId)).creditGuestOffline(guestId, v);
      if (credited.ok) w.tickets.use(v.ticketId, Date.now());
      return credited;
    }
    const r = this.wallet(guestId).submitOffline(sub, Date.now());
    if (r.ok) await this.env.HUB.get(this.env.HUB.idFromName("hub")).count(`guest.offline.${r.reason}`).catch(() => undefined);
    return r;
  }
  async beginMerge(guestId: string, userId: string) {
    if (!this.hasWallet()) return { ok: false as const, code: "EMPTY" as const, message: "연결할 게스트 재화가 없어요." };
    return this.wallet(guestId).beginMerge(userId, Date.now());
  }
  async finishMerge(guestId: string, userId: string) {
    return this.hasWallet() ? this.wallet(guestId).finishMerge(userId, Date.now()) : { ok: false };
  }
  async cancelMerge(guestId: string, userId: string) {
    if (this.hasWallet()) this.wallet(guestId).cancelMerge(userId);
  }
}

/* ------------------------------------------------------------- admin (ADMIN-1) ------------------------------------------------------------- */

/** Allowlisted AdminCore methods callable over RPC (one generic method keeps the shell thin). */
const ADMIN_OPS = new Set(["audited", "createSession", "checkSession", "endSession", "endSessionsOf", "audit", "auditLog", "activity", "activityBatch", "signup", "carriedSanctions", "deleted", "purgeRetention", "createReauth", "consumeReauth", "pkChallenge", "pkTakeChallenge", "pkList", "pkEnrollUsed", "pkAdd", "pkUsed", "pkRevoke", "useSelfApproval", "nicknameChanged", "activityReport", "activityRange", "searchMembers", "draft", "action", "actions", "decide", "decideSelf", "finishAction", "beginExecution", "finishExecution", "checkReward", "previewReward", "scheduleCampaign", "campaigns", "cancelCampaign", "retryFailed", "createCode", "code", "codes", "memberCount", "setCodeStatus", "redemptions", "redeem", "confirmRedeem", "saveNotice", "endNotice", "notices", "createReport", "reports", "report", "updateReport", "checkSanction", "recordSanction", "sanctions", "liftSanction", "liftSynced", "voidSanction", "createAppeal", "appeals", "answerAppeal", "createStatsToken", "statsTokens", "revokeStatsToken", "revokeAllStatsTokens", "checkStatsToken", "ledgerScanStart", "ledgerScanState", "ledgerScanNext", "ledgerScanAdd", "ledgerScanFinish", "ledgerReport", "payoutReport"]);

/**
 * ADMIN-1: one object for the service (`idFromName("admin")`). Only the Worker and account objects
 * call it; it is never reachable from a browser except through the checked routes in admin/api.ts.
 * Its alarm sends due reward deliveries in small batches and expires time-limited sanctions.
 */
export class AdminHub extends DurableObject<Env> {
  private core: AdminCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.core = new AdminCore({
      exec: (q: string, ...p: unknown[]) => sql.exec(q, ...(p as SqlStorageValue[])) as unknown as { toArray(): never[] },
      transaction: <T>(fn: () => T) => ctx.storage.transactionSync(fn),
    } as AdminSql);
    ctx.blockConcurrencyWhile(async () => this.core.init());
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- structured-clone values; typed at the call sites (admin/api.ts)
  async op(name: string, ...args: unknown[]): Promise<any> {
    if (!ADMIN_OPS.has(name)) throw Error("unknown op");
    return (this.core as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args);
  }
  async schedule() {
    const next = this.core.nextWorkAt();
    const want = Math.max(Date.now() + 1000, next ?? Date.now() + 6 * 3600_000);
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > want) await this.ctx.storage.setAlarm(want);
  }
  async alarm() {
    const now = Date.now();
    await this.core.process(now, async (userId, item) => this.env.USERS.get(this.env.USERS.idFromName(userId)).deliver(item));
    // ADM-2 (residual): lifts recorded in the index that an account object has not taken yet
    await this.core.processLifts(now, async (userId, id) => this.env.USERS.get(this.env.USERS.idFromName(userId)).liftSanction(id));
    this.core.expireSanctions(now);
    this.core.pruneSessions(now, adminSettings(this.env).absoluteMs);
    // retention (OWNER 2026-11-29): the counts of what was deleted go to the operations log (table names and numbers only)
    const purged = this.core.purgeRetention(now);
    if (Object.keys(purged).some((t) => t !== "admin_reauth" && t !== "admin_pk_challenges")) console.log(JSON.stringify({ event: "retention.purge", at: now, counts: purged }));
    const next = this.core.nextWorkAt();
    // idle: wake every 6 hours for sanction expiry / session pruning; busy: as soon as work is due
    await this.ctx.storage.setAlarm(Math.max(now + 1000, Math.min(next ?? Infinity, now + 6 * 3600_000)));
  }
}

const BOARD_OPS = new Set(["create", "list", "get", "vote", "report", "setCredit", "contributors", "moderate", "rewardTarget", "reserveReward", "releaseReward", "markReward", "history", "forget", "stats", "createGuest", "purgeGuest", "authorUpdates"]);
/** FEEDBACK-1: the suggestion board (`idFromName("board")`). */
export class SuggestionBoard extends DurableObject<Env> {
  private core: BoardCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.core = new BoardCore({
      exec: (q: string, ...p: unknown[]) => sql.exec(q, ...(p as SqlStorageValue[])) as unknown as { toArray(): never[] },
      transaction: <T>(fn: () => T) => ctx.storage.transactionSync(fn),
    } as BoardSql);
    ctx.blockConcurrencyWhile(async () => this.core.init());
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see AdminHub.op
  async op(name: string, ...args: unknown[]): Promise<any> {
    if (!BOARD_OPS.has(name)) throw Error("unknown op");
    return (this.core as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args);
  }
}

/* --------------------------------------------------------------- play statistics --------------------------------------------------------------- */

/**
 * ANALYTICS-2 (D-610~D-619): anonymous client-reported daily counters, one object for the service
 * (`idFromName("stats")`). Counters only — no account, guest, device or IP in any row (worker/src/play-stats.ts).
 * A daily alarm deletes rows older than 90 days even when nothing is being sent.
 */
export class PlayStats extends DurableObject<Env> {
  private core: PlayStatsCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.core = new PlayStatsCore({
      exec: (q: string, ...p: unknown[]) => sql.exec(q, ...(p as SqlStorageValue[])) as unknown as { toArray(): never[] },
      transaction: <T>(fn: () => T) => ctx.storage.transactionSync(fn),
    } as StatsSql);
    ctx.blockConcurrencyWhile(async () => this.core.init());
  }
  async ingest(batch: unknown, country: string | null, client: string) {
    const result = this.core.ingest(batch, Date.now(), country, client);
    if (result?.status === "counted" && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + FOLD_DELAY_MS);
    return result;
  }
  async summary(from: string, to: string, metrics: StatMetric[] | null) {
    return this.core.summary(from, to, metrics, Date.now());
  }
  /** Folds queued batches (and purges daily); keeps a daily alarm while anything is stored, so old rows age out unattended. */
  async alarm() {
    const now = Date.now();
    while (this.core.fold(now).batches > 0);
    this.core.purge(now);
    if (this.core.hasData()) await this.ctx.storage.setAlarm(now + PURGE_EVERY_MS);
  }
}

/* ------------------------------------------------------------------ hub ------------------------------------------------------------------ */

/**
 * Quick-match queue, public spectating list and operations counters (Phase 4.5). One object for the
 * service (`idFromName("hub")`). Waiting players are hibernatable WebSockets whose attachments hold
 * their place in the queue; see worker/src/hub.ts.
 */
export class MatchHub extends DurableObject<Env> {
  private core: HubCore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const config = readConfig(env);
    const guestWalletOn = env.ECONOMY === "on" && env.GUEST_WALLET === "on";
    this.core = new HubCore({
      now: Date.now,
      sockets: () => ctx.getWebSockets() as unknown as HostSocket[],
      sql: ctx.storage.sql as unknown as HubSql,
      setAlarm: (at) => void ctx.storage.setAlarm(at),
      transaction: (run) => ctx.storage.transactionSync(run),
      // release-guard:auth begin — D-307: any change between these markers is a manual Worker release
      auth: async (session) => {
        // D-1482: a cookie session names itself to the quick-match socket with a ten-minute matchmaking token
        if (session.startsWith("w1.")) return env.AUTH_SECRET && authConfig(env) ? verifySocketToken(env.AUTH_SECRET, session, Date.now()) : null;
        const m = /^s1\.(u_[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(session);
        if (!m || !authConfig(env)) return null;
        // ADMIN-1: a restricted / suspended account cannot queue as a member
        const r = await env.USERS.get(env.USERS.idFromName(m[1])).authenticateStanding(m[2]);
        return r.ok && !r.restricted ? m[1] : null;
      },
      // release-guard:auth end
      // SOC-1-F1 (INT-1): a block in either direction keeps two members out of the same quick match
      blocked: async (a, b) => {
        const [x, y] = await Promise.all([
          env.USERS.get(env.USERS.idFromName(a)).fr("isBlocking", b) as Promise<unknown>,
          env.USERS.get(env.USERS.idFromName(b)).fr("isBlocking", a) as Promise<unknown>,
        ]);
        return !!x || !!y;
      },
      createMatch: async (a: QueueSeat, b: QueueSeat, options) => {
        const directory = env.DIRECTORY.get(env.DIRECTORY.idFromName("directory"));
        const slot = await directory.allocateFor("random", [a, b].flatMap((seat) => seat.userId ?? []), options.assignmentId);
        if (!slot.ok) return { ok: false, message: slot.message };
        const seats: SeatSpec[] = [];
        for (const [i, p] of [a, b].entries()) {
          // Members: the account nickname (validated when it was set) and the validated look.
          const info = p.userId ? await env.USERS.get(env.USERS.idFromName(p.userId)).seat().catch(() => null) : null;
          // GUEST-I: a signed-out seat with a guest key earns into its guest wallet (flag on only)
          const guestId = !p.userId && guestWalletOn && p.guestId ? p.guestId : null;
          const guestLook = guestId ? await (env.GUESTS.get(env.GUESTS.idFromName(guestId)) as unknown as { look(id: string): Promise<PublicLook | null> }).look(guestId).catch(() => null) : null;
          seats.push({ name: info?.nickname ?? p.name, identity: p.userId ? { userId: p.userId } : null, look: info?.look ?? guestLook, token: options.secrets[i], guestId });
        }
        const made = await env.ROOMS.get(env.ROOMS.idFromName(slot.code!)).createMatched(slot.code!, seats, { kind: "random", public: options.public });
        if (!made.ok) {
          await directory.release(slot.code!);
          return { ok: false, message: made.message };
        }
        return { ok: true, code: slot.code!, seats: [made.seats[0], made.seats[1]] };
      },
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    ctx.blockConcurrencyWhile(async () => this.core.init());
    void config;
  }
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    if (this.core.waiting() >= 200) return new Response(null, { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    await this.core.message(ws as unknown as HostSocket, message);
  }
  async webSocketClose(ws: WebSocket, code: number) {
    this.core.closed(ws as unknown as HostSocket);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "closed");
    } catch {
      /* already closed */
    }
  }
  async webSocketError(ws: WebSocket) {
    this.core.closed(ws as unknown as HostSocket);
  }
  async alarm() {
    this.core.flush();
  }
  /* RPC from rooms and the Worker */
  async publish(entry: unknown, room?: string) {
    this.core.publish(entry, room);
  }
  async unpublish(code: string) {
    this.core.unpublish(code);
  }
  async ended(code: string) {
    this.core.ended(code);
  }
  async observeRoom(code: string, info: Parameters<HubCore["observeRoom"]>[1]) {
    this.core.observeRoom(code, info);
  }
  async yachts(id: string, events: { seq: number; at: number }[]) {
    this.core.yachts(id, events);
  }
  async completed(id: string, at: number) {
    this.core.completed(id, at);
  }
  /**
   * PR118-02: one aggregate shared by every caller for `activityCacheMs`. The directory is asked for
   * the live room codes at most once per window (was: once per request, plus this call).
   */
  private activityCache: { at: number; value: ReturnType<HubCore["activity"]> } | null = null;
  private activityLoad: Promise<ReturnType<HubCore["activity"]>> | null = null;
  async activity(liveCodes?: string[]) {
    if (liveCodes) return this.core.activity(liveCodes);
    const ttl = readConfig(this.env).activityCacheMs;
    const cached = this.activityCache;
    if (cached && Date.now() - cached.at < ttl) return cached.value;
    this.activityLoad ??= (async () => {
      try {
        const codes = await this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName("directory")).liveCodes();
        const value = this.core.activity(codes);
        this.activityCache = { at: Date.now(), value };
        return value;
      } finally {
        this.activityLoad = null;
      }
    })();
    return this.activityLoad;
  }
  async list() {
    return this.core.list();
  }
  async waiting() {
    return this.core.waiting();
  }
  async count(name: string, n = 1) {
    this.core.count(name, n);
  }
  async countMany(entries: [string, number][]) {
    if (Array.isArray(entries)) this.core.countMany(entries.filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "number"));
  }
  async peak(name: string, value: number) {
    this.core.peak(name, value);
  }
  async finished(info: Parameters<HubCore["finished"]>[0]) {
    return this.core.finished(info);
  }
  async report(days: number) {
    return this.core.report(days);
  }
  async reportRange(fromDay: number, toDay: number) {
    return this.core.reportRange(fromDay, toDay);
  }
}

/* ------------------------------------------------------------------ worker ------------------------------------------------------------------ */

const json = (status: number, body: unknown, origin: string | null, cache = "no-store") =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cache,
      "x-content-type-options": "nosniff",
      // D-1482: the session cookie travels on credentialed requests from an allowed page; the origin is always named, never "*".
      ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" } : {}),
    },
  });
const fail = (status: number, code: string, message: string, origin: string | null) => json(status, { error: { code, message } }, origin);
const ROOM_UNAVAILABLE_MESSAGE = "지금은 이 방에 들어갈 수 없어요.";

/** Soft per-isolate fixed-window limiter (no storage, no Durable Object request). */
const isolateHits = new Map<string, { window: number; count: number }>();
/** PR118-02: last `/api/activity` answer in this isolate (memory only, no storage, no Cache API). */
let isolateActivity: { at: number; value: unknown } | null = null;
/** SEC-1 2차 INT-4: last public notices answer in this isolate (memory only), at most NOTICES_CACHE_MS old. */
let isolateNotices: { at: number; value: unknown } | null = null;
const NOTICES_CACHE_MS = 30_000;
function isolateLimited(key: string, perMinute: number): boolean {
  const window = Math.floor(Date.now() / 60_000);
  const row = isolateHits.get(key);
  const count = row && row.window === window ? row.count + 1 : 1;
  isolateHits.set(key, { window, count });
  if (isolateHits.size > 5000) for (const [k, v] of isolateHits) if (v.window < window) isolateHits.delete(k);
  return count > perMinute;
}

/**
 * Client key for rate limits and admin audit rows. NEXT-1 (retention review O2): a keyed HMAC of the IP with a key
 * derived from the server's AUTH_SECRET, so a stored key cannot be brute-forced back to an IPv4 address (an unkeyed
 * hash of 2^32 addresses can). Without AUTH_SECRET (sign-in off, local tests) the previous unkeyed form is used.
 */
let clientHmac: { secret: string; key: Promise<CryptoKey> } | null = null;
function useClientSecret(secret: string | undefined) {
  if (!secret || secret.length < 32) clientHmac = null;
  else if (clientHmac?.secret !== secret) clientHmac = { secret, key: crypto.subtle.importKey("raw", new TextEncoder().encode("yachtlab:client-key:" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]) };
}
async function clientKey(request: Request): Promise<string> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const data = new TextEncoder().encode("yachtlab:" + ip);
  const digest = clientHmac ? await crypto.subtle.sign("HMAC", await clientHmac.key, data) : await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type RoomBody = { name?: unknown; maxPlayers?: unknown; settings?: unknown; guestKey?: unknown; token?: unknown; leave?: unknown; rules13?: unknown };
async function readBody(request: Request): Promise<RoomBody> {
  // SEC-1: the declared length and the bytes actually read are both capped before parsing.
  return (await readJsonObject(request, MAX_BODY)) as RoomBody;
}
async function readName(request: Request): Promise<unknown> {
  return (await readBody(request)).name;
}
/** 2..20 players (default 2: the original 1:1 room). */
const maxPlayersOf = (v: unknown) => (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= 20 ? (v as number) : 2);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    useClientSecret(env.AUTH_SECRET);
    const config = readConfig(env);
    const origin = request.headers.get("Origin");
    const allowed = origin && config.allowedOrigins.includes(origin) ? origin : null;
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    // D-451: the admin console and its API answer only their own origin (this Worker), never the shared
    // github.io site — no CORS, same 404 as a missing route, preflights included (worker/src/admin/origin.ts).
    const adminSurface = isAdminSurface(url.pathname);
    // DOMAIN-2 (D-693): the admin passkey belongs to one host name; the API host (api.<domain>) never serves the console.
    if (adminSurface && env.ADMIN_HOST && url.host.toLowerCase() !== env.ADMIN_HOST.trim().toLowerCase()) return fail(404, "NOT_FOUND", "없는 주소입니다.", null);
    if (adminSurface && (request.method === "OPTIONS" || !sameOriginRequest(request, url))) return fail(404, "NOT_FOUND", "없는 주소입니다.", null);
    const selfOrigin = origin !== null && origin === url.origin && (adminSurface || ADMIN_SELF_PATHS.has(url.pathname));
    // Browsers always send Origin on cross-origin fetches and WebSocket upgrades: unknown origins are refused.
    if (origin && !allowed && !selfOrigin) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
    // D-1482 (CSRF): a state-changing request that rides on the session COOKIE must come from an allowed page (browsers always send
    // Origin on these). A bearer token is not sent by the browser on its own, so it needs no such check.
    if (!allowed && !adminSurface && request.method !== "GET" && request.method !== "HEAD" && request.method !== "OPTIONS" && !request.headers.get("authorization") && (request.headers.get("cookie") ?? "").includes(SESSION_COOKIE + "=")) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) return serveAdminUi(request, url, ADMIN_UI)!;
    if (request.method === "OPTIONS")
      return new Response(null, {
        status: 204,
        headers: {
          ...(allowed ? { "access-control-allow-origin": allowed, "access-control-allow-credentials": "true", vary: "Origin" } : {}),
          "access-control-allow-methods": "GET, POST, PUT",
          "access-control-allow-headers": "content-type, authorization",
          "access-control-max-age": "600",
        },
      });
    const directory = env.DIRECTORY.get(env.DIRECTORY.idFromName("directory"));
    // TEST_INSTANCE is set only by the local test helper (tells parallel test servers apart).
    // DOMAIN-2 (D-694): hand a browser's saved data to a new origin as an opaque, encrypted, one-time blob.
    if (parts[0] === "api" && parts[1] === "move" && request.method === "POST" && (parts.length === 2 || (parts.length === 3 && parts[2] === "take"))) {
      if (!allowed) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
      const taking = parts.length === 3;
      if (await directory.hit((taking ? "move-take:" : "move:") + (await clientKey(request)), taking ? 30 : 10)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
      let input: Record<string, unknown>;
      try {
        input = await readJsonObject(request, MOVE_MAX_BODY);
      } catch {
        return fail(400, "INVALID", "요청이 올바르지 않아요.", allowed);
      }
      if (taking) {
        const id = typeof input.id === "string" && MOVE_ID.test(input.id) ? input.id : null;
        if (!id) return fail(400, "INVALID", "요청이 올바르지 않아요.", allowed);
        const blob = await directory.moveTake(id);
        return blob ? json(200, { blob }, allowed) : fail(404, "MOVE_GONE", "이전할 데이터를 찾을 수 없어요.", allowed);
      }
      const blob = typeof input.blob === "string" ? input.blob : "";
      if (!MOVE_BLOB.test(blob) || blob.length > MOVE_MAX_BLOB) return fail(400, "INVALID", "요청이 올바르지 않아요.", allowed);
      const id = await directory.moveSave(blob, await clientKey(request));
      return id ? json(201, { id, ttlMs: MOVE_TTL_MS }, allowed) : fail(503, "MOVE_BUSY", "지금은 데이터를 옮길 수 없어요. 잠시 후 다시 시도해 주세요.", allowed);
    }
    if (url.pathname === "/healthz") return json(200, { ok: true, ...(env.TEST_INSTANCE ? { instance: env.TEST_INSTANCE } : {}) }, allowed);
    // SECURITY-2 P-2: the public operations probe shows only today's room count and the live room count (ops-status,
    // post-release live check). Limits, the server-AI budget and the capacity are in the admin metrics, not here.
    if (url.pathname === "/usage" && request.method === "GET") {
      const { roomsToday, liveRooms } = await directory.usage();
      return json(200, { roomsToday, liveRooms }, allowed);
    }
    const roomStub = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
    /** SEC-1 2차 SOC-3 / RA-SO-1: a block (either direction) between this account and any account in the room. Errors = blocked. */
    const blockedInRoom = async (code: string, userId: string) => {
      const ids = (await roomStub(code).memberAccountIds().catch(() => null))?.filter((id) => id !== userId);
      if (ids === undefined) return true;
      if (!ids.length) return false;
      return (env.USERS.get(env.USERS.idFromName(userId)) as unknown as { blockedWithAny(ids: string[]): Promise<boolean> }).blockedWithAny(ids).catch(() => true);
    };
    // release-guard:auth begin — D-307: any change between these markers is a manual Worker release
    const auth = authConfig(env);
    const backends: AccountBackends = {
      user: (id) => env.USERS.get(env.USERS.idFromName(id)) as unknown as UserApi,
      guest: (id) => env.GUESTS.get(env.GUESTS.idFromName(id)) as unknown as GuestApi,
      // Per-account limits ("me:") are counted in this isolate's memory: a signed-in call no longer
      // costs an extra request to the global RoomDirectory (its duration was the largest on the
      // 2026-11-24 dashboard). Limits by IP (login, exchange, profiles) stay global in the directory.
      limited: (key, perMinute) => (key.startsWith("me:") ? Promise.resolve(isolateLimited(key, perMinute)) : directory.hit(key, perMinute)),
      fetcher: (input, init) => fetch(input, init),
      // ADMIN-1: Google re-authentication → one-time admin ticket, only for accounts in ADMIN_ACCOUNTS
      isAdmin: env.ADMIN ? (userId: string) => adminSettings(env).accounts.has(userId) : undefined,
      adminReauth: env.ADMIN ? async (userId, cs, authTime) => (adminSettings(env).accounts.has(userId) ? ((await (env.ADMIN.get(env.ADMIN.idFromName("admin")) as unknown as { op(n: string, ...a: unknown[]): Promise<unknown> }).op("createReauth", userId, cs, authTime, Date.now())) as string) : null) : undefined,
      now: Date.now,
      quoteRequired: env.ECONOMY_QUOTE === "required",
      socialV2: env.SOCIAL_V2 === "on",
      guestWallet: env.ECONOMY === "on" && env.GUEST_WALLET === "on",
      offlineRewards: env.ECONOMY === "on" && env.OFFLINE_REWARDS === "on",
    };
    /** Signed-in identity for a seat (an invalid or expired session simply plays as a guest). */
    const seatIdentity = async () => {
      if (!auth) return null;
      const user = await sessionUser(request, backends);
      // ADMIN-1: a restricted / suspended member cannot take an account seat (enforced in the catch below)
      if (user?.restricted) throw new Error("SANCTIONED");
      return user ? { userId: user.userId } : null;
    };
    // release-guard:auth end
    /**
     * A signed-in seat's name and look, read from the account — never from the client: the account
     * nickname replaces whatever name the page sent (members use one nickname everywhere).
     */
    const seatInfo = async (identity: { userId: string } | null, name: unknown) => {
      if (!identity) return { name, look: null };
      const info = await env.USERS.get(env.USERS.idFromName(identity.userId)).seat().catch(() => null);
      return { name: info?.nickname ?? name, look: info?.look ?? null };
    };

    /** GUEST-I: a guest seat that proved its device key (only while the guest wallet is on). */
    const guestOn = env.ECONOMY === "on" && env.GUEST_WALLET === "on";
    const guestSeat = async (identity: { userId: string } | null, key: unknown) => {
      if (identity || !guestOn) return { guestId: null as string | null, look: null as PublicLook | null };
      const guestId = await guestIdFromKey(key);
      if (!guestId) return { guestId: null, look: null };
      return { guestId, look: await (env.GUESTS.get(env.GUESTS.idFromName(guestId)) as unknown as { look(id: string): Promise<PublicLook | null> }).look(guestId).catch(() => null) };
    };

    const hub = () => env.HUB.get(env.HUB.idFromName("hub"));
    // LIVE-1: daily content is off unless the flag, the secret and sign-in are all configured.
    const secrets = dailySecrets(env);
    if (env.DAILY === "on" && !secrets.ok) console.error("DAILY_SECRET_CONFIG", secrets.reason); // the reason never contains a secret value
    const dailyOn = env.DAILY === "on" && secrets.ok && !!auth;
    const dailyBoard = (date: string) => env.DAILY_BOARDS.get(env.DAILY_BOARDS.idFromName(boardName(DAILY_RULES, date))) as unknown as DailyBoardApi;
    try {
      // Quick match queue (Phase 4.5): one hibernatable socket per waiting player on the hub object.
      if (url.pathname === "/ws/match") {
        if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
        if (!allowed) return new Response("forbidden", { status: 403 });
        if (await directory.hit("queue:" + (await clientKey(request)), config.joinPerMinute)) return new Response(null, { status: 429 });
        return hub().fetch(request);
      }
      // What this server offers (the page hides what is not available).
      if (url.pathname === "/api/features" && request.method === "GET")
        return json(200, { quickMatch: true, publicSpectate: true, signIn: !!auth, createSettings: true, defaultTurnTimeoutMs: config.turnTimeoutMs, backgroundMatch: true, activity: true, friendPublicSpectate: true, lobbyWatch: true, social: !!auth, socialV2: !!auth && env.SOCIAL_V2 === "on", economy: !!auth && env.ECONOMY === "on", daily: dailyOn,
          // FRIEND-ROOM-1: on its own line so the guarded feature line above stays as released (auto Worker release).
          dynamicRooms: true,
          // ANALYTICS-2 (D-614): anonymous counters for members and guests alike; off until LEGAL-1 + OWNER approval.
          // Its own line so the release guard of the payout-flag line below stays untouched.
          playStats: env.PLAY_STATS === "on" && !!env.STATS,
          // COMMERCIALIZATION-1 (D-1454): server-side ad kill switch; the client never shows an ad on anything but an explicit true.
          ads: env.ADS_DISPLAY === "on",
          // 13-category rules for friend rooms (RULE13_ONLINE); off unless set.
          rule13Online: env.RULE13_ONLINE === "on",
          // INT-1 entry flags (src/shell/entries.ts): every member feature is hidden unless its own variable is "on".
          retention: !!auth && env.ECONOMY === "on" && env.RETENTION === "on", guestWallet: !!auth && env.ECONOMY === "on" && env.GUEST_WALLET === "on", offlineRewards: !!auth && env.ECONOMY === "on" && env.OFFLINE_REWARDS === "on", feedback: !!auth && env.FEEDBACK_BOARD === "on", mailbox: !!auth && env.MAILBOX === "on", notices: env.NOTICES === "on" }, allowed, "public, max-age=60");
      // OPS-ALERTS-1: anomaly codes derived from the existing counters (codes and severities only, no counts, no identifiers).
      if (url.pathname === "/api/ops/alerts" && request.method === "GET") {
        if (isolateLimited("ops-alerts:" + (await clientKey(request)), 10)) return fail(429, "RATE_LIMITED", "Too many requests.", allowed);
        isolateOpsAlerts ??= createAlertsCache(async () => {
          const today = kstDayOf(Date.now());
          const range = await hub().reportRange(today - 8, today).catch(() => null);
          return range ? (range.days as never) : null;
        });
        const body = await isolateOpsAlerts(Date.now());
        return json(200, { status: body.status, ...(body.alerts ? { alerts: body.alerts } : {}) }, allowed, "public, max-age=300");
      }
      if (url.pathname === "/api/activity" && request.method === "GET") {
        if (isolateLimited("activity:" + (await clientKey(request)), 15)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
        // PR118-02: one hub call (the hub caches the directory lookup), and this isolate reuses the
        // answer for half the hub window. Data is at most about 1.5 × ACTIVITY_CACHE_MS old.
        const ttl = config.activityCacheMs / 2;
        if (!isolateActivity || Date.now() - isolateActivity.at >= ttl) isolateActivity = { at: Date.now(), value: await hub().activity() };
        return json(200, isolateActivity.value, allowed, `public, max-age=${Math.max(1, Math.round(config.activityCacheMs / 1000))}`);
      }
      // ANALYTICS-2 (D-613~D-615): one batch of anonymous daily counters. No session, no guest key, no identifier is
      // read or stored; the edge country is counted once per visit batch. Off = 404 STATS_OFF (the client clears its queue).
      if (url.pathname === "/api/stats" && request.method === "POST") {
        if (env.PLAY_STATS !== "on" || !env.STATS) return fail(404, "STATS_OFF", "통계 수집이 꺼져 있습니다.", allowed);
        const statsClient = await clientKey(request);
        if (isolateLimited("stats:" + statsClient, 6)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
        let body: unknown;
        try {
          body = await readJsonObject(request, STAT_LIMITS.bodyBytes);
        } catch {
          return fail(400, "INVALID_STATS", "통계 형식이 올바르지 않습니다.", allowed);
        }
        const country = (request as unknown as { cf?: { country?: unknown } }).cf?.country;
        const result = await env.STATS.get(env.STATS.idFromName("stats")).ingest(body, typeof country === "string" ? country : null, statsClient);
        if (!result) return fail(400, "INVALID_STATS", "통계 형식이 올바르지 않습니다.", allowed);
        // the object's global limits (per client and service-wide, memory only); the device keeps its batch and retries later
        if (result.status === "limited") return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
        return json(200, { ok: true, status: result.status }, allowed);
      }
      // Public spectating list: cheap, cached briefly; no tokens, no keys, no account ids in it.
      if (url.pathname === "/api/spectate/rooms" && request.method === "GET") {
        if (await directory.hit("list:" + (await clientKey(request)), 30)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
        return json(200, { rooms: await hub().list() }, allowed, "public, max-age=5");
      }
      // Public list → watch key. Addressed by the spectate id only; the room code is never returned (PR118-01).
      if (parts[0] === "api" && parts[1] === "spectate" && parts.length === 4 && parts[3] === "watch" && request.method === "POST") {
        const sid = normalizeSpectateId(parts[2]);
        if (!sid) return fail(404, "ROOM_NOT_FOUND", "경기를 찾을 수 없어요.", allowed);
        const verdict = await directory.resolveSpectate(await clientKey(request), sid);
        if (!verdict.ok) return fail(verdict.status, verdict.code, verdict.message, allowed);
        const key = await roomStub(verdict.code!).publicWatch(sid);
        return key ? json(200, { id: sid, code: sid, key }, allowed) : fail(409, "NOT_PUBLIC", "지금은 이 경기를 관전할 수 없어요. 끝났거나 관전 인원이 가득 찼어요.", allowed);
      }
      // LAB-ADMIN-1: tickets and tokens are sealed with AUTH_SECRET (not stored); the account's role is re-read from ADMIN_ACCOUNTS.
      const labCrypto: LabCrypto | null = auth ? { seal: (v) => seal(v, auth.secret), unseal: (v) => unseal(v, auth.secret) } : null;
      // ADMIN-1 / FEEDBACK-1 backends (Durable Object stubs; admin/api.ts holds every check).
      const seo: SeoDeps = {
        fetch: (input, init) => fetch(input, init),
        repo: env.SEO_DATA_REPOSITORY,
        readToken: env.SEO_DATA_READ_TOKEN,
        now: Date.now,
      };
      const engagement = (): AdminBackends => ({
        settings: adminSettings(env),
        admin: { op: (name, ...args) => (env.ADMIN.get(env.ADMIN.idFromName("admin")) as unknown as { op(n: string, ...a: unknown[]): Promise<never> }).op(name, ...args), schedule: () => env.ADMIN.get(env.ADMIN.idFromName("admin")).schedule() },
        board: { op: (name, ...args) => (env.FEEDBACK.get(env.FEEDBACK.idFromName("board")) as unknown as { op(n: string, ...a: unknown[]): Promise<never> }).op(name, ...args) },
        user: (id) => env.USERS.get(env.USERS.idFromName(id)) as unknown as AdminUserApi,
        sessionUser: (r) => (auth ? sessionUser(r, backends) : Promise.resolve(null)),
        hubReport: (d) => hub().report(d) as never,
        hubRange: (from, to) => hub().reportRange(from, to) as never,
        ...(env.PLAY_STATS === "on" && env.STATS ? { playStats: (from: string, to: string) => env.STATS!.get(env.STATS!.idFromName("stats")).summary(from, to, null) } : {}),
        searchConsole: () => loadSearchConsole(seo),
        webAnalytics: () => loadWebAnalytics(seo),
        usage: () => directory.usage(),
        liveActivity: () => hub().activity(),
        flags: { signIn: !!auth, economy: env.ECONOMY === "on", diceDraw: env.DICE_DRAW === "on", adminWrites: env.ADMIN_WRITES === "on", approval: adminSettings(env).approval /* SEC-1 2차 ADM-8: the policy the router applies */, feedback: env.FEEDBACK_BOARD === "on", attachments: false, friendResidueCleanup: env.FRIEND_RESIDUE_CLEANUP ?? "off" },
        limited: (key, perMinute) => directory.hit(key, perMinute),
        count: (name, n) => hub().count(name, n),
        client: "",
        now: Date.now,
        feedback: !!auth && env.FEEDBACK_BOARD === "on",
        economy: !!auth && env.ECONOMY === "on",
        rewards: !!auth && env.ECONOMY === "on" && env.RETENTION === "on",
        // INT-1: LIVE-1 daily operations as admin console extensions (stats.read / content.write + audit).
        // The shared ADMIN_TOKEN path for daily routes stays removed.
        extensions: [
          ...dailyAdminRoutes({ board: dailyBoard, now: dailyClock(env), ...(secrets.ok ? { secretFor: secrets.secretFor } : {}) }),
          // LAB-ADMIN-1: a 60 s ticket to open one research lab on the game site (permission lab.use, audited)
          ...labAdminRoutes({ crypto: labCrypto }),
          // DEV-DASHBOARD-1: read-only development status (GET only, stats.read)
          ...devDashboardRoutes({ fetch: (u, i) => fetch(u, i), ...(env.DEV_GITHUB_TOKEN ? { token: env.DEV_GITHUB_TOKEN } : {}), repo: "oyueo-mm/YachtLab", now: Date.now, pagesUrls: DEFAULT_PAGES_URLS }),
          // SEO-GSC-1: Search Console data collected by the daily workflow (GET only, stats.read)
          ...seoRoutes(seo),
          // CF-ANALYTICS-1: Cloudflare Web Analytics / HTTP analytics snapshot (GET only, stats.read)
          ...webAnalyticsRoutes(seo),
        ],
      });
      // LAB-ADMIN-1: the game site asks whether this browser may show the research labs (answers 404 otherwise).
      if (parts[0] === "api" && parts[1] === "lab" && parts.length === 3) {
        const routed = await handleLabGate(request, url, { originAllowed: !!allowed, crypto: labCrypto, roleOf: (id) => adminSettings(env).accounts.get(id), now: Date.now, limited: (key, perMinute) => directory.hit(key, perMinute), client: await clientKey(request) }, (status, body) => json(status, body, allowed));
        if (routed) return routed;
      }
      // NEXT-2 FEEDBACK (D-356): signed-out private bug intake — origin required, FEEDBACK_BOARD switch, no sign-in.
      if (parts[0] === "api" && parts[1] === "bug-reports" && parts.length === 2) {
        if (!allowed) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
        const routed = await handleGuestBugRoute(request, url, { enabled: env.FEEDBACK_BOARD === "on", client: await clientKey(request), now: Date.now, limited: (key, perMinute) => directory.hit(key, perMinute), board: engagement().board }, (status, body) => json(status, body, allowed));
        if (routed) return routed;
      }
      if (parts[0] === "api" && (parts[1] === "notices" || parts[1] === "suggestions" || parts[1] === "reports" || (parts[1] === "me" && (["mailbox", "redeem", "sanctions", "appeals"].includes(parts[2] ?? "") || (parts[2] === "rewards" && parts[3] === "redeem" && parts.length === 4))))) {
        if (request.method !== "GET" && !allowed) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
        const reply = (status: number, body: unknown) => json(status, body, allowed, parts[1] === "notices" && status === 200 ? "public, max-age=60" : "no-store");
        if (parts[1] === "notices" && (!env.ADMIN || env.NOTICES !== "on")) return reply(200, { notices: [] }); // INT-4: flag off → no admin index call
        if (parts[1] === "notices" && request.method === "GET") {
          // INT-4: a public, unauthenticated route — one admin index read per isolate per NOTICES_CACHE_MS, and a per-client limit
          if (isolateLimited("notices:" + (await clientKey(request)), 30)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
          if (isolateNotices && Date.now() - isolateNotices.at < NOTICES_CACHE_MS) return reply(200, isolateNotices.value);
        }
        const routed = await handleEngagementRoute(request, url, { ...engagement(), client: await clientKey(request) }, reply);
        if (routed && parts[1] === "notices" && routed.status === 200) isolateNotices = { at: Date.now(), value: await routed.clone().json() };
        if (routed) return routed;
      }
      // Operations metrics (administrator only: a Worker secret, never in the web bundle).
      // release-guard:auth begin — D-307: any change between these markers is a manual Worker release
      if (parts[0] === "api" && parts[1] === "admin") {
        const token = env.ADMIN_TOKEN;
        const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        const legacy = !!token && token.length >= 32 && given.length === token.length && sameText(given, token);
        // ADMIN-1 console: member session → admin session, role from the ADMIN_ACCOUNTS secret (admin/api.ts).
        if (!legacy) {
          if (!env.ADMIN || !auth) return fail(404, "NOT_FOUND", "없는 주소입니다.", null);
          // D-451: passkeys belong to this admin origin (RP ID = this Worker's host name), never to github.io
          const adminBackends = engagement();
          adminBackends.settings = { ...adminBackends.settings, passkey: { ...passkeyConfig(url.origin + "/"), enrollCode: adminBackends.settings.passkey.enrollCode } };
          return handleAdminRoute(request, url, { ...adminBackends, client: await clientKey(request) }, (status, body) => json(status, body, null));
        }
        // Legacy shared token (D-115): read-only allowlist, rate-limited, every use in the admin audit log.
        // No write and no new route may be served here — modules register console routes instead.
        const routes = legacyTokenRoutes(env.ADMIN_TOKEN_ROUTES);
        const route = url.pathname === "/api/admin/metrics" ? "metrics" : parts[2] === "ledger" && parts.length === 4 && /^u_[A-Za-z0-9_-]{22}$/.test(parts[3]) ? "ledger" : null;
        if (request.method !== "GET" || !route || !routes.has(route)) return fail(404, "NOT_FOUND", "없는 주소입니다.", null);
        if (await directory.hit("admin-legacy:" + (await clientKey(request)), 30)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", null);
        // SEC-1 2차 ADM-2: no audit row, no answer (the legacy token is never served unlogged)
        const logged = await (env.ADMIN?.get(env.ADMIN.idFromName("admin")) as unknown as { op(n: string, ...a: unknown[]): Promise<unknown> } | undefined)?.op("audit", { at: Date.now(), actor: "token:ADMIN_TOKEN", role: "legacy-token", action: "legacy." + route, target: route === "ledger" ? parts[3] : "", result: "ok", client: await clientKey(request) }).then(() => true, () => false);
        if (!logged) {
          console.warn("ADMIN_LEGACY_AUDIT_FAILED");
          return fail(503, "AUDIT_UNAVAILABLE", "잠시 후 다시 시도해 주세요.", null);
        }
        if (route === "metrics") return json(200, { usage: await directory.usage(), hub: await hub().report(Math.min(60, Number(url.searchParams.get("days") ?? 14) || 14)) }, null);
        return json(200, await env.USERS.get(env.USERS.idFromName(parts[3])).verifyLedger(), null);
      }
      // release-guard:auth end
      // Server AI matches are retired (D-1292): no room, budget or reward is touched. Past matches stay in the records.
      if (url.pathname === "/api/ai/start" && request.method === "POST") {
        if (!allowed) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
        return fail(410, "AI_RETIRED", "서버 AI 대전은 종료됐어요. 기기 안에서 하는 AI 대전을 이용해 주세요.", allowed);
      }
      // WebSocket: /ws/:code — origin required, the room accepts it with the Hibernation API.
      if (parts[0] === "ws" && parts.length === 2) {
        if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
        if (!allowed) return new Response("forbidden", { status: 403 });
        // /ws/:code (players; legacy watch links) or /ws/:sid (watch links and the public list).
        const code = normalizeCode(parts[1]);
        const sid = code ? null : normalizeSpectateId(parts[1]);
        if (!code && !sid) return new Response("not found", { status: 404 });
        const verdict = code ? await directory.check(await clientKey(request), code, "peek") : await directory.resolveSpectate(await clientKey(request), sid!);
        if (!verdict.ok) return new Response(null, { status: verdict.status });
        return roomStub(code ?? (verdict as unknown as { code: string }).code).fetch(request);
      }
      // 오늘의 요트 / 오늘의 퍼즐 (LIVE-1): behind the DAILY flag.
      if (url.pathname.startsWith("/api/daily/")) {
        if (!dailyOn) return fail(404, "DAILY_OFF", "오늘의 요트는 아직 준비 중이에요.", allowed);
        if (!allowed && request.method !== "GET") return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
        // SEC-1 2차 INT-1: same limited reader as every other route (declared length and streamed bytes)
        const readJson = () => readJsonObject(request, BODY_LIMITS.daily);
        let identity: Promise<{ userId: string; suspended: boolean } | null> | null = null;
        const res = await handleDailyRoute(request, url, {
          secretFor: (date) => (secrets as Extract<typeof secrets, { ok: true }>).secretFor(date),
          ranking: env.DAILY_RANKING === "on",
          extras: dailyExtrasOn(env),
          rewards: DAILY_REWARDS_APPROVED && env.ECONOMY === "on" && env.RETENTION === "on",
          // PUZZLE-AD-RETRY: test ads only, and only while the puzzle coins themselves are payable
          puzzleRetry: DAILY_REWARDS_APPROVED && env.ECONOMY === "on" && env.RETENTION === "on" && isLoopbackUrl(env.APP_URL) ? puzzleRetryMode(env.DAILY_PUZZLE_RETRY) : null,
          now: dailyClock(env),
          me: () => (identity ??= sessionUser(request, backends).then((u) => (u ? { userId: u.userId, suspended: u.suspended } : null))),
          user: (id) => env.USERS.get(env.USERS.idFromName(id)) as unknown as DailyUserApi,
          board: dailyBoard,
          limited: isolateLimited,
          clientKey: () => clientKey(request),
          reply: (status, body, cache) => json(status, body, allowed, cache),
        }, readJson);
        if (res) return res;
      }
      // Friends & invites (I/J): members only; players are addressed by friend code.
      const friendPath = url.pathname.startsWith("/api/me/friends") || url.pathname === "/api/me/inbox" || url.pathname.startsWith("/api/me/invites") || url.pathname === "/api/me/presence" || url.pathname === "/api/me/profile/pins";
      const roomInvite = parts[0] === "api" && parts[1] === "rooms" && parts.length === 4 && parts[3] === "invite" && request.method === "POST";
      if (friendPath || roomInvite) {
        if (!allowed && request.method !== "GET") return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
        if (!auth) return fail(404, "AUTH_DISABLED", "회원 로그인은 아직 준비 중이에요.", allowed);
        const me = await sessionUser(request, backends);
        if (!me) return fail(401, "UNAUTHENTICATED", "친구 기능은 로그인한 회원만 쓸 수 있어요.", allowed);
        if (me.suspended || (me.restricted && request.method !== "GET")) return fail(403, "SANCTIONED", "이용 제한 중에는 친구 기능을 쓸 수 없어요.", allowed);
        if (isolateLimited("me:" + me.userId, 120)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
        const deps: FriendDeps = {
          user: (id) => env.USERS.get(env.USERS.idFromName(id)) as unknown as FriendUser,
          index: env.FRIENDS.get(env.FRIENDS.idFromName("index")) as unknown as FriendDeps["index"],
          limited: (key, perMinute) => Promise.resolve(isolateLimited(key, perMinute)),
          now: Date.now,
          residue: (["dry-run", "on"].includes(env.FRIEND_RESIDUE_CLEANUP ?? "") ? env.FRIEND_RESIDUE_CLEANUP : "off") as ResidueMode,
          metric: (key, n) => {
            console.log("FRIEND_RESIDUE", JSON.stringify({ [key]: n })); // counts only, no ids
            return hub().count(key, n).catch(() => undefined);
          },
          // INT-1: SOCIAL_V2 off → no central presence (the per-account fan-out of production main) and no v2 routes.
          presence: env.SOCIAL_V2 === "on" ? (env.FRIENDS.get(env.FRIENDS.idFromName("index")) as unknown as FriendDeps["presence"]) : undefined,
          socialV2: env.SOCIAL_V2 === "on",
          sharesRoom: async (room, a, b) => {
            const c = normalizeCode(room);
            return c ? roomStub(c).sharesRoom(a, b) : false;
          },
          roomMembers: async (room) => {
            const c = normalizeCode(room);
            return c ? roomStub(c).memberAccountIds() : [];
          },
        };
        // SEC-15 (C4 B-31) / SEC-1: oversized declared bodies are refused before reading, and bodies without a
        // declared length are read through a byte cap (worker/src/limits.ts) — never buffered whole.
        const readJson = () => readJsonObject(request, BODY_LIMITS.social);
        if (roomInvite) {
          const code = normalizeCode(parts[2]);
          if (!code) return fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요.", allowed);
          if (isolateLimited("invite:" + me.userId, 20)) return fail(429, "RATE_LIMITED", "초대를 너무 많이 보냈어요. 잠시 후 다시 해 주세요.", allowed);
          const state = await roomStub(code).inviteState(me.userId);
          if (!state.ok) return fail(409, "INVITE_" + state.reason.toUpperCase().replace("-", "_"), state.reason === "full" ? "방이 가득 찼어요." : state.reason === "started" ? "이미 경기가 시작된 방이에요." : "이 방에서 친구를 초대할 수 없어요.", allowed);
          const input = await readJson();
          const codes = Array.isArray(input.friends) ? input.friends.filter((c): c is string => typeof c === "string") : [];
          const results = await sendInvites(me, codes.slice(0, Math.max(0, state.seats - state.players) + 5), code, deps, () => crypto.randomUUID());
          return json(200, { results }, allowed);
        }
        // SOC-1: direct challenge from the friend list (a 1:1 friend room + an invite, deduplicated).
        if (url.pathname === "/api/me/friends/challenge" && request.method === "POST") {
          const input = await readJson();
          const key = await clientKey(request);
          const out = await challenge(me, input.code, deps, {
            create: async () => {
              const slot = await directory.allocate(key);
              if (!slot.ok) return { ok: false, status: slot.status, code: slot.code, message: slot.message };
              const identity = { userId: me.userId };
              const seat = await seatInfo(identity, null);
              const joined = await roomStub(slot.code!).create(slot.code!, seat.name, identity, seat.look, 2);
              if (!joined.ok) {
                await directory.release(slot.code!);
                return { ok: false, status: joined.status, code: joined.error.code, message: joined.error.message };
              }
              return { ok: true, code: slot.code!, playerId: joined.playerId, token: joined.token };
            },
            open: async (room) => (await roomStub(room).inviteState(me.userId)).ok,
          }, () => crypto.randomUUID());
          return json(out.status, out.body, allowed);
        }
        if (url.pathname === "/api/me/invites/accept" && request.method === "POST") {
          const input = await readJson();
          if (typeof input.id !== "string" || !INVITE_ID.test(input.id)) return fail(400, "INVITE_ID", "초대 정보가 올바르지 않아요.", allowed);
          if (isolateLimited("finv:" + me.userId, 30)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
          const taken = await deps.user(me.userId).fr<{ invite: { id: string; room: string }; fromId: string } | null>("takeInviteFrom", String(input.id ?? ""), Date.now());
          const inv = taken?.invite ?? null;
          if (!inv) return fail(404, "INVITE_EXPIRED", "초대가 만료되었거나 이미 처리됐어요.", allowed);
          // RA-SO-1: the invite path enters the same room as a code join, so the same block check applies (any
          // member of the room, either direction; fail closed). The invite is used up; the sender's copy is left to
          // expire, as for a silently dropped invite (nothing tells anyone who blocks whom).
          if (await blockedInRoom(inv.room, me.userId)) return fail(409, "ROOM_UNAVAILABLE", ROOM_UNAVAILABLE_MESSAGE, allowed);
          if (deps.socialV2 !== false) await deps.user(taken!.fromId).social?.("answerSent", inv.id, "accepted").catch(() => undefined);
          const verdict = await directory.check(await clientKey(request), inv.room, "join");
          if (!verdict.ok) return fail(verdict.status, verdict.code, verdict.message, allowed);
          const identity = { userId: me.userId };
          const seat = await seatInfo(identity, null);
          const joined = await roomStub(inv.room).join(seat.name, identity, seat.look, null, input.rules13 === true);
          if (!joined.ok) {
            const message = joined.error.code === "MATCH_FULL" ? "방이 가득 찼어요." : joined.error.code === "WRONG_PHASE" ? "이미 경기가 시작된 방이에요." : joined.error.code === "ROOM_CLOSED" ? "방이 닫혔어요." : joined.error.message;
            return fail(joined.status, joined.error.code, message, allowed);
          }
          return json(201, { code: inv.room, playerId: joined.playerId, token: joined.token }, allowed);
        }
        const res = await handleFriendRoute(request, url, me, deps, (status, body) => json(status, body, allowed), readJson);
        if (res) return res;
      }
      // Account routes (Phase 4). Browser API calls need an allowed Origin; the Google redirect pages do not.
      if (url.pathname.startsWith("/auth/") || (parts[0] === "api" && parts[1] !== "rooms")) {
        // D-451: the admin page (this Worker's own origin) may finish its sign-in here (ADMIN_SELF_PATHS only)
        if (url.pathname.startsWith("/api/") && !allowed && !selfOrigin && request.method !== "GET") return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
        const res = await handleAccountRoute(request, url, auth, backends, await clientKey(request), (status, body) => json(status, body, allowed));
        if (res) return res;
      }
      if (parts[0] !== "api" || parts[1] !== "rooms") return fail(404, "NOT_FOUND", "없는 주소입니다.", allowed);

      if (request.method === "POST" && parts.length === 2) {
        const body = await readBody(request);
        const settings = body.settings === undefined ? undefined : parseRoomSettings(body.settings);
        if (settings === null) return fail(400, "BAD_REQUEST", "경기 방식과 제한 시간을 확인해 주세요.", allowed);
        if (settings?.rules && env.RULE13_ONLINE !== "on") return fail(400, "BAD_REQUEST", "The 13-category rules are not open yet.", allowed);
        const slot = await directory.allocate(await clientKey(request));
        if (!slot.ok) return fail(slot.status, slot.code, slot.message, allowed);
        const identity = await seatIdentity();
        const seat = await seatInfo(identity, body.name);
        const guest = await guestSeat(identity, body.guestKey);
        const joined = await roomStub(slot.code!).create(slot.code!, seat.name, identity, seat.look ?? guest.look, maxPlayersOf(body.maxPlayers), settings, guest.guestId, body.rules13 === true);
        if (!joined.ok) {
          await directory.release(slot.code!);
          return fail(joined.status, joined.error.code, joined.error.message, allowed);
        }
        return json(201, { code: slot.code, playerId: joined.playerId, token: joined.token }, allowed);
      }

      const code = normalizeCode(parts[2]);
      if (!code) return fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요. 초대 코드를 확인해 주세요.", allowed);
      const isJoin = request.method === "POST" && parts.length === 4 && parts[3] === "join";
      const isPeek = request.method === "GET" && parts.length === 3;
      const isSeat = request.method === "POST" && parts.length === 4 && parts[3] === "seat";
      if (!isJoin && !isPeek && !isSeat) return fail(404, "NOT_FOUND", "없는 주소입니다.", allowed);
      const joinBody = isJoin || isSeat ? await readBody(request) : undefined;
      const name = joinBody?.name;
      const leave = isSeat && joinBody?.leave === true;
      const verdict = await directory.check(await clientKey(request), code, isJoin || leave ? "join" : "peek");
      if (!verdict.ok) return fail(verdict.status, verdict.code, verdict.message, allowed);
      const room = roomStub(code);
      // BUG-ROOM (D-320): the "참가 중인 방" list checks each saved seat; the token travels in the body only.
      if (isSeat) {
        const state = await room.seat(joinBody?.token, leave);
        return state ? json(200, { code, ...state }, allowed) : fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요. 이미 정리된 방이에요.", allowed);
      }
      if (isPeek) {
        const summary = await room.summary();
        return summary ? json(200, summary, allowed) : fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요. 초대 코드를 확인해 주세요.", allowed);
      }
      const identity = await seatIdentity();
      // SEC-1 2차 SOC-3: a member does not join a friend room where a block stands between them and a member
      // (either direction). The answer is the generic "cannot join" one, so it does not tell who blocked whom.
      if (identity?.userId && (await blockedInRoom(code, identity.userId))) return fail(409, "ROOM_UNAVAILABLE", ROOM_UNAVAILABLE_MESSAGE, allowed);
      const seat = await seatInfo(identity, name);
      const guest = await guestSeat(identity, joinBody?.guestKey);
      const joined = await room.join(seat.name, identity, seat.look ?? guest.look, guest.guestId, joinBody?.rules13 === true);
      if (!joined.ok) {
        const message = joined.error.code === "MATCH_FULL" ? "방이 가득 찼어요." : joined.error.code === "WRONG_PHASE" ? "이미 경기가 시작된 방이에요." : joined.error.message;
        return fail(joined.status, joined.error.code, message, allowed);
      }
      return json(201, { code, playerId: joined.playerId, token: joined.token }, allowed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg === "too large" || error instanceof SyntaxError || error instanceof TypeError) return fail(400, "INVALID_COMMAND", "요청 형식이 올바르지 않습니다.", allowed);
      if (msg === "SANCTIONED") return fail(403, "SANCTIONED", "이용 제한 중에는 온라인 대전을 할 수 없어요.", allowed);
      console.error("ONLINE_WORKER_UNEXPECTED");
      // ADMIN-1 system status: an error counter only (no request data)
      await env.HUB.get(env.HUB.idFromName("hub")).count("worker.error").catch(() => undefined);
      return fail(500, "SERVER", "서버 오류가 발생했어요.", allowed);
    }
  },
} satisfies ExportedHandler<Env>;

export { ROOM_LIMITS };
