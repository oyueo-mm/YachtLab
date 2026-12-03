import { categories, bonus, type Card } from "../engine";
import { session } from "../identity/account-client";
import { readAttribution } from "./attribution";
import { collectEnv, observePerf, startScreens, trackVisibility } from "./screen-stats";
import {
  CLIENT_METRICS, STAT_LIMITS, STAT_METRICS, pairBucket, screenTimeBucket, dayNumber, deviceBucket, durationBucket, keyCap, kstDay, langBucket, playersBucket, sanitizeBatch, scoreBucket, sinceBucket,
  statKey, utmPart, validKey, UTM_MEDIUMS, type StatBatch, type StatMode, type STAT_FEATURES, type STAT_OUTCOMES,
} from "./play-stats-contract";

/**
 * ANALYTICS-2 (D-610~D-619) — the device side of client-reported play statistics.
 *
 *  - OFF unless the server reports `playStats: true` in /api/features (Worker `PLAY_STATS`, off until LEGAL-1 and the
 *    OWNER approve, D-614) AND the player has not chosen "이용 통계 보내지 않기" in settings. While off nothing is
 *    recorded, not even on this device.
 *  - Nothing is an event log: each call adds 1 (or n) to a counter of the KST day (play-stats-contract.ts). The queue
 *    holds counters only, keeps at most 14 days (older days are discarded unsent) and STAT_LIMITS.batchKeys keys.
 *  - Sending: one POST /api/stats with every pending day, at most once per FLUSH_GAP_MS, when the page is hidden, and
 *    when the browser comes back online. The batch id is fixed BEFORE the first attempt and kept until the server
 *    accepts it, so a retry after a lost answer is counted once (the server remembers batch ids, D-615).
 *  - Opting out (or the server turning the flag off) clears the queue.
 */
const KEY = "yachtlab.playstats.v1";
const FLUSH_GAP_MS = 5 * 60_000;
/** Even a forced flush (page hidden, back online) waits this long after the previous one. */
const FORCE_GAP_MS = 30_000;
/** A frozen batch older than this is dropped (server keeps batch ids 3 days; D-615). */
const INFLIGHT_MAX_MS = 2 * 86_400_000;
type Counts = Record<string, Record<string, number>>;
type State = {
  /** Server said on (time of the last answer); null = off / unknown → record nothing. */
  enabled: boolean;
  /** KST day of this browser's first visit while enabled (retention buckets; never sent as a date). */
  first: string | null;
  /** KST day of the last counted visit. */
  lastVisit: string | null;
  pending: Counts;
  /** The batch being sent: frozen counters + id, kept until the server accepts it. */
  inflight: StatBatch | null;
  /** When the frozen batch was made: after INFLIGHT_MAX_MS it is dropped unsent (the server forgets batch ids after 3 days, so a later retry could count twice). */
  inflightAt: number;
  lastFlush: number;
};
const empty = (): State => ({ enabled: false, first: null, lastVisit: null, pending: {}, inflight: null, inflightAt: 0, lastFlush: 0 });

function read(): State {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null") as Partial<State> | null;
    if (!raw || typeof raw !== "object") return empty();
    const pending: Counts = {};
    for (const [day, counts] of Object.entries(raw.pending ?? {})) {
      if (typeof counts !== "object" || counts === null) continue;
      for (const [k, v] of Object.entries(counts)) if (validKey(k) && Number.isInteger(v) && v > 0) (pending[day] ??= {})[k] = Math.min(v, keyCap(k));
    }
    const inflight = raw.inflight ? sanitizeBatch(raw.inflight, Date.now()) : null;
    return { enabled: raw.enabled === true, first: typeof raw.first === "string" ? raw.first : null, lastVisit: typeof raw.lastVisit === "string" ? raw.lastVisit : null, pending, inflight, inflightAt: Number(raw.inflightAt) || 0, lastFlush: Number(raw.lastFlush) || 0 };
  } catch {
    return empty();
  }
}
function write(s: State) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode / quota: statistics are best effort */
  }
}

/** Drop days outside the 14-day device window and keep the key budget (oldest days go first). */
export function prune(pending: Counts, now: number): Counts {
  const today = dayNumber(kstDay(now));
  const days = Object.keys(pending).filter((d) => today - dayNumber(d) < STAT_LIMITS.queueDays && dayNumber(d) <= today + 1).sort();
  const out: Counts = {};
  let keys = 0;
  for (const d of days.reverse()) {
    const entries = Object.entries(pending[d]);
    if (keys + entries.length > STAT_LIMITS.batchKeys) break;
    out[d] = pending[d];
    keys += entries.length;
  }
  return out;
}

let optedOut = () => false;
/** settings.ts registers the "이용 통계 보내지 않기" switch here (keeps this module free of React). */
export function setOptOutSource(fn: () => boolean) {
  optedOut = fn;
}
const active = (s: State) => s.enabled && !optedOut();
/** ANALYTICS-3: do the optional collectors (screens, sessions, vitals) run at all? Same switch as every other counter. */
export const statsActive = () => active(read());

/** Adds n to one counter of today (no-op while off). Exported for tests and future modes. */
export function count(key: string, n = 1, now = Date.now()) {
  if (!validKey(key) || !(n >= 1)) return;
  const s = read();
  if (!active(s)) return;
  const day = kstDay(now);
  const counts = (s.pending[day] ??= {});
  counts[key] = Math.min((counts[key] ?? 0) + Math.floor(n), keyCap(key));
  s.pending = prune(s.pending, now);
  write(s);
}

export const who = () => (session() ? "member" : "guest") as "member" | "guest";
const aiDim = (ai: number | null | undefined) => (ai === null || ai === undefined || !(ai >= 0 && ai <= 4) ? "-" : String(Math.floor(ai)));

/** Once per KST day per browser: new/returning, days since first visit, device class, language, first-touch UTM. */
export function trackVisit(now = Date.now()) {
  const s = read();
  if (!active(s)) return;
  const day = kstDay(now);
  if (s.lastVisit === day) return;
  const isNew = s.first === null;
  const first = s.first ?? day;
  const width = typeof window !== "undefined" ? window.innerWidth : 1280;
  const lang = typeof navigator !== "undefined" ? navigator.language : "";
  s.first = first;
  s.lastVisit = day;
  write(s);
  count(statKey("visit", who(), isNew ? "new" : "return", sinceBucket(dayNumber(day) - dayNumber(first)), deviceBucket(width), langBucket(lang)), 1, now);
  collectEnv(now);
  if (isNew) {
    const touch = readAttribution().first;
    if (touch) count(statKey("utm", utmPart(touch.source), utmPart(touch.medium, UTM_MEDIUMS)), 1, now);
  }
}

export type PlayInfo = { mode: StatMode; players: number; ai?: number | null };
export function trackStart(p: PlayInfo, now = Date.now()) {
  count(statKey("game.start", p.mode, playersBucket(p.players), aiDim(p.ai), who()), 1, now);
}
export function trackAbandon(p: PlayInfo, now = Date.now()) {
  count(statKey("game.abandon", p.mode, playersBucket(p.players), aiDim(p.ai), who()), 1, now);
}
/**
 * A finished game. `cards` are the totals to count in the score/hand distributions: the reporting player's card,
 * or every seat on a shared device (local). `rolls` is the number of roll actions in the game.
 */
export function trackFinish(p: PlayInfo & { outcome: (typeof STAT_OUTCOMES)[number]; startedAt: number; cards: Card[]; scores: number[]; rolls?: number }, now = Date.now()) {
  const s = read();
  if (!active(s)) return;
  count(statKey("game.finish", p.mode, playersBucket(p.players), aiDim(p.ai), p.outcome, who()), 1, now);
  count(statKey("game.duration", p.mode, durationBucket(Math.max(0, now - p.startedAt))), 1, now);
  for (const sc of p.scores) count(statKey("score", p.mode, scoreBucket(sc)), 1, now);
  for (const card of p.cards) {
    for (const c of categories) if (["choice", "four", "full", "small", "large", "yacht"].includes(c) && (card[c] ?? 0) > 0) count(statKey("hand", p.mode, c), 1, now);
    if (bonus(card) > 0) count(statKey("hand", p.mode, "upperBonus"), 1, now);
  }
  if (p.rolls && p.rolls > 0) count(statKey("rolls", p.mode), p.rolls, now);
}
export function trackFeature(name: (typeof STAT_FEATURES)[number], now = Date.now()) {
  count(statKey("feature", name, who()), 1, now);
}
export function trackTutorialStep(step: number, now = Date.now()) {
  if (Number.isInteger(step) && step >= 0 && step <= 9) count(statKey("tutorial.step", String(step)), 1, now);
}

/**
 * ANALYTICS-3 §11 (D-904): one thin call per feature event. Each is a counter on a closed vocabulary, a no-op while
 * statistics are off, and never carries a name, id, room code or opponent identity.
 */
type V<K extends keyof typeof STAT_METRICS, I extends number> = (typeof STAT_METRICS)[K][I] extends readonly (infer T)[] ? T & string : never;
export const trackTutorial = (event: V<"tutorial", 0>, step: number | null = null, now = Date.now()) =>
  count(statKey("tutorial", event, step !== null && Number.isInteger(step) && step >= 0 && step <= 19 ? String(step) : "-"), 1, now);
export const trackTutorialEntry = (entry: V<"tutorial.entry", 0>, now = Date.now()) => count(statKey("tutorial.entry", entry), 1, now);
export const trackTutorialStepTime = (step: number, ms: number, now = Date.now()) => {
  if (Number.isInteger(step) && step >= 0 && step <= 19) count(statKey("tutorial.time", String(step), screenTimeBucket(ms)), 1, now);
};
export const trackFirstGame = (phase: V<"tutorial.firstgame", 0>, now = Date.now()) => count(statKey("tutorial.firstgame", phase), 1, now);
export const trackHelp = (category: V<"help.open", 0>, where: V<"help.open", 1>, now = Date.now()) => count(statKey("help.open", category, where), 1, now);
export const trackLearnWrong = (category: V<"learn.wrong", 0>, where: V<"learn.wrong", 1>, now = Date.now()) => count(statKey("learn.wrong", category, where), 1, now);
export const trackPairGames = (n: number, now = Date.now()) => count(statKey("pair.games", pairBucket(n)), 1, now);
export const trackPairLimit = (kind: V<"pair.limit", 0>, now = Date.now()) => count(statKey("pair.limit", kind), 1, now);
export const trackReviewDetail = (where: V<"review.detail", 0>, outcome: V<"review.detail", 1>, now = Date.now()) => count(statKey("review.detail", where, outcome), 1, now);
export const trackShare = (kind: V<"share", 0>, action: V<"share", 1>, outcome: V<"share", 2>, now = Date.now()) => count(statKey("share", kind, action, outcome), 1, now);
export const trackShareRender = (kind: V<"share.render", 0>, ok: boolean, now = Date.now()) => count(statKey("share.render", kind, ok ? "ok" : "fail"), 1, now);
export const trackPassPrompt = (action: V<"pass.prompt", 0>, now = Date.now()) => count(statKey("pass.prompt", action), 1, now);

const newBatchId = () => {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/**
 * The server's answer to /api/features (or its absence). Off clears every counter and the first-visit day, so
 * turning collection off on the server (or opting out) leaves nothing behind on the device.
 */
export function setServerEnabled(on: boolean) {
  const s = read();
  if (on && !optedOut()) {
    if (!s.enabled) write({ ...s, enabled: true });
    return;
  }
  if (s.enabled || s.first || Object.keys(s.pending).length || s.inflight) write(empty());
}

/** Sends pending counters (one request). Returns what happened, for tests and the settings screen. */
export async function flushStats(server: string | null, opts: { force?: boolean; keepalive?: boolean; now?: number; fetcher?: typeof fetch } = {}): Promise<"off" | "empty" | "wait" | "sent" | "failed"> {
  const now = opts.now ?? Date.now();
  const s = read();
  if (!server || !active(s)) return "off";
  if (now - s.lastFlush < (opts.force ? FORCE_GAP_MS : FLUSH_GAP_MS)) return "wait";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "failed";
  if (!s.inflight) {
    s.pending = prune(s.pending, now);
    if (!Object.keys(s.pending).length) return "empty";
    s.inflight = { id: newBatchId(), days: s.pending };
    s.inflightAt = now;
    s.pending = {};
  } else {
    // an old frozen batch may have aged out of the server window: keep only its sendable days
    const fresh = now - s.inflightAt > INFLIGHT_MAX_MS ? {} : prune(s.inflight.days, now);
    if (!Object.keys(fresh).length) s.inflight = null;
    else s.inflight.days = fresh;
    if (!s.inflight) {
      write(s);
      return "empty";
    }
  }
  s.lastFlush = now;
  write(s);
  const batch = s.inflight;
  try {
    const res = await (opts.fetcher ?? fetch)(server.replace(/\/$/, "") + "/api/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(batch), keepalive: opts.keepalive, credentials: "omit" });
    const after = read();
    // 2xx = counted (or a duplicate already counted); 400 = refused for good (do not retry a bad batch forever);
    // 404 = server flag off / old Worker → stop and clear; anything else = keep the frozen batch for a retry.
    if (res.ok || res.status === 400) {
      if (after.inflight?.id === batch.id) write({ ...after, inflight: null });
      return res.ok ? "sent" : "failed";
    }
    if (res.status === 404) {
      setServerEnabled(false);
      return "off";
    }
    return "failed";
  } catch {
    return "failed";
  }
}

let statsServer: string | null = null;
let serverOn = false;

/**
 * App start: remember the server's answer, and (with a server) listen for the page being hidden / the network coming
 * back and flush now and then. The listeners stay installed even while off — each flush returns "off" at once — so
 * turning "이용 통계 보내기" back on (resumePlayStats) works without restarting the app.
 */
export function startPlayStats(server: string | null, enabled: boolean): () => void {
  statsServer = server;
  serverOn = enabled;
  setServerEnabled(enabled);
  if (!server) return () => {};
  trackVisit();
  startScreens();
  const stopPerf = observePerf();
  const hidden = () => {
    trackVisibility(document.visibilityState === "hidden");
    if (document.visibilityState === "hidden") void flushStats(server, { force: true, keepalive: true });
  };
  const online = () => void flushStats(server, { force: true });
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("online", online);
  const timer = window.setInterval(() => void flushStats(server), FLUSH_GAP_MS);
  void flushStats(server);
  return () => {
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("online", online);
    window.clearInterval(timer);
    stopPerf();
  };
}

/** The settings switch was turned back on: resume with the server's last answer (no restart needed). */
export function resumePlayStats() {
  setServerEnabled(serverOn);
  if (serverOn) {
    trackVisit();
    startScreens();
  }
}

export const PLAY_STATS_METRICS = CLIENT_METRICS;
