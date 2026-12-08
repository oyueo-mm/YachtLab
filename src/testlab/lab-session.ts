import { onlineServerUrl } from "../online/client";
import { clearLab, labTokenValue } from "../lab/lab-gate";

/**
 * LAB-FIX-1: the administrator session of the 온라인 테스트 연구실. The console trades this tab's lab token (which the
 * admin console's ticket produced) for a short `lab-online` token at the game Worker (`POST /api/lab/online`), sends it to
 * the isolated lab Worker (header `x-lab-token` / socket query `lt`), and renews it before it expires. The token lives in
 * this object's memory only: not in storage, not in the URL, not in diagnostics. When the administrator is removed or the lab
 * token has expired the renewal is refused and the console says so (the lab Worker refuses the old token within seconds).
 */
export const RENEW_EVERY_MS = 4 * 60_000;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

/** The game server that issues lab sessions: a loopback `?lab-auth-server=` (local development and tests), else the site's own API. */
export function labAuthServerUrl(): string | null {
  if (typeof location !== "undefined") {
    const q = new URLSearchParams(location.search).get("lab-auth-server");
    if (q) {
      try {
        const u = new URL(q);
        if (u.protocol === "http:" && LOCAL_HOSTS.has(u.hostname)) return `http://${u.host}`;
      } catch {
        /* ignore */
      }
    }
  }
  return onlineServerUrl();
}

export type LabSessionFailure = "denied" | "network" | "unconfigured";
export class LabSessionError extends Error {
  constructor(readonly reason: LabSessionFailure, message: string) {
    super(message);
  }
}

export const LAB_SESSION_MESSAGES: Record<LabSessionFailure, string> = {
  denied: "관리자 연구실 권한을 확인하지 못했어요. 관리자 화면의 연구실 메뉴에서 다시 열어 주세요.",
  network: "관리자 확인 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.",
  unconfigured: "이 빌드에는 관리자 확인 서버 주소가 설정되어 있지 않아요(준비 중).",
};

/** Asks the game Worker for one online lab session token. */
export async function fetchOnlineToken(server: string | null, fetchFn: typeof fetch = fetch): Promise<{ token: string; expiresAt: number }> {
  if (!server) throw new LabSessionError("unconfigured", LAB_SESSION_MESSAGES.unconfigured);
  let res: Response;
  try {
    const credential = labTokenValue();
    res = await fetchFn(server + "/api/lab/online", { method: "POST", headers: credential ? { authorization: "Bearer " + credential } : {} });
  } catch {
    throw new LabSessionError("network", LAB_SESSION_MESSAGES.network);
  }
  if (res.status === 404 || res.status === 401 || res.status === 403) {
    clearLab();
    throw new LabSessionError("denied", LAB_SESSION_MESSAGES.denied);
  }
  const body = res.ok ? ((await res.json().catch(() => null)) as { token?: unknown; expiresAt?: unknown } | null) : null;
  if (!body || typeof body.token !== "string" || typeof body.expiresAt !== "number") throw new LabSessionError("network", LAB_SESSION_MESSAGES.network);
  return { token: body.token, expiresAt: body.expiresAt };
}

/** Holds the current token and renews it on a timer while the console is open. */
export class LabSession {
  private current = "";
  private timer: ReturnType<typeof setInterval> | undefined;
  private stopped = false;

  constructor(
    private readonly server: string | null,
    private readonly onLost: (reason: LabSessionFailure) => void,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** The token to send now ("" when there is none). The Worker decides expiry (this device's clock may differ). */
  token = (): string => this.current;

  /** First token; throws LabSessionError. Starts the renewal timer. */
  async start(): Promise<void> {
    this.stopped = false;
    await this.renew(true);
    clearInterval(this.timer);
    this.timer = setInterval(() => void this.renew(false), RENEW_EVERY_MS);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.current = "";
  }

  private async renew(first: boolean): Promise<void> {
    try {
      const got = await fetchOnlineToken(this.server, this.fetchFn);
      if (this.stopped) return;
      this.current = got.token;
    } catch (e) {
      if (first) throw e;
      if (e instanceof LabSessionError && e.reason === "denied") {
        this.stop();
        this.onLost("denied");
      }
      // a network failure keeps the old token until it expires; the next tick tries again
    }
  }
}
