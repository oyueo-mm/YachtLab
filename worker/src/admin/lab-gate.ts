import type { AdminExtensionRoute } from "./api";
import { readJsonObject } from "../limits";
import { can, type Role } from "./roles";

/**
 * LAB-ADMIN-1 (OWNER 12-04): the research labs (AI 대전 관전, AI 토너먼트, 전략 분석실, 주사위 실험실, 경제 연구실,
 * 꾸미기 미리보기, 온라인 테스트 연구실) are opened from the admin console only.
 *
 * The labs are part of the static game site (their code is public, like the rest of this repository), so what the
 * Worker can enforce is WHO may open them, not who can download a script:
 *   1. console (admin origin, admin session, permission `lab.use`, audited): POST /api/admin/lab/ticket → a 60 s ticket
 *      for one lab (sealed with AUTH_SECRET, never stored);
 *   2. game site: POST /api/lab/session {ticket} → a lab token (4 h). The administrator account is read from the
 *      ADMIN_ACCOUNTS secret AGAIN, so a removed or downgraded account gets nothing;
 *   3. game site: POST /api/lab/check (Bearer token) before a lab screen renders; same re-read on every call.
 * Without a valid token the site shows no lab screen (a direct #watch / #test-lab / ?lab=1 link opens home).
 *
 * LAB-FIX-1: the one lab that touches a server (온라인 테스트 연구실) no longer asks for a typed LAB_KEY. Its isolated lab
 * Worker accepts only an administrator session, in two more steps that reuse the same sealing:
 *   4. test-lab console: POST /api/lab/online (Bearer lab token) → a `lab-online` token (15 min, same re-read of ADMIN_ACCOUNTS);
 *      the console renews it while it is open and sends it to the lab Worker (header / socket query);
 *   5. lab Worker (server to server, no browser involved): POST /api/lab/verify (Bearer lab-online token) → 200 only while the
 *      account is still an administrator with lab.use. The lab Worker holds no secret and no production binding: it learns
 *      "this token is valid right now" and nothing else (no account id is returned).
 * Each kind only works at its own step (a lab token is not an online token and vice versa), so a token leaked from a socket
 * URL opens nothing but the isolated lab Worker for at most 15 minutes.
 */
export const LAB_ROUTES = ["watch", "tournament", "analysis", "dice-lab", "economy-lab", "cosmetics-lab", "test-lab", "tutorial-lab"] as const;
export type LabRoute = (typeof LAB_ROUTES)[number];
export const LAB_TICKET_MS = 60_000;
export const LAB_TOKEN_MS = 4 * 3_600_000;
/** LAB-FIX-1: the online test lab session (see below). Short on purpose; the console renews it while it is open. */
export const LAB_ONLINE_MS = 15 * 60_000;

type Sealed = { k: "lab-ticket" | "lab-token" | "lab-online"; u: string; exp: number; r?: LabRoute };
export type LabCrypto = { seal(value: unknown): Promise<string>; unseal<T>(sealed: string | null | undefined): Promise<T | null> };

/** Console route: issue a short ticket for one lab (audited like a sensitive read). */
export function labAdminRoutes(deps: { crypto: LabCrypto | null }): AdminExtensionRoute[] {
  return [{
    method: "POST",
    path: /^\/api\/admin\/lab\/ticket$/,
    permission: "lab.use",
    write: false,
    auditRead: true,
    action: "lab.ticket",
    async handle({ body, actor, now }) {
      if (!deps.crypto) return { status: 503, body: { error: { code: "LAB_UNAVAILABLE", message: "연구실 열기를 지금 쓸 수 없어요." } } };
      const route = typeof body?.route === "string" && (LAB_ROUTES as readonly string[]).includes(body.route) ? (body.route as LabRoute) : null;
      if (!route) return { status: 400, body: { error: { code: "INVALID", message: "연구실을 고르지 못했어요." } } };
      const ticket = await deps.crypto.seal({ k: "lab-ticket", u: actor, exp: now + LAB_TICKET_MS, r: route } satisfies Sealed);
      return { status: 200, body: { ticket, route, expiresInMs: LAB_TICKET_MS }, target: route };
    },
  }];
}

const bearer = (request: Request) => (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");

/**
 * Game-site routes /api/lab/session and /api/lab/check. `roleOf` reads ADMIN_ACCOUNTS (the Worker secret) at call time.
 * Every refusal is the same 404 as a missing route.
 */
export async function handleLabGate(
  request: Request,
  url: URL,
  deps: { originAllowed: boolean; crypto: LabCrypto | null; roleOf(userId: string): Role | undefined; now(): number; limited(key: string, perMinute: number): Promise<boolean>; client: string },
  reply: (status: number, body: unknown) => Response,
): Promise<Response | null> {
  const path = url.pathname;
  if (!["/api/lab/session", "/api/lab/check", "/api/lab/online", "/api/lab/verify"].includes(path) || request.method !== "POST") return null;
  const gone = () => reply(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  // The verify call comes from the lab Worker (no Origin header); every other call is the game site's page.
  const verify = path === "/api/lab/verify";
  if (!verify && !deps.originAllowed) return reply(403, { error: { code: "ORIGIN", message: "허용되지 않은 출처입니다." } });
  if (!deps.crypto) return gone();
  if (await deps.limited((verify ? "lab-verify:" : "lab-gate:") + deps.client, verify ? 300 : 60)) return reply(429, { error: { code: "RATE_LIMITED", message: "잠시 후 다시 시도해 주세요." } });
  const now = deps.now();
  const allowed = (s: Sealed | null, kind: Sealed["k"]): s is Sealed => {
    if (!s || s.k !== kind || typeof s.u !== "string" || typeof s.exp !== "number" || s.exp <= now) return false;
    const role = deps.roleOf(s.u);
    return !!role && can(role, "lab.use");
  };
  if (path === "/api/lab/session") {
    let ticket = "";
    try {
      const raw = await readJsonObject(request, 4096);
      ticket = typeof raw.ticket === "string" ? raw.ticket : "";
    } catch {
      return gone();
    }
    const t = await deps.crypto.unseal<Sealed>(ticket);
    if (!allowed(t, "lab-ticket") || !t.r) return gone();
    const token = await deps.crypto.seal({ k: "lab-token", u: t.u, exp: now + LAB_TOKEN_MS } satisfies Sealed);
    return reply(200, { token, route: t.r, expiresAt: now + LAB_TOKEN_MS });
  }
  if (path === "/api/lab/online") {
    const s = await deps.crypto.unseal<Sealed>(bearer(request));
    if (!allowed(s, "lab-token")) return gone();
    // Never outlives the lab token it came from.
    const exp = Math.min(now + LAB_ONLINE_MS, s.exp);
    const token = await deps.crypto.seal({ k: "lab-online", u: s.u, exp } satisfies Sealed);
    return reply(200, { token, expiresAt: exp });
  }
  if (verify) {
    const s = await deps.crypto.unseal<Sealed>(bearer(request));
    if (!allowed(s, "lab-online")) return gone();
    return reply(200, { ok: true, expiresAt: s.exp });
  }
  const s = await deps.crypto.unseal<Sealed>(bearer(request));
  if (!allowed(s, "lab-token")) return gone();
  return reply(200, { ok: true, expiresAt: s.exp });
}
