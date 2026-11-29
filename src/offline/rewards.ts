import type { Action } from "../engine";
import { authHeader, session } from "../identity/account-client";
import { guest } from "../identity/local";
import { serverFeatures } from "../online/client";

/**
 * OFFLINE-I client (D-231, OWNER 2026-11-29 A안: offline AI 4 + win 1, solo / local 3, 10 games a day).
 *
 * The server hands out tickets (id + dice seed). A local game started while a ticket is in the pool
 * plays on that seed; when it ends, its action list is queued here and sent once the server can be
 * reached. The server replays the actions with its own engine and the ticket's seed and pays at most
 * once per ticket. Nothing here is a reward: the screen says "paid" only after the server answered.
 *
 * Owner: the signed-in account (`u_…` from the session) or this browser's guest wallet ("guest").
 * A game is always sent to the wallet whose ticket it used, also after a sign-in or sign-out.
 * A ticket is spent only when its finished game is queued: a game left or restarted keeps it for the
 * next one (the seed is on this device anyway, so reusing it reveals nothing new; the reward is for
 * completing, and the server pays a ticket once). Verification C-1: spending at game start emptied the
 * pool for the ticket lifetime after ten abandoned games.
 */
export type OfflineMode = "ai" | "solo" | "local";
type Ticket = { id: string; seed: number; expiresAt: number };
export type HeldTicket = { owner: string; id: string; seed: number };
type Pending = { owner: string; ticketId: string; mode: OfflineMode; players: number; seat?: number; actions: Action[]; at: number };
export type OfflineOutcome =
  | { status: "paid"; coins: number; gems: number }
  | { status: "capped" }
  | { status: "queued" }
  | { status: "none" }
  | { status: "rejected"; message: string };

const POOL = "yachtlab.offline.tickets.v1";
const TAKEN = "yachtlab.offline.taken.v1";
const QUEUE = "yachtlab.offline.queue.v1";
const RESULTS = "yachtlab.offline.results.v1";
const DAY = 86_400_000;
const DUPLICATE_TEXT = "이 경기의 티켓은 이미 다른 경기에 쓰였어요. 이번 경기는 보상 없이 기록만 저장됐어요.";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / blocked: the game simply is not rewarded */
  }
}

/** The wallet a new game would be paid into right now. */
export function currentOwner(): string {
  const s = session();
  return s ? s.split(".")[1] : "guest";
}

/** Drop "order" (presentation only) and holds that a later hold or score overrides; the replay is the same. */
export function compactActions(actions: readonly Action[]): Action[] {
  const kept = actions.filter((a) => a.type !== "order");
  return kept.filter((a, i) => !(a.type === "hold" && (kept[i + 1]?.type === "hold" || kept[i + 1]?.type === "score")));
}

let rewardsOn = false;
/** Did the server say offline rewards are on for the current owner (last check)? */
export const offlineRewardsOn = () => rewardsOn;

/** Take one unused ticket of the current owner (or null: the game is played on a local seed and not rewarded). */
export function takeTicket(server: string | null): HeldTicket | null {
  if (!server) return null;
  const owner = currentOwner();
  const pool = read<Record<string, Ticket[]>>(POOL, {});
  const now = Date.now();
  const mine = (pool[owner] ?? []).filter((t) => t.expiresAt > now + 60_000);
  const t = mine[0];
  void refillTickets(server);
  return t ? { owner, id: t.id, seed: t.seed } : null;
}

let refilling: Promise<void> | null = null;
/** Fetch the open tickets of the current owner (only when the server has offline rewards on). */
export function refillTickets(server: string | null): Promise<void> {
  if (!server) return Promise.resolve();
  refilling ??= (async () => {
    const owner = currentOwner();
    const f = await serverFeatures(server).catch(() => null);
    rewardsOn = !!f?.offlineRewards && (owner !== "guest" || !!f.guestWallet);
    if (!rewardsOn) return;
    const pool = read<Record<string, Ticket[]>>(POOL, {});
    if ((pool[owner] ?? []).length >= 3) return;
    const r = await post(server, "/api/play/tickets", owner, {});
    if (!r.ok || !Array.isArray((r.data as { tickets?: unknown }).tickets)) return;
    const taken = new Set(read<string[]>(TAKEN, []));
    const fresh = ((r.data as { tickets: Ticket[] }).tickets).filter((t) => typeof t.id === "string" && Number.isInteger(t.seed) && !taken.has(t.id));
    const now = read<Record<string, Ticket[]>>(POOL, {});
    now[owner] = fresh.map((t) => ({ id: t.id, seed: t.seed, expiresAt: t.expiresAt }));
    write(POOL, now);
  })().finally(() => {
    refilling = null;
  });
  return refilling;
}

/** Queue a finished game played on `ticket` and try to send it now. */
export async function submitOfflineGame(server: string | null, ticket: HeldTicket, game: { mode: OfflineMode; players: number; seat?: number; actions: readonly Action[] }): Promise<OfflineOutcome> {
  // C-3: the same ticket finished twice (two tabs): only the first game can be paid, never show its reward again
  if (read<string[]>(TAKEN, []).includes(ticket.id)) return { status: "rejected", message: DUPLICATE_TEXT };
  spend(ticket);
  const item: Pending = { owner: ticket.owner, ticketId: ticket.id, mode: game.mode, players: game.players, ...(game.mode === "ai" ? { seat: game.seat ?? 0 } : {}), actions: compactActions(game.actions), at: Date.now() };
  write(QUEUE, [...read<Pending[]>(QUEUE, []).filter((p) => p.ticketId !== item.ticketId), item]);
  const results = read<Record<string, OfflineOutcome>>(RESULTS, {});
  delete results[ticket.id];
  write(RESULTS, results);
  await flushOffline(server);
  return read<Record<string, OfflineOutcome>>(RESULTS, {})[ticket.id] ?? { status: "queued" };
}

/** The ticket's game is finished: it leaves the pool for good. */
function spend(ticket: HeldTicket) {
  const pool = read<Record<string, Ticket[]>>(POOL, {});
  pool[ticket.owner] = (pool[ticket.owner] ?? []).filter((t) => t.id !== ticket.id);
  write(POOL, pool);
  write(TAKEN, [...read<string[]>(TAKEN, []).filter((id) => id !== ticket.id), ticket.id].slice(-200));
}

let flushing: Promise<void> | null = null;
/** Send every queued game the server can take now; keep the rest (offline, busy, not signed in as its owner). */
export function flushOffline(server: string | null): Promise<void> {
  if (!server) return Promise.resolve();
  flushing ??= (async () => {
    const results = read<Record<string, OfflineOutcome>>(RESULTS, {});
    let paid = false;
    for (const item of read<Pending[]>(QUEUE, [])) {
      if (item.owner !== "guest" && item.owner !== currentOwner()) continue; // the account's game waits for that account
      const drop = (outcome?: OfflineOutcome) => {
        if (outcome) results[item.ticketId] = outcome;
        write(QUEUE, read<Pending[]>(QUEUE, []).filter((p) => p.ticketId !== item.ticketId));
      };
      if (Date.now() - item.at > 9 * DAY) {
        drop({ status: "rejected", message: "오래된 경기라 보상이 반영되지 않았어요." });
        continue;
      }
      const { owner, at: _at, ...sub } = item;
      const r = await post(server, "/api/play/submit", owner, sub);
      if (r.network) break;
      if (r.ok) {
        const grants = ((r.data as { grants?: { coins?: number; gems?: number }[] }).grants ?? []);
        const coins = grants.reduce((a, g) => a + (g.coins ?? 0), 0), gems = grants.reduce((a, g) => a + (g.gems ?? 0), 0);
        drop((r.data as { reason?: string }).reason === "ok" || coins || gems ? { status: "paid", coins, gems } : { status: "capped" });
        paid = true;
        continue;
      }
      // kept: busy, merging, rate limited, flags off for now, a server error
      if (r.status === 429 || r.status >= 500 || r.code === "GUEST_MERGING" || r.code === "OFFLINE_OFF" || r.code === "UNAUTHENTICATED") continue;
      drop({ status: "rejected", message: r.code === "DUPLICATE" ? DUPLICATE_TEXT : r.message || "이 경기는 보상을 받을 수 없어요." });
    }
    const keys = Object.keys(results);
    for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete results[k];
    write(RESULTS, results);
    if (paid) window.dispatchEvent(new Event("yachtlab-session")); // wallet views reload
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Guest games go with the device key and no session; account games with the session. */
async function post(server: string, path: string, owner: string, body: Record<string, unknown>): Promise<{ ok: boolean; network?: boolean; status: number; code?: string; message?: string; data: unknown }> {
  const guestGame = owner === "guest";
  if (!guestGame && owner !== currentOwner()) return { ok: false, status: 401, code: "UNAUTHENTICATED", data: null };
  let res: Response;
  try {
    res = await fetch(server + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(guestGame ? {} : authHeader()) },
      body: JSON.stringify(guestGame ? { ...body, guestKey: guest().key } : body),
    });
  } catch {
    return { ok: false, network: true, status: 0, data: null };
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  return { ok: res.ok && !!data, status: res.status, code: data?.error?.code, message: data?.error?.message, data };
}

/** The line under a finished game's result. */
export function outcomeText(o: OfflineOutcome | null): string {
  if (!o) return "";
  if (o.status === "paid") return `오프라인 경기 보상 +${o.coins}코인${o.gems ? ` +${o.gems}보석` : ""}이 반영됐어요.`;
  if (o.status === "capped") return "오늘 오프라인 경기 보상은 모두 받았어요. 경기 기록은 저장됐어요.";
  if (o.status === "queued") return "온라인에 연결되면 이 경기 보상이 반영돼요.";
  if (o.status === "none") return "이 경기는 오프라인 보상 대상이 아니에요. 온라인에 한 번 연결된 뒤 시작한 경기부터 보상을 받을 수 있어요.";
  return o.message;
}
