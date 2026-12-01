import type { ReviewMatch } from "../review/model";
import type { MatchReceipt } from "../economy/live/receipt";
import type { MatchRecord } from "./records";

/**
 * Browser side of accounts (Phase 4). Sign-in is optional and off until the server says it is
 * configured (`/api/auth/config`). Nothing here pretends a sign-in happened.
 *
 * Session: a bearer token kept in localStorage (the API is another site, so third-party cookies would
 * not work on phones). Login flow: this page → Worker /auth/google/start (sealed state cookie there)
 * → Google → Worker callback → back here with a one-time code in the URL fragment (never sent to a
 * server by the browser), which is exchanged together with a random value only this tab knows.
 */
const SESSION_KEY = "yachtlab.session.v1";
const LOGIN_STATE_KEY = "yachtlab.login.state";
/** AGE-GATE-1 (LEGAL-1 §8-2, OWNER A안): this browser confirmed "만 14세 이상" once. A flag only — no birth date or age is stored or sent. */
const AGE14_KEY = "yachtlab.age14.v1";
export const AGE14_PROMPT = "회원 가입·로그인은 만 14세 이상만 할 수 있어요.\n만 14세 이상이면 [확인]을 눌러 주세요. 만 14세 미만이면 로그인 없이 게임을 즐길 수 있어요.\n(확인 여부만 이 브라우저에 저장하고 나이나 생년월일은 받지 않아요)";

export const AGE14_DECLINED = "만 14세 미만은 로그인할 수 없어요. 로그인하지 않아도 모든 게임을 할 수 있어요.";

/** AGE-GATE-1: true when the player confirmed (now or earlier) being 14 or older. Declining stores nothing. */
export function confirmAge14(ask: (message: string) => boolean = (m) => globalThis.confirm?.(m) ?? false, storage: Pick<Storage, "getItem" | "setItem"> | null = (() => { try { return localStorage; } catch { return null; } })()): boolean {
  try {
    if (storage?.getItem(AGE14_KEY) === "1") return true;
  } catch {
    /* storage blocked: ask every time */
  }
  if (!ask(AGE14_PROMPT)) return false;
  try {
    storage?.setItem(AGE14_KEY, "1");
  } catch {
    /* ignore */
  }
  return true;
}

export type Profile = { userId: string; provider: string; nickname: string | null; createdAt: number; /** ADMIN-3: the server lists this account as an administrator (only shows the admin-origin link). */ admin?: boolean };
export type PublicProfile = { userId: string; nickname: string; joinedAt: number; online: { games: number; wins: number; losses: number; draws: number; best: number | null; average: number | null }; /** SOC-1: showcase achievement ids the viewer may see (newer Worker only). */ pins?: string[] };

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sha256(text: string) {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

export function session(): string | null {
  try {
    const s = localStorage.getItem(SESSION_KEY);
    return s && /^s1\.u_[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/.test(s) ? s : null;
  } catch {
    return null;
  }
}
function setSession(value: string | null) {
  try {
    if (value) localStorage.setItem(SESSION_KEY, value);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("yachtlab-session"));
}
/** Header for API calls (online room join/create also send it, so a signed-in seat is recorded). */
export const authHeader = (): Record<string, string> => {
  const s = session();
  return s ? { authorization: "Bearer " + s } : {};
};

export class AccountError extends Error {
  constructor(readonly code: string, message: string, readonly status = 0) {
    super(message);
  }
}
export async function api<T>(server: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(server + path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...authHeader() },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new AccountError("NETWORK", "서버에 연결할 수 없어요.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok || !data) {
    if (res.status === 401 && session()) setSession(null); // expired / revoked session
    throw new AccountError(data?.error?.code ?? "SERVER", data?.error?.message ?? "요청을 처리하지 못했어요.", res.status);
  }
  return data;
}

export type SignInStatus = "ready" | "off" | "unreachable";
let configCache: Promise<SignInStatus> | null = null;
/**
 * Is Google sign-in configured on the server? "ready" / "off" are the server's own answers and are cached. A failed
 * lookup (network error, a certificate or DNS hiccup right after a domain change, a blocker in the browser) is retried
 * a few times and then reported as "unreachable" but NOT cached, so the next ask tries again instead of showing
 * "준비 중" until the page is reloaded.
 */
export function signInStatus(server: string | null, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<SignInStatus> {
  if (!server) return Promise.resolve("off");
  if (configCache) return configCache;
  const ask = async (): Promise<SignInStatus> => {
    for (let i = 0; i < 3; i++) {
      try {
        return (await api<{ google: boolean }>(server, "/api/auth/config")).google === true ? "ready" : "off";
      } catch {
        if (i < 2) await wait(800 * (i + 1));
      }
    }
    return "unreachable";
  };
  const pending: Promise<SignInStatus> = ask().then((answer) => {
    if (answer === "unreachable" && configCache === pending) configCache = null;
    return answer;
  });
  configCache = pending;
  return pending;
}

/** Is Google sign-in usable? (false when the server says it is off or could not be asked). */
export function signInAvailable(server: string | null, wait?: (ms: number) => Promise<void>): Promise<boolean> {
  return signInStatus(server, wait).then((s) => s === "ready");
}

export async function startSignIn(server: string) {
  if (!confirmAge14()) {
    // under-14 (or declined): stay a guest, nothing is sent. Say so instead of doing nothing.
    globalThis.alert?.(AGE14_DECLINED);
    return;
  }
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  try {
    sessionStorage.setItem(LOGIN_STATE_KEY, state);
  } catch {
    throw new AccountError("STORAGE", "이 브라우저에서는 로그인을 시작할 수 없어요(저장소 차단).");
  }
  // DOMAIN-2 (D-692): ask to come back to THIS site address (the server only honours origins it allows).
  const base = (import.meta as { env?: Record<string, string | undefined> }).env?.BASE_URL ?? "/";
  const ret = encodeURIComponent(location.origin + base);
  location.assign(`${server}/auth/google/start?cs=${await sha256(state)}&ret=${ret}`);
}

/**
 * Finish a sign-in when the page was opened by the Worker's redirect (`#login=` / `#login-error=`).
 * Returns a message to show, or null when the URL had nothing to do with sign-in.
 */
export async function completeSignIn(server: string | null): Promise<{ ok: boolean; message: string } | null> {
  const hash = location.hash;
  if (!hash.startsWith("#login=") && !hash.startsWith("#login-error=")) return null;
  const clean = () => history.replaceState(history.state, "", location.pathname + location.search + "#profile");
  if (hash.startsWith("#login-error=")) {
    clean();
    const reason = hash.slice("#login-error=".length);
    return { ok: false, message: reason === "cancelled" ? "로그인을 취소했어요." : "로그인을 완료하지 못했어요. 다시 시도해 주세요." };
  }
  clean(); // the one-time code leaves the address bar immediately, even when it is malformed (SEC-1-12)
  let code: string;
  try {
    code = decodeURIComponent(hash.slice("#login=".length));
  } catch {
    return { ok: false, message: "로그인을 완료하지 못했어요. 다시 시도해 주세요." };
  }
  let state: string | null = null;
  try {
    state = sessionStorage.getItem(LOGIN_STATE_KEY);
    sessionStorage.removeItem(LOGIN_STATE_KEY);
  } catch {
    /* ignore */
  }
  if (!server || !state) return { ok: false, message: "이 브라우저에서 시작한 로그인이 아니에요. 다시 로그인해 주세요." };
  try {
    const r = await api<{ session: string }>(server, "/api/auth/exchange", { body: { code, clientState: state } });
    setSession(r.session);
    return { ok: true, message: "로그인했어요." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "로그인을 완료하지 못했어요." };
  }
}

export const me = (server: string) => api<{ profile: Profile }>(server, "/api/me").then((r) => r.profile);
export const serverRecords = (server: string) => api<{ records: MatchRecord[] }>(server, "/api/me/records?limit=500").then((r) => r.records);
export const setNickname = (server: string, nickname: string) => api<{ nickname: string }>(server, "/api/me/nickname", { body: { nickname } });
export const publicProfile = (server: string, userId: string) => api<PublicProfile>(server, "/api/profiles/" + encodeURIComponent(userId));
export async function importRecords(server: string, records: MatchRecord[], guestKey?: string) {
  let added = 0,
    skipped = 0;
  for (let i = 0; i < records.length; i += 150) {
    const r = await api<{ added: number; skipped: number }>(server, "/api/me/import", { body: { records: records.slice(i, i + 150), ...(guestKey ? { guestKey } : {}) } });
    added += r.added;
    skipped += r.skipped;
  }
  return { added, skipped };
}
export async function signOut(server: string, everywhere = false) {
  try {
    await api(server, everywhere ? "/api/me/logout-all" : "/api/me/logout", { body: {} });
  } finally {
    setSession(null);
  }
}
export async function deleteAccount(server: string) {
  await api(server, "/api/me/delete", { body: { confirm: "DELETE" } });
  setSession(null);
}

export const matchReview = (server: string, matchId: string) => api<{ review: ReviewMatch | null }>(server, `/api/me/records/${encodeURIComponent(matchId)}/review`).then((r) => r.review);
export const matchReward = (server: string, matchId: string) => api<{ receipt: MatchReceipt | null }>(server, `/api/me/records/${encodeURIComponent(matchId)}/reward`).then((r) => r.receipt);
