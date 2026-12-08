/**
 * TEST-LAB-1 (D-840~): what makes a page a "lab seat page", and where the lab server is. Docs: docs/online/TEST-LAB.md.
 *
 * The 온라인 테스트 연구실 console (#test-lab) plays several seats at once by embedding the real app in full-size same-origin
 * iframes, one per seat. A seat page is told apart by the `tl=<lab>.<slot>` query parameter AND by being embedded in a
 * page that offers the console's host object — a link opened on its own never turns into a seat page. A seat page
 *   - talks to the LAB server only (never the production server, whatever the build says),
 *   - has its own storage (src/testlab/isolation.ts): no account session, no wallet key, no saved games of the real user,
 *   - sends the administrator lab session token (LAB-FIX-1: issued to the signed-in administrator, kept in the console's memory,
 *     never in the bundle, the URL or storage) with its room requests.
 */

/** What the console exposes to its seat pages (same origin only). */
export type LabHost = {
  /** The administrator lab session token the console holds (memory only; it renews it before it expires). */
  token(): string;
  /** A seat page tells the console its isolation worked (or why it did not). */
  report(slot: number, state: { ok: boolean; reason?: string }): void;
  /** A seat page reports an error it caught (window error / unhandled rejection / console.error) for the diagnostics report. */
  log?(slot: number, kind: string, text: string): void;
  /** Network fault settings of one seat (TEST-LAB-2); undefined = none. */
  faults?(slot: number): LabFaults | undefined;
};
export type LabFaults = {
  /** Fixed delay added to every message and request of the lab server connection (both directions). */
  latencyMs?: number;
  /** Random extra delay 0..jitterMs on top of the latency (order of messages is kept). */
  jitterMs?: number;
  /** Offline: new connections and requests fail, frames on an open connection are silently lost. */
  blocked?: boolean;
  /** Every outgoing frame and POST request is sent twice. */
  duplicate?: boolean;
};
declare global {
  interface Window {
    __ylLabHost?: LabHost;
  }
}

export type LabSlot = { lab: string; slot: number };
const SLOT_PARAM = /^([a-z0-9]{6,12})\.([1-9])$/;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

let cached: LabSlot | null | undefined;
/** The seat page this window is, or null (every normal page, and a lab link opened outside the console). */
export function labSlot(): LabSlot | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    if (typeof window === "undefined" || window.parent === window) return cached;
    const m = SLOT_PARAM.exec(new URLSearchParams(location.search).get("tl") ?? "");
    // Reading the parent's object throws for a cross-origin embedder: that page is not our console.
    if (m && window.parent.__ylLabHost && typeof window.parent.__ylLabHost.token === "function") cached = { lab: m[1], slot: Number(m[2]) };
  } catch {
    cached = null;
  }
  return cached;
}

/**
 * The lab server: a loopback `?online-server=` (local development and tests, same rule as the production client), else the
 * build's VITE_LAB_SERVER_URL (https only). null = no lab server configured ("준비 중").
 */
export function labServerUrl(): string | null {
  if (typeof location !== "undefined") {
    const q = new URLSearchParams(location.search).get("online-server");
    if (q) {
      try {
        const u = new URL(q);
        if ((u.protocol === "http:" || u.protocol === "ws:") && LOCAL_HOSTS.has(u.hostname)) return `http://${u.host}`;
      } catch {
        /* ignore */
      }
    }
  }
  const env = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_LAB_SERVER_URL;
  return env && /^https:\/\//.test(env) ? env.replace(/\/+$/, "") : null;
}

/** Extra request headers of a seat page for `base` (the lab session token, only to the lab server). */
export function labHeaders(base: string): Record<string, string> {
  if (!labSlot() || base !== labServerUrl()) return {};
  try {
    const token = window.parent.__ylLabHost?.token();
    return token ? { "x-lab-token": token } : {};
  } catch {
    return {};
  }
}

/** The lab session token as a WebSocket query (`?lt=…`): browsers cannot set headers on a socket. Only to the lab server, only in a seat page. */
export function labSocketQuery(base: string): string {
  if (!labSlot() || base !== labServerUrl()) return "";
  try {
    const token = window.parent.__ylLabHost?.token();
    return token ? "?lt=" + encodeURIComponent(token) : "";
  } catch {
    return "";
  }
}

/** The console's fault settings for this seat page (read on every socket open / send). */
export function labFaults(): LabFaults | undefined {
  const s = labSlot();
  if (!s) return undefined;
  try {
    return window.parent.__ylLabHost?.faults?.(s.slot);
  } catch {
    return undefined;
  }
}

/** Storage / database name prefix of one seat page (also what the console clears on "정리"). */
export const labPrefix = (lab: string, slot: number) => `yl.tl.${lab}.${slot}.`;
export const LAB_STORAGE_ROOT = "yl.tl.";
export const LAB_DB_ROOT = "tl-";
