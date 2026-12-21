import { BODY_LIMITS, readJsonObject } from "../limits";
import type { PrivateProfile } from "../account";
import type { SessionUser } from "../accounts-api";
import { adminRewardPolicy } from "../grants";
import { ACTION_KINDS, CONFIRM_ISSUANCE_AT, GRANT_CAPS, can, permissionsOf, type ActionKind, type AdminSettings, type Permission, type Role } from "./roles";
import { CODE_NO_END, STATS_TOKEN_DEFAULT_DAYS, STATS_TOKEN_MAX, STATS_TOKEN_MAX_DAYS, cleanText, type DeliverResult, type InboxItem, type RewardPayload, type SanctionPayload, type SuggestionRewardPayload } from "./store";
import { compactReport, isReportView, selectView } from "../../../src/admin/report/shape";
import { buildReport, SECTIONS, type PlayInput, type Section, type ActDay } from "./report";
import { economyStats, endStats, itemStats, ledgerStats, matchStats, matchingStats, payoutStats, quality, questStats, summary, systemStats, type DayCounters, type LedgerReport } from "./stats";
import type { InboxView } from "./member";
import { CHALLENGE_MS, PasskeyError, b64u, clientChallenge, sameHash, verifyAssertion, verifyRegistration, type AssertionInput, type RegistrationInput } from "./passkey";
import { sha256 as sha256Text } from "../oidc";

/** Audit reference of a credential: the first 8 characters of its id's hash (never the id or the key). */
const credentialRef = async (id: string) => (await sha256Text(id)).slice(0, 8);

/**
 * ADMIN-1 / FEEDBACK-1 HTTP routes (runtime-free: the Worker passes Durable Object stubs, tests pass
 * in-memory fakes). Contract for independent security review: docs/admin/ADMIN-FEEDBACK.md §6.
 *
 * Admin authentication (every /api/admin/* request, checked on the server):
 *   1. POST /api/admin/session with the member session (`Authorization: Bearer s1.…`). The account id
 *      must be in the Worker secret ADMIN_ACCOUNTS → a short admin session `a1.…` (30 min idle, 4 h max).
 *   2. Every other admin call sends `Authorization: Bearer a1.…`. The role is re-read from ADMIN_ACCOUNTS
 *      on each call (removal = immediate revocation) and checked against the route's permission.
 *   3. Writes need ADMIN_WRITES=on; dangerous ones are drafted, then approved by an `approve` holder
 *      (a different admin unless ADMIN_APPROVAL=self) with a session younger than 10 minutes and the
 *      action id typed as confirmation. Every write, member lookup and refusal is in the audit log.
 * Unknown admin paths and non-admins get the same 404 as a missing route.
 */
export type AdminOp = string;
export interface AdminHubApi {
  op<T = unknown>(name: AdminOp, ...args: unknown[]): Promise<T>;
  /** Re-arm the delivery alarm after scheduling work. */
  schedule(): Promise<void>;
}
export interface BoardApi {
  op<T = unknown>(name: string, ...args: unknown[]): Promise<T>;
}
export interface AdminUserApi {
  me(): Promise<PrivateProfile | null>;
  adminView?(): Promise<unknown | null>;
  /** ANALYTICS-1: ledger folded by KST day and kind (read only). */
  ledgerSummary?(): Promise<{ d: number; kind: string; n: number; ci: number; co: number; gi: number; go: number }[] | null>;
  adminRecord?(matchId: string): Promise<unknown | null>;
  deliver?(item: InboxItem): Promise<DeliverResult>;
  revokeItem?(id: string, actor?: string): Promise<boolean>;
  applySanction?(s: { id: string; kind: string; reason: string; until: number | null }): Promise<DeliverResult>;
  liftSanction?(id: string): Promise<boolean>;
  inbox?(): Promise<{ items: InboxView[]; unclaimed: number; read?: string[] }>;
  claim?(id: string): Promise<{ ok: true; coins: number; gems: number; snapshot?: unknown } | { ok: false; code: string; message: string }>;
  redeemGrant?(item: InboxItem): Promise<{ ok: true; coins: number; gems: number } | { ok: false; code: string; message: string }>;
  mySanctions?(): Promise<unknown[]>;
  /** UI-3: mark mailbox entries read (member state; idempotent, no audit). */
  markRead?(ids: unknown): Promise<number>;
  /** C5 reward page view (GET /api/me/rewards shape) — the reply of POST /api/me/rewards/redeem. */
  rewards?(): Promise<{ ok: true } & Record<string, unknown> | { ok: false; code: string; message: string }>;
}
/**
 * LIVE-1 and later modules add admin routes HERE instead of using ADMIN_TOKEN (D-115): the router does
 * authentication, the permission check, the ADMIN_WRITES gate for writes, the re-authentication window
 * for high-risk routes and one audit row per write (and per sensitive read when `auditRead`).
 */
export type AdminExtensionRoute = {
  method: "GET" | "POST";
  /** Matched against the full path, e.g. /^\/api\/admin\/daily$/ */
  path: RegExp;
  permission: Permission;
  /** Writes need ADMIN_WRITES=on and are always audited. */
  write: boolean;
  /** Needs a Google re-authentication within freshMs. */
  highRisk?: boolean;
  auditRead?: boolean;
  /** Audit action name, e.g. "daily.puzzle". */
  action: string;
  handle(ctx: { url: URL; match: RegExpExecArray; body: Record<string, unknown> | null; actor: string; now: number }): Promise<{ status: number; body: unknown; target?: string; detail?: unknown }>;
};

export type AdminBackends = {
  settings: AdminSettings;
  admin: AdminHubApi;
  board: BoardApi;
  user(id: string): AdminUserApi;
  sessionUser(request: Request): Promise<SessionUser | null>;
  hubReport(days: number): Promise<{ days: DayCounters[]; now?: { waiting?: number; publicRooms?: number; activeRandom?: number; waitMsToday?: { n: number; p50: number | null; p90: number | null } } }>;
  /** ANALYTICS-1: counters of KST days `from`..`to` (day numbers); absent on older backends (then `hubReport` is used). */
  hubRange?(from: number, to: number): Promise<{ days: DayCounters[]; hourlySince?: string; generatedAt?: number }>;
  /** ANALYTICS-2 client-reported daily counters (PlayStats.summary); absent while PLAY_STATS is off. */
  playStats?(from: string, to: string): Promise<unknown | null>;
  /** SEO-GSC-1: last Search Console collection (null = none yet); absent on older backends. */
  searchConsole?(): Promise<import("./seo-dashboard").SearchConsoleData | null>;
  /** CF-ANALYTICS-1: last Cloudflare analytics collection (null = none yet); absent on older backends. */
  webAnalytics?(): Promise<import("./web-analytics").CloudflareAnalyticsData | null>;
  usage(): Promise<unknown>;
  liveActivity(): Promise<unknown>;
  flags: Record<string, unknown>;
  limited(key: string, perMinute: number): Promise<boolean>;
  count?(name: string, n?: number): Promise<void>;
  /** Hashed client key (never the IP). */
  client: string;
  now(): number;
  /** FEEDBACK=on: suggestions, reports and appeals. */
  feedback: boolean;
  economy: boolean;
  /** SEC-1 2차 INT-3: C5 reward master switch (ECONOMY+RETENTION). false → claim / redeem answer before any AdminHub call. */
  rewards?: boolean;
  /** Admin routes contributed by other modules (LIVE-1 daily, …). */
  extensions?: AdminExtensionRoute[];
};
type Reply = (status: number, body: unknown) => Response;

/** SEC-1 2차 INT-1: the shared limited reader (declared length AND streamed bytes), never the unbounded body readers. */
const readJson = (request: Request, max: number = BODY_LIMITS.admin): Promise<Record<string, unknown>> => readJsonObject(request, max);
/** STATS-TOKEN-1 call limits (per token). */
export const STATS_TOKEN_PER_DAY = 200;
export const STATS_TOKEN_PER_MINUTE = 12;
const bearer = (request: Request) => (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
const days = (url: URL, def = 14) => Math.max(1, Math.min(120, Math.floor(Number(url.searchParams.get("days") ?? def)) || def));
/**
 * ANALYTICS-1 (D-605): the period of a statistics request in KST days. `from`/`to` (YYYY-MM-DD, KST dates, at most 400
 * days, not after today) win over `days` (the last N days including today). The previous period is the same length
 * right before it.
 */
const KST_MS = 9 * 3_600_000, DAY = 86_400_000;
export const kstToday = (now: number) => Math.floor((now + KST_MS) / DAY);
const isoDate = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
const parseDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + "T00:00:00Z")) ? Math.floor(Date.parse(v + "T00:00:00Z") / DAY) : null);
export function statsRange(url: URL, now: number, def = 30) {
  const today = kstToday(now);
  let from = parseDate(url.searchParams.get("from")), to = parseDate(url.searchParams.get("to"));
  if (from === null || to === null) {
    const n = Math.max(1, Math.min(400, Math.floor(Number(url.searchParams.get("days") ?? def)) || def));
    to = today;
    from = today - n + 1;
  }
  to = Math.min(to, today);
  if (from > to) from = to;
  from = Math.max(from, to - 399);
  const len = to - from + 1;
  return { from, to, len, prevFrom: from - len, prevTo: from - 1, today };
}
const LEDGER_SCAN_PAGE = 20;
const LEDGER_SCAN_JOIN_MS = 15 * 60_000;
const page = (url: URL) => Math.max(0, Math.floor(Number(url.searchParams.get("page") ?? 0)) || 0);
const USER = /^u_[A-Za-z0-9_-]{22}$/;

/* ================================================================== admin ================================================================== */

export async function handleAdminRoute(request: Request, url: URL, b: AdminBackends, reply: Reply): Promise<Response> {
  const path = url.pathname;
  const method = request.method;
  const notFound = () => reply(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>) => reply(status, { error: { code, message, ...extra } });
  const now = b.now();
  if (!b.settings.accounts.size) return notFound();
  /** D-353: verify an assertion against this account's passkeys and its one-time login challenge. */
  const assertPasskey = async (userId: string, raw: unknown, purpose: "login" | "stepup" = "login"): Promise<{ ok: true; ref: string } | { ok: false; reason: string }> => {
    try {
      const a = (raw && typeof raw === "object" ? raw : {}) as AssertionInput;
      const challenge = clientChallenge(a.clientDataJSON);
      if (!(await b.admin.op<boolean>("pkTakeChallenge", challenge, userId, purpose, now))) return { ok: false, reason: "challenge" };
      const key = (await b.admin.op<{ id: string; alg: number; publicKey: string; signCount: number; backupEligible: boolean }[]>("pkList", userId)).find((k) => k.id === a.id);
      if (!key) return { ok: false, reason: "unknown-credential" };
      const r = await verifyAssertion(a, challenge, { alg: key.alg as -7 | -257, jwk: JSON.parse(key.publicKey) }, key.signCount, b.settings.passkey, key.backupEligible);
      await b.admin.op("pkUsed", key.id, userId, r.signCount, now, r.backedUp);
      return { ok: true, ref: await credentialRef(key.id) };
    } catch (e) {
      if (e instanceof PasskeyError) {
        if (e.reason === "counter") await b.admin.op("audit", { at: now, actor: userId, role: b.settings.accounts.get(userId) ?? "-", action: "passkey.counter-regression", result: "denied", client: b.client });
        return { ok: false, reason: e.reason };
      }
      throw e;
    }
  };
  /** D-353: verify a new credential against the one-time challenge of `purpose` and store its public key. */
  const registerPasskey = async (userId: string, purpose: "enroll" | "add", raw: unknown, name: string, codeHash: string | null) => {
    const bad = (reason: string, status = 400, code = "PASSKEY_FAILED", message = "패스키를 등록하지 못했어요. 다시 시도해 주세요.") => ({ ok: false as const, reason, status, code, message });
    try {
      const c = (raw && typeof raw === "object" ? raw : {}) as RegistrationInput;
      const challenge = clientChallenge(c.clientDataJSON);
      if (!(await b.admin.op<boolean>("pkTakeChallenge", challenge, userId, purpose, now))) return bad("challenge");
      const reg = await verifyRegistration(c, challenge, b.settings.passkey);
      const stored = await b.admin.op<{ ok: true; revoked: number } | { ok: false; code: string }>("pkAdd", userId, { id: reg.id, name, alg: reg.key.alg, publicKey: JSON.stringify(reg.key.jwk), signCount: reg.signCount, backupEligible: reg.backupEligible, backedUp: reg.backedUp }, now, codeHash);
      if (!stored.ok) return stored.code === "LIMIT" ? bad("limit", 409, "LIMIT", "패스키는 10개까지 등록할 수 있어요.") : stored.code === "CODE_USED" ? bad("code-used", 403, "CODE_USED", "이미 사용한 등록 코드예요.") : bad("duplicate", 409, "DUPLICATE", "이미 등록된 패스키예요.");
      return { ok: true as const, revoked: stored.revoked, ref: await credentialRef(reg.id), name, alg: reg.key.alg === -7 ? "ES256" : "RS256", synced: reg.backupEligible };
    } catch (e) {
      if (e instanceof PasskeyError) return bad(e.reason);
      throw e;
    }
  };
  /**
   * ADMIN-REPORT-1 / STATS-TOKEN-1: the aggregate report, built the same way for an admin session and for a statistics token.
   * `audit` is the caller's own audit writer (session actor or token id). Nothing here reads or returns a per-person row.
   */
  const serveReport = async (audit: (action: string, result: string, target: string, detail: unknown) => Promise<unknown>): Promise<Response> => {
    const r = statsRange(url, now, 30);
    const asked = (url.searchParams.get("sections") ?? "").split(",").filter((x): x is Section => (SECTIONS as readonly string[]).includes(x));
    const sections = asked.length ? SECTIONS.filter((s) => asked.includes(s)) : [...SECTIONS];
    const compare = url.searchParams.get("compare") !== "0";
    const [hub, prevHub, activity, ledger, usage, play, search, web] = await Promise.all([
      b.hubRange ? b.hubRange(r.from, r.to) : b.hubReport(r.len),
      compare && b.hubRange ? b.hubRange(r.prevFrom, r.prevTo).catch(() => null) : Promise.resolve(null),
      b.admin.op<{ days: ActDay[]; indexedMembers?: number; since?: string | null }>("activityRange", r.prevFrom, r.to).catch(() => null),
      b.admin.op<LedgerReport>("ledgerReport", r.prevFrom, r.to).catch(() => null),
      b.usage().catch(() => null),
      (async (): Promise<PlayInput> => {
        if (!b.playStats) return { status: "off", rows: [] };
        const lo = isoDate(Math.max(compare ? r.prevFrom : r.from, r.to - 91));
        const sum = (await b.playStats(lo, isoDate(r.to)).catch(() => undefined)) as { rows?: { day: string; key: string; n: number }[]; keptFrom?: string } | null | undefined;
        return sum ? { status: "ok", rows: sum.rows ?? [], keptFrom: sum.keptFrom ?? null, clamped: (compare ? r.prevFrom : r.from) < r.to - 91 } : { status: "failed", rows: [] };
      })(),
      b.searchConsole ? b.searchConsole().catch(() => null) : Promise.resolve(null),
      b.webAnalytics ? b.webAnalytics().catch(() => null) : Promise.resolve(null),
    ]);
    const inR = (d: string) => d >= isoDate(r.from) && d <= isoDate(r.to);
    const days = (activity?.days ?? []) as ActDay[];
    const pick = (rep: LedgerReport, lo: number, hi: number): LedgerReport => (rep ? { ...rep, rows: rep.rows.filter((x) => x.day >= isoDate(lo) && x.day <= isoDate(hi)) } : null);
    const audience = (["all", "member", "guest"] as const).find((x) => x === url.searchParams.get("audience")) ?? "all";
    const asView = url.searchParams.get("view");
    const view = isReportView(asView) ? asView : "full";
    const compact = url.searchParams.get("compact") === "1";
    await audit("stats.report", "ok", "", { sections: sections.join(","), days: r.len, audience, view, compact: compact ? "1" : "0" });
    const built = buildReport({
      now, sections, compare, range: { from: isoDate(r.from), to: isoDate(r.to), days: r.len }, prev: { from: isoDate(r.prevFrom), to: isoDate(r.prevTo) },
      hub: hub.days, hubPrev: prevHub ? prevHub.days : null, hourlySince: (hub as { hourlySince?: string }).hourlySince ?? null,
      act: days.filter((x) => inR(x.day)), actPrev: compare ? days.filter((x) => !inR(x.day)) : [], indexed: activity?.indexedMembers ?? null, actSince: (activity as { since?: string | null } | null)?.since ?? null,
      ledger: pick(ledger, r.from, r.to), ledgerPrev: compare ? pick(ledger, r.prevFrom, r.prevTo) : null, play, usage, search, web, audience,
    });
    // REPORT-EXPORT: same numbers, fewer tokens for the reader (summary / changes only, texts stored once)
    const shaped = selectView(built as never, view);
    return reply(200, compact ? compactReport(shaped) : shaped);
  };
  if (await b.limited("admin:" + b.client, 120)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");

  /* ------------------------------------------- passkeys before an admin session (D-353/354) ------------------------------------------- */
  // Member session (Google sign-in) + ADMIN_ACCOUNTS role first, exactly like /api/admin/session; otherwise the same 404.
  const pk = b.settings.passkey;
  const memberAdmin = async () => {
    const me = await b.sessionUser(request);
    const role = me ? b.settings.accounts.get(me.userId) : undefined;
    if (me && !role) await b.admin.op("audit", { at: now, actor: me.userId, role: "-", action: "session.denied", result: "denied", client: b.client });
    return me && role ? { userId: me.userId, role } : null;
  };
  const pkAudit = (actor: string, role: string, action: string, result: string, detail: unknown = {}) => b.admin.op("audit", { at: now, actor, role, action, target: "", result, detail, client: b.client });
  const creationOptions = async (userId: string, role: Role, challenge: string) => ({
    challenge,
    rp: { id: pk.rpId, name: "YachtLab 관리자" },
    user: { id: b64u(new TextEncoder().encode(userId)), name: `yachtlab-admin-${role}`, displayName: `YachtLab 관리자 (${role})` },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
    attestation: "none",
    timeout: CHALLENGE_MS,
    excludeCredentials: (await b.admin.op<{ id: string }[]>("pkList", userId)).map((k) => ({ type: "public-key", id: k.id })),
  });
  /** The OWNER's enrollment code: set, owner role, matching (constant time), not spent yet. */
  const enrollGate = async (role: Role, code: unknown): Promise<{ ok: false; code: string; message: string } | { ok: true; codeHash: string }> => {
    if (!pk.enrollCode) return { ok: false, code: "ENROLL_DISABLED", message: "패스키 등록이 열려 있지 않아요(운영자 등록 코드 미설정)." };
    if (role !== "owner") return { ok: false, code: "FORBIDDEN", message: "등록 코드로는 owner 계정만 패스키를 등록할 수 있어요." };
    const given = typeof code === "string" && code.length <= 256 ? await sha256Text(code.trim()) : "";
    const want = await sha256Text(pk.enrollCode);
    if (!sameHash(given, want)) return { ok: false, code: "ENROLL_CODE", message: "등록 코드가 맞지 않아요." };
    if (await b.admin.op<boolean>("pkEnrollUsed", want)) return { ok: false, code: "CODE_USED", message: "이미 사용한 등록 코드예요. 운영자가 새 코드를 설정해야 해요." };
    return { ok: true, codeHash: want };
  };
  const passkeyName = (v: unknown) => cleanText(v, 40) || "이름 없는 패스키";

  if (path === "/api/admin/passkey/login-options" && method === "POST") {
    if (await b.limited("admin-login:" + b.client, 10)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const who = await memberAdmin();
    if (!who) return notFound();
    const keys = await b.admin.op<{ id: string }[]>("pkList", who.userId);
    if (!keys.length) return reply(200, { enrolled: false, enrollOpen: !!pk.enrollCode && who.role === "owner" });
    const challenge = await b.admin.op<string>("pkChallenge", who.userId, "login", now);
    return reply(200, { enrolled: true, enrollOpen: !!pk.enrollCode && who.role === "owner", publicKey: { challenge, rpId: pk.rpId, timeout: CHALLENGE_MS, userVerification: "required", allowCredentials: keys.map((k) => ({ type: "public-key", id: k.id })) } });
  }
  if ((path === "/api/admin/passkey/enroll-options" || path === "/api/admin/passkey/enroll") && method === "POST") {
    if ((await b.limited("admin-enroll:" + b.client, 5)) || (await b.limited("admin-login:" + b.client, 10))) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const who = await memberAdmin();
    if (!who) return notFound();
    const input = await readJson(request).catch(() => ({} as Record<string, unknown>));
    if (await b.limited("admin-enroll-user:" + who.userId, 5)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const gate = await enrollGate(who.role, input.code);
    if (!gate.ok) {
      await pkAudit(who.userId, who.role, "passkey.enroll-denied", "denied", { reason: gate.code });
      return fail(gate.code === "ENROLL_DISABLED" ? 409 : 403, gate.code, gate.message);
    }
    if (path === "/api/admin/passkey/enroll-options") {
      const challenge = await b.admin.op<string>("pkChallenge", who.userId, "enroll", now);
      const existing = (await b.admin.op<unknown[]>("pkList", who.userId)).length;
      return reply(200, { publicKey: { ...(await creationOptions(who.userId, who.role, challenge)), excludeCredentials: [] }, resets: existing });
    }
    const out = await registerPasskey(who.userId, "enroll", input.credential, passkeyName(input.name), gate.codeHash);
    if (!out.ok) {
      await pkAudit(who.userId, who.role, "passkey.enroll", "denied", { reason: out.reason });
      return fail(out.status, out.code, out.message);
    }
    if (out.revoked > 0) {
      // sessions, challenges and re-auth tickets of the account already went in the same transaction (pkAdd)
      await pkAudit(who.userId, who.role, "passkey.reset", "ok", { revoked: out.revoked });
    }
    await pkAudit(who.userId, who.role, "passkey.enroll", "ok", { credential: out.ref, name: out.name, alg: out.alg, synced: out.synced, via: "enroll-code" });
    return reply(200, { ok: true, revoked: out.revoked });
  }

  /* ------------------------------------------------------------- sign in / out ------------------------------------------------------------- */
  if (path === "/api/admin/session" && method === "POST") {
    if (await b.limited("admin-login:" + b.client, 10)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const me = await b.sessionUser(request);
    const role = me ? b.settings.accounts.get(me.userId) : undefined;
    if (!me || !role) {
      if (me) await b.admin.op("audit", { at: now, actor: me.userId, role: "-", action: "session.denied", result: "denied", client: b.client });
      return notFound();
    }
    // Real re-authentication (D-107/1b): the one-time ticket from a Google prompt=login/max_age=0 flow,
    // bound to this account and to the tab that started it. Only loopback test servers may skip it.
    // D-353: OR a passkey assertion (user verification required) against a one-time challenge. Google does not
    // report auth_time in practice, so the passkey is the working proof; both fail closed.
    let reauthAt: number | null = null;
    let method_: "google" | "passkey" | "off" = "off";
    if (b.settings.reauth === "google") {
      const input = await readJson(request, BODY_LIMITS.admin).catch(() => ({} as Record<string, unknown>));
      if (input.passkey !== undefined) {
        const r = await assertPasskey(me.userId, input.passkey);
        if (!r.ok) {
          await b.admin.op("audit", { at: now, actor: me.userId, role, action: "passkey.assert", result: "denied", client: b.client, detail: { reason: r.reason } });
          return fail(401, "PASSKEY_FAILED", "패스키를 확인하지 못했어요. 다시 시도해 주세요.");
        }
        await b.admin.op("audit", { at: now, actor: me.userId, role, action: "passkey.assert", result: "ok", client: b.client, detail: { credential: r.ref } });
        reauthAt = now;
        method_ = "passkey";
      } else {
        reauthAt = await b.admin.op<number | null>("consumeReauth", input.reauth, me.userId, input.clientState, now);
        if (reauthAt === null) {
          await b.admin.op("audit", { at: now, actor: me.userId, role, action: "session.reauth-missing", result: "denied", client: b.client });
          return fail(401, "REAUTH_REQUIRED", "관리자 세션은 패스키 확인(또는 Google 재인증) 후에만 시작할 수 있어요.");
        }
        method_ = "google";
      }
    }
    const token = await b.admin.op<string>("createSession", me.userId, role, now, reauthAt);
    await b.admin.op("audit", { at: now, actor: me.userId, role, action: "session.create", result: "ok", client: b.client, detail: { reauth: b.settings.reauth, method: method_, reauthAt } });
    return reply(200, { token, role, method: method_, permissions: permissionsOf(role), writes: b.settings.writes, approval: b.settings.approval, selfApprove: b.settings.selfApprove, reauth: b.settings.reauth, reauthAt, rewardPolicy: b.settings.rewardPolicy, idleMs: b.settings.idleMs, absoluteMs: b.settings.absoluteMs, freshMs: b.settings.freshMs });
  }

  /* ------------------------------------------- STATS-TOKEN-1: read-only statistics token (aggregate report only) ------------------------------------------- */
  // A token reaches exactly this route. It carries no admin session, no role and no permission; a wrong, revoked or expired token
  // looks like a missing route. Every use (and a rate-limited sample of failures) is written to the admin audit log.
  if (path === "/api/admin/stats-read/report" && method === "GET") {
    const given = bearer(request);
    if (!given.startsWith("ystat1.")) return notFound();
    if (await b.limited("stats-token-ip:" + b.client, 60)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const checked = await b.admin.op<{ ok: true; id: string; label: string } | { ok: false; reason: string }>("checkStatsToken", given, now, STATS_TOKEN_PER_DAY);
    if (!checked.ok) {
      if (!(await b.limited("stats-token-fail:" + b.client, 20))) await b.admin.op("audit", { at: now, actor: "stats-token:-", role: "stats-token", action: "stats.token.denied", result: "denied", detail: { reason: checked.reason }, client: b.client });
      return checked.reason === "daily-limit" ? fail(429, "RATE_LIMITED", "오늘 호출 한도를 넘었어요.") : notFound();
    }
    if (await b.limited("stats-token:" + checked.id, STATS_TOKEN_PER_MINUTE)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    return serveReport((action, result, target, detail) => b.admin.op("audit", { at: now, actor: "stats-token:" + checked.id, role: "stats-token", action: action + ".token", target, result, detail, client: b.client }));
  }

  const token = bearer(request);
  const session = token.startsWith("a1.") ? await b.admin.op<{ userId: string; createdAt: number; reauthAt: number | null } | null>("checkSession", token, now, { idleMs: b.settings.idleMs, absoluteMs: b.settings.absoluteMs }) : null;
  const role = session ? b.settings.accounts.get(session.userId) : undefined;
  if (!session || !role) {
    if (session) await b.admin.op("endSessionsOf", session.userId); // removed from ADMIN_ACCOUNTS
    return notFound();
  }
  const actor = session.userId;
  const audit = (action: string, result: string, target = "", detail: unknown = {}) => b.admin.op("audit", { at: now, actor, role, action, target, result, detail, client: b.client });
  /** SEC-1 2차 ADM-2: a write of the admin index together with its audit row (one transaction there). */
  const audited = <T>(name: string, args: unknown[], action: string, result: string, target = "", detail: unknown = {}) =>
    b.admin.op<T>("audited", name, args, { at: now, actor, role, action, target, result, detail, client: b.client });
  const deny = async (p: Permission) => {
    await audit("denied", "forbidden", path, { need: p });
    return fail(403, "FORBIDDEN", "이 작업을 할 권한이 없어요.");
  };
  const need = (p: Permission) => (can(role, p) ? null : deny(p));
  const writable = () => (b.settings.writes ? null : fail(403, "WRITES_DISABLED", "관리자 쓰기 기능이 꺼져 있어요(ADMIN_WRITES)."));
  /** When this session last proved a Google re-authentication (session-only test mode: its creation). */
  const reauthAt = b.settings.reauth === "google" ? session.reauthAt : session.createdAt;
  const fresh = () => (reauthAt !== null && now - reauthAt <= b.settings.freshMs ? null : fail(401, "REAUTH_REQUIRED", "위험한 작업 전에는 패스키로 다시 인증해 주세요."));
  const policy = () => (b.settings.rewardPolicy ? null : fail(409, "POLICY_PENDING", "지급액 정책이 아직 승인되지 않았어요(ADMIN_REWARD_POLICY)."));

  /* STATS-TOKEN-1 management: owner only; creating or revoking needs a fresh passkey login like other high-risk changes. The secret is returned once and never stored or logged. */
  if (path === "/api/admin/stats-tokens" && method === "GET") {
    if (role !== "owner") { await audit("denied", "forbidden", path, { need: "owner" }); return fail(403, "FORBIDDEN", "이 작업을 할 권한이 없어요."); }
    return reply(200, { tokens: await b.admin.op("statsTokens", now), limits: { max: STATS_TOKEN_MAX, maxDays: STATS_TOKEN_MAX_DAYS, defaultDays: STATS_TOKEN_DEFAULT_DAYS, perDay: STATS_TOKEN_PER_DAY, perMinute: STATS_TOKEN_PER_MINUTE } });
  }
  if ((path === "/api/admin/stats-tokens" || path === "/api/admin/stats-tokens/revoke" || path === "/api/admin/stats-tokens/revoke-all") && method === "POST") {
    if (role !== "owner") { await audit("denied", "forbidden", path, { need: "owner" }); return fail(403, "FORBIDDEN", "이 작업을 할 권한이 없어요."); }
    const stale = fresh(); if (stale) return stale;
    const input = await readJsonObject(request, BODY_LIMITS.adminLogin).catch(() => null);
    if (!input) return fail(400, "INVALID", "요청 형식이 올바르지 않아요.");
    if (path === "/api/admin/stats-tokens") {
      const made = await b.admin.op<{ ok: true; id: string; token: string; expiresAt: number } | { ok: false; code: string }>("createStatsToken", input.label, input.days, actor, now);
      if (!made.ok) {
        await audit("stats.token.create", "failed", "", { code: made.code });
        return fail(made.code === "LIMIT" ? 409 : 400, made.code, made.code === "LIMIT" ? `통계 토큰은 동시에 ${STATS_TOKEN_MAX}개까지 쓸 수 있어요. 먼저 하나를 폐기해 주세요.` : "라벨(40자 이하)과 유효 기간(1~90일)을 확인해 주세요.");
      }
      await audit("stats.token.create", "ok", made.id, { label: String(input.label).trim().slice(0, 40), expiresAt: made.expiresAt });
      return reply(200, { id: made.id, token: made.token, expiresAt: made.expiresAt, note: "이 값은 지금 한 번만 보여요. 저장소·채팅·로그에 붙여 넣지 마세요." });
    }
    if (path === "/api/admin/stats-tokens/revoke") {
      const done = await b.admin.op<boolean>("revokeStatsToken", input.id, now);
      await audit("stats.token.revoke", done ? "ok" : "failed", typeof input.id === "string" ? input.id.slice(0, 20) : "");
      return done ? reply(200, { ok: true }) : fail(404, "NOT_FOUND", "없는 토큰이에요.");
    }
    const n = await b.admin.op<number>("revokeAllStatsTokens", now);
    await audit("stats.token.revoke-all", "ok", "", { revoked: n });
    return reply(200, { ok: true, revoked: n });
  }
  if (path === "/api/admin/logout" && method === "POST") {
    await b.admin.op("endSession", token);
    await audit("session.end", "ok");
    return reply(200, { ok: true });
  }
  if (path === "/api/admin/me" && method === "GET") return reply(200, { userId: actor, role, permissions: permissionsOf(role), writes: b.settings.writes, approval: b.settings.approval, selfApprove: b.settings.selfApprove, reauth: b.settings.reauth, reauthAt, rewardPolicy: b.settings.rewardPolicy, sessionAgeMs: now - session.createdAt, freshMs: b.settings.freshMs });

  /* ------------------------------------- passkey management inside an admin session (D-353/354) ------------------------------------- */
  // Not behind ADMIN_WRITES (an administrator's own sign-in factor, not a service change); adding or removing
  // one needs a re-authentication within freshMs; every change is audited.
  if (path === "/api/admin/passkeys" && method === "GET") {
    const keys = await b.admin.op<{ id: string; name: string; alg: number; backupEligible: boolean; backedUp: boolean; createdAt: number; lastUsed: number | null }[]>("pkList", actor);
    return reply(200, { passkeys: keys.map((k) => ({ id: k.id, name: k.name, alg: k.alg === -7 ? "ES256" : "RS256", synced: k.backupEligible, backedUp: k.backedUp, createdAt: k.createdAt, lastUsed: k.lastUsed })), enrollOpen: !!pk.enrollCode && role === "owner" });
  }
  // Independent verification (20:03Z): a session within freshMs is not enough to change sign-in factors —
  // adding (its options) and revoking each need a NEW passkey assertion against a one-time "stepup" challenge.
  if (path === "/api/admin/passkey/stepup-options" && method === "POST") {
    if (await b.limited("admin-enroll-user:" + actor, 10)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const keys = await b.admin.op<{ id: string }[]>("pkList", actor);
    const challenge = await b.admin.op<string>("pkChallenge", actor, "stepup", now);
    return reply(200, { publicKey: { challenge, rpId: pk.rpId, timeout: CHALLENGE_MS, userVerification: "required", allowCredentials: keys.map((k) => ({ type: "public-key", id: k.id })) } });
  }
  if ((path === "/api/admin/passkey/add-options" || path === "/api/admin/passkey/add" || path === "/api/admin/passkey/revoke") && method === "POST") {
    const stale = fresh(); if (stale) return stale;
    if (await b.limited("admin-enroll-user:" + actor, 5)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const input = await readJson(request).catch(() => ({} as Record<string, unknown>));
    if (path !== "/api/admin/passkey/add") {
      const step = await assertPasskey(actor, input.assertion, "stepup");
      await audit("passkey.stepup", step.ok ? "ok" : "denied", "", step.ok ? { credential: step.ref, for: path.slice("/api/admin/passkey/".length) } : { reason: step.reason, for: path.slice("/api/admin/passkey/".length) });
      if (!step.ok) return fail(401, "STEPUP_REQUIRED", "패스키로 한 번 더 확인해야 해요.");
    }
    if (path === "/api/admin/passkey/add-options") {
      const challenge = await b.admin.op<string>("pkChallenge", actor, "add", now);
      return reply(200, { publicKey: await creationOptions(actor, role, challenge) });
    }
    if (path === "/api/admin/passkey/add") {
      const out = await registerPasskey(actor, "add", input.credential, passkeyName(input.name), null);
      if (!out.ok) { await audit("passkey.enroll", "denied", "", { reason: out.reason }); return fail(out.status, out.code, out.message); }
      await audit("passkey.enroll", "ok", "", { credential: out.ref, name: out.name, alg: out.alg, synced: out.synced, via: "session" });
      return reply(200, { ok: true });
    }
    const r = await b.admin.op<"ok" | "absent" | "last">("pkRevoke", input.id, actor, now);
    await audit("passkey.revoke", r === "ok" ? "ok" : "denied", "", { credential: typeof input.id === "string" ? await credentialRef(input.id) : "-", reason: r });
    if (r === "last") return fail(409, "LAST_PASSKEY", "마지막 패스키는 지울 수 없어요. 새 패스키를 먼저 등록해 주세요.");
    if (r === "absent") return fail(404, "NOT_FOUND", "그 패스키가 없어요.");
    return reply(200, { ok: true });
  }

  /* ------------------------------------------------- module extensions (LIVE-1 …) ------------------------------------------------- */
  for (const ext of b.extensions ?? []) {
    const match = ext.method === method ? ext.path.exec(path) : null;
    if (!match) continue;
    const denied = need(ext.permission); if (denied) return denied;
    if (ext.write) { const off = writable(); if (off) return off; }
    if (ext.highRisk) { const stale = fresh(); if (stale) return stale; }
    try {
      const body = method === "POST" ? await readJson(request) : null;
      // ADM-2: the effect lives in another object — the intent row is written first
      if (ext.write) await audit(ext.action, "started", path);
      const out = await ext.handle({ url, match, body, actor, now });
      if (ext.write || ext.auditRead) await audit(ext.action, out.status < 400 ? "ok" : "failed", out.target ?? path, out.detail ?? {});
      return reply(out.status, out.body);
    } catch (error) {
      if (error instanceof SyntaxError || (error instanceof Error && error.message === "too large")) return fail(400, "INVALID", "요청 형식이 올바르지 않아요.");
      if (ext.write) await audit(ext.action, "error", path);
      throw error;
    }
  }

  try {
    /*
     * ANALYTICS-1 (D-607): ledger reconciliation, one page per call (the console calls until done). Reads each indexed
     * account's ledger totals (read only) and stores sums by KST day and kind in the admin object — no per-account
     * rows, no change to any account, so it is allowed with ADMIN_WRITES off. One audit row when a scan starts / ends.
     */
    if (method === "POST" && path === "/api/admin/stats/ledger-scan") {
      const denied = need("stats.read"); if (denied) return denied;
      if (await b.limited("admin-ledger-scan:" + actor, 60)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
      const input = await readJson(request);
      type Scan = { job: string; total: number; accounts: number; absent: number; failed: number; startedAt: number; finishedAt: number | null } | null;
      let job = typeof input.job === "string" && /^ls_[a-f0-9]{16}$/.test(input.job) ? input.job : null;
      if (input.restart === true || !job) {
        // a scan someone else started a moment ago is joined, not reset (a viewer's click must not restart the owner's run)
        const running = await b.admin.op<Scan>("ledgerScanState");
        if (running && running.finishedAt === null && now - running.startedAt < LEDGER_SCAN_JOIN_MS) job = running.job;
        else {
          const st = await b.admin.op<Scan>("ledgerScanStart", actor, now);
          job = st!.job;
          await audit("stats.ledgerScan", "started", "", { indexed: st!.total });
        }
      }
      const ids = await b.admin.op<string[] | null>("ledgerScanNext", job, LEDGER_SCAN_PAGE);
      if (ids === null) return fail(409, "SCAN_STALE", "다른 대조가 시작됐거나 이미 끝났어요. 처음부터 다시 실행해 주세요.");
      if (!ids.length) {
        await b.admin.op("ledgerScanFinish", job, now);
        const st = await b.admin.op<Scan>("ledgerScanState");
        await audit("stats.ledgerScan", "ok", "", { indexed: st?.total, accounts: st?.accounts, absent: st?.absent, failed: st?.failed });
        return reply(200, { done: true, scan: st });
      }
      const got = await Promise.all(ids.map((id) => Promise.resolve(b.user(id).ledgerSummary?.()).then((r) => ({ ok: true as const, r }), () => ({ ok: false as const, r: null }))));
      const rows: { d: number; kind: string; n: number; ci: number; co: number; gi: number; go: number }[] = [];
      const counted = { accounts: 0, absent: 0, failed: 0 };
      const int = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);
      for (const g of got) {
        if (!g.ok || (g.r !== null && !Array.isArray(g.r))) { counted.failed++; continue; }
        if (g.r === null || g.r === undefined) { counted.absent++; continue; }
        const clean = g.r.slice(0, 5000).map((x) => ({ d: int(x?.d), kind: typeof x?.kind === "string" ? x.kind.slice(0, 40) : null, n: int(x?.n), ci: int(x?.ci), co: int(x?.co), gi: int(x?.gi), go: int(x?.go) }));
        if (clean.some((x) => Object.values(x).some((v) => v === null))) { counted.failed++; continue; }
        rows.push(...(clean as typeof rows));
        counted.accounts++;
      }
      if (!(await b.admin.op<boolean>("ledgerScanAdd", job, ids[ids.length - 1], rows, counted))) return fail(409, "SCAN_STALE", "다른 대조가 시작됐거나 이미 끝났어요. 처음부터 다시 실행해 주세요.");
      return reply(200, { done: false, job, scan: await b.admin.op("ledgerScanState") });
    }
    /* -------------------------------------------------------------- read-only -------------------------------------------------------------- */
    if (method === "GET") {
      if (path === "/api/admin/overview") {
        const denied = need("stats.read"); if (denied) return denied;
        // ANALYTICS-1: with from/to (or days) the counters are KST days; the activity window still covers both periods
        const r = statsRange(url, now, 30);
        const ranged = !!b.hubRange && (url.searchParams.has("from") || url.searchParams.has("tz"));
        const [activity, hub, usage, live, nowHub] = await Promise.all([
          ranged ? b.admin.op<{ days: { dau: number }[] }>("activityRange", r.from, r.to) : b.admin.op<{ days: { dau: number }[] }>("activityReport", days(url, 30), now),
          ranged ? b.hubRange!(r.from, r.to) : b.hubReport(days(url, 30)),
          b.usage(), b.liveActivity().catch(() => null), ranged ? b.hubReport(1).catch(() => null) : Promise.resolve(null)]);
        const hubNow = (hub as { now?: unknown }).now ?? nowHub?.now ?? null;
        const l = live as { playersInRooms?: number | null; spectators?: number | null } | null;
        const waiting = (hubNow as { waiting?: number } | null)?.waiting;
        // people connected to the game server now: players in rooms + spectators + quick-match queue (not site visitors)
        const concurrent = l && typeof l.playersInRooms === "number" && typeof l.spectators === "number" && typeof waiting === "number" ? { total: l.playersInRooms + l.spectators + waiting, players: l.playersInRooms, spectators: l.spectators, waiting } : null;
        return reply(200, {
          activity, live, usage, matches: matchStats(hub.days), matching: matchingStats(hub.days, (hubNow as never) ?? null), hubNow, flags: b.flags,
          concurrentVisitors: null, concurrent, generatedAt: now,
          ...(ranged ? { range: { from: isoDate(r.from), to: isoDate(r.to), days: r.len, timezone: "Asia/Seoul" }, quality: quality(hub.days, r.len) } : {}),
        });
      }
      if (path === "/api/admin/stats") {
        const denied = need("stats.read"); if (denied) return denied;
        const r = statsRange(url, now, 30);
        const ranged = !!b.hubRange;
        const [hub, prevHub, activity, ledger, payouts] = await Promise.all([
          ranged ? b.hubRange!(r.from, r.to) : b.hubReport(r.len),
          ranged ? b.hubRange!(r.prevFrom, r.prevTo).catch(() => null) : Promise.resolve(null),
          b.admin.op<{ days: { dau: number }[]; indexedMembers?: number }>("activityRange", r.prevFrom, r.to).catch(() => b.admin.op<{ days: { dau: number }[]; indexedMembers?: number }>("activityReport", r.len, now)),
          b.admin.op<LedgerReport>("ledgerReport", r.prevFrom, r.to).catch(() => null),
          b.admin.op<Parameters<typeof payoutStats>[0]>("payoutReport", r.from, r.to).catch(() => null),
        ]);
        const inRange = (day: string) => day >= isoDate(r.from) && day <= isoDate(r.to);
        const actDays = activity.days as ({ day: string; dau: number; signups?: number; deleted?: number })[];
        const cur = actDays.filter((x) => inRange(x.day)), prev = actDays.filter((x) => !inRange(x.day));
        const dau = cur.reduce((a, x) => a + x.dau, 0);
        const act = (l: typeof cur) => ({ dauSum: l.reduce((a, x) => a + x.dau, 0), signups: l.reduce((a, x) => a + (x.signups ?? 0), 0), deleted: l.reduce((a, x) => a + (x.deleted ?? 0), 0), days: l.length });
        const pick = (rep: LedgerReport, lo: number, hi: number): LedgerReport => (rep ? { ...rep, rows: rep.rows.filter((x) => x.day >= isoDate(lo) && x.day <= isoDate(hi)) } : null);
        return reply(200, {
          days: r.len, from: hub.days[0]?.day ?? null,
          range: { from: isoDate(r.from), to: isoDate(r.to), days: r.len, timezone: ranged ? "Asia/Seoul" : "UTC" },
          previous: { from: isoDate(r.prevFrom), to: isoDate(r.prevTo) },
          generatedAt: now, hourlySince: (hub as { hourlySince?: string }).hourlySince ?? null, quality: quality(hub.days, r.len),
          matches: matchStats(hub.days), ends: endStats(hub.days), matching: matchingStats(hub.days, (hub as { now?: never }).now ?? null), economy: economyStats(hub.days), items: itemStats(hub.days), quests: questStats(hub.days, dau || null), system: systemStats(hub.days),
          members: { indexed: (activity as { indexedMembers?: number }).indexedMembers ?? null, current: act(cur), previous: act(prev) },
          totals: { current: summary(hub.days), previous: prevHub ? { ...summary(prevHub.days), quality: quality(prevHub.days, r.len) } : null },
          ledger: ledgerStats(pick(ledger, r.from, r.to)), ledgerPrevious: ledgerStats(pick(ledger, r.prevFrom, r.prevTo)),
          payouts: payoutStats(payouts, hub.days),
        });
      }
      // ANALYTICS-1 ↔ ANALYTICS-2: client-reported play counters, kept apart from server-verified numbers (trust labelled).
      if (path === "/api/admin/stats/play") {
        const denied = need("stats.read"); if (denied) return denied;
        if (!b.playStats) return reply(200, { status: "off", trust: "client-reported", message: "클라이언트 통계 수집이 꺼져 있어요(PLAY_STATS)." });
        const r = statsRange(url, now, 30);
        const sum = await b.playStats(isoDate(Math.max(r.from, r.to - 91)), isoDate(r.to)).catch(() => undefined);
        if (sum === undefined) return reply(200, { status: "failed", trust: "client-reported" });
        if (sum === null) return fail(400, "INVALID", "기간을 확인해 주세요(최대 92일).");
        return reply(200, { status: "ok", clamped: r.len > 92, generatedAt: now, ...(sum as object) });
      }
      // ADMIN-REPORT-1: one aggregate report (JSON; the console renders Markdown/CSV from it). Admin session + stats.read only, never public.
      if (path === "/api/admin/report") {
        const denied = need("stats.read"); if (denied) return denied;
        return serveReport(audit);
      }
      if (path === "/api/admin/stats/ledger-scan") {
        const denied = need("stats.read"); if (denied) return denied;
        return reply(200, { scan: await b.admin.op("ledgerScanState") });
      }
      if (path === "/api/admin/system") {
        const denied = need("stats.read"); if (denied) return denied;
        const hub = await b.hubReport(7);
        const events = can(role, "audit.read") ? (await b.admin.op<{ entries: unknown[] }>("auditLog", { limit: 20 })).entries : null;
        const suggestions = await b.board.op("stats").catch(() => null);
        return reply(200, { worker: { ok: true, at: now }, flags: b.flags, usage: await b.usage(), hubNow: hub.now ?? null, system: systemStats(hub.days), adminEvents: events, suggestions });
      }
      if (path === "/api/admin/members") {
        const denied = need("users.read"); if (denied) return denied;
        const sort = url.searchParams.get("sort") === "active" ? "active" : "created";
        return reply(200, await b.admin.op("searchMembers", { nickname: cleanText(url.searchParams.get("nickname") ?? "", 24), userId: USER.test(url.searchParams.get("userId") ?? "") ? url.searchParams.get("userId") : "", status: url.searchParams.get("status") ?? "", sort, page: page(url) }));
      }
      const member = /^\/api\/admin\/members\/(u_[A-Za-z0-9_-]{22})$/.exec(path);
      if (member) {
        const denied = need("users.read"); if (denied) return denied;
        const view = await b.user(member[1]).adminView?.();
        await audit("member.view", view ? "ok" : "absent", member[1]);
        if (!view) return fail(404, "NOT_FOUND", "계정을 찾을 수 없어요.");
        if ((view as { ledger?: { ok?: boolean } }).ledger?.ok === false) await b.count?.("ledger.problem").catch(() => undefined);
        return reply(200, { ...(view as object), sanctions: await b.admin.op("sanctions", { userId: member[1] }) });
      }
      if (path === "/api/admin/audit") {
        const denied = need("audit.read"); if (denied) return denied;
        const before = Number(url.searchParams.get("before") ?? "");
        return reply(200, await b.admin.op("auditLog", { actor: USER.test(url.searchParams.get("actor") ?? "") ? url.searchParams.get("actor") : "", action: cleanText(url.searchParams.get("action") ?? "", 40), before: Number.isFinite(before) && before > 0 ? before : undefined, limit: 50 }));
      }
      if (path === "/api/admin/reports") {
        const denied = need("reports.read"); if (denied) return denied;
        return reply(200, { reports: await b.admin.op("reports", { status: url.searchParams.get("status") ?? "", page: page(url) }) });
      }
      const report = /^\/api\/admin\/reports\/(rp_[a-z0-9]{16})$/.exec(path);
      if (report) {
        const denied = need("reports.read"); if (denied) return denied;
        const r = await b.admin.op<{ reporter: string; target_type: string; target_id: string; match_id: string | null } | null>("report", report[1]);
        if (!r) return fail(404, "NOT_FOUND", "신고를 찾을 수 없어요.");
        // Evidence: the server-verified match record as stored in the REPORTER's account (both seats' scores, names, end reason).
        const evidence = r.match_id ? await b.user(r.reporter).adminRecord?.(r.match_id).catch(() => null) ?? null : null;
        const suggestion = r.target_type === "suggestion" ? await b.board.op("get", r.target_id, null, true) : null;
        await audit("report.view", "ok", report[1]);
        return reply(200, { report: r, evidence, suggestion, history: r.target_type === "user" ? await b.admin.op("sanctions", { userId: r.target_id }) : [] });
      }
      if (path === "/api/admin/appeals") {
        const denied = need("reports.read"); if (denied) return denied;
        return reply(200, { appeals: await b.admin.op("appeals", { status: url.searchParams.get("status") ?? "", page: page(url) }) });
      }
      if (path === "/api/admin/sanctions") {
        const denied = need("reports.read"); if (denied) return denied;
        return reply(200, { sanctions: await b.admin.op("sanctions", { userId: USER.test(url.searchParams.get("userId") ?? "") ? url.searchParams.get("userId") : "", status: url.searchParams.get("status") ?? "", page: page(url) }) });
      }
      if (path === "/api/admin/notices") {
        const denied = need("notices.write"); if (denied) return denied;
        return reply(200, { notices: await b.admin.op("notices", true, now) });
      }
      if (path === "/api/admin/rewards") {
        const denied = need("rewards.write"); if (denied) return denied;
        return reply(200, { campaigns: await b.admin.op("campaigns", page(url)) });
      }
      if (path === "/api/admin/codes") {
        const denied = need("codes.write"); if (denied) return denied;
        return reply(200, { codes: await b.admin.op("codes", page(url)) });
      }
      const red = /^\/api\/admin\/codes\/(cd_[a-z0-9]{16})\/redemptions$/.exec(path);
      if (red) {
        const denied = need("codes.write"); if (denied) return denied;
        return reply(200, { redemptions: await b.admin.op("redemptions", red[1], page(url)) });
      }
      if (path === "/api/admin/actions") {
        // any role that drafts or approves actions may list them
        if (!(["approve", "rewards.write", "codes.write", "sanctions.write", "suggestions.write"] as Permission[]).some((p) => can(role, p))) return deny("approve");
        // ADMIN-3: the console shows exactly the confirmation the server will demand (no client-side copy of the rule)
        // (one call: the payload is used here and not sent to the console, verification L-B)
        const rows = await b.admin.op<{ kind: ActionKind; status: string; payload: unknown; preview: unknown }[]>("actions", url.searchParams.get("status") || null, page(url));
        return reply(200, { actions: rows.map(({ payload, ...r }) => ({ ...r, issuance: r.status === "pending" ? issuanceConfirmation({ kind: r.kind, payload, preview: r.preview }) : null, confirmSanction: r.status === "pending" ? sanctionConfirmation({ kind: r.kind, payload }) : null })) });
      }
      if (path === "/api/admin/suggestions") {
        const denied = need("reports.read"); if (denied) return denied;
        return reply(200, await b.board.op("list", { viewer: null, q: url.searchParams.get("q") ?? "", category: url.searchParams.get("category") ?? "", status: url.searchParams.get("status") ?? "", sort: url.searchParams.get("sort") ?? "latest", page: page(url), admin: true }));
      }
      const sg = /^\/api\/admin\/suggestions\/(sg_[a-z0-9]{16})$/.exec(path);
      if (sg) {
        const denied = need("reports.read"); if (denied) return denied;
        const s = await b.board.op("get", sg[1], null, true);
        return s ? reply(200, { suggestion: s, history: await b.board.op("history", sg[1]) }) : fail(404, "NOT_FOUND", "제안을 찾을 수 없어요.");
      }
      return notFound();
    }
    if (method !== "POST") return notFound();

    /* ---------------------------------------------------------- previews (no change) ---------------------------------------------------------- */
    if (path === "/api/admin/rewards/preview") {
      const denied = need("rewards.write"); if (denied) return denied;
      const checked = await b.admin.op<{ ok: true; payload: RewardPayload } | { ok: false; code: string; message: string }>("checkReward", await readJson(request), now);
      if (!checked.ok) return fail(400, checked.code, checked.message);
      return reply(200, { preview: await b.admin.op("previewReward", checked.payload, now) });
    }

    /* ---------------------------------------------------------------- writes ---------------------------------------------------------------- */
    const off = writable(); if (off) return off;
    const input = await readJson(request);

    const draft = async (kind: ActionKind, payload: unknown, preview: unknown, target: string) => {
      const denied = need(ACTION_KINDS[kind].permission); if (denied) return denied;
      const stale = fresh(); if (stale) return stale; // drafting a dangerous action is itself high-risk
      const id = await audited<string>("draft", [kind, payload, preview, actor, now], "action.draft", "pending", "", { kind, target, preview });
      return reply(201, { actionId: id, status: "pending", preview, note: "승인 권한을 가진 다른 관리자가 승인해야 실행돼요." });
    };

    if (path === "/api/admin/rewards") {
      const denied = need("rewards.write"); if (denied) return denied;
      const pending = policy(); if (pending) return pending;
      const checked = await b.admin.op<{ ok: true; payload: RewardPayload } | { ok: false; code: string; message: string }>("checkReward", input, now);
      if (!checked.ok) return fail(400, checked.code, checked.message);
      const preview = await b.admin.op<{ recipients: number }>("previewReward", checked.payload, now);
      if (!preview.recipients) return fail(400, "NO_RECIPIENTS", "지급 대상이 없어요.");
      // per-account cap of the configured policy: AR-2 = the technical cap only (ADMIN-3); AR-1 keeps its amounts
      const rp = adminRewardPolicy(b.settings.rewardPolicy);
      if (rp) {
        const cap = checked.payload.target.type === "users" ? rp.perGrant.operator : rp.massGift;
        if (checked.payload.coins > cap.coins || checked.payload.gems > cap.gems) return fail(400, "LIMIT", `지급 정책(${rp.version}) 1인당 상한(코인 ${cap.coins.toLocaleString()}, 보석 ${cap.gems.toLocaleString()})을 넘어요.`);
      }
      // ADMIN-3: the confirmed recipient count bounds the delivery (a segment that grows after the draft pays no more than confirmed)
      const payload = { ...checked.payload, policyVersion: b.settings.rewardPolicy!, recipientCap: preview.recipients };
      return draft("reward.campaign", payload, { ...preview, policyVersion: payload.policyVersion, bulk: isBulkReward(payload) }, checked.payload.target.type);
    }
    const rw = /^\/api\/admin\/rewards\/(rw_[a-z0-9]{16,20})\/(cancel|retry)$/.exec(path);
    if (rw) {
      const denied = need("rewards.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      const r = await audited<{ ok: boolean }>(rw[2] === "cancel" ? "cancelCampaign" : "retryFailed", [rw[1], now], "reward." + rw[2], "ok", rw[1]);
      if (rw[2] === "retry") await b.admin.schedule();
      return reply(r.ok ? 200 : 400, r);
    }
    const revoke = /^\/api\/admin\/members\/(u_[A-Za-z0-9_-]{22})\/inbox\/([A-Za-z0-9_:-]{4,80})\/revoke$/.exec(path);
    if (revoke) {
      const denied = need("rewards.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      await audit("reward.revoke", "started", revoke[1], { item: revoke[2] }); // ADM-2: effect in the account object
      const ok = (await b.user(revoke[1]).revokeItem?.(revoke[2], actor)) ?? false;
      await audit("reward.revoke", ok ? "ok" : "not-revocable", revoke[1], { item: revoke[2] });
      return ok ? reply(200, { ok: true }) : fail(409, "NOT_REVOCABLE", "이미 받았거나 없는 보상이에요(받은 보상은 원장에서 회수하지 않아요).");
    }

    if (path === "/api/admin/codes") {
      const denied = need("codes.write"); if (denied) return denied;
      const pending = policy(); if (pending) return pending;
      const stale = fresh(); if (stale) return stale;
      const made = await audited<{ ok: true; id: string; code: string } | { ok: false; code: string; message: string }>("createCode", [input, actor, now], "code.create", "draft");
      if (!made.ok) return fail(400, made.code, made.message);
      const c = await b.admin.op<{ coins: number; gems: number; max_total: number; per_account: number }>("code", made.id);
      return draft("code.activate", { codeId: made.id, policyVersion: b.settings.rewardPolicy }, { ...c, policyVersion: b.settings.rewardPolicy, issuance: codeIssuance(c, await b.admin.op<number>("memberCount").catch(() => null)) }, made.id);
    }
    const deact = /^\/api\/admin\/codes\/(cd_[a-z0-9]{16})\/deactivate$/.exec(path);
    if (deact) {
      const denied = need("codes.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      const r = await audited<{ ok: boolean; code?: string; message?: string }>("setCodeStatus", [deact[1], "inactive"], "code.deactivate", "ok", deact[1]);
      return r.ok ? reply(200, r) : fail(400, r.code ?? "FAILED", r.message ?? "처리하지 못했어요.");
    }

    if (path === "/api/admin/notices") {
      const denied = need("notices.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale; // a published notice is public at once
      const r = await audited<{ ok: true; id: string } | { ok: false; code: string; message: string }>("saveNotice", [input, actor, now], "notice.save", "ok", "", { status: input.status === "published" ? "published" : "draft", important: !!input.important });
      if (!r.ok) return fail(400, r.code, r.message);
      return reply(200, r);
    }
    const endN = /^\/api\/admin\/notices\/(nt_[a-z0-9]{16})\/end$/.exec(path);
    if (endN) {
      const denied = need("notices.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      const r = await audited<{ ok: boolean }>("endNotice", [endN[1], actor, now], "notice.end", "ok", endN[1]);
      return reply(r.ok ? 200 : 404, r);
    }

    const rep = /^\/api\/admin\/reports\/(rp_[a-z0-9]{16})$/.exec(path);
    if (rep) {
      const denied = need("reports.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      const r = await audited<{ ok: boolean; code?: string; message?: string }>("updateReport", [rep[1], input.status, input.note, now], "report.update", "ok", rep[1], { status: input.status });
      return r.ok ? reply(200, r) : fail(400, r.code ?? "FAILED", r.message ?? "");
    }

    if (path === "/api/admin/sanctions") {
      const denied = need("sanctions.write"); if (denied) return denied;
      const checked = await b.admin.op<{ ok: true; payload: SanctionPayload } | { ok: false; code: string; message: string }>("checkSanction", input);
      if (!checked.ok) return fail(400, checked.code, checked.message);
      const target = await b.user(checked.payload.userId).me().catch(() => null);
      if (!target) return fail(404, "NOT_FOUND", "계정을 찾을 수 없어요.");
      if (checked.payload.kind === "warning") {
        const stale = fresh(); if (stale) return stale; // applied at once, no approval step
        // the mildest sanction: recorded and notified at once (still audited, still needs ADMIN_WRITES)
        const id = "sn_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
        await audit("sanction.warning", "started", checked.payload.userId, { id }); // ADM-2: effect in the account object
        const sent = await b.user(checked.payload.userId).applySanction?.({ id, kind: "warning", reason: checked.payload.reason, until: null });
        if (sent !== "ok") return fail(404, "NOT_FOUND", "계정을 찾을 수 없어요.");
        await audited("recordSanction", [id, checked.payload, actor, null, now], "sanction.warning", "ok", checked.payload.userId, { id, reportId: checked.payload.reportId });
        return reply(200, { ok: true, sanctionId: id });
      }
      return draft("sanction.apply", checked.payload, { ...checked.payload, nickname: target.nickname }, checked.payload.userId);
    }
    const lift = /^\/api\/admin\/sanctions\/(sn_[a-z0-9]{16})\/lift$/.exec(path);
    if (lift) {
      const denied = need("sanctions.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      const r = await liftSanction(b, lift[1], actor, cleanText(input.reason, 500) || "운영자 해제", now, { role, client: b.client, action: "sanction.lift" });
      return r.ok ? reply(200, r) : fail(r.code === "LIFT_PENDING" ? 502 : 400, r.code, r.message);
    }

    const ap = /^\/api\/admin\/appeals\/(ap_[a-z0-9]{16})$/.exec(path);
    if (ap) {
      const denied = need("reports.write"); if (denied) return denied;
      if (input.status === "accepted" && !can(role, "sanctions.write")) return deny("sanctions.write");
      const stale = fresh(); if (stale) return stale; // an accepted appeal lifts the sanction and notifies the member
      const r = await audited<{ ok: true; appeal: { sanction_id: string; user_id: string } } | { ok: false; code: string; message: string }>("answerAppeal", [ap[1], input.status, input.answer, actor, now], "appeal.answer", "ok", ap[1], { status: input.status });
      if (!r.ok) return fail(400, r.code, r.message);
      let lifted = false;
      if (input.status === "accepted") lifted = (await liftSanction(b, r.appeal.sanction_id, actor, "이의제기 인용", now, { role, client: b.client, action: "sanction.lift" })).ok;
      if (input.status !== "reviewing") await b.user(r.appeal.user_id).deliver?.({ id: "ap:" + ap[1], kind: "sanction", title: input.status === "accepted" ? "이의제기가 받아들여졌어요" : "이의제기 처리 결과", body: cleanText(input.answer, 1000), coins: 0, gems: 0, expiresAt: null }).catch(() => undefined);
      return reply(200, { ok: true, lifted });
    }

    const msg = /^\/api\/admin\/suggestions\/(sg_[a-z0-9]{16})$/.exec(path);
    if (msg) {
      const onlyHide = Object.keys(input).every((k) => k === "hidden");
      const denied = need(onlyHide ? "reports.write" : "suggestions.write"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale; // the answer and status are public at once, like a notice
      await audit("suggestion.moderate", "started", msg[1]); // ADM-2: the board is another object — intent first
      const r = await b.board.op<{ ok: true; suggestion: { status: string } } | { ok: false; code: string; message: string }>("moderate", msg[1], actor, input, now);
      if (!r.ok) {
        await audit("suggestion.moderate", "failed", msg[1], { code: r.code });
        return fail(400, r.code, r.message);
      }
      await audit("suggestion.moderate", "ok", msg[1], { status: input.status, hidden: input.hidden, answered: input.answer !== undefined });
      return reply(200, r);
    }
    const sgr = /^\/api\/admin\/suggestions\/(sg_[a-z0-9]{16})\/reward$/.exec(path);
    if (sgr) {
      const denied = need("suggestions.write"); if (denied) return denied;
      const pending = policy(); if (pending) return pending;
      const coins = Number(input.coins ?? 0), gems = Number(input.gems ?? 0);
      // Amounts are not fixed yet (docs §4: set after the economy owner's study); the safety caps still apply.
      if (!Number.isInteger(coins) || !Number.isInteger(gems) || coins < 0 || gems < 0 || coins + gems === 0 || coins > GRANT_CAPS.suggestion.coins || gems > GRANT_CAPS.suggestion.gems) return fail(400, "INVALID", "감사 보상량을 확인해 주세요.");
      const sp = adminRewardPolicy(b.settings.rewardPolicy);
      if (sp && (coins > sp.perGrant.suggestion.coins || gems > sp.perGrant.suggestion.gems))
        return fail(400, "LIMIT", `채택 보상은 정책(${sp.version})상 코인 ${sp.perGrant.suggestion.coins.toLocaleString()}, 보석 ${sp.perGrant.suggestion.gems.toLocaleString()}까지예요.`);
      // SEC-1 2차 ADM-5: reserve on the board first (conditional), then draft, then record the action id
      const token = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      const t = await b.board.op<{ ok: true; userId: string; title: string } | { ok: false; code: string; message: string }>("reserveReward", sgr[1], token, now);
      if (!t.ok) return fail(400, t.code, t.message);
      // ADMIN-3: claim deadline chosen by the operator (default 30 days, explicit "none" = no expiry)
      const exp = input.expiresAt === "none" ? null : input.expiresAt === undefined || input.expiresAt === null || input.expiresAt === "" ? now + 30 * 86_400_000 : Number(input.expiresAt);
      if (exp !== null && (!Number.isFinite(exp) || exp < now + 3600_000 || exp > CODE_NO_END)) return fail(400, "INVALID", "수령 만료는 1시간 뒤 이후로 정하거나 무기한을 선택해 주세요.");
      const payload: SuggestionRewardPayload = { suggestionId: sgr[1], userId: t.userId, coins, gems, reason: cleanText(input.reason, 300) || "제안 채택 감사 보상", policyVersion: b.settings.rewardPolicy!, expiresAt: exp };
      let res: Response;
      try {
        res = await draft("suggestion.reward", payload, { ...payload, title: t.title }, t.userId);
      } catch (error) {
        await b.board.op("releaseReward", sgr[1], token).catch(() => undefined);
        throw error;
      }
      if (res.status === 201) await b.board.op("markReward", sgr[1], ((await res.clone().json()) as { actionId: string }).actionId, token);
      else await b.board.op("releaseReward", sgr[1], token).catch(() => undefined);
      return res;
    }

    /* ------------------------------------------------------------- approvals ------------------------------------------------------------- */
    const act = /^\/api\/admin\/actions\/(act_[a-z0-9]{20})\/(approve|reject|cancel)$/.exec(path);
    if (act) {
      const [, id, verb] = act;
      if (verb !== "cancel") { const denied = need("approve"); if (denied) return denied; }
      if (verb === "approve") {
        const stale = fresh(); if (stale) return stale;
        if (input.confirm !== id) return fail(400, "CONFIRM", "확인을 위해 작업 ID를 정확히 입력해 주세요.");
      }
      // Single-operator policy (D-112): one's own draft only after the cooling-off delay, with a Google
      // re-authentication made AFTER the draft, inside the blast-radius limits and the daily budget.
      let self = false;
      if (verb === "approve") {
        const a = await b.admin.op<{ kind: ActionKind; created_by: string; created_at: number; payload: unknown; preview: unknown; status: string } | null>("action", id);
        // ADMIN-3: a bulk grant or a code with a large / unlimited total needs the total issuance typed back
        // a bulk campaign drafted before ADMIN-3 has no confirmed recipient count or total check: draft it again (PR #239 L-1)
        if (a && a.status === "pending" && a.kind === "reward.campaign" && (a.payload as RewardPayload).target.type !== "users" && (a.payload as RewardPayload).recipientCap === undefined) {
          await audit("action.approve", "refused", id, { code: "REDRAFT" });
          return fail(409, "REDRAFT", "이전 규칙으로 만든 대량 지급 초안이에요. 취소하고 다시 작성해 주세요(총 발행량 확인 필요).");
        }
        // ADMIN-3 (OWNER 00:21Z): a permanent sanction needs its kind typed back, in both approval modes
        const typed = a && a.status === "pending" ? sanctionConfirmation(a) : null;
        if (typed && String(input.confirmSanction ?? "").trim() !== typed) {
          await audit("action.approve", "refused", id, { code: "CONFIRM_SANCTION" });
          return fail(400, "CONFIRM_SANCTION", `무기한 정지예요. 확인을 위해 "${typed}"을 입력해 주세요(해제는 제재 목록에서 언제든 가능).`, { confirmSanction: typed });
        }
        const issuance = a && a.status === "pending" ? issuanceConfirmation(a) : null;
        if (issuance && !issuanceMatches(issuance, input.confirmIssuance)) {
          await audit("action.approve", "refused", id, { code: "CONFIRM_ISSUANCE" });
          return fail(400, "CONFIRM_ISSUANCE", issuance.unlimited
            ? `전체 사용 횟수가 무제한인 코드예요. 확인을 위해 "무제한"을 입력해 주세요(계정당 코인 ${issuance.coinsEach}, 보석 ${issuance.gemsEach} × ${issuance.perAccount}회).`
            : `총 발행량을 확인해 주세요: 코인 ${issuance.coins.toLocaleString()}, 보석 ${issuance.gems.toLocaleString()}. 같은 숫자를 입력해야 승인돼요.`, { issuance });
        }
        if (a && a.status === "pending" && a.created_by === actor) {
          if (b.settings.approval !== "single-operator") {
            await audit("action.approve", "refused", id, { code: "SECOND_APPROVER" });
            return fail(409, "SECOND_APPROVER", "작성자가 아닌 다른 관리자가 승인해야 해요.");
          }
          const why = singleOperatorRefusal(a, reauthAt, now);
          if (why) {
            await audit("action.approve", "refused", id, { code: why.code });
            return fail(409, why.code, why.message);
          }
          self = true;
        }
      }
      // ADM-6: a self-approval checks and spends the daily budget inside the same transaction as the decision
      // ADM-2: the decision and its audit row in one transaction of the admin index (a refusal is logged as failed)
      type Decided = { ok: true } | { ok: false; code: string; message: string };
      const decided = self
        ? await audited<Decided>("decideSelf", [id, actor, now, Number.POSITIVE_INFINITY], "action.approve", "ok", id, { approval: "self-approved" })
        : await audited<Decided>("decide", [id, actor, verb === "approve" ? "approved" : verb === "reject" ? "rejected" : "cancelled", now, false], "action." + verb, "ok", id);
      if (!decided.ok && decided.code === "SELF_BUDGET") return fail(429, "SELF_BUDGET", decided.message);
      if (!decided.ok) return fail(409, decided.code, decided.message);
      if (verb !== "approve") return reply(200, { ok: true, status: verb === "reject" ? "rejected" : "cancelled" });
      const result = await execute(b, id, actor, now, { role, client: b.client, detail: { approval: self ? "self-approved" : "second-admin" } });
      return reply(result.ok ? 200 : 500, result);
    }
    // SEC-1 2차 ADM-2: re-run an interrupted (`executing`) or failed approved action — same idempotent effect
    const resume = /^\/api\/admin\/actions\/(act_[a-z0-9]{20})\/resume$/.exec(path);
    if (resume) {
      const denied = need("approve"); if (denied) return denied;
      const stale = fresh(); if (stale) return stale;
      if (input.confirm !== resume[1]) return fail(400, "CONFIRM", "확인을 위해 작업 ID를 정확히 입력해 주세요.");
      const result = await execute(b, resume[1], actor, now, { role, client: b.client, resume: true });
      if (result.error === "RUNNING") return fail(409, "RUNNING", "아직 실행 중이에요. 2분 뒤에도 끝나지 않으면 다시 실행할 수 있어요.");
      if (result.error === "EXPIRED") return fail(409, "EXPIRED", "승인 뒤 다시 실행할 수 있는 기한(24시간)이 지났어요. 새로 작성해 승인받아 주세요.");
      if (result.error === "STATE" || result.error === "NOT_FOUND") return fail(409, String(result.error), "다시 실행할 수 있는 작업이 아니에요.");
      return reply(result.ok ? 200 : 500, result);
    }
    return notFound();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg === "too large" || error instanceof SyntaxError) return fail(400, "INVALID", "요청 형식이 올바르지 않아요.");
    throw error;
  }
}

/** Single-operator self-approval rules; null = allowed. */
export function singleOperatorRefusal(a: { kind: ActionKind; created_at: number; payload: unknown; preview?: unknown }, reauthAt: number | null, now: number): { code: string; message: string } | null {
  // ADMIN-3: no waiting time; one's own draft needs a passkey re-check made after it (a session alone cannot draft and approve)
  void now;
  if (reauthAt === null || reauthAt <= a.created_at) return { code: "REAUTH_AFTER_DRAFT", message: "초안을 만든 뒤 패스키로 다시 확인해야 본인 승인할 수 있어요(\"패스키 재인증\")." };
  // ADMIN-3: any grant, code or sanction (also over 30 days or permanent, OWNER 00:21Z) may be self-approved;
  // large issuance and permanent sanctions need their typed confirmation
  return null;
}

/** ADMIN-3: the text a permanent sanction's approval must type back, or null. */
export const PERMANENT_SANCTION_TEXT = "무기한 정지";
export function sanctionConfirmation(a: { kind: ActionKind; payload: unknown }): string | null {
  const p = (a.payload ?? {}) as Record<string, any>;
  return a.kind === "sanction.apply" && p.kind === "suspend" && (p.days === null || p.days === undefined) ? PERMANENT_SANCTION_TEXT : null;
}

/** ADMIN-3: a bulk reward = a segment / everyone, or more than CONFIRM_ISSUANCE_AT.recipients named accounts. */
export function isBulkReward(p: { target: { type: string; userIds?: string[] } }) {
  return p.target.type !== "users" || (p.target.userIds?.length ?? 0) > CONFIRM_ISSUANCE_AT.recipients;
}
const large = (coins: number, gems: number) => coins > CONFIRM_ISSUANCE_AT.coins || gems > CONFIRM_ISSUANCE_AT.gems;
export type Issuance = { coins: number; gems: number; unlimited: boolean; coinsEach: number; gemsEach: number; perAccount: number | null; maxTotal: number | null; memberBound: { coins: number; gems: number } | null };
/**
 * What one code can issue at most: total uses × amount, or unlimited (max_total 0; then the bound from today's
 * member count is shown). per_account 0 = unlimited per account (only allowed with a finite total).
 */
export function codeIssuance(c: { coins: number; gems: number; max_total: number; per_account: number }, members: number | null): Issuance {
  const unlimited = c.max_total === 0;
  const memberBound = members === null || !unlimited ? null : { coins: members * c.per_account * c.coins, gems: members * c.per_account * c.gems };
  return { unlimited, coins: unlimited ? 0 : c.max_total * c.coins, gems: unlimited ? 0 : c.max_total * c.gems, coinsEach: c.coins, gemsEach: c.gems, perAccount: c.per_account === 0 ? null : c.per_account, maxTotal: unlimited ? null : c.max_total, memberBound };
}
/**
 * ADMIN-3: the total-issuance confirmation an approval needs (coins and gems typed back, or "무제한" for an
 * unlimited code), or null when the action id is enough. It replaces the removed uniform amount limits as the
 * typo guard for anything bulk, unlimited or larger than usual (CONFIRM_ISSUANCE_AT).
 */
export function issuanceConfirmation(a: { kind: ActionKind; payload: unknown; preview?: unknown }): Issuance | null {
  const pv = (a.preview ?? {}) as Record<string, any>;
  if (a.kind === "reward.campaign") {
    const p = a.payload as RewardPayload;
    if (!isBulkReward(p) && !large(p.coins, p.gems)) return null;
    return { coins: Number(pv.totalCoins ?? 0), gems: Number(pv.totalGems ?? 0), unlimited: false, coinsEach: p.coins, gemsEach: p.gems, perAccount: 1, maxTotal: Number(pv.recipients ?? 0), memberBound: null };
  }
  if (a.kind === "suggestion.reward") {
    const p = a.payload as SuggestionRewardPayload;
    return large(p.coins, p.gems) ? { coins: p.coins, gems: p.gems, unlimited: false, coinsEach: p.coins, gemsEach: p.gems, perAccount: 1, maxTotal: 1, memberBound: null } : null;
  }
  if (a.kind === "code.activate") {
    const max = Number(pv.max_total ?? 0), per = Number(pv.per_account ?? 1);
    // drafts from before ADMIN-3 have no issuance in the preview: derive it from the stored row
    const iss: Issuance = pv.issuance ?? codeIssuance({ coins: Number(pv.coins ?? 0), gems: Number(pv.gems ?? 0), max_total: max, per_account: per }, null);
    return iss.unlimited || max > CONFIRM_ISSUANCE_AT.codeUses || per === 0 || large(iss.coinsEach, iss.gemsEach) ? iss : null;
  }
  return null;
}
export function issuanceMatches(need: Issuance, given: unknown): boolean {
  if (need.unlimited) return typeof given === "string" && given.trim() === "무제한";
  const g = (given ?? {}) as Record<string, unknown>;
  return Number(g.coins) === need.coins && Number(g.gems) === need.gems;
}

async function liftSanction(b: AdminBackends, id: string, by: string, reason: string, now: number, a: { role: string; client?: string; action: string }): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  // ADM-2: the admin index change and its audit row together; the account object follows (idempotent)
  const r = await b.admin.op<{ ok: true; userId: string } | { ok: false; code: string; message: string }>("audited", "liftSanction", [id, by, reason, now], { at: now, actor: by, role: a.role, action: a.action, target: id, result: "ok", detail: {}, client: a.client });
  if (!r.ok) return r;
  // ADM-2 (residual): a failed account step is not reported as success; it stays pending in the index, the
  // same request retries it, and the hub alarm retries it on its own (the account side is idempotent)
  try {
    await b.user(r.userId).liftSanction?.(id);
  } catch {
    await b.admin.op("liftSynced", id, false, now).catch(() => undefined);
    await b.admin.schedule().catch(() => undefined);
    return { ok: false, code: "LIFT_PENDING", message: "해제는 기록됐지만 계정에 아직 반영되지 않았어요. 자동으로 다시 시도하며, 같은 해제를 다시 요청해도 돼요." };
  }
  await b.admin.op("liftSynced", id, true, now).catch(() => undefined);
  return { ok: true };
}

/**
 * Run an approved action. Every branch is idempotent by an id derived from the action.
 * SEC-1 2차 ADM-2: the effects live in other objects (accounts, campaign queue), so no single SQL transaction
 * can cover them. Instead: (1) `beginExecution` marks the action `executing` and writes a "started" audit row
 * atomically BEFORE any effect; (2) the effect runs (idempotent ids); (3) `finishExecution` writes the status
 * and the outcome audit row atomically. A crash between (1) and (3) leaves `executing` + "started" in the log
 * — visible, and resumable with POST /api/admin/actions/:id/resume, which re-runs the same idempotent effect.
 */
async function execute(b: AdminBackends, actionId: string, by: string, now: number, ctx: { role: string; client?: string; resume?: boolean; detail?: Record<string, unknown> }): Promise<{ ok: boolean; [k: string]: unknown }> {
  const started = await b.admin.op<{ ok: true; kind: ActionKind; payload: unknown; attempt: number; approver?: string; approvedAt?: number } | { ok: false; code: string; message: string }>("beginExecution", actionId, { at: now, actor: by, role: ctx.role, client: ctx.client, resume: !!ctx.resume });
  if (!started.ok) return { ok: false, error: started.code };
  const a = { kind: started.kind, payload: started.payload };
  // RA-ADM-1: effects carry the APPROVER of record (decided_by), never whoever runs or resumes the execution
  const approver = started.approver ?? by;
  // RA-ADM-2·3: times derived from the approval, so a resumed attempt computes what the first one did
  const base = started.approvedAt ?? now;
  let status: "executed" | "failed";
  let result: Record<string, unknown>;
  try {
    if (a.kind === "reward.campaign") {
      const campaignId = await b.admin.op<string>("scheduleCampaign", actionId, { ...(a.payload as RewardPayload), approvedBy: approver }, now);
      await b.admin.schedule();
      result = { campaignId, scheduledAt: (a.payload as RewardPayload).scheduledAt };
    } else if (a.kind === "code.activate") {
      const cp = a.payload as { codeId: string; policyVersion?: string };
      const r = await b.admin.op<{ ok: boolean; message?: string }>("setCodeStatus", cp.codeId, "active", cp.policyVersion ? { approver, policyVersion: cp.policyVersion } : undefined);
      if (!r.ok) throw Error(r.message ?? "code");
      result = { codeId: (a.payload as { codeId: string }).codeId, status: "active" };
    } else if (a.kind === "sanction.apply") {
      const p = a.payload as SanctionPayload;
      const id = "sn_" + actionId.slice(4, 20);
      // INT-6 / RA-ADM-2·3 (residual): the registry first, then the account. An account is never sanctioned
      // without a registry row (which re-joins inherit and the console can lift), and the stored row decides a
      // resume: a sanction lifted in the registry since the failed attempt is not applied again.
      const rec = await b.admin.op<{ until: number | null; status?: string }>("recordSanction", id, p, approver, actionId, base);
      if (rec.status === "lifted" || rec.status === "expired") throw Error("sanction no longer active");
      const until = rec.until;
      const sent = await b.user(p.userId).applySanction?.({ id, kind: p.kind, reason: p.reason, until });
      if (sent !== "ok") {
        await b.admin.op("voidSanction", id, now);
        throw Error("account not found");
      }
      result = { sanctionId: id, until };
    } else if (a.kind === "suggestion.reward") {
      const p = a.payload as SuggestionRewardPayload;
      const sent = await b.user(p.userId).deliver?.({ id: "sug:" + p.suggestionId, kind: "suggestion", title: "제안 채택 감사 보상", body: p.reason, coins: p.coins, gems: p.gems, expiresAt: p.expiresAt === undefined ? now + 30 * 86_400_000 : p.expiresAt, ...(p.policyVersion ? { grant: { approver, policyVersion: p.policyVersion } } : {}) });
      if (sent !== "ok") throw Error("account not found");
      result = { delivered: p.userId };
    } else throw Error("unknown action");
    status = "executed";
  } catch (error) {
    status = "failed";
    result = { error: error instanceof Error ? (error as { code?: string }).code ?? error.message : "failed" };
  }
  const out = { ...result, attempt: started.attempt };
  // if this write fails the action stays `executing` with its "started" row: the console shows it as interrupted
  await b.admin.op("finishExecution", actionId, status, out, { at: now, actor: by, role: ctx.role, client: ctx.client, detail: { ...ctx.detail, approver, ...(ctx.resume ? { resumedBy: by } : {}) } });
  return { ok: status === "executed", ...out };
}

/* ========================================================= member-facing routes ========================================================= */

/** UI-3: FEEDBACK `authorUpdates` row (worker/src/feedback/board.ts). */
type SuggestionUpdate = { id: string; title: string; status: string; answeredAt: number | null; updatedAt: number; adopted?: boolean };
const SUGGESTION_UPDATE_WINDOW = 30 * 86_400_000;
const SUGGESTION_STATUS: Record<string, string> = { reviewing: "검토 중", adopted: "채택", in_progress: "개발 중", done: "반영 완료", on_hold: "보류", declined: "미채택", received: "접수" };
/**
 * One mailbox notice per (suggestion, status, answer time): a new status or a new answer is a new unread entry;
 * the id never starts with "sug:" (that prefix is the adoption-reward grant) and the kind is "suggestion-update",
 * never "suggestion" (the adoption-reward item's kind), so the two never collide in a listing or a claim. Plain text only.
 */
type SuggestionNoticeView = Omit<InboxView, "kind"> & { kind: "suggestion-update" };
export function suggestionNotice(u: SuggestionUpdate): SuggestionNoticeView | null {
  if (!u || typeof u.id !== "string" || !/^sg_[a-z0-9]{16}$/.test(u.id) || !Number.isFinite(u.updatedAt)) return null;
  const status = SUGGESTION_STATUS[u.status] ?? "변경";
  const title = String(u.title ?? "").slice(0, 60);
  return {
    id: `sgu:${u.id}:${String(u.status).replace(/[^a-z_]/g, "").slice(0, 12)}:${u.answeredAt ?? 0}`,
    kind: "suggestion-update",
    title: u.answeredAt && (u.status === "received" || u.status === "reviewing") ? "제안에 운영진 답변이 달렸어요" : `제안이 '${status}' 상태가 됐어요`,
    body: `「${title}」 · 현재 상태: ${status}${u.answeredAt ? " · 운영진 답변이 있어요" : ""}`,
    coins: 0, gems: 0, expiresAt: null, at: u.updatedAt, claimedAt: null, revoked: false, expired: false,
  };
}

/**
 * Notices (public), suggestions board, reports, appeals, mailbox, redeem codes. Returns null when the
 * path is not one of these (the account routes handle the rest of /api/me).
 */
export async function handleEngagementRoute(request: Request, url: URL, b: AdminBackends, reply: Reply): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  const fail = (status: number, code: string, message: string) => reply(status, { error: { code, message } });
  const now = b.now();
  const ours = path === "/api/notices" || path.startsWith("/api/suggestions") || path === "/api/reports" || path === "/api/me/mailbox" || path.startsWith("/api/me/mailbox/") || path === "/api/me/redeem" || path === "/api/me/rewards/redeem" || path === "/api/me/sanctions" || path === "/api/me/appeals";
  if (!ours) return null;
  try {
    if (path === "/api/notices" && method === "GET") return reply(200, { notices: await b.admin.op("notices", false, now) });

    const suggestions = path.startsWith("/api/suggestions") || path === "/api/reports" || path === "/api/me/appeals";
    if (suggestions && !b.feedback) return fail(404, "FEEDBACK_OFF", "서비스 제안 기능은 아직 준비 중이에요.");
    if (path === "/api/suggestions/contributors" && method === "GET") return reply(200, { contributors: await b.board.op("contributors") });
    const me = await b.sessionUser(request);
    if (method === "GET" && path === "/api/suggestions") {
      if (await b.limited("sg-list:" + b.client, 60)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
      const q = url.searchParams;
      return reply(200, await b.board.op("list", { viewer: me?.userId ?? null, q: q.get("q") ?? "", category: q.get("category") ?? "", status: q.get("status") ?? "", sort: q.get("sort") ?? "latest", mine: q.get("mine") === "1", page: Number(q.get("page") ?? 0) }));
    }
    const one = /^\/api\/suggestions\/(sg_[a-z0-9]{16})$/.exec(path);
    if (one && method === "GET") {
      const s = await b.board.op("get", one[1], me?.userId ?? null, false);
      return s ? reply(200, { suggestion: s }) : fail(404, "NOT_FOUND", "제안을 찾을 수 없어요.");
    }

    if (!me) return fail(401, "UNAUTHENTICATED", "로그인이 필요해요.");
    if (await b.limited("me:" + me.userId, 120)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const user = b.user(me.userId);

    if (path === "/api/me/sanctions" && method === "GET") return reply(200, { sanctions: (await user.mySanctions?.()) ?? [], standing: { suspended: me.suspended, restricted: me.restricted, until: me.until } });
    if (path === "/api/me/appeals" && method === "GET") return reply(200, { appeals: await b.admin.op("appeals", { userId: me.userId }) });
    if (path === "/api/me/mailbox" && method === "GET") {
      const box = (await user.inbox?.()) ?? { items: [], unclaimed: 0 };
      // UI-3 (D-384): answers / status changes of this member's own suggestions, pulled from the board (one call,
      // board on only). Not delivered into the account inbox: nothing new to store, no new delivery path.
      // A board without the op (before FEEDBACK NEXT-2) or any error = no extra items.
      const updates = b.feedback ? await Promise.resolve().then(() => b.board.op<SuggestionUpdate[]>("authorUpdates", me.userId, now - SUGGESTION_UPDATE_WINDOW)).catch(() => []) : [];
      const extra = (Array.isArray(updates) ? updates : []).slice(0, 20).map((u) => suggestionNotice(u)).filter((x): x is SuggestionNoticeView => !!x);
      return reply(200, extra.length ? { ...box, items: [...extra, ...box.items].sort((x, y) => y.at - x.at) } : box);
    }
    if (method !== "POST") return fail(404, "NOT_FOUND", "없는 주소입니다.");
    const input = await readJson(request, BODY_LIMITS.engagement);
    // UI-3 (D-382): read state of notices / messages — member state only (no audit, no economy), allowed while suspended.
    if (path === "/api/me/mailbox/read") return reply(200, { ok: true, marked: (await user.markRead?.(input.ids)) ?? 0 });

    // A suspended account may still appeal; nothing else here.
    if (path === "/api/me/appeals") {
      if (await b.limited("appeal:" + me.userId, 3)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
      const r = await b.admin.op<{ ok: true; id: string } | { ok: false; code: string; message: string }>("createAppeal", me.userId, input.sanctionId, input.text, now);
      return r.ok ? reply(201, r) : fail(400, r.code, r.message);
    }
    if (me.suspended) return fail(403, "SUSPENDED", "이용이 정지된 계정이에요.");

    const claim = /^\/api\/me\/mailbox\/([A-Za-z0-9_:-]{4,80})\/claim$/.exec(path);
    if (claim) {
      if (!b.economy) return fail(404, "ECONOMY_OFF", "재화 기능은 아직 준비 중이에요.");
      if (b.rewards === false) return fail(404, "RETENTION_OFF", "보상 기능은 아직 준비 중이에요.");
      const r = await user.claim?.(claim[1]);
      if (!r) return fail(404, "NOT_FOUND", "없는 주소입니다.");
      if (r.ok) await Promise.all([b.count?.("grant.admin.coins", r.coins), b.count?.("grant.admin.gems", r.gems)]).catch(() => undefined);
      return r.ok ? reply(200, r) : fail(r.code === "NOT_FOUND" ? 404 : 409, r.code, r.message);
    }
    // INT-1: one redeem flow for the C5 reward page (/api/me/rewards/redeem) and the ADMIN-1 route (/api/me/redeem).
    if (path === "/api/me/redeem" || path === "/api/me/rewards/redeem") {
      if (!b.economy) return fail(404, "ECONOMY_OFF", "재화 기능은 아직 준비 중이에요.");
      // switch off: no code lookup, no reservation, no AdminHub request
      if (b.rewards === false) return fail(404, "RETENTION_OFF", "보상 기능은 아직 준비 중이에요.");
      if ((await b.limited("redeem:" + me.userId, 5)) || (await b.limited("redeem-ip:" + b.client, 20))) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
      const profile = await user.me();
      if (!profile) return fail(401, "UNAUTHENTICATED", "로그인이 필요해요.");
      const r = await b.admin.op<{ ok: true; redemptionId: string; item: InboxItem } | { ok: false; code: string; message: string }>("redeem", me.userId, profile.createdAt, input.code, now);
      // SEC-1 2차 ECO-3 + RA-DE-1: one answer for every code that does not pay — "no such code", "not started /
      // ended", "not for this account", "used up" AND a live code C5 refuses to pay (source not approved, no
      // approval record, switch off). Only the input format and this account's own earlier use are told apart;
      // the real reason goes to a counter only.
      const refused = async (reason: string) => {
        await b.count?.("code.refused." + reason).catch(() => undefined);
        return fail(400, "INVALID_CODE", "사용할 수 없는 코드예요.");
      };
      if (!r.ok) {
        if (r.code === "CODE_USED" || r.code === "INVALID_CODE" && /확인해/.test(r.message)) {
          await b.count?.("code.refused." + r.code).catch(() => undefined);
          return fail(400, r.code, r.message);
        }
        return refused(r.code);
      }
      const granted = await user.redeemGrant?.(r.item).catch(() => null);
      if (!granted) return fail(503, "RETRY", "보상을 지급하지 못했어요. 같은 코드로 다시 시도해 주세요(중복 지급되지 않아요).");
      if (!granted.ok) {
        // a definite refusal: release the reservation (the code is not used up), nothing was credited
        await b.admin.op("confirmRedeem", me.userId, r.redemptionId, false);
        return refused(granted.code);
      }
      await b.admin.op("confirmRedeem", me.userId, r.redemptionId, true);
      await Promise.all([b.count?.("grant.admin.coins", granted.coins), b.count?.("grant.admin.gems", granted.gems), b.count?.("code.redeem")]).catch(() => undefined);
      if (path === "/api/me/rewards/redeem") {
        // C5 reward page contract: the refreshed RewardsView plus what this code just paid (`granted`).
        const view = await user.rewards?.().catch(() => null);
        const paid = { txId: r.redemptionId, source: "redeem", coins: granted.coins, gems: granted.gems, items: [], label: r.item.title, status: "claimed", createdAt: now, expiresAt: null };
        if (view?.ok) {
          const { ok: _ok, ...rest } = view;
          return reply(200, { ...rest, granted: [paid] });
        }
      }
      return reply(200, { ok: true, title: r.item.title, coins: granted.coins, gems: granted.gems });
    }

    if (me.restricted && (path === "/api/suggestions" || path === "/api/reports")) return fail(403, "RESTRICTED", "이용 제한 중에는 글을 쓰거나 신고할 수 없어요.");
    if (path === "/api/reports") {
      const r = await b.admin.op<{ ok: true; id: string } | { ok: false; code: string; message: string }>("createReport", me.userId, input, now);
      return r.ok ? reply(201, r) : fail(r.code === "RATE_LIMITED" ? 429 : 400, r.code, r.message);
    }
    if (path === "/api/suggestions") {
      if (await b.limited("sg-post:" + b.client, 10)) return fail(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
      const profile = await user.me();
      const r = await b.board.op<{ ok: true; id: string } | { ok: false; code: string; message: string }>("create", { userId: me.userId, nickname: profile?.nickname ?? null }, input, now);
      return r.ok ? reply(201, r) : fail(r.code === "RATE_LIMITED" ? 429 : 400, r.code, r.message);
    }
    const act = /^\/api\/suggestions\/(sg_[a-z0-9]{16})\/(vote|report|credit)$/.exec(path);
    if (act) {
      const r = act[2] === "vote" ? await b.board.op<{ ok: boolean; code?: string; message?: string }>("vote", act[1], me.userId, input.on !== false, now)
        : act[2] === "report" ? await b.board.op<{ ok: boolean; code?: string; message?: string }>("report", act[1], me.userId, input.reason, now)
        : await b.board.op<{ ok: boolean; code?: string; message?: string }>("setCredit", act[1], me.userId, input.credit === true, now);
      return r.ok ? reply(200, r) : fail(r.code === "NOT_FOUND" ? 404 : r.code === "RATE_LIMITED" ? 429 : 400, r.code ?? "FAILED", r.message ?? "");
    }
    return fail(404, "NOT_FOUND", "없는 주소입니다.");
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg === "too large" || error instanceof SyntaxError) return fail(400, "INVALID", "요청 형식이 올바르지 않아요.");
    throw error;
  }
}

export type { Role };
