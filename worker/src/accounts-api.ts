import { readJsonObject } from "./limits";
import { issueSocketToken } from "./socket-token";
import { drawPool, type DrawPool, type DrawReceipt, type DrawStatus } from "../../src/economy/live/draw";
import type { ReviewMatch } from "../../src/review/model";
import type { MatchReceipt } from "../../src/economy/live/receipt";
import { sanitizeRecord, type MatchRecord } from "../../src/identity/records";
import { sanitizeSoloRecord, type SoloRecord } from "../../src/solo/records";
import { GOOGLE, OidcError, USER_ID, beginLogin, finishLogin, requireFreshAuth, seal, sha256, unseal, userIdFor, type LoginState, type OidcProvider } from "./oidc";
import type { DeviceSync, DeviceSyncResult, PrivateProfile, PublicProfile } from "./account";
import { sanitizeLocalMatchRecord, type LocalMatchRecord } from "../../src/local-records/records";
import { sanitizeKibo } from "../../src/records-sync/kibo";
import { issueInviteCode, verifyInviteCode } from "./referral-code";
import { STALE_CODES, type GuestMergePayload, type Quote } from "./economy";
import { guestIdFromKey } from "./guest-wallet";
import type { OfflineSubmission } from "./offline-play";

/**
 * Account HTTP API (Phase 4). Runtime-free: the Worker passes Durable Object stubs as `AccountBackends`,
 * tests pass in-memory fakes. Every route is off unless sign-in is configured (`authConfig`), and
 * nothing here ever reports a sign-in that did not really happen.
 *
 *   GET  /api/auth/config              → { google: boolean }
 *   GET  /auth/google/start?cs=HASH    → 302 to Google (sealed state cookie)            [top-level navigation]
 *   GET  /auth/google/callback         → 303 to the app  #login=<one-time code> | #login-error=<reason>
 *   POST /api/auth/exchange            { code, clientState } → { session, profile }
 *   GET  /api/me                       → private profile          (Authorization: Bearer <session>)
 *   GET  /api/me/records               → match records (latest first)
 *   POST /api/me/nickname              { nickname }
 *   POST /api/me/import                { records, guestKey? }  → device / guest records (client-reported)
 *   GET  /api/me/solo                  → 1인 플레이 records (client-reported, latest first)
 *   POST /api/me/solo                  { records }  → add this device's 1인 플레이 records (idempotent)
 *   POST /api/me/sync                  { records, solo, local, guest*, guestKey?, kibo } → REC-SYNC device sync (client-reported)
 *   GET  /api/me/local                 → local multi-player records (client-reported, latest first)
 *   GET  /api/me/kibo/:recordId        → the 기보 (seed + actions) of one of this account's device records
 *   POST /api/me/logout | /api/me/logout-all
 *   POST /api/me/delete                { confirm: "DELETE" }   → account and all its data removed
 *   GET  /api/profiles/:userId         → public profile (nickname, join month, server-verified totals)
 *
 * Sessions are bearer tokens (`s1.<userId>.<secret>`, only a hash stored) kept by the web page,
 * because the page (github.io) and the API (workers.dev) are different sites and phone browsers block
 * third-party cookies. The only cookie is the short-lived, first-party login-state cookie on the
 * Worker's own origin during the Google redirect.
 */
export type AuthConfig = { clientId: string; clientSecret: string; secret: string; appUrl: string; provider: OidcProvider; /** DOMAIN-2: origins a sign-in may return to (ALLOWED_ORIGINS). */ origins: string[] } | null;

/**
 * DOMAIN-2 (D-692): the app address a sign-in returns to. The page may name its own address (`ret`) so a sign-in
 * started on one origin finishes there (the pending-login state lives in that origin's sessionStorage); the Worker
 * accepts it only for an origin it already allows, as a plain path (no query, fragment or credentials). Anything else
 * is ignored and the configured APP_URL is used, so this can never become an open redirect.
 */
export function returnUrl(ret: string | null, origins: readonly string[]): string | null {
  if (!ret || ret.length > 200) return null;
  try {
    const u = new URL(ret);
    if (!origins.includes(u.origin) || u.search || u.hash || u.username || u.password) return null;
    if (!/^\/(?:[A-Za-z0-9._~-]+\/){0,5}$/.test(u.pathname) || /\/\.{1,2}\//.test(u.pathname)) return null;
    // the address must already be in its normal form (no dot segments, no encoding tricks)
    if (ret !== u.origin + u.pathname) return null;
    return u.origin + u.pathname;
  } catch {
    return null;
  }
}
export function authConfig(env: { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; AUTH_SECRET?: string; APP_URL?: string; TEST_OIDC_ISSUER?: string; ALLOWED_ORIGINS?: string }): AuthConfig {
  const origins = (env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, AUTH_SECRET: key, APP_URL: app } = env;
  if (!id || !secret || !key || key.length < 32 || !app) return null;
  // Local end-to-end tests only: a fake identity provider on this machine. It is honoured only when
  // the app itself is a loopback http address, which a deployed Worker can never have (Google needs https).
  const test = env.TEST_OIDC_ISSUER;
  if (test && /^http:\/\/127\.0\.0\.1:\d+$/.test(test) && /^http:\/\/127\.0\.0\.1:\d+\//.test(app))
    return { clientId: id, clientSecret: secret, secret: key, appUrl: app, origins, provider: { name: "google", authorizationEndpoint: test + "/auth", tokenEndpoint: test + "/token", jwksUri: test + "/jwks", issuers: [test] } };
  if (!/^https:\/\//.test(app)) return null;
  return { clientId: id, clientSecret: secret, secret: key, appUrl: app, origins, provider: GOOGLE };
}

export interface UserApi {
  ensureAndCode(userId: string, provider: string, clientStateHash: string): Promise<string>;
  exchange(code: string, clientState: string): Promise<string | null>;
  authenticate(session: string): Promise<boolean>;
  /** ADMIN-1: authentication plus the account's sanction standing in ONE call (no extra request). */
  authenticateStanding?(session: string): Promise<{ ok: boolean; suspended: boolean; restricted: boolean; until: number | null }>;
  me(): Promise<PrivateProfile | null>;
  records(limit: number): Promise<MatchRecord[]>;
  matchReview?(matchId: string): Promise<{ review: ReviewMatch | null } | null>;
  matchReward?(matchId: string): Promise<{ receipt: MatchReceipt | null } | null>;
  setNickname(nickname: unknown): Promise<{ ok: true; nickname: string } | { ok: false; message: string }>;
  importRecords(records: MatchRecord[], source: "device" | "guest-import", guestId: string | null): Promise<{ added: number; skipped: number } | { error: string }>;
  soloRecords?(limit: number): Promise<SoloRecord[]>;
  importSolo?(records: SoloRecord[]): Promise<{ added: number; skipped: number } | { error: string }>;
  /** REC-SYNC (optional on older objects / tests). */
  syncDevice?(input: DeviceSync): Promise<DeviceSyncResult>;
  localRecords?(limit: number): Promise<LocalMatchRecord[]>;
  kibo?(recordId: string): Promise<unknown>;
  logout(session: string): Promise<void>;
  logoutAll(): Promise<void>;
  deleteAccount(): Promise<string[]>;
  /** `viewer` (SOC-1): the signed-in caller — a viewer this account blocks gets null; pins follow its visibility. */
  publicProfile(viewer?: string | null): Promise<PublicProfile | null>;
  /* Phase 5/6 economy (optional: tests of the account API may omit them) */
  /** `ledgerLimit` (QUEST-WALLET, D-273): how many recent ledger rows the snapshot carries (default 30, at most 200). */
  economy?(ledgerLimit?: number): Promise<EconResult>;
  /** GUEST-I: take one guest wallet (idempotent; one guest per account for life). */
  absorbGuest?(guestId: string, payload: GuestMergePayload): Promise<EconResult>;
  /** OFFLINE-I (optional on older objects / tests). */
  offlineTickets?(): Promise<OfflineReply>;
  submitOffline?(sub: OfflineSubmission): Promise<OfflineReply>;
  /** BUG-SEED (D-310): void tickets whose game was abandoned. */
  releaseOffline?(ticketIds: unknown): Promise<OfflineReply>;
  /** GUEST-I: false when this account already absorbed a different guest wallet (checked before the claim). */
  canAbsorbGuest?(guestId: string): Promise<boolean>;
  buy?(itemId: unknown, currency: unknown, requestId: string, quote?: Quote): Promise<EconResult>;
  upgrade?(itemId: unknown, requestId: string, quote?: Quote): Promise<EconResult>;
  buySlot?(kind: unknown, currency: unknown, requestId: string, quote?: Quote): Promise<EconResult>;
  /** M3i-W30@4 starter pick (members only; guest wallets have no such route). */
  claimStarter?(itemId: unknown): Promise<EconResult>;
  setLoadout?(loadout: unknown): Promise<EconResult>;
  rerollQuest?(index: number | "all", period?: "daily" | "weekly", expected?: number): Promise<EconResult>;
  drawStatus?(): Promise<EconResult>;
  draw?(pool: DrawPool, requestId: string, quote?: Quote): Promise<EconResult>;
  /* C5 rewards (optional: absent on older objects and in account-API tests) */
  rewards?(): Promise<RewardResult>;
  claimAttendance?(): Promise<RewardResult>;
  claimReward?(txId: string | "all"): Promise<RewardResult>;
  redeemCode?(code: string): Promise<RewardResult>;
  /** ONBOARDING-1 new-player missions (optional like the other C5 routes). */
  onboardingStatus?(): Promise<RewardResult>;
  reportOnboarding?(mission: unknown): Promise<RewardResult>;
  /** REFERRAL-1 friend referral (optional like the other C5 routes). */
  referralStatus?(): Promise<RewardResult>;
  claimReferral?(inviterId: string): Promise<RewardResult>;
}
export type RewardResult = ({ ok: true } & Record<string, unknown>) | { ok: false; code: string; message: string };
/** Status of a refused reward request. */
const REWARD_STATUS: Record<string, number> = { REFERRAL_OFF: 404, REJOIN_COOLDOWN: 409, SELF_REFERRAL: 400, ALREADY_LINKED: 409, NOT_NEW: 409, RETENTION_OFF: 404, REDEEM_OFF: 404, ECONOMY_OFF: 404, NOT_FOUND: 404, NO_ACCOUNT: 404, ALREADY_CLAIMED: 409, EXPIRED: 410, REVOKED: 410, SOURCE_DISABLED: 409, TRY_LATER: 503 };
/** The quote fields a purchase-like request must carry once `quoteRequired` is on. */
export function missingQuote(path: string, q: Quote): boolean {
  if (q.configVersion === undefined || q.expectedPrice === undefined) return true;
  if (path === "/api/me/shop/upgrade" && q.expectedLevel === undefined) return true;
  if (path === "/api/me/shop/draw" && q.oddsVersion === undefined) return true;
  return false;
}

/**
 * The optional "what I saw" fields of a purchase-like request (SEC-08, SEC-10, stale requests). Absent
 * fields are not checked (older pages); a present field with the wrong type is a 400.
 */
export function parseQuote(input: Record<string, unknown>): Quote | null {
  const q: Quote = {};
  const int = (v: unknown, max: number) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
  const text = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 40 && /^[A-Za-z0-9@._:-]+$/.test(v);
  if (input.expectedPrice !== undefined) { if (!int(input.expectedPrice, 10_000_000)) return null; q.expectedPrice = input.expectedPrice as number; }
  if (input.expectedLevel !== undefined) { if (!int(input.expectedLevel, 10) || (input.expectedLevel as number) < 1) return null; q.expectedLevel = input.expectedLevel as number; }
  if (input.configVersion !== undefined) { if (!text(input.configVersion)) return null; q.configVersion = input.configVersion as string; }
  if (input.oddsVersion !== undefined) { if (!text(input.oddsVersion)) return null; q.oddsVersion = input.oddsVersion as string; }
  return q;
}
export type EconResult = { ok: true; snapshot: unknown; duplicate?: boolean; receipt?: DrawReceipt; draw?: DrawStatus } | { ok: false; code: string; message: string };
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
/**
 * QUEST-WALLET (D-273): the wallet sheet's "전체 내역" asks for more ledger rows than the default snapshot. Read only;
 * anything that is not a whole number 1..200 means the default (30). The store clamps again.
 */
export const LEDGER_DEFAULT = 30;
export const LEDGER_MAX = 200;
export function ledgerLimit(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= LEDGER_MAX ? n : LEDGER_DEFAULT;
}
export interface GuestApi {
  /** First claim wins; the same account may claim again (retries). */
  claim(userId: string): Promise<"ok" | "taken">;
  /** REC-SYNC: the account holding this guest's link, read only (optional on older objects / tests). */
  claimedBy?(): Promise<string | null>;
  release(userId: string): Promise<void>;
  /* GUEST-I guest wallet (optional: older objects / account-API tests) */
  walletSnapshot?(guestId: string, ledgerLimit?: number): Promise<EconResult>;
  walletAction?(guestId: string, op: "buy" | "upgrade" | "slot" | "loadout" | "reroll", args: unknown[], requestId: string | null, quote: Quote): Promise<EconResult>;
  beginMerge?(guestId: string, userId: string): Promise<{ ok: true; payload: GuestMergePayload; state: string } | { ok: false; code: string; message: string }>;
  finishMerge?(guestId: string, userId: string): Promise<{ ok: boolean }>;
  cancelMerge?(guestId: string, userId: string): Promise<void>;
  offlineTickets?(guestId: string, allowNew?: boolean): Promise<OfflineReply>;
  submitOffline?(guestId: string, sub: OfflineSubmission): Promise<OfflineReply>;
  releaseOffline?(guestId: string, ticketIds: unknown): Promise<OfflineReply>;
}
export type OfflineReply = ({ ok: true } & Record<string, unknown>) | { ok: false; code: string; message: string };
export type AccountBackends = {
  user(userId: string): UserApi;
  guest(guestId: string): GuestApi;
  /** In-memory rate limit (no storage writes). True = over the limit. */
  limited(key: string, perMinute: number): Promise<boolean>;
  fetcher: typeof fetch;
  now(): number;
  /**
   * C5 phased quote check: true once every supported page sends the quote fields (Worker var
   * `ECONOMY_QUOTE="required"`). Purchase-like requests without them get 409 CLIENT_UPDATE_REQUIRED.
   */
  quoteRequired?: boolean;
  /** GUEST-I: Worker vars ECONOMY="on" and GUEST_WALLET="on" (default off: guest routes answer 404). */
  guestWallet?: boolean;
  /** OFFLINE-I: Worker vars ECONOMY="on" and OFFLINE_REWARDS="on". */
  offlineRewards?: boolean;
  /** INT-1: Worker var SOCIAL_V2 — false = no showcase pins on public profiles (production main shape). Undefined = on. */
  socialV2?: boolean;
  /**
   * ADMIN-1: after a Google re-authentication (`purpose=admin`), a one-time ticket for an admin session —
   * null when this account is not an administrator. Never creates an account.
   */
  adminReauth?(userId: string, clientStateHash: string, authTime: number): Promise<string | null>;
  /**
   * ADMIN-3 (OWNER 2026-11-30T00:30Z): whether this account is listed in ADMIN_ACCOUNTS — only so the game site
   * can show a link to the admin-only origin. It grants nothing: no admin session or admin API on this origin.
   */
  isAdmin?(userId: string): boolean;
};

const COOKIE = "__Host-yl_oidc";
/** D-451: the admin console's own address on this Worker (a separate origin from the shared github.io site). */
export const ADMIN_PATH = "/admin/";
const SESSION = /^s1\.(u_[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const LOGIN_CODE = /^(u_[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const CS_HASH = /^[A-Za-z0-9_-]{43}$/;
export const MAX_IMPORT_BODY = 160_000;
/** REC-SYNC: one device sync (≤ 200 records + ≤ 20 kibos of ≈ 0.5 KB). */
export const MAX_SYNC_BODY = 240_000;
const LIMITS_PER_SYNC = 200;
const KIBO_PER_SYNC = 20;
/** OFFLINE-I: one submitted offline game (≤ 600 small actions). */
export const OFFLINE_BODY = 64_000;
/** New guest wallets created by a ticket request (no match yet): per client and for the whole service. */
const GUEST_NEW_PER_MINUTE = 2;
const GUEST_NEW_ALL_PER_MINUTE = 30;

type Reply = (status: number, body: unknown) => Response;

function cookieValue(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** SEC-1: declared length and streamed bytes are capped before anything is parsed (see limits.ts). */
const body = (request: Request, max: number) => readJsonObject(request, max);

/**
 * COMMERCIALIZATION-1 C (D-1482): a session can also live in an HttpOnly cookie, so a script running on the page (a
 * third-party ad script, or any injected script) cannot read it. The cookie belongs to this API host (`__Host-` prefix: no
 * Domain, Path=/, Secure) and is sent only by a page of the SAME SITE (yachtdicelab.app → api.yachtdicelab.app, SameSite=Lax).
 * The old address (github.io, another site) cannot use it and keeps the bearer token, which still works everywhere.
 * An `Authorization: Bearer` header wins over the cookie.
 */
export const SESSION_COOKIE = "__Host-yl_sess";
const SESSION_COOKIE_MAX_AGE_S = 30 * 86_400; // = SESSION_TTL_MS (account.ts)
export const sessionCookieHeader = (token: string | null) =>
  `${SESSION_COOKIE}=${token ?? ""}; Path=/; Max-Age=${token ? SESSION_COOKIE_MAX_AGE_S : 0}; HttpOnly; Secure; SameSite=Lax`;
function cookieOf(request: Request, name: string): string {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
/** The session credential a request carries and how: the bearer header first, then the cookie. */
export function sessionCredential(request: Request): { token: string; via: "bearer" | "cookie" } | null {
  const header = request.headers.get("authorization");
  if (header) return { token: header.replace(/^Bearer\s+/i, ""), via: "bearer" };
  const cookie = cookieOf(request, SESSION_COOKIE);
  return cookie ? { token: cookie, via: "cookie" } : null;
}
/** Public suffixes under which unrelated parties host sites: never "the same site" as the API host. */
const SHARED_SUFFIXES = new Set(["workers.dev", "github.io", "pages.dev", "vercel.app", "netlify.app"]);
/**
 * May a page at `origin` hold the cookie session of the API at `apiHost`? Only an https page whose host shares the API
 * host's registrable domain (the last two labels), and never on a shared hosting suffix. This is the browser's own
 * "same site" rule, so a cookie set here is one the browser will also send back.
 */
export function cookieSessionAllowed(origin: string | null, apiHost: string): boolean {
  if (!origin) return false;
  try {
    const o = new URL(origin);
    if (o.protocol !== "https:" || o.port) return false;
    const reg = (h: string) => h.toLowerCase().split(".").slice(-2).join(".");
    const suffix = reg(apiHost);
    return !SHARED_SUFFIXES.has(suffix) && reg(o.hostname) === suffix && o.hostname.split(".").length >= 2;
  } catch {
    return false;
  }
}

/** The signed-in user of this request, or null (no / invalid / expired session). */
export async function sessionUser(request: Request, b: AccountBackends): Promise<SessionUser | null> {
  const m = SESSION.exec(sessionCredential(request)?.token ?? "");
  if (!m) return null;
  const user = b.user(m[1]);
  if (user.authenticateStanding) {
    const r = await user.authenticateStanding(m[2]).catch(() => null);
    return r?.ok ? { userId: m[1], secret: m[2], suspended: r.suspended, restricted: r.restricted, until: r.until } : null;
  }
  const ok = await user.authenticate(m[2]).catch(() => false);
  return ok ? { userId: m[1], secret: m[2], suspended: false, restricted: false, until: null } : null;
}
/** A signed-in request. `suspended` / `restricted` come from the account's own sanction records (ADMIN-1). */
export type SessionUser = { userId: string; secret: string; suspended: boolean; restricted: boolean; until: number | null };
export const SUSPENDED_MESSAGE = "이용이 정지된 계정이에요. 알림함에서 사유를 확인하고 이의제기할 수 있어요.";

/**
 * Handle an account route, or return null when the path is not one. `client` is the hashed client
 * key (rate limits); `reply` adds CORS for allowed origins.
 */
export async function handleAccountRoute(request: Request, url: URL, cfg: AuthConfig, b: AccountBackends, client: string, reply: Reply): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  const fail = (status: number, code: string, message: string) => reply(status, { error: { code, message } });
  /** A 401 for a request that carried a (now invalid) cookie session also drops the cookie, so a signed-out browser is not stuck on the member path. */
  const unauthenticated = () => {
    const res = fail(401, "UNAUTHENTICATED", "로그인이 필요해요.");
    if (sessionCredential(request)?.via === "cookie") res.headers.append("set-cookie", sessionCookieHeader(null));
    return res;
  };

  if (path === "/api/auth/config" && method === "GET") return reply(200, { google: !!cfg });

  /* ---------------- Google redirect flow (top-level navigations, no Origin/CORS involved) ---------------- */
  if (path === "/auth/google/start" && method === "GET") {
    if (!cfg) return new Response("sign-in is not configured", { status: 404 });
    if (await b.limited("login:" + client, 10)) return new Response("too many sign-in attempts", { status: 429 });
    const cs = url.searchParams.get("cs") ?? "";
    if (!CS_HASH.test(cs)) return new Response("bad request", { status: 400 });
    const redirectUri = url.origin + "/auth/google/callback";
    const purpose = url.searchParams.get("purpose") === "admin" && b.adminReauth ? ("admin" as const) : undefined;
    // D-451: started from the admin-only origin (this Worker's /admin/) → the callback returns there, never to the shared site
    const dest = url.searchParams.get("dest") === "admin" || purpose === "admin" ? ("admin" as const) : undefined;
    // D-692: finish on the origin that started (validated against ALLOWED_ORIGINS); an admin sign-in always returns to the console.
    const ret = dest === "admin" ? null : returnUrl(url.searchParams.get("ret"), cfg.origins);
    const { url: to, login } = await beginLogin({ provider: cfg.provider, clientId: cfg.clientId, redirectUri, clientStateHash: cs, now: b.now(), purpose, dest, ...(ret ? { ret } : {}) });
    return new Response(null, {
      status: 302,
      headers: {
        location: to,
        "cache-control": "no-store",
        "set-cookie": `${COOKIE}=${await seal(login, cfg.secret)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
        "referrer-policy": "no-referrer",
      },
    });
  }
  if (path === "/auth/google/callback" && method === "GET") {
    if (!cfg) return new Response("sign-in is not configured", { status: 404 });
    let target = cfg.appUrl;
    const back = (hash: string) =>
      new Response(null, {
        status: 303,
        headers: { location: target + "#" + hash, "cache-control": "no-store", "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`, "referrer-policy": "no-referrer" },
      });
    const login = await unseal<LoginState>(cookieValue(request, COOKIE), cfg.secret);
    const state = url.searchParams.get("state") ?? "";
    // Without our own cookie with the same state this callback was not started by this browser (login CSRF).
    if (!login || login.exp < b.now() || login.state !== state) return back("login-error=state");
    if (login.ret) target = login.ret;
    if (login.dest === "admin") target = url.origin + ADMIN_PATH;
    const err = (reason: string) => back((login.purpose === "admin" ? "admin-reauth-error=" : "login-error=") + reason);
    if (url.searchParams.get("error")) return err("cancelled");
    const code = url.searchParams.get("code");
    if (!code || code.length > 2048) return err("code");
    try {
      const claims = await finishLogin({ provider: cfg.provider, clientId: cfg.clientId, clientSecret: cfg.clientSecret, redirectUri: url.origin + "/auth/google/callback", code, login, now: b.now(), fetcher: b.fetcher });
      const userId = await userIdFor(cfg.provider.name, claims.sub);
      if (login.purpose === "admin") {
        // ADMIN-1 re-authentication: fresh auth_time required, no account is created, non-admins get the same error
        const authTime = requireFreshAuth(claims, login);
        const ticket = b.adminReauth ? await b.adminReauth(userId, login.cs, authTime) : null;
        return back(ticket ? `admin-reauth=${ticket}` : "admin-reauth-error=denied");
      }
      const oneTime = await b.user(userId).ensureAndCode(userId, cfg.provider.name, login.cs);
      return back(`login=${userId}.${oneTime}`);
    } catch (error) {
      // Never log tokens or claims; only the error kind.
      console.warn("sign-in failed", error instanceof OidcError ? error.code : "unexpected");
      // D-351: an admin re-authentication that Google answered from its existing session (old or missing
      // auth_time) gets its own reason, so the console can say what to do. The check runs before the admin
      // lookup, so the reason says nothing about whether the account is an administrator.
      if (login.purpose === "admin" && error instanceof OidcError && (error.code === "AUTH_TIME_STALE" || error.code === "AUTH_TIME_MISSING")) return back("admin-reauth-error=" + (error.code === "AUTH_TIME_STALE" ? "stale" : "no-auth-time"));
      return back(login.purpose === "admin" ? "admin-reauth-error=verify" : "login-error=verify");
    }
  }

  if (!path.startsWith("/api/auth/") && !path.startsWith("/api/me") && !path.startsWith("/api/profiles/") && !path.startsWith("/api/guest/") && !path.startsWith("/api/play/")) return null;
  if (!cfg) return fail(404, "AUTH_DISABLED", "회원 로그인은 아직 준비 중이에요.");

  if (path === "/api/auth/exchange" && method === "POST") {
    if (await b.limited("exchange:" + client, 20)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const input = await body(request, 1024);
    const m = LOGIN_CODE.exec(String(input.code ?? ""));
    const cs = typeof input.clientState === "string" && input.clientState.length >= 20 && input.clientState.length <= 128 ? input.clientState : null;
    if (!m || !cs) return fail(400, "INVALID", "로그인 정보가 올바르지 않아요.");
    const user = b.user(m[1]);
    const secret = await user.exchange(m[2], cs);
    if (!secret) return fail(401, "LOGIN_EXPIRED", "로그인이 만료되었어요. 다시 로그인해 주세요.");
    // D-1482: a page of the same site asks for a cookie session; the token then never reaches page scripts. Any other page keeps the token.
    if (input.cookie === true && cookieSessionAllowed(request.headers.get("origin"), url.hostname)) {
      const res = reply(200, { session: null, cookie: true, userId: m[1], profile: await user.me() });
      res.headers.append("set-cookie", sessionCookieHeader(`s1.${m[1]}.${secret}`));
      return res;
    }
    return reply(200, { session: `s1.${m[1]}.${secret}`, profile: await user.me() });
  }

  if (path.startsWith("/api/profiles/") && method === "GET") {
    if (await b.limited("profile:" + client, 60)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const id = decodeURIComponent(path.slice("/api/profiles/".length));
    if (!USER_ID.test(id)) return fail(404, "NOT_FOUND", "프로필을 찾을 수 없어요.");
    // SOC-1: a signed-in caller is known (blocks, friends-only pins); anonymous callers see public pins only.
    const viewer = sessionCredential(request) ? await sessionUser(request, b) : null;
    // D-142: the block check applies whatever SOCIAL_V2 says; only the pins (SOC-1 showcase) follow the flag.
    const profile = await b.user(id).publicProfile(viewer?.userId ?? null);
    if (profile && b.socialV2 === false) delete (profile as { pins?: unknown }).pins;
    return profile ? reply(200, profile) : fail(404, "NOT_FOUND", "프로필을 찾을 수 없어요.");
  }

  /* ---------------- GUEST-I: guest wallet (device key in the body; never in the URL) ---------------- */
  if (path.startsWith("/api/guest/") && method === "POST") {
    if (!b.guestWallet) return fail(404, "ECONOMY_OFF", "게스트 재화는 아직 준비 중이에요.");
    if (await b.limited("guest:" + client, 60)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const input = await body(request, 4096);
    const guestId = await guestIdFromKey(input.guestKey);
    if (!guestId) return fail(400, "INVALID", "게스트 정보가 올바르지 않아요.");
    const g = b.guest(guestId);
    if (!g.walletSnapshot || !g.walletAction) return fail(404, "ECONOMY_OFF", "게스트 재화는 아직 준비 중이에요.");
    const out = (r: EconResult) => (r.ok ? reply(200, { snapshot: r.snapshot, duplicate: r.duplicate ?? false }) : fail(r.code === "ECONOMY_OFF" ? 404 : r.code === "INSUFFICIENT" ? 402 : r.code === "GUEST_LINKED" || STALE_CODES.has(r.code) ? 409 : 400, r.code, r.message));
    if (path === "/api/guest/economy") return out(await g.walletSnapshot(guestId, ledgerLimit(input.ledger)));
    if (path === "/api/guest/loadout") return out(await g.walletAction(guestId, "loadout", [input.loadout], null, {}));
    if (path === "/api/guest/quests/reroll") {
      if (input.index === "all") {
        if ((input.period !== "daily" && input.period !== "weekly") || typeof input.expected !== "number" || !Number.isSafeInteger(input.expected)) return fail(400, "INVALID", "교체할 퀘스트 기간을 확인해 주세요.");
        return out(await g.walletAction(guestId, "reroll", ["all", input.period, input.expected], null, {}));
      }
      return out(await g.walletAction(guestId, "reroll", [Number.isInteger(input.index) ? input.index : -1, "daily", typeof input.expected === "number" ? input.expected : undefined], null, {}));
    }
    const op = path === "/api/guest/shop/buy" ? "buy" : path === "/api/guest/shop/upgrade" ? "upgrade" : path === "/api/guest/shop/slot" ? "slot" : null;
    if (!op) return fail(404, "NOT_FOUND", "없는 주소입니다.");
    const rid = typeof input.requestId === "string" && REQUEST_ID.test(input.requestId) ? input.requestId : null;
    const quote = parseQuote(input);
    if (!rid || !quote) return fail(400, "INVALID", "요청 정보가 올바르지 않아요.");
    if (b.quoteRequired && missingQuote("/api/me/shop/" + op, quote)) return fail(409, "CLIENT_UPDATE_REQUIRED", "상점이 업데이트됐어요. 페이지를 새로 고친 뒤 다시 시도해 주세요.");
    return out(await g.walletAction(guestId, op, op === "upgrade" ? [input.itemId] : [op === "buy" ? input.itemId : input.kind, input.currency], rid, quote));
  }

  /*
   * OFFLINE-I: offline play tickets and verified submissions — the signed-in account when a session is
   * sent, otherwise the guest wallet of the device key (which also needs the guest wallet flag).
   */
  if ((path === "/api/play/tickets" || path === "/api/play/submit" || path === "/api/play/release") && method === "POST") {
    if (!b.offlineRewards) return fail(404, "OFFLINE_OFF", "오프라인 보상은 아직 준비 중이에요.");
    if (await b.limited("offline:" + client, 60)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const input = await body(request, OFFLINE_BODY);
    const sub = { ticketId: input.ticketId, mode: input.mode, players: input.players, actions: input.actions, seat: input.seat, difficulty: input.difficulty };
    const done = (r: OfflineReply) => {
      if (!r.ok) return fail(r.code === "OFFLINE_OFF" || r.code === "NO_ACCOUNT" ? 404 : r.code === "DUPLICATE" || r.code === "GUEST_LINKED" || r.code === "GUEST_MERGING" ? 409 : r.code === "EXPIRED" ? 410 : r.code === "SUSPENDED" ? 403 : 400, r.code, r.message);
      const { ok: _ok, ...rest } = r;
      return reply(200, rest);
    };
    if (sessionCredential(request)) {
      const who = await sessionUser(request, b);
      if (!who) return unauthenticated();
      const u = b.user(who.userId);
      if (!u.offlineTickets || !u.submitOffline) return fail(404, "OFFLINE_OFF", "오프라인 보상은 아직 준비 중이에요.");
      if (path === "/api/play/release") return u.releaseOffline ? done(await u.releaseOffline(input.ticketIds)) : fail(404, "NOT_FOUND", "없는 주소입니다.");
      return done(path === "/api/play/tickets" ? await u.offlineTickets() : await u.submitOffline(sub));
    }
    if (!b.guestWallet) return fail(404, "OFFLINE_OFF", "로그인하면 오프라인 경기 보상을 받을 수 있어요.");
    const guestId = await guestIdFromKey(input.guestKey);
    if (!guestId) return fail(400, "INVALID", "게스트 정보가 올바르지 않아요.");
    const g = b.guest(guestId);
    if (!g.offlineTickets || !g.submitOffline) return fail(404, "OFFLINE_OFF", "오프라인 보상은 아직 준비 중이에요.");
    if (path === "/api/play/submit") return done(await g.submitOffline(guestId, sub));
    if (path === "/api/play/release") return g.releaseOffline ? done(await g.releaseOffline(guestId, input.ticketIds)) : fail(404, "NOT_FOUND", "없는 주소입니다.");
    const first = await g.offlineTickets(guestId);
    if (first.ok || first.code !== "NEW_WALLET") return done(first);
    // re-verification N-1: a key with no wallet costs storage — a small budget per client and for the whole service
    if ((await b.limited("guest-new:" + client, GUEST_NEW_PER_MINUTE)) || (await b.limited("guest-new:all", GUEST_NEW_ALL_PER_MINUTE))) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    return done(await g.offlineTickets(guestId, true));
  }

  /* ---------------- signed-in routes ---------------- */
  const me = await sessionUser(request, b);
  if (!me) return unauthenticated();
  if (await b.limited("me:" + me.userId, 120)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
  const user = b.user(me.userId);
  if (path === "/api/me" && method === "GET") return reply(200, { profile: { ...(await user.me()), ...(b.isAdmin?.(me.userId) ? { admin: true } : {}) } });
  if (path === "/api/me/records" && method === "GET") return reply(200, { records: await user.records(Number(url.searchParams.get("limit") ?? 300) || 300) });
  if (path === "/api/me/solo" && method === "GET" && user.soloRecords) return reply(200, { records: await user.soloRecords(1000) });
  if (path === "/api/me/solo" && method === "POST" && user.importSolo) {
    const input = await body(request, MAX_IMPORT_BODY);
    if (!Array.isArray(input.records)) return fail(400, "INVALID", "기록 형식이 올바르지 않아요.");
    const records = input.records.map((r) => sanitizeSoloRecord(r, b.now()));
    if (records.some((r) => !r)) return fail(400, "INVALID", "올바르지 않은 기록이 있어요.");
    const result = await user.importSolo(records as SoloRecord[]);
    return "error" in result ? fail(400, "IMPORT", result.error) : reply(200, result);
  }
  if (path === "/api/me/local" && method === "GET" && user.localRecords) return reply(200, { records: await user.localRecords(1000) });
  const kiboPath = /^\/api\/me\/kibo\/([A-Za-z0-9_-]{4,64})$/.exec(path);
  if (kiboPath && method === "GET" && user.kibo) {
    const kibo = await user.kibo(kiboPath[1]);
    return kibo ? reply(200, { kibo }) : fail(404, "NO_KIBO", "계정에 이 경기의 기보가 없어요.");
  }
  const reward = /^\/api\/me\/records\/([A-Za-z0-9_-]{4,64})\/reward$/.exec(path);
  if (reward && method === "GET" && user.matchReward) {
    const result = await user.matchReward(reward[1]);
    return result ? reply(200, result) : fail(404, "NOT_FOUND", "경기 기록을 아직 찾을 수 없어요.");
  }
  const review = /^\/api\/me\/records\/([A-Za-z0-9_-]{4,64})\/review$/.exec(path);
  if (review && method === "GET" && user.matchReview) {
    const result = await user.matchReview(review[1]);
    return result ? reply(200, result) : fail(404, "NOT_FOUND", "본인 계정에서 이 경기 기록을 찾을 수 없어요.");
  }
  /* ---------------- economy (server-side only; the client never sends amounts) ---------------- */
  const econ = (r: EconResult) => (r.ok ? reply(200, { snapshot: r.snapshot, duplicate: r.duplicate ?? false, receipt: r.receipt, draw: r.draw }) : fail(r.code === "ECONOMY_OFF" ? 404 : r.code === "INSUFFICIENT" ? 402 : STALE_CODES.has(r.code) ? 409 : 400, r.code, r.message));
  if (path === "/api/me/economy" && method === "GET" && user.economy) return econ(await user.economy(ledgerLimit(url.searchParams.get("ledger"))));
  if (path === "/api/me/shop/draw" && method === "GET" && user.drawStatus) return econ(await user.drawStatus());
  /* ---------------- C5 rewards: attendance, streaks, reward inbox, redeem codes ---------------- */
  const rewardsOff = () => fail(404, "RETENTION_OFF", "출석·연속 활동 보상은 아직 준비 중이에요.");
  const rewardReply = (r: RewardResult) => {
    if (!r.ok) return fail(REWARD_STATUS[r.code] ?? 400, r.code, r.message);
    const { ok: _ok, ...rest } = r;
    return reply(200, rest);
  };
  if (path === "/api/me/rewards" && method === "GET") return user.rewards ? rewardReply(await user.rewards()) : rewardsOff();
  if (path === "/api/me/onboarding" && method === "GET") return user.onboardingStatus ? rewardReply(await user.onboardingStatus()) : rewardsOff();
  if (path === "/api/me/referral" && method === "GET") {
    if (!user.referralStatus) return rewardsOff();
    const r = await user.referralStatus();
    return r.ok ? rewardReply({ ...r, code: await issueInviteCode(cfg.secret, me.userId) }) : rewardReply(r);
  }
  if (method !== "POST") return fail(404, "NOT_FOUND", "없는 주소입니다.");
  // ADMIN-1: a suspended account may still read, sign out and delete itself — nothing else.
  if (me.suspended && path !== "/api/me/logout" && path !== "/api/me/logout-all" && path !== "/api/me/delete") return fail(403, "SUSPENDED", SUSPENDED_MESSAGE);
  // D-1482: move a bearer session into the HttpOnly cookie (once, from the official site). Needs the bearer itself, so a cookie cannot mint a cookie.
  if (path === "/api/me/session/cookie" && method === "POST") {
    const credential = sessionCredential(request);
    if (credential?.via !== "bearer" || !cookieSessionAllowed(request.headers.get("origin"), url.hostname)) return fail(400, "COOKIE_NOT_AVAILABLE", "이 주소에서는 쿠키 세션을 쓸 수 없어요.");
    const res = reply(200, { ok: true });
    res.headers.append("set-cookie", sessionCookieHeader(credential.token));
    return res;
  }
  // D-1482: the quick-match socket's ten-minute token (see socket-token.ts). Not for suspended or restricted accounts.
  if (path === "/api/me/socket-token" && method === "POST") {
    if (me.restricted) return fail(403, "RESTRICTED", SUSPENDED_MESSAGE);
    return reply(200, await issueSocketToken(cfg.secret, me.userId, Date.now()));
  }
  if (path === "/api/me/referral/claim") {
    if (!user.claimReferral) return rewardsOff();
    const input = await body(request, 512);
    const inviter = typeof input.code === "string" ? await verifyInviteCode(cfg.secret, input.code) : null;
    if (!inviter) return fail(400, "INVALID", "Invalid invite code.");
    return rewardReply(await user.claimReferral(inviter));
  }
  if (path === "/api/me/onboarding/report") {
    if (!user.reportOnboarding) return rewardsOff();
    const input = await body(request, 512);
    return rewardReply(await user.reportOnboarding(input.mission));
  }
  if (path === "/api/me/rewards/attendance" || path === "/api/me/rewards/claim" || path === "/api/me/rewards/redeem") {
    if (!user.rewards) return rewardsOff();
    const input = await body(request, 1024);
    if (path === "/api/me/rewards/attendance") return rewardReply(await user.claimAttendance!());
    if (path === "/api/me/rewards/claim") {
      const tx = input.txId;
      if (tx !== "all" && (typeof tx !== "string" || !/^[A-Za-z0-9:._-]{4,96}$/.test(tx))) return fail(400, "INVALID", "받을 보상을 확인해 주세요.");
      return rewardReply(await user.claimReward!(tx as string));
    }
    const code = input.code;
    if (typeof code !== "string" || code.length < 4 || code.length > 40) return fail(400, "INVALID", "코드를 확인해 주세요.");
    return rewardReply(await user.redeemCode!(code));
  }
  if (path.startsWith("/api/me/shop/") || path === "/api/me/loadout" || path === "/api/me/quests/reroll") {
    if (!user.buy) return fail(404, "ECONOMY_OFF", "재화 기능은 아직 준비 중이에요.");
    const input = await body(request, 4096);
    const rid = typeof input.requestId === "string" && REQUEST_ID.test(input.requestId) ? input.requestId : null;
    if (path === "/api/me/loadout") return econ(await user.setLoadout!(input.loadout));
    if (path === "/api/me/shop/starter") {
      if (!user.claimStarter) return fail(404, "ECONOMY_OFF", "재화 기능은 아직 준비 중이에요.");
      return econ(await user.claimStarter(input.itemId));
    }
    if (path === "/api/me/quests/reroll") {
      if (!user.rerollQuest) return fail(404, "ECONOMY_OFF", "퀘스트 기능은 아직 준비 중이에요.");
      if (input.index === "all") {
        const period = input.period;
        if ((period !== "daily" && period !== "weekly") || typeof input.expected !== "number" || !Number.isSafeInteger(input.expected)) return fail(400, "INVALID", "교체할 퀘스트 기간을 확인해 주세요.");
        return econ(await user.rerollQuest("all", period, input.expected));
      }
      return econ(await user.rerollQuest(Number.isInteger(input.index) ? input.index as number : -1, "daily",
        typeof input.expected === "number" ? input.expected : undefined));
    }
    if (!rid) return fail(400, "INVALID", "요청 정보가 올바르지 않아요.");
    const quote = parseQuote(input);
    if (!quote) return fail(400, "INVALID", "요청 정보가 올바르지 않아요.");
    if (b.quoteRequired && missingQuote(path, quote)) return fail(409, "CLIENT_UPDATE_REQUIRED", "상점이 업데이트됐어요. 페이지를 새로 고친 뒤 다시 시도해 주세요.");
    if (path === "/api/me/shop/draw" && user.draw) {
      const pool = drawPool(input.pool);
      if (!pool) return fail(400, "INVALID", "뽑기 종류를 확인해 주세요.");
      return econ(await user.draw(pool, rid, quote));
    }
    if (path === "/api/me/shop/buy") return econ(await user.buy(input.itemId, input.currency, rid, quote));
    if (path === "/api/me/shop/upgrade") return econ(await user.upgrade!(input.itemId, rid, quote));
    if (path === "/api/me/shop/slot") return econ(await user.buySlot!(input.kind, input.currency, rid, quote));
  }
  if (path === "/api/me/nickname") {
    const result = await user.setNickname((await body(request, 1024)).nickname);
    return result.ok ? reply(200, result) : fail(400, "NICKNAME", result.message);
  }
  /*
   * GUEST-I: link this device's guest wallet (two steps on the guest object, one idempotent ledger row on
   * the account). Same "first claim wins" rule as the record import, so records and coins go to one account.
   */
  if (path === "/api/me/guest-wallet/merge") {
    if (!b.guestWallet || !user.absorbGuest) return fail(404, "ECONOMY_OFF", "게스트 재화는 아직 준비 중이에요.");
    const guestId = await guestIdFromKey((await body(request, 1024)).guestKey);
    if (!guestId) return fail(400, "INVALID", "게스트 정보가 올바르지 않아요.");
    const g = b.guest(guestId);
    if (!g.beginMerge || !g.finishMerge || !g.cancelMerge) return fail(404, "ECONOMY_OFF", "게스트 재화는 아직 준비 중이에요.");
    // checked before the claim, so a refused link never ties this device to the account
    if (user.canAbsorbGuest && !(await user.canAbsorbGuest(guestId))) return fail(409, "GUEST_ALREADY_MERGED", "이 계정에는 이미 다른 기기의 게스트 재화가 연결되어 있어요.");
    // freeze first: an empty wallet returns before the claim, so it never ties this device to the account
    const begun = await g.beginMerge(guestId, me.userId);
    if (!begun.ok) return begun.code === "EMPTY" ? reply(200, { merged: false, reason: "EMPTY" }) : fail(begun.code === "TAKEN" ? 409 : 503, begun.code === "TAKEN" ? "GUEST_TAKEN" : begun.code, begun.message);
    if ((await g.claim(me.userId)) === "taken") {
      await g.cancelMerge(guestId, me.userId);
      return fail(409, "GUEST_TAKEN", "이 기기의 게스트 기록은 이미 다른 계정에 연결되어 있어요.");
    }
    const absorbed = await user.absorbGuest(guestId, begun.payload);
    if (!absorbed.ok) {
      if (absorbed.code === "GUEST_ALREADY_MERGED") await g.cancelMerge(guestId, me.userId);
      return fail(absorbed.code === "ECONOMY_OFF" ? 404 : 409, absorbed.code, absorbed.message);
    }
    // a lost finish is repaired by the next call (the account row is idempotent, the guest stays frozen)
    await g.finishMerge(guestId, me.userId);
    return reply(200, { merged: true, duplicate: absorbed.duplicate ?? false, moved: { coins: begun.payload.coins, gems: begun.payload.gems, items: begun.payload.items.length }, snapshot: absorbed.snapshot });
  }
  /*
   * REC-SYNC (D-263~D-266): a member's device games, sent by the page by itself. Personal records only: stored as
   * client-reported, never a basis for coins, rewards, ratings or online results. Unreadable entries are skipped
   * (counted, never retried forever). Guest entries move only into the account that holds this device's guest link —
   * first claim wins — and not at all while this account already linked ANOTHER guest wallet that this guest's
   * own wallet could still go to (the guest keeps its chance to link its coins elsewhere).
   */
  if (path === "/api/me/sync" && user.syncDevice) {
    const input = await body(request, MAX_SYNC_BODY);
    const list = (v: unknown) => (Array.isArray(v) ? v : []);
    const sizes = ["records", "guestRecords", "solo", "guestSolo", "local", "guestLocal"].map((k) => list(input[k]).length);
    if (sizes.reduce((a, n) => a + n, 0) > LIMITS_PER_SYNC || list(input.kibo).length > KIBO_PER_SYNC) return fail(400, "INVALID", "한 번에 보낼 수 있는 기록 수를 넘었어요.");
    const now = b.now();
    const clean = <T>(raw: unknown[], f: (r: unknown, now: number) => T | null) => raw.map((r) => f(r, now)).filter((r): r is T => !!r);
    const sync: DeviceSync = {
      records: clean(list(input.records), sanitizeRecord), guestRecords: clean(list(input.guestRecords), sanitizeRecord),
      solo: clean(list(input.solo), sanitizeSoloRecord), guestSolo: clean(list(input.guestSolo), sanitizeSoloRecord),
      local: clean(list(input.local), sanitizeLocalMatchRecord), guestLocal: clean(list(input.guestLocal), sanitizeLocalMatchRecord),
      kibo: list(input.kibo).flatMap((k) => {
        const o = (k ?? {}) as Record<string, unknown>;
        const kibo = sanitizeKibo(o.kibo);
        return kibo && typeof o.recordId === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(o.recordId) && (o.kind === "ai" || o.kind === "solo" || o.kind === "local") ? [{ recordId: o.recordId, kind: o.kind, kibo }] : [];
      }),
      guestId: null,
    };
    let guest: "ok" | "taken" | "deferred" | "none" = "none";
    if (sizes[1] + sizes[3] + sizes[5] > 0) {
      const guestId = await guestIdFromKey(input.guestKey);
      if (!guestId) return fail(400, "INVALID", "게스트 정보가 올바르지 않아요.");
      const g = b.guest(guestId);
      const holder = g.claimedBy ? await g.claimedBy() : undefined;
      if (holder && holder !== me.userId) guest = "taken";
      else if (holder !== me.userId && b.guestWallet && user.canAbsorbGuest && !(await user.canAbsorbGuest(guestId))) guest = "deferred";
      else guest = (await g.claim(me.userId)) === "taken" ? "taken" : "ok";
      if (guest === "ok") sync.guestId = guestId;
    }
    // records that failed the shape check are reported as skipped, so the device marks them and moves on
    const result = await user.syncDevice(sync);
    const skipBad = (r: DeviceSyncResult[keyof DeviceSyncResult] | undefined, sent: number, kept: number) =>
      r && "added" in r ? { added: r.added, skipped: r.skipped + (sent - kept) } : r ?? (sent > 0 && kept === 0 ? { added: 0, skipped: sent } : undefined);
    const kiboIds = list(input.kibo).flatMap((k) => (k && typeof (k as { recordId?: unknown }).recordId === "string" ? [(k as { recordId: string }).recordId] : []));
    const accepted = new Set([...(result.kibo?.stored ?? []), ...(result.kibo?.rejected ?? []), ...(result.kibo?.missing ?? [])]);
    return reply(200, {
      records: skipBad(result.records, sizes[0], sync.records.length),
      solo: skipBad(result.solo, sizes[2], sync.solo.length),
      local: skipBad(result.local, sizes[4], sync.local.length),
      ...(guest === "ok"
        ? { guestRecords: skipBad(result.guestRecords, sizes[1], sync.guestRecords.length), guestSolo: skipBad(result.guestSolo, sizes[3], sync.guestSolo.length), guestLocal: skipBad(result.guestLocal, sizes[5], sync.guestLocal.length) }
        : {}),
      kibo: { stored: result.kibo?.stored ?? [], rejected: [...(result.kibo?.rejected ?? []), ...kiboIds.filter((id) => !accepted.has(id) && !sync.kibo.some((k) => k.recordId === id))], missing: result.kibo?.missing ?? [] },
      guest,
    });
  }
  if (path === "/api/me/import") {
    const input = await body(request, MAX_IMPORT_BODY);
    if (!Array.isArray(input.records)) return fail(400, "INVALID", "기록 형식이 올바르지 않아요.");
    const records = input.records.map((r) => sanitizeRecord(r, b.now()));
    if (records.some((r) => !r)) return fail(400, "INVALID", "올바르지 않은 기록이 있어요.");
    let guestId: string | null = null;
    if (input.guestKey !== undefined) {
      if (typeof input.guestKey !== "string" || input.guestKey.length < 40 || input.guestKey.length > 64) return fail(400, "INVALID", "게스트 정보가 올바르지 않아요.");
      // The guest id is derived from the key: only the device that holds the key can link its records.
      guestId = "g_" + (await sha256("yachtlab-guest:" + input.guestKey)).slice(0, 22);
      if ((await b.guest(guestId).claim(me.userId)) === "taken") return fail(409, "GUEST_TAKEN", "이 기기의 게스트 기록은 이미 다른 계정에 연결되어 있어요.");
    }
    const result = await user.importRecords(records as MatchRecord[], guestId ? "guest-import" : "device", guestId);
    return "error" in result ? fail(400, "IMPORT", result.error) : reply(200, result);
  }
  // D-1482: the cookie is cleared with the session, whatever way the request was authenticated.
  const cleared = (res: Response) => {
    res.headers.append("set-cookie", sessionCookieHeader(null));
    return res;
  };
  if (path === "/api/me/logout") {
    await user.logout(me.secret);
    return cleared(reply(200, { ok: true }));
  }
  if (path === "/api/me/logout-all") {
    await user.logoutAll();
    return cleared(reply(200, { ok: true }));
  }
  if (path === "/api/me/delete") {
    if ((await body(request, 256)).confirm !== "DELETE") return fail(400, "CONFIRM", "삭제 확인이 필요해요.");
    const guests = await user.deleteAccount();
    await Promise.all(guests.map((g) => b.guest(g).release(me.userId).catch(() => undefined)));
    return cleared(reply(200, { ok: true }));
  }
  return fail(404, "NOT_FOUND", "없는 주소입니다.");
}
