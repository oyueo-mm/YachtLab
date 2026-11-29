import { AccountError, api, session } from "../identity/account-client";
import { allLocalRecords, guest, importedIds, markImported } from "../identity/local";
import type { MatchRecord } from "../identity/records";
import { allSoloRecords, mergeSoloRecords } from "../solo/storage";
import type { SoloRecord } from "../solo/records";
import { allLocalMatchRecords, LOCAL_RECORDS_EVENT, mergeLocalMatchRecords } from "../local-records/storage";
import type { LocalMatchRecord } from "../local-records/records";
import { getReplay } from "../replay-storage";
import { getMultiReplay } from "../multi-replay-storage";
import { kiboFromMultiReplay, kiboFromReplay } from "./kibo-client";
import type { Kibo } from "./kibo";

/**
 * REC-SYNC (D-263~D-266): a signed-in member's device games — AI games, 1인 플레이 and local multi-player — reach the
 * account by themselves: saved on this device the moment a game ends, sent when the server is reachable, retried
 * with back-off after a failure. No button.
 *
 * Who gets what (no mixing on a shared device):
 *  - a record played while signed in carries that account as `owner` and is sent ONLY to that account;
 *  - an untagged record (a guest game, or one from before owner tags) goes with this browser's guest key, and the
 *    server moves it only into the account that holds (or now takes) the guest link — first claim wins, the same
 *    rule as the guest wallet; refused → never retried for that account;
 *  - another account's records on this device are never sent, shown or merged.
 * Idempotent by record id on both sides: a retry after a lost reply changes nothing.
 *
 * Personal records only: the server stores them as client-reported. Coins, rewards, ratings, quests and online
 * results never come from them (offline rewards stay on the server ticket path, src/offline/rewards.ts).
 *
 * Cost (Workers Free): one request per finished game (often batched), at most MAX_REQUESTS per run, plus at most one
 * download pass per account every PULL_EVERY_MS. An older Worker without /api/me/sync answers 404: the page falls
 * back to the existing import endpoints (records and 1인 플레이 only, no kibo).
 */
export type SyncStatus = "guest" | "offline" | "synced" | "unsupported" | "error";
const STATE_KEY = "yachtlab.record-sync.v1";
const SOLO_LEGACY_KEY = "yachtlab.solo-synced.v1";
const PER_REQUEST = 150;
const KIBO_PER_REQUEST = 20;
const MAX_REQUESTS = 8;
const PULL_EVERY_MS = 10 * 60_000;
const RETRY_MS = [10_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
/** A replay is written right after its record; one missing for longer than this is treated as "this device has none". */
const KIBO_GRACE_MS = 2 * 60_000;

type State = { solo: string[]; local: string[]; kibo: string[]; noKibo: string[]; guestRefused: string[] };
const empty = (): State => ({ solo: [], local: [], kibo: [], noKibo: [], guestRefused: [] });
function readState(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as Partial<State> | null;
    const s = empty();
    if (raw) for (const k of Object.keys(s) as (keyof State)[]) if (Array.isArray(raw[k])) s[k] = raw[k]!.filter((v): v is string => typeof v === "string");
    // the 1인 플레이 sync before REC-SYNC kept its own list (one account); those ids are already on that account
    const legacy = JSON.parse(localStorage.getItem(SOLO_LEGACY_KEY) ?? "null") as { ids?: unknown } | null;
    if (Array.isArray(legacy?.ids)) s.solo = [...new Set([...s.solo, ...legacy.ids.filter((v): v is string => typeof v === "string")])];
    return s;
  } catch {
    return empty();
  }
}
function writeState(s: State) {
  const cap = (list: string[], n: number) => [...new Set(list)].slice(-n);
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({ solo: cap(s.solo, 3000), local: cap(s.local, 3000), kibo: cap(s.kibo, 6000), noKibo: cap(s.noKibo, 3000), guestRefused: cap(s.guestRefused, 50) }));
  } catch {
    /* storage full or blocked: the next run sends the same ids again (idempotent) */
  }
}

const accountOf = () => session()?.split(".")[1] ?? null;
const strip = <T extends { owner?: string; replayId?: string; guest?: true }>({ owner: _o, replayId: _r, guest: _g, ...rest }: T) => rest;

type Plan = {
  records: MatchRecord[];
  guestRecords: MatchRecord[];
  solo: SoloRecord[];
  guestSolo: SoloRecord[];
  local: LocalMatchRecord[];
  guestLocal: LocalMatchRecord[];
};
/** What this account may receive from this device and has not acknowledged yet. */
export function pendingFor(account: string, state = readState()): Plan & { guestAllowed: boolean } {
  const guestAllowed = !state.guestRefused.includes(account);
  const done = importedIds();
  const solo = new Set(state.solo);
  const local = new Set(state.local);
  const split = <T extends { owner?: string; recordId: string }>(list: T[], seen: Set<string>) => {
    const own: T[] = [], guests: T[] = [];
    for (const r of list) {
      if (seen.has(r.recordId)) continue;
      if (r.owner === account) own.push(r);
      else if (!r.owner && guestAllowed) guests.push(r);
    }
    return [own, guests] as const;
  };
  // REC-SYNC verification M-2: AI/online records got owner tags only now. An untagged record from before could have been
  // played by a signed-in member, so only records marked `guest` (saved while signed out) move by themselves; older
  // untagged ones stay with the manual link button.
  const [records, guestRecords] = split(allLocalRecords().filter((r) => r.owner || r.guest), done);
  const [soloOwn, guestSolo] = split(allSoloRecords(), solo);
  const [localOwn, guestLocal] = split(allLocalMatchRecords(), local);
  return { records, guestRecords, solo: soloOwn, guestSolo, local: localOwn, guestLocal, guestAllowed };
}

/** Kibos the server answered "record not on the account" for, this page session (sent again after a reload). */
const missingNow = new Set<string>();
type KiboItem = { recordId: string; kind: "ai" | "solo" | "local"; kibo: Kibo };
/** Kibos of records that are (or are about to be) on the account; reads this device's replay stores. */
async function collectKibos(account: string, state: State, now: number, limit: number, eligible: (id: string) => boolean): Promise<KiboItem[]> {
  const stored = new Set([...state.kibo, ...state.noKibo]);
  const out: KiboItem[] = [];
  const mine = (r: { owner?: string }) => r.owner === account || (!r.owner && !state.guestRefused.includes(account));
  const consider = async (recordId: string, kind: KiboItem["kind"], endedAt: number, read: () => Promise<Kibo | null>) => {
    // only kibos whose record is in this request or already acknowledged by the server (verification M-1)
    if (out.length >= limit || stored.has(recordId) || missingNow.has(account + ":" + recordId) || !eligible(recordId)) return;
    let kibo: Kibo | null = null;
    try {
      kibo = await read();
    } catch {
      return; // replay store unreadable now: try again next run
    }
    if (kibo) out.push({ recordId, kind, kibo });
    else if (now - endedAt > KIBO_GRACE_MS) state.noKibo.push(recordId);
  };
  for (const r of allLocalRecords()) if (r.mode === "ai" && r.endReason === "completed" && (r.owner || r.guest) && mine(r)) await consider(r.recordId, "ai", r.endedAt, async () => { const rp = await getReplay(r.recordId); return rp ? kiboFromReplay(rp) : null; });
  for (const r of allSoloRecords()) if (mine(r)) await consider(r.recordId, "solo", r.endedAt, async () => { const rp = r.replayId ? await getMultiReplay(r.replayId) : undefined; return rp ? kiboFromMultiReplay(rp) : null; });
  for (const r of allLocalMatchRecords()) if (mine(r)) await consider(r.recordId, "local", r.endedAt, async () => { const rp = await getMultiReplay(r.recordId); return rp ? kiboFromMultiReplay(rp) : null; });
  return out;
}

type SyncReply = {
  records?: { added: number; skipped: number } | { error: string };
  guestRecords?: { added: number; skipped: number } | { error: string };
  solo?: { added: number; skipped: number } | { error: string };
  guestSolo?: { added: number; skipped: number } | { error: string };
  local?: { added: number; skipped: number } | { error: string };
  guestLocal?: { added: number; skipped: number } | { error: string };
  kibo?: { stored: string[]; rejected: string[]; missing?: string[] };
  guest?: "ok" | "taken" | "deferred" | "none";
};
const ok = (r: SyncReply[keyof Plan] | undefined) => !!r && !("error" in r);

let lastPull = new Map<string, number>();
/** Pull the account's 1인 플레이 and local multi-player records onto this device (other devices' games). */
async function pull(server: string, account: string, state: State, force: boolean) {
  const now = Date.now();
  if (!force && now - (lastPull.get(account) ?? 0) < PULL_EVERY_MS) return;
  lastPull.set(account, now);
  const solo = await api<{ records: SoloRecord[] }>(server, "/api/me/solo").catch((e) => (e instanceof AccountError && e.status === 404 ? null : Promise.reject(e)));
  if (accountOf() !== account) return;
  if (solo) {
    state.solo.push(...solo.records.map((r) => r.recordId));
    writeState(state);
    mergeSoloRecords(solo.records, account);
  }
  const local = await api<{ records: unknown[] }>(server, "/api/me/local").catch((e) => (e instanceof AccountError && e.status === 404 ? null : Promise.reject(e)));
  if (accountOf() !== account || !local) return;
  state.local.push(...local.records.flatMap((r) => (r && typeof r === "object" && typeof (r as { recordId?: unknown }).recordId === "string" ? [(r as { recordId: string }).recordId] : [])));
  writeState(state);
  mergeLocalMatchRecords(local.records, account);
}

/** Old Worker (no /api/me/sync): the endpoints the manual button used. Records and 1인 플레이 only. */
async function legacyUpload(server: string, account: string, plan: Plan, state: State) {
  const g = guest().key;
  for (const [list, withGuest] of [[plan.records, false], [plan.guestRecords, true]] as const) {
    for (let i = 0; i < list.length; i += PER_REQUEST) {
      const chunk = list.slice(i, i + PER_REQUEST);
      try {
        await api(server, "/api/me/import", { body: { records: chunk.map(strip), ...(withGuest ? { guestKey: g } : {}) } });
      } catch (e) {
        if (e instanceof AccountError && e.code === "GUEST_TAKEN") {
          state.guestRefused.push(account);
          writeState(state);
          break;
        }
        throw e;
      }
      if (accountOf() !== account) return;
      markImported(chunk.map((r) => r.recordId));
    }
  }
  for (let i = 0; i < plan.solo.length; i += PER_REQUEST) {
    const chunk = plan.solo.slice(i, i + PER_REQUEST);
    await api(server, "/api/me/solo", { body: { records: chunk.map(strip) } });
    if (accountOf() !== account) return;
    state.solo.push(...chunk.map((r) => r.recordId));
    writeState(state);
  }
}

async function run(server: string, account: string, forcePull: boolean): Promise<SyncStatus> {
  const state = readState();
  let requests = 0;
  for (;;) {
    const plan = pendingFor(account, state);
    const room = { n: PER_REQUEST };
    const take = <T>(list: T[]) => { const part = list.slice(0, room.n); room.n -= part.length; return part; };
    const body = {
      records: take(plan.records), guestRecords: take(plan.guestRecords),
      solo: take(plan.solo), guestSolo: take(plan.guestSolo),
      local: take(plan.local), guestLocal: take(plan.guestLocal),
    };
    const inBody = new Set(Object.values(body).flatMap((l) => l.map((r) => r.recordId)));
    // a record sent again in this request takes its kibo along, even if the kibo came back "missing" before
    for (const id of inBody) missingNow.delete(account + ":" + id);
    const acked = importedIds();
    const solo = new Set(state.solo), local = new Set(state.local);
    const kibo = await collectKibos(account, state, Date.now(), KIBO_PER_REQUEST, (id) => inBody.has(id) || acked.has(id) || solo.has(id) || local.has(id));
    writeState(state); // "no kibo on this device" marks
    const anything = Object.values(body).some((l) => l.length) || kibo.length > 0;
    if (!anything || requests >= MAX_REQUESTS) break;
    const hasGuest = body.guestRecords.length + body.guestSolo.length + body.guestLocal.length > 0;
    requests++;
    let reply: SyncReply;
    try {
      reply = await api<SyncReply>(server, "/api/me/sync", {
        body: {
          ...(hasGuest ? { guestKey: guest().key } : {}),
          records: body.records.map(strip), guestRecords: body.guestRecords.map(strip),
          solo: body.solo.map(strip), guestSolo: body.guestSolo.map(strip),
          local: body.local.map(strip), guestLocal: body.guestLocal.map(strip),
          kibo: kibo.map(({ recordId, kind, kibo }) => ({ recordId, kind, kibo })),
        },
      });
    } catch (e) {
      if (e instanceof AccountError && e.status === 404 && e.code === "NOT_FOUND") {
        await legacyUpload(server, account, plan, state);
        return "unsupported";
      }
      throw e;
    }
    // the account may have changed while the request was in flight: nothing is marked for the new one
    if (accountOf() !== account) return "error";
    let progressed = false;
    if (ok(reply.records)) { markImported(body.records.map((r) => r.recordId)); progressed ||= body.records.length > 0; }
    if (ok(reply.guestRecords)) { markImported(body.guestRecords.map((r) => r.recordId)); progressed ||= body.guestRecords.length > 0; }
    if (ok(reply.solo)) { state.solo.push(...body.solo.map((r) => r.recordId)); progressed ||= body.solo.length > 0; }
    if (ok(reply.guestSolo)) { state.solo.push(...body.guestSolo.map((r) => r.recordId)); progressed ||= body.guestSolo.length > 0; }
    if (ok(reply.local)) { state.local.push(...body.local.map((r) => r.recordId)); progressed ||= body.local.length > 0; }
    if (ok(reply.guestLocal)) { state.local.push(...body.guestLocal.map((r) => r.recordId)); progressed ||= body.guestLocal.length > 0; }
    if (reply.guest === "taken" || reply.guest === "deferred") { state.guestRefused.push(account); progressed = true; }
    if (reply.kibo) {
      state.kibo.push(...reply.kibo.stored);
      // a kibo that does not reproduce its record is never sent again; one whose record is not there yet waits
      state.noKibo.push(...reply.kibo.rejected);
      for (const id of reply.kibo.missing ?? []) missingNow.add(account + ":" + id);
      progressed ||= reply.kibo.stored.length + reply.kibo.rejected.length > 0;
    }
    writeState(state);
    // a category the server refuses (account full, daily limit) stops this run; the next game or retry tries again
    if (!progressed) return "error";
  }
  await pull(server, account, state, forcePull);
  return "synced";
}

let running: Promise<SyncStatus> | null = null;
let again = false;
/** One sync pass now (joins a pass already running; a request during a pass runs one more pass after it). */
export function syncRecords(server: string | null, opts: { forcePull?: boolean } = {}): Promise<SyncStatus> {
  const account = accountOf();
  if (!account) return Promise.resolve("guest");
  if (!server) return Promise.resolve("offline");
  if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve("offline");
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      return await run(server, account, !!opts.forcePull);
    } catch {
      return "error" as const;
    } finally {
      running = null;
    }
  })();
  const p = running;
  void p.then(() => {
    if (again) {
      again = false;
      void syncRecords(server);
    }
  });
  return p;
}

/**
 * Start automatic sync for the page's lifetime: on start, after sign-in, when a game is saved, when the browser goes
 * back online or the tab becomes visible; failures retry with back-off (10 s → 1 h). Returns a stop function.
 */
export function startRecordSync(server: string | null): () => void {
  if (!server || typeof window === "undefined") return () => undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let pullNext = true;
  const schedule = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(go, ms);
  };
  const go = () => {
    timer = null;
    const forcePull = pullNext;
    pullNext = false;
    void syncRecords(server, { forcePull }).then((s) => {
      if (s === "error" || (s === "offline" && navigator.onLine === false)) {
        if (s === "error") schedule(RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
        if (forcePull) pullNext = true;
      } else failures = 0;
    });
  };
  const soon = () => schedule(1500);
  const signedIn = () => {
    lastPull = new Map();
    pullNext = true;
    failures = 0;
    // after the guest-wallet link of a fresh sign-in has had its turn (it runs right after the sign-in completes)
    schedule(4000);
  };
  const visible = () => document.visibilityState === "visible" && soon();
  window.addEventListener("yachtlab-session", signedIn);
  window.addEventListener("yachtlab-records", soon);
  window.addEventListener("yachtlab-solo-records", soon);
  window.addEventListener(LOCAL_RECORDS_EVENT, soon);
  window.addEventListener("online", soon);
  document.addEventListener("visibilitychange", visible);
  schedule(3000);
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener("yachtlab-session", signedIn);
    window.removeEventListener("yachtlab-records", soon);
    window.removeEventListener("yachtlab-solo-records", soon);
    window.removeEventListener(LOCAL_RECORDS_EVENT, soon);
    window.removeEventListener("online", soon);
    document.removeEventListener("visibilitychange", visible);
  };
}
