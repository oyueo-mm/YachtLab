/**
 * D-451: member sign-in for the admin-only origin (this Worker's /admin/). Same Google flow as the game, but
 * it starts with `dest=admin`, returns here, and keeps the member session in THIS origin's sessionStorage
 * (gone with the tab) — never in the shared github.io storage, and never readable by the game site.
 */
const SESSION_KEY = "yachtlab.admin.member.v1";
const LOGIN_STATE_KEY = "yachtlab.admin.login.state";
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha256 = async (t: string) => b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))));

export function session(): string | null {
  try {
    const s = sessionStorage.getItem(SESSION_KEY);
    return s && /^s1\.u_[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/.test(s) ? s : null;
  } catch {
    return null;
  }
}
export function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
export const authHeader = (): Record<string, string> => {
  const s = session();
  return s ? { authorization: "Bearer " + s } : {};
};
export async function signInAvailable(server: string | null): Promise<boolean> {
  if (server === null) return false;
  try {
    const r = await fetch(server + "/api/auth/config");
    return ((await r.json()) as { google?: boolean }).google === true;
  } catch {
    return false;
  }
}
export async function startSignIn(server: string) {
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  sessionStorage.setItem(LOGIN_STATE_KEY, state);
  location.assign(`${server}/auth/google/start?dest=admin&cs=${await sha256(state)}`);
}
/** Back from Google (`#login=` / `#login-error=`): exchange the one-time code with this tab's state. */
export async function completeSignIn(server: string): Promise<string | null> {
  const h = location.hash;
  if (!h.startsWith("#login=") && !h.startsWith("#login-error=")) return null;
  history.replaceState(history.state, "", location.pathname + location.search);
  if (h.startsWith("#login-error=")) return h.endsWith("=cancelled") ? "로그인을 취소했어요." : "로그인을 완료하지 못했어요. 다시 시도해 주세요.";
  let state: string | null = null;
  try {
    state = sessionStorage.getItem(LOGIN_STATE_KEY);
    sessionStorage.removeItem(LOGIN_STATE_KEY);
  } catch {
    /* ignore */
  }
  if (!state) return "이 탭에서 시작한 로그인이 아니에요. 다시 로그인해 주세요.";
  try {
    const code = decodeURIComponent(h.slice("#login=".length));
    const res = await fetch(server + "/api/auth/exchange", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, clientState: state }) });
    const body = (await res.json().catch(() => null)) as { session?: string; error?: { message?: string } } | null;
    if (!res.ok || !body?.session) return body?.error?.message ?? "로그인을 완료하지 못했어요.";
    sessionStorage.setItem(SESSION_KEY, body.session);
    return "";
  } catch {
    return "로그인을 완료하지 못했어요.";
  }
}
