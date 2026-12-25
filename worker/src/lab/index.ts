import { DurableObject } from "cloudflare:workers";
import { newRoomCode, normalizeCode, normalizeSpectateId, parseRoomSettings, type RoomRecord, type RoomSettings } from "../../../src/online/room";
import type { PublicLook } from "../../../src/economy/live/catalog";
import { RoomHost, type HostSocket, type HostStorage } from "../host";
import { readConfig, type ConfigVars, type OnlineConfig } from "../config";
import { readJsonObject } from "../limits";
import { cryptoDiceSource, type DiceSource } from "../../../src/online/dice-source";
import { GUEST_PREFIX, LAB_DICE_MAX, LAB_MAX_SEATS, MAX_BODY, encoder } from "./shared";
import { LAB_TOKEN_HEADER, verifyAdminToken, type Verdict as AdminVerdict } from "./admin-verify";

/**
 * TEST-LAB-1 (D-840~): the isolated online test environment.
 *
 * A separate Worker (`yachtlab-lab`, worker/wrangler.lab.toml) that runs the SAME room engine as production (RoomHost →
 * OnlineRoom → the shared game engine, the same WebSocket protocol) but is wired to nothing else:
 *   - no USERS / GUESTS / HUB / FRIENDS / ADMIN / DAILY / STATS bindings → no account, wallet, quest, achievement,
 *     record, ranking, presence, matchmaking, public list or statistics call is even expressible here;
 *   - no sign-in and no admin: seats are synthetic `lab_…` guests created by this Worker, never an account seat;
 *   - every create / join / preview / list / purge needs an administrator session (LAB-FIX-1): a short token that the game
 *     Worker issued to a signed-in administrator and re-validates on every check (worker/src/lab/admin-verify.ts). This Worker
 *     holds no secret for it (fail closed when LAB_VERIFY_URL is unset); a seat itself is a bearer token like in production;
 *   - its own caps (live rooms, rooms per day, room lifetime) so test traffic cannot exhaust the account's free plan.
 * Docs: docs/online/TEST-LAB.md.
 */

export interface LabEnv extends ConfigVars {
  ROOMS: DurableObjectNamespace<LabRoom>;
  DIRECTORY: DurableObjectNamespace<LabDirectory>;
  /** The game Worker's administrator verify route (LAB-FIX-1). Unset = every lab route answers 404 LAB_OFF. A plain var, not a secret. */
  LAB_VERIFY_URL?: string;
  /** Local tests only: echoed by /healthz so a test talks to its own server process. */
  TEST_INSTANCE?: string;
}

async function clientKey(request: Request): Promise<string> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode("yachtlab-lab:" + ip));
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const CORS_HEADERS = "content-type, " + LAB_TOKEN_HEADER;
function json(status: number, body: unknown, origin: string | null, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, "x-content-type-options": "nosniff", ...(origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {}) },
  });
}
const fail = (status: number, code: string, message: string, origin: string | null) => json(status, { error: { code, message } }, origin);

/* ------------------------------------------------------------------ directory ------------------------------------------------------------------ */

type Verdict = { ok: true } | { ok: false; status: number; code: string; message: string };

/** The lab's directory: room codes in use, caps, per-client limits. Small, one object, SQLite-backed (Workers Free). */
export class LabDirectory extends DurableObject<LabEnv> {
  private config: OnlineConfig;
  private sql: SqlStorage;
  private hits = new Map<string, { window: number; count: number }>();

  constructor(ctx: DurableObjectState, env: LabEnv) {
    super(ctx, env);
    this.config = readConfig(env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec("CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, created_at INTEGER NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS daily (day INTEGER PRIMARY KEY, rooms INTEGER NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS spectate_ids (sid TEXT PRIMARY KEY, code TEXT NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS match_budget (code TEXT NOT NULL, match_no INTEGER NOT NULL, PRIMARY KEY(code, match_no))");
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 3600_000);
    });
  }

  private limited(key: string, max: number): boolean {
    const window = Math.floor(Date.now() / 60_000);
    const row = this.hits.get(key);
    const count = row && row.window === window ? row.count + 1 : 1;
    this.hits.set(key, { window, count });
    if (this.hits.size > 2000) for (const [k, v] of this.hits) if (v.window < window) this.hits.delete(k);
    return count > max;
  }
  async hit(key: string, perMinute: number): Promise<boolean> {
    return this.limited(key, perMinute);
  }

  private today() {
    const day = Math.floor(Date.now() / 86_400_000);
    return { day, rooms: this.sql.exec<{ rooms: number }>("SELECT rooms FROM daily WHERE day = ?", day).toArray()[0]?.rooms ?? 0 };
  }

  /** Reserve a code for a new room (live-room cap and daily cap). */
  async allocate(client: string): Promise<Verdict & { code?: string }> {
    if (this.limited("create:" + client, this.config.createPerMinute)) return { ok: false, status: 429, code: "RATE_LIMITED", message: "방을 너무 자주 만들었어요. 잠시 후 다시 시도해 주세요." };
    const { day, rooms } = this.today();
    if (rooms >= this.config.dailyRoomLimit) return { ok: false, status: 503, code: "DAILY_LIMIT", message: "오늘 테스트 방을 더 만들 수 없어요." };
    if (this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM rooms").one().n >= this.config.maxRooms) return { ok: false, status: 503, code: "ROOM_LIMIT", message: "테스트 방이 너무 많아요. 이전 방을 정리해 주세요." };
    for (let i = 0; i < 20; i++) {
      const code = newRoomCode();
      if (this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) continue;
      this.sql.exec("INSERT INTO rooms (code, created_at) VALUES (?, ?)", code, Date.now());
      this.sql.exec("INSERT INTO daily (day, rooms) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET rooms = rooms + 1", day);
      return { ok: true, code };
    }
    return { ok: false, status: 503, code: "ROOM_LIMIT", message: "방 코드를 만들지 못했어요." };
  }

  async check(client: string, code: string, kind: "join" | "peek"): Promise<Verdict> {
    if (this.limited(`${kind}:${client}`, kind === "join" ? this.config.joinPerMinute : this.config.joinPerMinute * 4)) return { ok: false, status: 429, code: "RATE_LIMITED", message: "잠시 후 다시 시도해 주세요." };
    if (!this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) return { ok: false, status: 404, code: "ROOM_NOT_FOUND", message: "방을 찾을 수 없어요. 초대 코드를 확인해 주세요." };
    return { ok: true };
  }

  /** A rematch in an existing room: counted once per match number against the daily cap. */
  async allocateMatch(code: string, matchNo: number): Promise<Verdict> {
    if (!this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) return { ok: false, status: 404, code: "ROOM_NOT_FOUND", message: "방을 찾을 수 없어요." };
    if (this.sql.exec("SELECT 1 FROM match_budget WHERE code = ? AND match_no = ?", code, matchNo).toArray().length) return { ok: true };
    const { day, rooms } = this.today();
    if (rooms >= this.config.dailyRoomLimit) return { ok: false, status: 503, code: "DAILY_LIMIT", message: "오늘 테스트 경기를 더 할 수 없어요." };
    this.sql.exec("INSERT INTO match_budget (code, match_no) VALUES (?, ?)", code, matchNo);
    this.sql.exec("INSERT INTO daily (day, rooms) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET rooms = rooms + 1", day);
    return { ok: true };
  }

  async registerSpectate(code: string, sid: string) {
    if (!this.sql.exec("SELECT 1 FROM rooms WHERE code = ?", code).toArray().length) throw Error("room not found");
    this.sql.exec("INSERT INTO spectate_ids (sid, code) VALUES (?, ?) ON CONFLICT(sid) DO NOTHING", sid, code);
    if (this.sql.exec<{ code: string }>("SELECT code FROM spectate_ids WHERE sid = ?", sid).toArray()[0]?.code !== code) throw Error("spectate id taken");
  }
  async resolveSpectate(client: string, sid: string): Promise<Verdict & { code?: string }> {
    if (this.limited(`peek:${client}`, this.config.joinPerMinute * 4)) return { ok: false, status: 429, code: "RATE_LIMITED", message: "잠시 후 다시 시도해 주세요." };
    const row = this.sql.exec<{ code: string }>("SELECT s.code AS code FROM spectate_ids s JOIN rooms r ON r.code = s.code WHERE s.sid = ?", sid).toArray()[0];
    return row ? { ok: true, code: row.code } : { ok: false, status: 404, code: "ROOM_NOT_FOUND", message: "경기를 찾을 수 없어요." };
  }

  async release(code: string) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM spectate_ids WHERE code = ?", code);
      this.sql.exec("DELETE FROM match_budget WHERE code = ?", code);
      this.sql.exec("DELETE FROM rooms WHERE code = ?", code);
    });
  }
  async list(): Promise<{ code: string; createdAt: number }[]> {
    return this.sql.exec<{ code: string; created_at: number }>("SELECT code, created_at FROM rooms ORDER BY created_at DESC").toArray().map((r) => ({ code: r.code, createdAt: r.created_at }));
  }
  /** Forget every room (the console's "모두 정리"); the caller closes the room objects. */
  async purge(): Promise<string[]> {
    const codes = this.sql.exec<{ code: string }>("SELECT code FROM rooms").toArray().map((r) => r.code);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM spectate_ids");
      this.sql.exec("DELETE FROM match_budget");
      this.sql.exec("DELETE FROM rooms");
    });
    return codes;
  }
  async usage() {
    const { rooms } = this.today();
    return { roomsToday: rooms, dailyRoomLimit: this.config.dailyRoomLimit, liveRooms: this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM rooms").one().n, maxRooms: this.config.maxRooms };
  }
  /** Hourly: forget codes past the room lifetime (their rooms delete themselves) and old counters. */
  async alarm() {
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM rooms WHERE created_at < ?", now - this.config.maxAgeMs - 600_000);
      this.sql.exec("DELETE FROM spectate_ids WHERE code NOT IN (SELECT code FROM rooms)");
      this.sql.exec("DELETE FROM match_budget WHERE code NOT IN (SELECT code FROM rooms)");
      this.sql.exec("DELETE FROM daily WHERE day < ?", Math.floor(now / 86_400_000) - 2);
    });
    await this.ctx.storage.setAlarm(now + 3600_000);
  }
}

/* ------------------------------------------------------------------- room ------------------------------------------------------------------- */

/** One lab room: the production room logic with no outward events (no records, no presence, no public list, no statistics). */
export class LabRoom extends DurableObject<LabEnv> {
  private host: RoomHost;
  private config: OnlineConfig;
  private dead = false;
  /** Scripted dice (TEST-LAB-2 ②): faces handed out in order before the room goes back to the real random source. */
  private queue: number[] = [];

  constructor(ctx: DurableObjectState, env: LabEnv) {
    super(ctx, env);
    this.config = readConfig(env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS dice (id INTEGER PRIMARY KEY CHECK (id = 1), faces TEXT NOT NULL)");
    const saved = sql.exec<{ faces: string }>("SELECT faces FROM dice WHERE id = 1").toArray();
    if (saved.length) this.queue = (JSON.parse(saved[0].faces) as number[]).filter((f) => Number.isInteger(f) && f >= 1 && f <= 6);
    const crypto6 = cryptoDiceSource();
    const dice: DiceSource = {
      rollDie: () => {
        const face = this.queue.shift();
        if (face === undefined) return crypto6.rollDie();
        sql.exec("INSERT INTO dice (id, faces) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET faces = excluded.faces", JSON.stringify(this.queue));
        return face;
      },
    };
    const storage: HostStorage = {
      load() {
        const rows = sql.exec<{ record: string }>("SELECT record FROM room WHERE id = 1").toArray();
        return rows.length ? (JSON.parse(rows[0].record) as RoomRecord) : null;
      },
      save(record) {
        sql.exec("INSERT INTO room (id, record) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET record = excluded.record", JSON.stringify(record));
      },
      getAlarm: () => null,
      setAlarm: (at) => void ctx.storage.setAlarm(at),
      deleteAlarm: () => void ctx.storage.deleteAlarm(),
      clear: () => ctx.storage.deleteAll(),
    };
    const directory = () => env.DIRECTORY.get(env.DIRECTORY.idFromName("directory"));
    // Only the three events the room needs to run. Everything that reaches an account, a wallet, the hub or a counter in
    // production (deliverRecord, seatLook, memberStatus, finished, publish, activity, yachts, matchEnded) is absent here.
    this.host = new RoomHost(storage, () => ctx.getWebSockets() as unknown as HostSocket[], this.config, Date.now, dice, {
      onDeleted: async (code) => directory().release(code),
      registerSpectate: async (code, sid) => directory().registerSpectate(code, sid),
      allowMatch: async (code, _weight, matchNo) => {
        const verdict = await directory().allocateMatch(code, matchNo);
        return verdict.ok ? null : verdict.message;
      },
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
    ctx.blockConcurrencyWhile(async () => {
      sql.exec("CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), record TEXT NOT NULL)");
      const alarm = await ctx.storage.getAlarm();
      storage.getAlarm = () => alarm;
      this.host.init();
      storage.getAlarm = () => null;
    });
  }

  async create(code: string, name: unknown, look: PublicLook | null, maxPlayers: number, settings: RoomSettings | undefined, seatId: string, rules13 = false) {
    if (this.dead) return { ok: false as const, status: 409, error: { code: "ROOM_CLOSED", message: "방이 닫혔어요." } };
    return this.host.create(code, name, null, look, maxPlayers, settings, seatId, rules13);
  }
  async join(name: unknown, look: PublicLook | null, seatId: string, rules13 = false) {
    if (this.dead) return { ok: false as const, status: 404, error: { code: "ROOM_CLOSED", message: "방을 찾을 수 없어요." } };
    return this.host.join(name, null, look, seatId, rules13);
  }
  async summary() {
    return this.dead ? null : this.host.summary();
  }
  async seat(token: unknown, leave: boolean) {
    return this.dead ? null : this.host.seat(token, leave);
  }
  /** Replaces the scripted-dice queue (empty = back to random). Returns how many faces are queued. */
  async setDice(faces: number[]): Promise<number | null> {
    if (this.dead || !this.host.summary()) return null;
    this.queue = faces.slice(0, LAB_DICE_MAX);
    this.ctx.storage.sql.exec("INSERT INTO dice (id, faces) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET faces = excluded.faces", JSON.stringify(this.queue));
    return this.queue.length;
  }
  async diceLeft(): Promise<number> {
    return this.queue.length;
  }
  /** The console's "정리": close every socket (4004 = room closed) and drop the storage. */
  async destroy() {
    this.dead = true;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(4004, "lab room closed");
      } catch {
        /* already closed */
      }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async fetch(request: Request): Promise<Response> {
    if (this.dead) return new Response(null, { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const ok = this.host.admit();
    if (!ok.ok) return new Response(null, { status: ok.status });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    this.host.accepted(server as unknown as HostSocket);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (!this.dead) await this.host.message(ws as unknown as HostSocket, message);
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
    if (!this.dead) await this.host.alarm();
  }
}

/* ------------------------------------------------------------------ worker ------------------------------------------------------------------ */

type SeatRequest = { name?: unknown; look?: unknown };
const seatId = () => GUEST_PREFIX + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
const maxPlayersOf = (v: unknown) => (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= LAB_MAX_SEATS ? (v as number) : 2);
const lookOf = (v: unknown): PublicLook | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as PublicLook) : null);

export default {
  async fetch(request: Request, env: LabEnv): Promise<Response> {
    const config = readConfig(env);
    const origin = request.headers.get("Origin");
    const allowed = origin && config.allowedOrigins.includes(origin) ? origin : null;
    // Browsers always send Origin on cross-origin fetches and WebSocket upgrades: unknown origins are refused.
    if (origin && !allowed) return fail(403, "ORIGIN", "허용되지 않은 출처입니다.", null);
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: { ...(allowed ? { "access-control-allow-origin": allowed, vary: "Origin" } : {}), "access-control-allow-methods": "GET, POST", "access-control-allow-headers": CORS_HEADERS, "access-control-max-age": "600" } });
    if (url.pathname === "/healthz") return json(200, { ok: true, lab: true, ...(env.TEST_INSTANCE ? { instance: env.TEST_INSTANCE } : {}) }, allowed);

    const directory = env.DIRECTORY.get(env.DIRECTORY.idFromName("directory"));
    const roomStub = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
    const client = await clientKey(request);
    const labOn = typeof env.LAB_VERIFY_URL === "string" && env.LAB_VERIFY_URL.length > 0;
    /** The administrator check (cached for a few seconds, fails closed). */
    const adminVerdict = (token: string): Promise<AdminVerdict> =>
      verifyAdminToken(token, { url: env.LAB_VERIFY_URL, fetch: (u, i) => fetch(u, i), now: Date.now, overLimit: () => directory.hit("verify:" + client, 30) });
    const refusal = (verdict: AdminVerdict): Response | null => {
      if (verdict === "ok") return null;
      if (verdict === "off") return fail(404, "LAB_OFF", "테스트 연구실이 꺼져 있어요.", allowed);
      if (verdict === "limited") return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.", allowed);
      if (verdict === "unavailable") return fail(503, "LAB_AUTH_UNAVAILABLE", "관리자 확인 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", allowed);
      return fail(401, "LAB_AUTH", "관리자 연구실 세션이 필요해요. 관리자 화면의 연구실 메뉴에서 다시 열어 주세요.", allowed);
    };
    /** null = the request carries a valid administrator session; otherwise the refusal to return. */
    const requireAdmin = async (): Promise<Response | null> => refusal(await adminVerdict(request.headers.get(LAB_TOKEN_HEADER) ?? ""));

    try {
      // What this server offers: friend-room play only. No quick match, public list, sign-in, wallet, daily, statistics.
      if (url.pathname === "/api/features" && request.method === "GET")
        return json(200, { quickMatch: false, publicSpectate: false, signIn: false, createSettings: true, defaultTurnTimeoutMs: config.turnTimeoutMs, backgroundMatch: false, activity: false, friendPublicSpectate: false, lab: labOn }, allowed, "public, max-age=60");

      // WebSocket: /ws/:code (seat or spectator) — the room itself authenticates the first frame; origin required.
      if (parts[0] === "ws" && parts.length === 2) {
        if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
        if (!allowed) return new Response("forbidden", { status: 403 });
        // The administrator session is required for every socket, spectators included (a browser cannot set headers on a socket, so
        // it comes as `?lt=`; it is not forwarded to the room).
        const wsRefused = refusal(await adminVerdict(url.searchParams.get("lt") ?? ""));
        if (wsRefused) return new Response(null, { status: wsRefused.status });
        url.searchParams.delete("lt");
        const code = normalizeCode(parts[1]);
        const sid = code ? null : normalizeSpectateId(parts[1]);
        if (!code && !sid) return new Response("not found", { status: 404 });
        const verdict = code ? await directory.check(client, code, "peek") : await directory.resolveSpectate(client, sid!);
        if (!verdict.ok) return new Response(null, { status: verdict.status });
        return roomStub(code ?? (verdict as unknown as { code: string }).code).fetch(new Request(url.toString(), request));
      }

      if (parts[0] === "api" && parts[1] === "lab") {
        if (request.method === "POST" && parts[2] === "auth" && parts.length === 3) {
          const refused = await requireAdmin();
          if (refused) return refused;
          return json(200, { ok: true, usage: await directory.usage(), maxSeats: LAB_MAX_SEATS, turnTimeoutMs: config.turnTimeoutMs, roomMaxAgeMs: config.maxAgeMs }, allowed);
        }
        if (request.method === "GET" && parts[2] === "rooms" && parts.length === 3) {
          const refused = await requireAdmin();
          if (refused) return refused;
          const rows = await directory.list();
          const rooms = await Promise.all(rows.map(async (row) => ({ code: row.code, createdAt: row.createdAt, summary: await roomStub(row.code).summary().catch(() => null) })));
          return json(200, { rooms }, allowed);
        }
        if (request.method === "POST" && parts[2] === "purge" && parts.length === 3) {
          const refused = await requireAdmin();
          if (refused) return refused;
          const codes = await directory.purge();
          await Promise.all(codes.map((code) => roomStub(code).destroy().catch(() => undefined)));
          return json(200, { closed: codes.length }, allowed);
        }
        // Scripted dice (TEST-LAB-2 ②): the next dice of a lab room come from this list, in order, then back to random.
        // Lab Worker only: production has no such path and its dice source is the CSPRNG only.
        if (request.method === "POST" && parts[2] === "dice" && parts.length === 3) {
          const refused = await requireAdmin();
          if (refused) return refused;
          const body = await readJsonObject(request, MAX_BODY);
          const code = typeof body.code === "string" ? normalizeCode(body.code) : null;
          const faces = Array.isArray(body.faces) ? body.faces : null;
          if (!code || !faces || faces.length > LAB_DICE_MAX || !faces.every((f) => Number.isInteger(f) && f >= 1 && f <= 6)) return fail(400, "BAD_REQUEST", "방 코드와 주사위 눈(1~6, 최대 60개)을 확인해 주세요.", allowed);
          const queued = await roomStub(code).setDice(faces as number[]);
          return queued === null ? fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요.", allowed) : json(200, { queued }, allowed);
        }
        // One call that makes a whole room: the first seat creates it, the others join. The tokens are returned to the console
        // (the key holder) only; each seat then plays through its own page like a normal player.
        if (request.method === "POST" && parts[2] === "room" && parts.length === 3) {
          const refused = await requireAdmin();
          if (refused) return refused;
          const body = await readJsonObject(request, MAX_BODY);
          const seats = Array.isArray(body.seats) ? (body.seats as SeatRequest[]).slice(0, LAB_MAX_SEATS) : [];
          if (seats.length < 2) return fail(400, "BAD_REQUEST", "참가자는 2명 이상이어야 해요.", allowed);
          const maxPlayers = Math.max(seats.length, maxPlayersOf(body.maxPlayers ?? seats.length));
          const settings = body.settings === undefined ? undefined : parseRoomSettings(body.settings);
          if (settings === null) return fail(400, "BAD_REQUEST", "경기 방식과 제한 시간을 확인해 주세요.", allowed);
          const slot = await directory.allocate(client);
          if (!slot.ok) return fail(slot.status, slot.code, slot.message, allowed);
          const code = slot.code!;
          const out: { playerId: string; token: string; name: unknown }[] = [];
          for (const [i, seat] of seats.entries()) {
            const joined = i === 0 ? await roomStub(code).create(code, seat.name, lookOf(seat.look), maxPlayers, settings, seatId()) : await roomStub(code).join(seat.name, lookOf(seat.look), seatId());
            if (!joined.ok) {
              await directory.release(code);
              await roomStub(code).destroy().catch(() => undefined);
              return fail(joined.status, joined.error.code, joined.error.message, allowed);
            }
            out.push({ playerId: joined.playerId, token: joined.token, name: seat.name });
          }
          return json(201, { code, seats: out }, allowed);
        }
        return fail(404, "NOT_FOUND", "없는 주소입니다.", allowed);
      }

      if (parts[0] !== "api" || parts[1] !== "rooms") return fail(404, "NOT_FOUND", "없는 주소입니다.", allowed);

      // The ordinary room routes, same paths and bodies as production, behind the administrator session (the seat check is the seat's own token).
      if (request.method === "POST" && parts.length === 2) {
        const refused = await requireAdmin();
        if (refused) return refused;
        const body = await readJsonObject(request, MAX_BODY);
        const settings = body.settings === undefined ? undefined : parseRoomSettings(body.settings);
        if (settings === null) return fail(400, "BAD_REQUEST", "경기 방식과 제한 시간을 확인해 주세요.", allowed);
        const slot = await directory.allocate(client);
        if (!slot.ok) return fail(slot.status, slot.code, slot.message, allowed);
        const joined = await roomStub(slot.code!).create(slot.code!, body.name, lookOf(body.look), maxPlayersOf(body.maxPlayers), settings, seatId(), body.rules13 === true);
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
      if (isJoin || isPeek) {
        const refused = await requireAdmin();
        if (refused) return refused;
      } else if (!labOn) return fail(404, "LAB_OFF", "테스트 연구실이 꺼져 있어요.", allowed);
      const body = isJoin || isSeat ? await readJsonObject(request, MAX_BODY) : undefined;
      const leave = isSeat && body?.leave === true;
      const verdict = await directory.check(client, code, isJoin || leave ? "join" : "peek");
      if (!verdict.ok) return fail(verdict.status, verdict.code, verdict.message, allowed);
      const room = roomStub(code);
      if (isSeat) {
        const state = await room.seat(body?.token, leave);
        return state ? json(200, { code, ...state }, allowed) : fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요. 이미 정리된 방이에요.", allowed);
      }
      if (isPeek) {
        const summary = await room.summary();
        return summary ? json(200, summary, allowed) : fail(404, "ROOM_NOT_FOUND", "방을 찾을 수 없어요. 초대 코드를 확인해 주세요.", allowed);
      }
      const joined = await room.join(body?.name, lookOf(body?.look), seatId(), body?.rules13 === true);
      if (!joined.ok) {
        const message = joined.error.code === "MATCH_FULL" ? "방이 가득 찼어요." : joined.error.code === "WRONG_PHASE" ? "이미 경기가 시작된 방이에요." : joined.error.message;
        return fail(joined.status, joined.error.code, message, allowed);
      }
      return json(201, { code, playerId: joined.playerId, token: joined.token }, allowed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg === "too large" || error instanceof SyntaxError || error instanceof TypeError) return fail(400, "INVALID_COMMAND", "요청 형식이 올바르지 않습니다.", allowed);
      console.error("LAB_WORKER_UNEXPECTED");
      return fail(500, "SERVER", "서버 오류가 발생했어요.", allowed);
    }
  },
} satisfies ExportedHandler<LabEnv>;
