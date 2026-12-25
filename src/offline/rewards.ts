import type { Action } from "../engine";
import { authHeader, session } from "../identity/account-client";
import { credentialsFor } from "../identity/session-mode";
import { guest } from "../identity/local";
import { serverFeatures } from "../online/client";
import { OFFLINE } from "../economy/live/offline";
import { forgetGame, parkedTicketIds, savedGame, takeOver, type ResumeSlot } from "../local-records/resume";
import { tr } from "../i18n/tm";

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
 *
 * BUG-SEED (NEXT-2 §2.1, D-310): one ticket seeds at most ONE game. Before, an unfinished game left its
 * ticket in the pool, so the next game (a restart, a rematch, a reload) took the same ticket and rolled
 * the same dice. Now a ticket is claimed by the game that starts on it:
 *  - finished: queued for the server and spent (as before);
 *  - left before the first roll: the claim is dropped and the ticket goes back to the pool (nothing seen);
 *  - left after the first roll (restart, leaving the screen, reload / closing the tab): abandoned. It is
 *    never used again on this device and the server is asked to retire it (`/api/play/release`), which
 *    frees its slot so the pool can be refilled within the daily issuance budget (verification C-1:
 *    unfinished tickets must not block the pool for the ticket lifetime);
 *  - a game kept on screen (the app's suspend/return, a background match) keeps its claim and its seed;
 *  - a game saved for resuming (RESUME-1, AI, one-device and solo games) keeps its claim too, across reloads: the same game
 *    goes on with the same ticket. Discarding the saved game gives the ticket up as above.
 * Another tab's claim is respected; a claim nobody touched for `STALE` is treated as abandoned.
 * With no free ticket the game plays on a fresh local seed and earns nothing (`noTicketOutcome`).
 */
export type OfflineMode = "ai" | "solo" | "local";
type Ticket = { id: string; seed: number; expiresAt: number };
export type HeldTicket = { owner: string; id: string; seed: number };
/** `difficulty` (OFF-O3): the AI difficulty 0 매우 쉬움 … 4 매우 어려움 of an AI game. */
type Pending = { owner: string; ticketId: string; mode: OfflineMode; players: number; seat?: number; difficulty?: number; actions: Action[]; at: number };
/** A game on this device holds the ticket (`tab`: the page that started it; `started`: dice were rolled). */
type Claim = { owner: string; tab: string; at: number; started: boolean; expiresAt: number };
/** An abandoned ticket the server has not been told about yet. */
type Release = { owner: string; ticketId: string; expiresAt: number };
export type OfflineOutcome =
  | { status: "paid"; coins: number; gems: number }
  | { status: "capped" }
  | { status: "queued" }
  /** `reason`: "connect" — no ticket was ever fetched on this device; "spent" — none was free when the game started. */
  | { status: "none"; reason?: "connect" | "spent" }
  | { status: "rejected"; message: string };

const POOL = "yachtlab.offline.tickets.v1";
const TAKEN = "yachtlab.offline.taken.v1";
const QUEUE = "yachtlab.offline.queue.v1";
const RESULTS = "yachtlab.offline.results.v1";
const CLAIMS = "yachtlab.offline.claims.v1";
const RELEASES = "yachtlab.offline.release.v1";
/** Set once a ticket request succeeded on this device (tells "never connected" from "none free"). */
const FETCHED = "yachtlab.offline.fetched.v1";
/** A claim of another page that nobody touched this long belongs to a game that is gone (reload without pagehide, a killed app). */
export const STALE = 6 * 3_600_000;
const TOUCH_EVERY = 60_000;
/** This page load. Claims are per page: a reload starts with none. */
const TAB = (() => {
  try {
    return crypto.getRandomValues(new Uint32Array(2)).join("-");
  } catch {
    return String(Math.random()).slice(2);
  }
})();
const DAY = 86_400_000;
const duplicateText = () => tr("이 경기의 티켓은 이미 다른 경기에 쓰였어요. 이번 경기는 보상 없이 기록만 저장됐어요.");
/** D-602 (verification L-2): the server already counted this very game (a retried or raced send) — not a lost reward. */
const alreadyText = () => tr("이미 반영된 경기예요. 경기 기록은 저장됐어요.");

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

/** Tickets of `owner` a new game may use now: not expired soon, not finished, not claimed by any game. */
function freeTickets(owner: string, now: number): Ticket[] {
  const taken = new Set(read<string[]>(TAKEN, []));
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  return (read<Record<string, Ticket[]>>(POOL, {})[owner] ?? []).filter((t) => t.expiresAt > now + 60_000 && !taken.has(t.id) && !claims[t.id]);
}

/**
 * The ticket a new game would use, WITHOUT claiming it (safe inside a React state initializer, which may
 * run twice). The game claims it with `claimTicket` once mounted.
 */
export function peekTicket(server: string | null): HeldTicket | null {
  if (!server) return null;
  const owner = currentOwner();
  const t = freeTickets(owner, Date.now())[0];
  return t ? { owner, id: t.id, seed: t.seed } : null;
}

/** Reserve `ticket` for the game of this page. False: another page (tab) has it, or it was finished or retired. */
export function claimTicket(ticket: HeldTicket): boolean {
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  const held = claims[ticket.id];
  if (held) return held.tab === TAB;
  if (read<string[]>(TAKEN, []).includes(ticket.id)) return false;
  const t = (read<Record<string, Ticket[]>>(POOL, {})[ticket.owner] ?? []).find((x) => x.id === ticket.id);
  if (!t) return false;
  claims[ticket.id] = { owner: ticket.owner, tab: TAB, at: Date.now(), started: false, expiresAt: t.expiresAt };
  write(CLAIMS, claims);
  // two tabs claiming in the same instant: the last write wins, the other one sees it and gives up
  return read<Record<string, Claim>>(CLAIMS, {})[ticket.id]?.tab === TAB;
}

/** Take and claim one free ticket of the current owner (or null: the game is played on a local seed and not rewarded). */
export function takeTicket(server: string | null): HeldTicket | null {
  if (!server) return null;
  void refillTickets(server);
  for (let i = 0; i < 3; i++) {
    const t = peekTicket(server);
    if (!t) return null;
    if (claimTicket(t)) return t;
  }
  return null;
}

/** The game on `ticket` rolled (or is still being played): mark it started and keep the claim fresh. */
export function touchTicket(ticket: HeldTicket | null) {
  if (!ticket) return;
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  const c = claims[ticket.id];
  if (!c || c.tab !== TAB) return;
  const now = Date.now();
  if (c.started && now - c.at < TOUCH_EVERY) return;
  claims[ticket.id] = { ...c, started: true, at: now };
  write(CLAIMS, claims);
}

/**
 * The game on `ticket` ends without finishing (restart, rematch from a game in progress, leaving, reload).
 * Before the first roll the ticket goes back to the pool; after it, the ticket is retired for good.
 */
export function leaveTicket(ticket: HeldTicket | null) {
  if (!ticket) return;
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  const c = claims[ticket.id];
  if (!c || c.tab !== TAB) return;
  dropClaim(ticket.id, c);
}

function dropClaim(id: string, c: Claim) {
  if (parkedTicketIds().has(id)) return; // RESUME-1: the game is saved and goes on with this ticket
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  delete claims[id];
  write(CLAIMS, claims);
  if (c.started) retire({ owner: c.owner, id, seed: 0 }, c.expiresAt);
}

/** RESUME-1: the saved game on `ticket` is resumed by this page. False: the ticket was finished, retired or has expired. */
export function adoptTicket(ticket: HeldTicket): boolean {
  if (read<string[]>(TAKEN, []).includes(ticket.id)) return false;
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  const expiresAt = claims[ticket.id]?.expiresAt ?? (read<Record<string, Ticket[]>>(POOL, {})[ticket.owner] ?? []).find((t) => t.id === ticket.id)?.expiresAt;
  if (!expiresAt || expiresAt <= Date.now()) return false;
  claims[ticket.id] = { owner: ticket.owner, tab: TAB, at: Date.now(), started: true, expiresAt };
  write(CLAIMS, claims);
  return true;
}

/** RESUME-1: throw the saved game of `slot` away (a new game was started instead) and give its ticket up. */
export function discardSaved(slot: ResumeSlot) {
  const saved = savedGame(slot, currentOwner());
  if (!saved) return;
  takeOver(saved.id);
  forgetGame(slot, saved.id);
  const t = saved.ticket;
  if (!t) return;
  const c = read<Record<string, Claim>>(CLAIMS, {})[t.id];
  if (c) dropClaim(t.id, c);
}

/** Never use this ticket again here, and tell its server (with the next flush) that it is void. */
function retire(ticket: HeldTicket, expiresAt: number) {
  spend(ticket);
  write(RELEASES, [...read<Release[]>(RELEASES, []).filter((r) => r.ticketId !== ticket.id), { owner: ticket.owner, ticketId: ticket.id, expiresAt }]);
}

/** Claims of other pages left untouched for `STALE`, and expired claims, are cleared (started ones retired). */
function sweepClaims(now: number) {
  for (const [id, c] of Object.entries(read<Record<string, Claim>>(CLAIMS, {}))) {
    if (c.expiresAt <= now) {
      const claims = read<Record<string, Claim>>(CLAIMS, {});
      delete claims[id];
      write(CLAIMS, claims);
    } else if (c.tab !== TAB && now - c.at > STALE) dropClaim(id, c);
  }
}

/** The page goes away for good (reload, tab closed, navigation without the back-forward cache): its games are over. */
function onPageHide(e: PageTransitionEvent) {
  if (e.persisted) return; // kept in the back-forward cache: the game may come back as it was
  for (const [id, c] of Object.entries(read<Record<string, Claim>>(CLAIMS, {}))) if (c.tab === TAB) dropClaim(id, c);
}
if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("pagehide", onPageHide);

/** What to say when a finished game had no ticket while rewards are on. */
export function noTicketOutcome(): OfflineOutcome {
  return { status: "none", reason: read<number>(FETCHED, 0) ? "spent" : "connect" };
}

/** One line for a confirm dialog that would end the game on `ticket` (empty when nothing is lost). */
export function leaveNote(ticket: HeldTicket | null): string {
  if (!ticket) return "";
  const c = read<Record<string, Claim>>(CLAIMS, {})[ticket.id];
  return c?.tab === TAB && c.started ? tr(" 이 경기의 오프라인 보상 티켓은 사용한 것으로 처리돼요.") : "";
}

/** `leaveNote` for whichever game of this page is in progress (the app's "leave the game?" dialog). */
export function pageLeaveNote(): string {
  const parked = parkedTicketIds();
  const c = Object.entries(read<Record<string, Claim>>(CLAIMS, {})).find(([id, x]) => x.tab === TAB && x.started && !parked.has(id));
  return c ? tr(" 이 경기의 오프라인 보상 티켓은 사용한 것으로 처리돼요.") : "";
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
    sweepClaims(Date.now());
    await sendReleases(server); // retired tickets first, so the server counts their slots as free
    if (freeTickets(owner, Date.now()).length >= 3) return;
    const r = await post(server, "/api/play/tickets", owner, {});
    if (!r.ok || !Array.isArray((r.data as { tickets?: unknown }).tickets)) return;
    write(FETCHED, Date.now());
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

/**
 * Tell the server which tickets were abandoned (it voids them: never paid, slot freed). Kept while the
 * server cannot take it (offline, an older Worker without the route, another account's ticket) until expiry.
 */
async function sendReleases(server: string) {
  const now = Date.now();
  const all = read<Release[]>(RELEASES, []).filter((r) => r.expiresAt > now);
  write(RELEASES, all);
  for (const owner of [...new Set(all.map((r) => r.owner))]) {
    if (owner !== "guest" && owner !== currentOwner()) continue;
    const ids = all.filter((r) => r.owner === owner).map((r) => r.ticketId).slice(0, RELEASE_BATCH);
    const r = await post(server, "/api/play/release", owner, { ticketIds: ids });
    if (r.network) return;
    // done, or the server will never take these ids (bad request): forget them; otherwise keep for later
    if (r.ok || r.status === 400) write(RELEASES, read<Release[]>(RELEASES, []).filter((x) => !ids.includes(x.ticketId)));
  }
}
const RELEASE_BATCH = 20;

/** Queue a finished game played on `ticket` and try to send it now. */
export async function submitOfflineGame(server: string | null, ticket: HeldTicket, game: { mode: OfflineMode; players: number; seat?: number; difficulty?: number; actions: readonly Action[] }): Promise<OfflineOutcome> {
  // C-3: the same ticket finished twice (two tabs): only the first game can be paid, never show its reward again
  if (read<string[]>(TAKEN, []).includes(ticket.id)) return { status: "rejected", message: duplicateText() };
  const claims = read<Record<string, Claim>>(CLAIMS, {});
  delete claims[ticket.id];
  write(CLAIMS, claims);
  spend(ticket);
  const item: Pending = { owner: ticket.owner, ticketId: ticket.id, mode: game.mode, players: game.players, ...(game.mode === "ai" ? { seat: game.seat ?? 0, difficulty: game.difficulty ?? 0 } : {}), actions: compactActions(game.actions), at: Date.now() };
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
        drop({ status: "rejected", message: tr("오래된 경기라 보상이 반영되지 않았어요.") });
        continue;
      }
      const { owner, at: _at, ...sub } = item;
      const r = await post(server, "/api/play/submit", owner, sub);
      if (r.network) break;
      if (r.ok) {
        const grants = ((r.data as { grants?: { coins?: number; gems?: number }[] }).grants ?? []);
        const coins = grants.reduce((a, g) => a + (g.coins ?? 0), 0), gems = grants.reduce((a, g) => a + (g.gems ?? 0), 0);
        const reason = (r.data as { reason?: string }).reason;
        // D-602: a ticket the wallet already counted ("duplicate") is not a capped day
        drop(reason === "duplicate" && !coins && !gems ? { status: "rejected", message: alreadyText() } : reason === "ok" || coins || gems ? { status: "paid", coins, gems } : { status: "capped" });
        paid = true;
        continue;
      }
      // kept: busy, merging, rate limited, flags off for now, a server error
      if (r.status === 429 || r.status >= 500 || r.code === "GUEST_MERGING" || r.code === "OFFLINE_OFF" || r.code === "UNAUTHENTICATED") continue;
      drop({ status: "rejected", message: r.code === "DUPLICATE" ? alreadyText() : r.message || tr("이 경기는 보상을 받을 수 없어요.") });
    }
    const keys = Object.keys(results);
    for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete results[k];
    write(RESULTS, results);
    if (paid) window.dispatchEvent(new Event("yachtlab-session")); // wallet views reload
    await sendReleases(server);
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
      ...(guestGame ? {} : credentialsFor(server)),
    });
  } catch {
    return { ok: false, network: true, status: 0, data: null };
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  return { ok: res.ok && !!data, status: res.status, code: data?.error?.code, message: data?.error?.message, data };
}

/**
 * The line under a finished game's result. BUG-OFFLINE-PROGRESS (D-602): it also says what the server-checked game
 * moved besides coins (play-count quests, play days, "matches played" achievements) and why a game without a ticket
 * moved none of them.
 */
export function outcomeText(o: OfflineOutcome | null): string {
  if (!o) return "";
  if (o.status === "paid") return tr("오프라인 경기 보상 +{coins}코인{p1}이 반영됐어요. 경기 수 퀘스트와 경기 완료 업적(하루 반영 한도 안)도 함께 올랐어요.", { coins: o.coins, p1: o.gems ? tr(" +{gems}보석", { gems: o.gems }) : "" });
  if (o.status === "capped") return tr("오늘 오프라인 경기 보상은 모두 받았어요. 경기 수 퀘스트 진행과 경기 기록은 반영됐어요.");
  if (o.status === "queued") return tr("온라인에 연결되면 이 경기 보상과 경기 수 퀘스트·업적 진행이 반영돼요.");
  if (o.status === "none")
    return o.reason === "spent"
      ? tr("보상 티켓 없이 시작한 경기라 코인·퀘스트·업적에는 반영되지 않았어요. 지금 쓸 수 있는 티켓이 없어요(중간에 그만두거나 다시 시작한 경기도 티켓을 1장 써요). 티켓은 온라인에 연결돼 있을 때 하루 최대 ") + OFFLINE.ticketsPerDay + tr("장까지 받아요.")
      : tr("이 경기는 코인·퀘스트·업적에 반영되지 않아요. 온라인에 한 번 연결된 뒤 시작한 경기부터 반영돼요.");
  return o.message;
}

/**
 * BUG-OFFLINE-PROGRESS (D-602): the personal-record line of a finished offline AI game. The win/loss is saved on this
 * device at once (and reaches a signed-in account by the record sync); win, score and hand quests and achievements
 * are not moved by offline games under the current policy (the dice seed is known before play), which the line says
 * instead of leaving a "1승" quest silently unchanged.
 */
export function aiRecordNote(outcome: "win" | "loss" | "draw", signedIn: boolean, rewards: boolean): string {
  const saved = tr("{p0}가 개인 전적에 저장됐어요{p1}.", { p0: outcome === "win" ? tr("승리") : outcome === "loss" ? tr("패배") : tr("무승부"), p1: signedIn ? tr("(계정에도 자동 저장)") : "" });
  return rewards ? tr("{saved} 승리·점수·족보 퀘스트와 업적은 온라인 경기에서만 올라가요.", { saved }) : saved;
}
