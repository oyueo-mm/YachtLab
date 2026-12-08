import { LEGAL_PREVIEW } from "../legal/release";

/**
 * LAB-ADMIN-1: the research labs open only from the admin console. The console hands over a 60 s ticket in the link
 * fragment (`#lab-ticket=<route>~<ticket>`, never sent to a server); this page exchanges it for a lab token that the
 * Worker re-checks against the administrator list on every use (worker/src/admin/lab-gate.ts). The token lives in
 * sessionStorage (this tab only). Local development and CI test builds (LEGAL_PREVIEW) open the labs without it;
 * a production build never does.
 */
const KEY = "yachtlab.lab.token.v1";
const PREFIX = "#lab-ticket=";
export const LAB_ROUTES = ["watch", "tournament", "analysis", "dice-lab", "economy-lab", "cosmetics-lab", "test-lab", "tutorial-lab"] as const;
/** Admin-only lab titles live under src/lab (outside the player-facing Hangul baseline). */
export const TUTORIAL_LAB_TITLE = "튜토리얼 테스트";
export const isLabRoute = (r: string) => (LAB_ROUTES as readonly string[]).includes(r);

type Stored = { token: string; expiresAt: number };
function stored(): Stored | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Stored | null;
    return raw && typeof raw.token === "string" && typeof raw.expiresAt === "number" && raw.expiresAt > Date.now() ? raw : null;
  } catch {
    return null;
  }
}
/** Synchronous: is there an unexpired lab token (the Worker still decides, see checkLab). */
export const labOpen = (): boolean => LEGAL_PREVIEW || stored() !== null;
export const clearLab = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};

/** This tab's lab token (the credential for POST /api/lab/online, LAB-FIX-1), or "" when there is none. Never shown, logged or put in a URL. */
export const labTokenValue = (): string => stored()?.token ?? "";

/** The ticket in the current URL fragment, if any. */
export function pendingTicket(): { route: string; ticket: string } | null {
  if (typeof location === "undefined" || !location.hash.startsWith(PREFIX)) return null;
  const [route, ticket] = location.hash.slice(PREFIX.length).split("~");
  return route && ticket && isLabRoute(route) && ticket.length < 2048 ? { route, ticket } : null;
}

async function call(server: string, path: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(server + path, init);
  } catch {
    return null;
  }
}

/** Exchange the ticket for a lab token; the fragment is removed either way. Resolves to the lab route or null. */
export async function exchangeTicket(server: string | null): Promise<string | null> {
  const t = pendingTicket();
  if (!t) return null;
  history.replaceState(history.state, "", location.pathname + location.search);
  if (!server) return null;
  const res = await call(server, "/api/lab/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticket: t.ticket }) });
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { token?: string; route?: string; expiresAt?: number } | null;
  if (!body?.token || typeof body.expiresAt !== "number" || body.route !== t.route) return null;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ token: body.token, expiresAt: body.expiresAt } satisfies Stored));
  } catch {
    return null;
  }
  return t.route;
}

/** Ask the Worker whether this tab's lab token is still valid (the administrator may have been removed). */
export async function checkLab(server: string | null): Promise<boolean> {
  if (LEGAL_PREVIEW) return true;
  const s = stored();
  if (!s || !server) return false;
  const res = await call(server, "/api/lab/check", { method: "POST", headers: { authorization: "Bearer " + s.token } });
  if (res?.ok) return true;
  if (res && res.status !== 429) clearLab();
  return false;
}
