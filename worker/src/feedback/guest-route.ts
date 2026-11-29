import { readJsonObject } from "../limits";

/**
 * NEXT-2 FEEDBACK (D-356): `POST /api/bug-reports` — a signed-out bug report. Runtime-free (the Worker passes
 * the board stub and limiter; tests pass fakes).
 *
 *  - off unless FEEDBACK_BOARD = "on" (same switch as the board; 404 FEEDBACK_OFF otherwise);
 *  - browser origin required (checked by the caller before this runs, like every other write);
 *  - body ≤ 6 KB; fields: title, body, optional `repro` (allow-listed by the board, see board.ts REPRO_FIELDS);
 *  - per-client limits twice: a per-minute limiter in front (the directory) and the board's own 2-minute gap,
 *    3 per day and a service-wide 100 per day;
 *  - stored PRIVATE (admins only). The reply carries only the receipt id — never the post back.
 */
export const GUEST_BODY_MAX = 6 * 1024;
export type GuestBugBackends = {
  enabled: boolean;
  client: string;
  now: () => number;
  limited: (key: string, perMinute: number) => Promise<boolean>;
  board: { op<T = unknown>(name: string, ...args: unknown[]): Promise<T> };
};
type Reply = (status: number, body: unknown) => Response;

export async function handleGuestBugRoute(request: Request, url: URL, b: GuestBugBackends, reply: Reply): Promise<Response | null> {
  if (url.pathname !== "/api/bug-reports") return null;
  const err = (status: number, code: string, message: string) => reply(status, { error: { code, message } });
  if (!b.enabled) return err(404, "FEEDBACK_OFF", "제보 기능은 아직 준비 중이에요.");
  if (request.method !== "POST") return err(405, "METHOD", "허용되지 않은 요청이에요.");
  if (await b.limited("guestbug:" + b.client, 3)) return err(429, "RATE_LIMITED", "잠시 후 다시 제보해 주세요.");
  let input: Record<string, unknown>;
  try {
    input = await readJsonObject(request, GUEST_BODY_MAX);
  } catch {
    return err(400, "BAD_REQUEST", "제보 내용을 읽을 수 없어요.");
  }
  // a contact field is never accepted (D-356: no personal data is asked for or kept)
  for (const k of ["email", "contact", "phone", "name"]) if (k in input) return err(400, "INVALID", "연락처는 받지 않아요. 제목과 내용만 보내 주세요.");
  const r = await b.board.op<{ ok: true; id: string } | { ok: false; code: string; message: string }>("createGuest", input, b.client, b.now());
  if (!r.ok) return err(r.code === "RATE_LIMITED" || r.code === "BUSY" ? 429 : r.code === "DUPLICATE" ? 409 : 400, r.code, r.message);
  return reply(201, { id: r.id });
}
