import { b64u, openJson, sealJson } from "./seal";

/**
 * DOMAIN-2 (D-694): move this browser's `yachtlab.*` data to the site's new origin.
 *
 * Out (old origin): collect → encrypt → park the ciphertext on the game server → redirect with the key in `#move=`.
 * In (new origin): read `#move=` before the app starts → take the ciphertext (the server deletes it) → decrypt → write
 * only the keys that are not there yet. The old origin's data is never deleted, so a failed or repeated move loses
 * nothing, and a failed move simply leaves the player on the old address, working as before.
 */

export type StorageLike = Pick<Storage, "length" | "key" | "getItem" | "setItem">;
export type HistoryLike = { state: unknown; replaceState(state: unknown, title: string, url: string): void };
export type LocationLike = { origin: string; pathname: string; search: string; hash: string; replace(url: string): void };
export type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; cache?: "no-store"; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export const MOVED_KEY = "yachtlab.moved.v1";
export const BACKUP_KEY = "yachtlab.moved.backup.v1";
export const MOVE_VERSION = 1;
/** Keys that are not moved: the admin console's own, the move's own notes, and the sign-in session. */
const NEVER = /^(?:yachtlab\.admin\.|yachtlab\.moved\.|yachtlab\.session\.v1$|yachtlab\.login\.)/;
const KEY_SHAPE = /^yachtlab[.-][A-Za-z0-9._:-]{1,120}$/;
const MAX_ITEMS = 300;
const MAX_VALUE = 1_500_000;
const MAX_TOTAL = 6_000_000;
const HASH_SHAPE = /^#[A-Za-z0-9_=&.%-]{0,200}$/;
const MOVE_HASH = /^#move=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const ID_SHAPE = /^[A-Za-z0-9_-]{22}$/;

/**
 * Saved replays live in IndexedDB (`YachtLabReplays`, `YachtLabMultiReplays`, `YachtLab13Replays`), not in localStorage. They travel in
 * extra encrypted blobs ("parts") sealed under the same key; the main blob lists the parts' ids. The server keeps
 * at most 5 blobs per sender (worker/src/move.ts), so at most MAX_PARTS parts + the main blob. A part stays below
 * PART_BLOB characters so the server (900,000) accepts it; replays that cannot fit make the move stay (never partial).
 */
/** `t13`: 13-cell replays (`YachtLab13Replays`, YachtLab-13-v1); absent from older senders. */
export type ReplayRows = { replays: unknown[]; multi: unknown[]; t13?: unknown[] };
export const MAX_PARTS = 4;
const PART_BLOB = 850_000;
type PartRow = { k: "r" | "m" | "t"; row: unknown };

/**
 * The sign-in session is deliberately not moved: a link could otherwise plant someone else's session in a browser
 * that opens it. After a move the player taps Google sign-in once; the account, coins and records are on the server.
 */
export const isMovableKey = (key: string): boolean => KEY_SHAPE.test(key) && !NEVER.test(key);

/**
 * Every movable key with its value, plus the keys that could not be included (too large, or past the item/total
 * limits). A move that would leave any of them behind must not happen (runOutbound stays on the old address).
 */
export function collectAll(storage: StorageLike): { items: Record<string, string>; skipped: string[] } {
  const items: Record<string, string> = {};
  const skipped: string[] = [];
  let total = 0;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !isMovableKey(key)) continue;
      const value = storage.getItem(key);
      if (value === null) continue;
      if (value.length > MAX_VALUE || total + key.length + value.length > MAX_TOTAL || Object.keys(items).length >= MAX_ITEMS) {
        skipped.push(key);
        continue;
      }
      total += key.length + value.length;
      items[key] = value;
    }
  } catch {
    /* storage blocked: nothing to move */
  }
  return { items, skipped };
}
export const collect = (storage: StorageLike): Record<string, string> => collectAll(storage).items;

const RECORD_KEYS = ["yachtlab.records.v1", "yachtlab.solo-records.v1", "yachtlab.local-records.v1"];
/**
 * A browser that has not recorded any game yet. Its own guest identity and settings were only just created, so when
 * the old address hands over the player's real ones they win (the replaced values are kept in the backup key);
 * a browser that already has games keeps what it has.
 */
export function isFreshProfile(storage: Pick<StorageLike, "getItem">): boolean {
  try {
    return RECORD_KEYS.every((key) => {
      const raw = storage.getItem(key);
      if (raw === null || raw === "") return true;
      const list = JSON.parse(raw) as unknown;
      return Array.isArray(list) && list.length === 0;
    });
  } catch {
    return false;
  }
}

export type Applied = { written: number; same: number; conflicts: string[]; replaced: string[]; failed: number };
/** Write keys that are absent; keep what the new origin already has (it is newer) and remember the old value of a conflict. */
export function applyItems(storage: StorageLike, items: Record<string, unknown>, options: { preferIncoming?: boolean } = {}): Applied {
  const result: Applied = { written: 0, same: 0, conflicts: [], replaced: [], failed: 0 };
  const backup: Record<string, string> = {};
  const replaced: Record<string, string> = {};
  let count = 0;
  let total = 0;
  for (const [key, value] of Object.entries(items)) {
    if (typeof value !== "string" || !isMovableKey(key) || value.length > MAX_VALUE) continue;
    if (++count > MAX_ITEMS || (total += key.length + value.length) > MAX_TOTAL) break;
    try {
      const have = storage.getItem(key);
      if (have === null) {
        storage.setItem(key, value);
        result.written++;
      } else if (have === value) result.same++;
      else if (options.preferIncoming) {
        replaced[key] = have; // the fresh browser's own value is kept in the backup, the player's real one is applied
        storage.setItem(key, value);
        result.replaced.push(key);
      } else {
        result.conflicts.push(key);
        backup[key] = value;
      }
    } catch {
      result.failed++;
    }
  }
  try {
    if (result.conflicts.length || result.replaced.length) {
      // A second move into the same browser adds to the backup instead of overwriting the first one's values.
      let before: { items?: Record<string, string>; replaced?: Record<string, string> } = {};
      try {
        before = JSON.parse(storage.getItem(BACKUP_KEY) ?? "{}") ?? {};
      } catch {
        before = {};
      }
      const mergedReplaced = { ...(before.replaced ?? {}), ...replaced };
      storage.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), items: { ...(before.items ?? {}), ...backup }, ...(Object.keys(mergedReplaced).length ? { replaced: mergedReplaced } : {}) }));
    }
  } catch {
    /* the backup is best effort */
  }
  return result;
}

export const parseMoveHash = (hash: string): { id: string; key: string } | null => {
  const m = MOVE_HASH.exec(hash);
  return m ? { id: m[1], key: m[2] } : null;
};

const call = async (fetcher: FetchLike, server: string, path: string, body: unknown, ms = 8000) => {
  const ctl = typeof AbortController === "undefined" ? null : new AbortController();
  const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
  try {
    return await fetcher(server + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", ...(ctl ? { signal: ctl.signal } : {}) });
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/* ---------------------------------------------------------------- out ---------------------------------------------------------------- */

export type OutboundDeps = {
  /** The game server (CORS allows this origin). */
  server: string | null;
  /** Where the site now lives, e.g. `https://yachtdicelab.app/`. */
  target: string;
  /** This build's base path, e.g. `/YachtLab/`. */
  base: string;
  storage: StorageLike;
  location: LocationLike;
  fetch: FetchLike;
  now?: () => number;
  /** Called right before leaving: lets the browser send this page's path as the referrer (see `cameFromOldSite`). */
  beforeLeave?: () => void;
  /** The saved replays of this browser (IndexedDB). Throwing keeps the player here: a replay that cannot be read must not be left behind unnoticed. */
  readReplays?: () => Promise<ReplayRows>;
};

/** Seal replay rows into parts of at most PART_BLOB characters, splitting a part in half until it fits. */
export async function sealParts(rows: PartRow[], keyText: string): Promise<string[]> {
  if (!rows.length) return [];
  const sealed = await sealJson({ v: MOVE_VERSION, rows }, keyText);
  if (sealed.blob.length <= PART_BLOB) return [sealed.blob];
  if (rows.length === 1) throw new Error("replay too large");
  const mid = Math.ceil(rows.length / 2);
  return [...(await sealParts(rows.slice(0, mid), keyText)), ...(await sealParts(rows.slice(mid), keyText))];
}

/** The same page on the new site: the base path is dropped, query and (when nothing moves) hash are kept. */
export function destination(target: string, base: string, loc: Pick<LocationLike, "pathname" | "search">): string {
  const t = new URL(target);
  const rest = loc.pathname.startsWith(base) ? loc.pathname.slice(base.length) : "";
  return t.origin + t.pathname.replace(/\/?$/, "/") + rest + loc.search;
}

/**
 * Move to the new address when it is reachable. Returns "moved" after starting the redirect (the page is going
 * away) or "stay" when this page should simply keep running: unreachable target, server refused, nothing safe to do.
 */
export async function runOutbound(d: OutboundDeps): Promise<"moved" | "stay"> {
  try {
    const targetUrl = new URL(d.target);
    if (!d.server || targetUrl.origin === d.location.origin) return "stay";
    // A sign-in that just came back to this page finishes here (its pending state is in this origin's sessionStorage).
    if (/^#login(?:-error)?=/.test(d.location.hash)) return "stay";
    // The new site must answer before anything is parked or sent.
    const alive = await d.fetch(new URL("version.json", targetUrl).href, { cache: "no-store", ...(typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(6000) } : {}) });
    if (!alive.ok) return "stay";
    const dest = destination(d.target, d.base, d.location);
    // This page is never a relay for someone else's `#move=` link (B1): such a fragment is dropped, not forwarded.
    const hash = /^#move/.test(d.location.hash) ? "" : d.location.hash;
    const { items, skipped } = collectAll(d.storage);
    if (skipped.length) return "stay"; // part of the data cannot travel: stay where all of it is, never move with a partial copy
    const saved = d.readReplays ? await d.readReplays() : { replays: [], multi: [] };
    const partRows: PartRow[] = [...saved.replays.map((row) => ({ k: "r" as const, row })), ...saved.multi.map((row) => ({ k: "m" as const, row })), ...(saved.t13 ?? []).map((row) => ({ k: "t" as const, row }))];
    if (!Object.keys(items).length && !partRows.length) {
      d.beforeLeave?.();
      d.location.replace(dest + hash);
      return "moved";
    }
    // One key for every blob of this move. Parts are parked first; the main blob names them.
    const keyText = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const blobs = await sealParts(partRows, keyText);
    if (blobs.length > MAX_PARTS) return "stay";
    const park = async (blob: string): Promise<string | null> => {
      const res = await call(d.fetch, d.server as string, "/api/move", { blob });
      if (!res.ok) return null;
      const id = ((await res.json()) as { id?: unknown }).id;
      return typeof id === "string" && ID_SHAPE.test(id) ? id : null;
    };
    const parts: string[] = [];
    for (const blob of blobs) {
      const partId = await park(blob);
      if (!partId) return "stay";
      parts.push(partId);
    }
    const sealed = await sealJson({ v: MOVE_VERSION, at: (d.now ?? Date.now)(), from: d.location.origin, hash: HASH_SHAPE.test(hash) ? hash : "", items, ...(parts.length ? { parts } : {}) }, keyText);
    const id = await park(sealed.blob);
    if (!id) return "stay";
    d.beforeLeave?.();
    d.location.replace(`${dest}#move=${id}.${sealed.key}`);
    return "moved";
  } catch {
    return "stay";
  }
}

/* ---------------------------------------------------------------- in ---------------------------------------------------------------- */

export type InboundDeps = {
  /**
   * True when this navigation demonstrably came from the old address (its origin is the page's referrer).
   * Anything else — a link someone sent, a page with no referrer — is not trusted: the player must say yes first,
   * because the data includes the guest key, which proves ownership of the guest wallet (B1).
   */
  trusted: boolean;
  /** Ask the player (only called when `trusted` is false). */
  confirm: () => Promise<boolean>;
  server: string | null;
  storage: StorageLike;
  location: Pick<LocationLike, "pathname" | "search" | "hash">;
  history: HistoryLike;
  fetch: FetchLike;
  now?: () => number;
  /** Saves handed-over replays into IndexedDB; never replaces a replay this browser already has. */
  writeReplays?: (rows: ReplayRows) => Promise<{ written: number; same: number; invalid: number }>;
};
export type InboundResult = "none" | "applied" | "gone" | "failed" | "declined";

/** Take data handed over by the old origin (`#move=…`). Runs before the app starts, so nothing is created first. */
export async function runInbound(d: InboundDeps): Promise<InboundResult> {
  const found = parseMoveHash(d.location.hash);
  if (!found) return "none";
  const clean = (hash = "") => {
    try {
      d.history.replaceState(d.history.state, "", d.location.pathname + d.location.search + hash);
    } catch {
      /* ignore */
    }
  };
  clean(); // the key leaves the address bar at once, whatever happens next
  if (!d.server) return "failed";
  try {
    // Before anything is taken from the server: an untrusted link needs the player's own yes (B1).
    if (!d.trusted && !(await d.confirm())) return "declined";
    const res = await call(d.fetch, d.server, "/api/move/take", { id: found.id });
    if (!res.ok) return res.status === 404 ? "gone" : "failed";
    const blob = ((await res.json()) as { blob?: unknown }).blob;
    if (typeof blob !== "string") return "failed";
    const payload = (await openJson(blob, found.key)) as { v?: unknown; from?: unknown; hash?: unknown; items?: unknown };
    if (payload?.v !== MOVE_VERSION || typeof payload.items !== "object" || payload.items === null || Array.isArray(payload.items)) return "failed";
    const applied = applyItems(d.storage, payload.items as Record<string, unknown>, { preferIncoming: d.trusted && isFreshProfile(d.storage) });
    // Replays come after the essentials are in place; a part that is gone or damaged is reported, and the old address still has every replay.
    const rows: ReplayRows = { replays: [], multi: [], t13: [] };
    let replaysFailed = false;
    const partIds = Array.isArray((payload as { parts?: unknown }).parts) ? ((payload as { parts: unknown[] }).parts.filter((x): x is string => typeof x === "string" && ID_SHAPE.test(x)).slice(0, MAX_PARTS)) : [];
    for (const partId of partIds) {
      try {
        const got = await call(d.fetch, d.server, "/api/move/take", { id: partId });
        const partBlob = got.ok ? ((await got.json()) as { blob?: unknown }).blob : null;
        if (typeof partBlob !== "string") throw new Error("part gone");
        const part = (await openJson(partBlob, found.key)) as { v?: unknown; rows?: unknown };
        if (part?.v !== MOVE_VERSION || !Array.isArray(part.rows)) throw new Error("bad part");
        for (const r of part.rows as PartRow[]) (r?.k === "m" ? rows.multi : r?.k === "t" ? rows.t13! : rows.replays).push(r?.row);
      } catch {
        replaysFailed = true;
      }
    }
    let replaysWritten = 0;
    if ((rows.replays.length || rows.multi.length || rows.t13!.length) && d.writeReplays) {
      try {
        const w = await d.writeReplays(rows);
        replaysWritten = w.written;
        if (w.invalid) replaysFailed = true;
      } catch {
        replaysFailed = true;
      }
    }
    try {
      d.storage.setItem(MOVED_KEY, JSON.stringify({ at: (d.now ?? Date.now)(), from: typeof payload.from === "string" ? payload.from.slice(0, 100) : "", written: applied.written, replaced: applied.replaced.length, conflicts: applied.conflicts.length, failed: applied.failed, replays: replaysWritten, ...(replaysFailed ? { replaysFailed: true } : {}) }));
    } catch {
      /* the note is best effort */
    }
    if (typeof payload.hash === "string" && HASH_SHAPE.test(payload.hash) && !/^#(?:move|login)/.test(payload.hash)) clean(payload.hash);
    return "applied";
  } catch {
    return "failed";
  }
}

/**
 * Pages that may hand data over without asking: the old site's own pages, by origin AND path. The old address is a
 * GitHub "user site" origin shared with every other repository of that account, so the origin alone is not a boundary;
 * the move build makes the browser send its full address as the referrer (`beforeLeave`), and only addresses under
 * this path count. A referrer with no path (older builds, stripped by a privacy setting) simply asks the player.
 */
export const MOVE_SOURCES: readonly string[] = ["https://oyueo-mm.github.io/YachtLab/"];
const LOOPBACK = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/;

/** Did this navigation come from the old address? `referrer` is document.referrer (empty when stripped). */
export function cameFromOldSite(referrer: string, here: string, sources: readonly string[] = MOVE_SOURCES): boolean {
  try {
    const u = new URL(referrer);
    const from = u.origin + u.pathname;
    if (sources.some((src) => from.startsWith(src))) return true;
    // local development and tests only: loopback to loopback (a deployed site is never on loopback)
    return LOOPBACK.test(u.origin) && LOOPBACK.test(here) && u.origin !== here;
  } catch {
    return false;
  }
}
