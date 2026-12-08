import type { PublicLook } from "../economy/live/catalog";
import { labPrefix, LAB_DB_ROOT, LAB_STORAGE_ROOT } from "./mode";

/**
 * TEST-LAB-1: the console's calls to the lab server. Every call carries the administrator lab session token in a header
 * (LAB-FIX-1; never the URL or the body); the server answers 404 LAB_OFF when the lab is off and 401 LAB_AUTH without a valid
 * administrator session. A seat's own commands travel over the seat's WebSocket like in production.
 */
export type LabUsage = { roomsToday: number; dailyRoomLimit: number; liveRooms: number; maxRooms: number };
export type LabAuth = { ok: true; usage: LabUsage; maxSeats: number; turnTimeoutMs: number | null; roomMaxAgeMs: number };
export type LabSeat = { playerId: string; token: string; name: string };
export type LabRoomMade = { code: string; seats: LabSeat[] };
export type LabRoomRow = { code: string; createdAt: number; summary: { status: string; seats: number; players: string[]; mode?: string } | null };
export class LabApiError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(base: string, key: string /* the lab session token */, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { "x-lab-token": key, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new LabApiError("NETWORK", "연구실 서버에 연결할 수 없어요.", 0);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { code?: string; message?: string } }) | null;
  if (!res.ok || !data) throw new LabApiError(data?.error?.code ?? "SERVER", data?.error?.message ?? "요청을 처리하지 못했어요.", res.status);
  return data;
}

export const labAuth = (base: string, key: string) => call<LabAuth>(base, key, "/api/lab/auth", {});
export const labMakeRoom = (base: string, key: string, input: { seats: { name: string; look: PublicLook | null }[]; maxPlayers: number; settings: { mode: "turns" | "simultaneous"; timeoutMs: number | null } }) => call<LabRoomMade>(base, key, "/api/lab/room", input);
export const labRooms = (base: string, key: string) => call<{ rooms: LabRoomRow[] }>(base, key, "/api/lab/rooms").then((r) => r.rooms);
/** TEST-LAB-2 ②: the next dice of a lab room, in order (empty list = random again). */
export const labSetDice = (base: string, key: string, code: string, faces: number[]) => call<{ queued: number }>(base, key, "/api/lab/dice", { code, faces });
export const labPurge = (base: string, key: string) => call<{ closed: number }>(base, key, "/api/lab/purge", {});

/** Everything a lab seat page stored in this browser (its prefixed storage keys and databases) — removed by "정리". */
export async function clearLabBrowserData(): Promise<void> {
  for (const store of [localStorage, sessionStorage]) {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(LAB_STORAGE_ROOT)) keys.push(k);
    }
    keys.forEach((k) => store.removeItem(k));
  }
  try {
    for (const db of (await indexedDB.databases?.()) ?? []) if (db.name?.startsWith(LAB_DB_ROOT)) indexedDB.deleteDatabase(db.name);
  } catch {
    /* no database listing in this browser */
  }
}

/** Starts a seat page's storage: "returning visitor" flags (no welcome / tours), its name and, when it has one, its seat. */
export function seedSeatStorage(lab: string, slot: number, seed: { name: string; seat?: { code: string; playerId: string; token: string } }) {
  const p = labPrefix(lab, slot);
  localStorage.setItem(p + "yachtlab.visited.v1", "1");
  localStorage.setItem(p + "yachtlab.coach.v1", JSON.stringify({ shop: 1, draw: 1, inventory: 1, quests: 1, achievements: 1 }));
  localStorage.setItem(p + "yachtlab.review-tour.v1", JSON.stringify({ solo: "done", match: "done" }));
  localStorage.setItem(p + "yachtlab.online.name", seed.name);
  if (seed.seat) localStorage.setItem(p + "yachtlab.online.seats", JSON.stringify({ [seed.seat.code]: { ...seed.seat, name: seed.name, at: Date.now() } }));
}
