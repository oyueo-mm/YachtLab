import { authHeader } from "./admin-auth";

/**
 * ADMIN-1 browser client. Holds NO secret of its own: the admin session is obtained from the server
 * with the member's own sign-in, kept in sessionStorage (gone when the tab closes), and every call is
 * checked again on the server (role, permission, expiry). Hiding this screen is not access control.
 */
const KEY = "yachtlab.admin.v1";
export type AdminSession = { token: string; role: string; method?: string; permissions: string[]; writes: boolean; selfApprove: boolean; approval?: string; reauth?: string; reauthAt?: number | null; rewardPolicy?: string | null; freshMs: number; at: number };
const REAUTH_STATE = "yachtlab.admin.reauth.state";
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha256 = async (t: string) => b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))));

/**
 * Real re-authentication (D-107b): leave for Google with prompt=login / max_age=0. The Worker checks
 * auth_time and returns `#admin-reauth=<one-time ticket>`; only this tab knows the client state.
 */
export async function startAdminReauth(server: string) {
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  sessionStorage.setItem(REAUTH_STATE, state);
  location.assign(`${server}/auth/google/start?cs=${await sha256(state)}&purpose=admin`);
}
/** On return from Google: the ticket (or error) from the address bar, removed at once. */
export function takeReauthResult(): { ticket?: string; error?: string } | null {
  const h = location.hash;
  if (!h.startsWith("#admin-reauth=") && !h.startsWith("#admin-reauth-error=")) return null;
  history.replaceState(history.state, "", location.pathname + location.search);
  return h.startsWith("#admin-reauth=") ? { ticket: decodeURIComponent(h.slice("#admin-reauth=".length)) } : { error: h.slice("#admin-reauth-error=".length) };
}

export function adminSession(): AdminSession | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as AdminSession | null;
    return v && /^a1\.[A-Za-z0-9_-]{43}$/.test(v.token) ? v : null;
  } catch {
    return null;
  }
}
function save(v: AdminSession | null) {
  try {
    if (v) sessionStorage.setItem(KEY, JSON.stringify(v));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}
export class AdminError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
  }
}

/* ------------------------------------------------ admin passkeys (ADMIN-2, D-353/354) ------------------------------------------------ */
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const bufToB64 = (b: ArrayBuffer | null | undefined) => (b ? b64url(new Uint8Array(b)) : undefined);
export const passkeySupported = () => typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials;
type JsonCreation = { challenge: string; rp: { id: string; name: string }; user: { id: string; name: string; displayName: string }; pubKeyCredParams: { type: "public-key"; alg: number }[]; authenticatorSelection?: AuthenticatorSelectionCriteria; attestation?: AttestationConveyancePreference; timeout?: number; excludeCredentials?: { type: "public-key"; id: string }[] };
type JsonRequest = { challenge: string; rpId: string; timeout?: number; userVerification?: UserVerificationRequirement; allowCredentials?: { type: "public-key"; id: string }[] };
/** A failed or cancelled browser prompt → one readable error (the server never sees the cancel). */
function promptError(e: unknown): AdminError {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "AbortError") return new AdminError("PASSKEY_CANCELLED", "패스키 확인을 취소했거나 시간이 지났어요.", 0);
  if (name === "InvalidStateError") return new AdminError("DUPLICATE", "이 기기에는 이미 패스키가 등록돼 있어요.", 0);
  return new AdminError("PASSKEY_UNSUPPORTED", "이 브라우저에서 패스키를 쓸 수 없어요.", 0);
}
async function createCredential(o: JsonCreation) {
  let c: PublicKeyCredential | null;
  try {
    c = (await navigator.credentials.create({ publicKey: { ...o, challenge: unb64url(o.challenge), user: { ...o.user, id: unb64url(o.user.id) }, excludeCredentials: (o.excludeCredentials ?? []).map((x) => ({ type: x.type, id: unb64url(x.id) })) } })) as PublicKeyCredential | null;
  } catch (e) {
    throw promptError(e);
  }
  if (!c) throw promptError(null);
  const r = c.response as AuthenticatorAttestationResponse;
  return { id: c.id, type: c.type, clientDataJSON: bufToB64(r.clientDataJSON), attestationObject: bufToB64(r.attestationObject) };
}
async function getAssertion(o: JsonRequest) {
  let c: PublicKeyCredential | null;
  try {
    c = (await navigator.credentials.get({ publicKey: { ...o, challenge: unb64url(o.challenge), allowCredentials: (o.allowCredentials ?? []).map((x) => ({ type: x.type, id: unb64url(x.id) })) } })) as PublicKeyCredential | null;
  } catch (e) {
    throw promptError(e);
  }
  if (!c) throw promptError(null);
  const r = c.response as AuthenticatorAssertionResponse;
  return { id: c.id, type: c.type, clientDataJSON: bufToB64(r.clientDataJSON), authenticatorData: bufToB64(r.authenticatorData), signature: bufToB64(r.signature) };
}
/** Member-session calls made before an admin session exists (same 404 for non-admins). */
async function memberPost<T = any>(server: string, path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(server + path, { method: "POST", headers: { "content-type": "application/json", ...authHeader() }, body: JSON.stringify(body) });
  } catch {
    throw new AdminError("NETWORK", "서버에 연결할 수 없어요.", 0);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 404) throw new AdminError("NOT_ADMIN", "관리자 권한이 있는 계정으로 로그인해 주세요.", 404);
  if (!res.ok) throw new AdminError(data?.error?.code ?? "SERVER", data?.error?.message ?? "요청을 처리하지 못했어요.", res.status);
  return data as T;
}
export class PasskeyMissing extends AdminError {
  constructor(readonly enrollOpen: boolean) {
    super("PASSKEY_NOT_ENROLLED", enrollOpen ? "등록된 패스키가 없어요. 운영자 등록 코드로 이 기기에 패스키를 먼저 등록해 주세요." : "등록된 패스키가 없어요. 운영자가 Cloudflare에 등록 코드(ADMIN_PASSKEY_ENROLL)를 설정해야 등록할 수 있어요.", 0);
  }
}
/**
 * Admin sign-in (D-353): member session → server challenge → this device's passkey (biometrics / PIN) →
 * admin session. Also the re-authentication for high-risk actions (a new session with a new reauthAt).
 * No passkey yet: a loopback test server without re-authentication still signs in; otherwise PasskeyMissing.
 */
export async function adminPasskeySignIn(server: string): Promise<AdminSession> {
  const o = await memberPost<{ enrolled: boolean; enrollOpen: boolean; publicKey?: JsonRequest }>(server, "/api/admin/passkey/login-options", {});
  if (!o.enrolled || !o.publicKey) {
    try {
      return await adminSignIn(server);
    } catch (e) {
      if ((e as AdminError).code === "REAUTH_REQUIRED") throw new PasskeyMissing(o.enrollOpen);
      throw e;
    }
  }
  if (!passkeySupported()) throw promptError(null);
  return postSession(server, JSON.stringify({ passkey: await getAssertion(o.publicKey) }));
}
/** First passkey (or the lost-device reset) with the OWNER's one-time code from the Cloudflare secret. */
export async function adminPasskeyEnroll(server: string, code: string, name: string): Promise<{ revoked: number }> {
  if (!passkeySupported()) throw promptError(null);
  const o = await memberPost<{ publicKey: JsonCreation }>(server, "/api/admin/passkey/enroll-options", { code });
  const credential = await createCredential(o.publicKey);
  return memberPost(server, "/api/admin/passkey/enroll", { code, name, credential });
}
/** A fresh passkey assertion for changing sign-in factors (step-up), on top of the fresh session. */
async function stepUp(server: string) {
  const o = await adminApi<{ publicKey: JsonRequest }>(server, "/api/admin/passkey/stepup-options", {});
  return getAssertion(o.publicKey);
}
/** Another passkey for this administrator: confirm with an existing one, then create the new one. */
export async function adminPasskeyAdd(server: string, name: string): Promise<void> {
  if (!passkeySupported()) throw promptError(null);
  const assertion = await stepUp(server);
  const o = await adminApi<{ publicKey: JsonCreation }>(server, "/api/admin/passkey/add-options", { assertion });
  await adminApi(server, "/api/admin/passkey/add", { name, credential: await createCredential(o.publicKey) });
}

export async function adminSignIn(server: string, ticket?: string): Promise<AdminSession> {
  let clientState: string | null = null;
  if (ticket) {
    try {
      clientState = sessionStorage.getItem(REAUTH_STATE);
      sessionStorage.removeItem(REAUTH_STATE);
    } catch {
      /* ignore */
    }
  }
  return postSession(server, ticket && clientState ? JSON.stringify({ reauth: ticket, clientState }) : "{}");
}
async function postSession(server: string, payload: string): Promise<AdminSession> {
  const res = await fetch(server + "/api/admin/session", { method: "POST", headers: { "content-type": "application/json", ...authHeader() }, body: payload });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.token) throw new AdminError(res.status === 404 ? "NOT_ADMIN" : body?.error?.code ?? "SERVER", res.status === 404 ? "관리자 권한이 있는 계정으로 로그인해 주세요." : body?.error?.message ?? "관리자 로그인에 실패했어요.", res.status);
  const s: AdminSession = { token: body.token, role: body.role, method: body.method, permissions: body.permissions, writes: body.writes, selfApprove: body.selfApprove, approval: body.approval, reauth: body.reauth, reauthAt: body.reauthAt, rewardPolicy: body.rewardPolicy, freshMs: body.freshMs, at: body.reauthAt ?? Date.now() };
  save(s);
  return s;
}
export async function adminSignOut(server: string) {
  const s = adminSession();
  save(null);
  if (s) await fetch(server + "/api/admin/logout", { method: "POST", headers: { authorization: "Bearer " + s.token, "content-type": "application/json" }, body: "{}" }).catch(() => undefined);
}

export async function adminApi<T = any>(server: string, path: string, body?: unknown): Promise<T> {
  const s = adminSession();
  if (!s) throw new AdminError("NO_SESSION", "관리자 로그인이 필요해요.", 401);
  let res: Response;
  try {
    res = await fetch(server + path, { method: body === undefined ? "GET" : "POST", headers: { authorization: "Bearer " + s.token, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new AdminError("NETWORK", "서버에 연결할 수 없어요.", 0);
  }
  const data = await res.json().catch(() => null);
  // an expired or revoked admin session is answered exactly like a missing route
  if (res.status === 404 && data?.error?.message === "없는 주소입니다.") save(null);
  if (!res.ok) throw new AdminError(data?.error?.code ?? "SERVER", data?.error?.message ?? "요청을 처리하지 못했어요.", res.status);
  return data as T;
}

/** Remove a passkey after a fresh confirmation with one of this administrator's passkeys. */
export async function adminPasskeyRevoke(server: string, id: string): Promise<void> {
  if (!passkeySupported()) throw promptError(null);
  const assertion = await stepUp(server);
  await adminApi(server, "/api/admin/passkey/revoke", { id, assertion });
}
