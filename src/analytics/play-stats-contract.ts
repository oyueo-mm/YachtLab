/**
 * ANALYTICS-2 (D-610~D-619) — the shared contract of client-reported play statistics.
 *
 * Privacy model (LEGAL-1, PR #267 §9; D-611): the device never sends events. It folds what happened into
 * COUNTERS per (KST day, metric key) and sends only those sums. A key is built from closed vocabularies below —
 * never a name, a nickname, a record id, a user id, a device id, an IP, a user agent or a precise location — so
 * the server holds aggregates only and no per-guest (or per-member) behaviour log exists anywhere.
 *
 * Trust (D-612): every counter here is CLIENT-REPORTED. It is never a basis for rankings, coins, quests or
 * achievements. Server-verified online matches and ticket-verified offline matches are counted by the server
 * itself (ANALYTICS-1), not here.
 */

/** Game modes (TRACK C list). "daily" is 오늘의 요트; new modes are added here first. */
export const STAT_MODES = ["solo", "ai", "local", "quick", "friend", "online-multi", "online-ai", "spectate", "daily"] as const;
export type StatMode = (typeof STAT_MODES)[number];
export const STAT_WHO = ["member", "guest"] as const;
export type StatWho = (typeof STAT_WHO)[number];
/** AI difficulty index (0 매우 쉬움 … 4 매우 어려움) or "-" when there is no AI seat. */
export const STAT_AI = ["0", "1", "2", "3", "4", "-"] as const;
export const STAT_PLAYERS = ["1", "2", "3-4", "5-8", "9+"] as const;
export const STAT_OUTCOMES = ["win", "loss", "draw", "-"] as const;
export const STAT_DEVICES = ["phone", "tablet", "desktop"] as const;
export const STAT_LANGS = ["ko", "en", "ja", "zh", "other"] as const;
/** Days since this browser's first visit (retention buckets, no identifier needed). */
export const STAT_SINCE = ["0", "1", "2-6", "7-13", "14-29", "30+"] as const;
export const STAT_DURATIONS = ["<3m", "3-6m", "6-10m", "10-20m", "20m+"] as const;
/** Score buckets of 25 points (0-24 … 300+). */
export const STAT_SCORES = ["0", "25", "50", "75", "100", "125", "150", "175", "200", "225", "250", "275", "300+"] as const;
/** 족보 (hands) recorded with a non-zero score, plus the upper-section bonus. */
export const STAT_HANDS = ["choice", "four", "full", "small", "large", "yacht", "upperBonus"] as const;
/** Feature use (TRACK C "주요 기능 이용량"); additions go here. */
export const STAT_FEATURES = [
  "review.open", "replay.open", "rematch", "retry", "tutorial.start", "tutorial.finish", "invite.sent", "invite.opened",
  "signup", "share.share.ok", "share.share.fail", "share.save.ok", "share.save.fail", "share.copy.ok", "share.copy.fail", "shop.open", "draw.open", "profile.open", "settings.open", "friends.open", "quests.open", "achievements.open", "game.first", "game.first.finish",
  "help.guide", "help.aces", "help.deuces", "help.threes", "help.fours", "help.fives", "help.sixes", "help.choice", "help.four",
  "help.full", "help.small", "help.large", "help.yacht", "help.bonus",
] as const;
export const STAT_STEPS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
/**
 * ANALYTICS-3 (D-900~D-919): screens that may be counted — every route except the admin console and the test labs
 * (their traffic is excluded, D-903), so admin and lab visits never mix into player statistics.
 */
export const STAT_ROUTES = [
  "home", "tutorial", "practice", "learn", "online", "online-room", "spectate", "play-setup", "pvp-setup", "play", "pvp", "solo", "records",
  "profile", "account", "shop", "draw", "inventory", "quests", "achievements", "rewards", "friends", "suggestions", "mailbox", "daily", "watch",
  "tournament", "analysis", "lab", "privacy", "terms", "policy", "contact", "licenses",
] as const;
export type StatRoute = (typeof STAT_ROUTES)[number];
/** Active (foreground) time on one screen visit. */
export const STAT_SCREEN_TIMES = ["<10s", "10-30s", "30-60s", "1-3m", "3m+"] as const;
/** Active (foreground) length of a session and the number of screens it showed (1 = no navigation, i.e. bounce). */
export const STAT_SESSION_DURS = ["<30s", "30s-2m", "2-5m", "5-15m", "15-30m", "30m+"] as const;
export const STAT_SESSION_PAGES = ["1", "2-3", "4-7", "8+"] as const;
export const STAT_DISPLAY = ["browser", "pwa"] as const;
export const STAT_ORIENT = ["portrait", "landscape"] as const;
export const STAT_OS = ["android", "ios", "windows", "mac", "linux", "other"] as const;
export const STAT_BROWSERS = ["chrome", "safari", "firefox", "edge", "samsung", "other"] as const;
/** Web Vitals measured on the device and reduced to Google's good / needs-improvement / poor bands. */
export const STAT_VITALS = ["lcp", "cls", "ttfb"] as const;
export const STAT_RATINGS = ["good", "ni", "poor"] as const;
/**
 * SOCIAL-ANALYTICS-1 (D-1013~): an emote or chat-line id from the catalog (`emote.hope_hands`, `chat.once` …). A product id is
 * public catalog data, not personal data; message text, nicknames and who the message went to are never part of a key.
 */
export const SOCIAL_ID = /^(?:emote|chat)\.[a-z0-9_]{1,40}$/;
/** GROWTH-ANALYTICS-1: a dice / board product id from the public catalog (no personal data). */
export const COSMETIC_ID = /^(?:dice|board)\.[a-z0-9_-]{1,40}$/;
export const STAT_SURFACES = ["bar", "more"] as const;
export const STAT_ONOFF = ["on", "off"] as const;
/** Two-letter country (from the server's edge, never from the client) or "--". */
const COUNTRY = /^(?:[A-Z]{2}|--)$/;
/**
 * UTM source/medium as CLOSED lists (PR #275 verification M-1): a campaign value from a shared link can carry anything
 * (a phone number, an address, a name), so the statistics keep only known channels; everything else is "other".
 */
export const UTM_SOURCES = [
  "google", "naver", "daum", "bing", "kakao", "instagram", "facebook", "x", "threads", "youtube", "tiktok", "discord", "reddit",
  "everytime", "dcinside", "boardlife", "geeknews", "band", "blog", "cafe", "community", "dreamboat", "slowden", "disquiet", "hackernews", "email", "qr", "friend", "invite", "share", "other", "none",
] as const;
export const UTM_MEDIUMS = ["cpc", "ad", "social", "post", "invite", "referral", "email", "qr", "organic", "video", "result_card", "daily_card", "other", "none"] as const;

/**
 * GROWTH-ANALYTICS-2: campaign / creative ids are OPAQUE REGISTRY CODES (`c001`, `k001`, listed in docs/analytics/CAMPAIGN-REGISTRY.md), never
 * free text — a link can carry anything, so only a code of this exact shape is kept; everything else is "other", empty is "none".
 */
export const CAMPAIGN_ID = /^(?:c\d{3}|none|other)$/;
export const CREATIVE_ID = /^(?:k\d{3}|none|other)$/;
export function idPart(v: string | undefined, re: RegExp): string {
  const s = (v ?? "").trim().toLowerCase();
  if (!s || s === "(none)") return "none";
  return re.test(s) && s !== "none" && s !== "other" ? s : "other";
}

/**
 * Metric → its dimensions, in key order. A key is `metric|d1|d2…`; anything that does not match exactly is refused
 * by both the client queue and the server (D-613).
 */
export const STAT_METRICS = {
  /** One per browser per KST day. */
  visit: [STAT_WHO, ["new", "return"], STAT_SINCE, STAT_DEVICES, STAT_LANGS],
  /** Added by the SERVER from its edge country on each accepted batch that carries a visit (never sent by a client). */
  "visit.country": [COUNTRY],
  "game.start": [STAT_MODES, STAT_PLAYERS, STAT_AI, STAT_WHO],
  "game.finish": [STAT_MODES, STAT_PLAYERS, STAT_AI, STAT_OUTCOMES, STAT_WHO],
  /** Left after the first action and before the end (page closed, menu, forfeit). */
  "game.abandon": [STAT_MODES, STAT_PLAYERS, STAT_AI, STAT_WHO],
  "game.duration": [STAT_MODES, STAT_DURATIONS],
  /** The reporting player's final total (local: every seat's total). */
  score: [STAT_MODES, STAT_SCORES],
  hand: [STAT_MODES, STAT_HANDS],
  /** Value = number of rolls in the finished game (a sum; divide by game.finish for the mean). */
  rolls: [STAT_MODES],
  feature: [STAT_FEATURES, STAT_WHO],
  "tutorial.step": [STAT_STEPS],
  /** First-touch campaign of a NEW visitor (attribution.ts). */
  utm: [UTM_SOURCES, UTM_MEDIUMS],
  /** GROWTH-ANALYTICS-2: first-touch source × registry campaign × registry creative of a NEW visitor (no free text). */
  "utm.cmp": [UTM_SOURCES, CAMPAIGN_ID, CREATIVE_ID],
  /** The browser's first game start, attributed to its first-touch source × registry campaign ("none" = direct / unknown). First-game rate per campaign = this ÷ utm.cmp. */
  "acq.first_game": [UTM_SOURCES, CAMPAIGN_ID],
  /** ANALYTICS-3: one per screen view / per screen-to-screen move (no URL, no query, no room code — a closed route list). */
  "screen.view": [STAT_ROUTES, STAT_WHO],
  "screen.flow": [STAT_ROUTES, STAT_ROUTES],
  /** Foreground time of one screen visit, bucketed. */
  "screen.time": [STAT_ROUTES, STAT_SCREEN_TIMES],
  /** One per finished session: foreground length × screens shown. Entry / exit screens are counted separately. */
  session: [STAT_WHO, STAT_SESSION_DURS, STAT_SESSION_PAGES],
  "session.entry": [STAT_ROUTES],
  "session.exit": [STAT_ROUTES],
  /** One per visit: installed app or browser tab, orientation, coarse OS and browser family (never the UA string). */
  env: [STAT_DISPLAY, STAT_ORIENT, STAT_OS, STAT_BROWSERS],
  /** One per Web Vital per visit, only the band. */
  perf: [STAT_VITALS, STAT_RATINGS],
  /** SOCIAL-ANALYTICS-1: one per sent emote / line — item id × where it was tapped (quick bar or 더보기) × member/guest. */
  "social.send": [SOCIAL_ID, STAT_SURFACES, STAT_WHO],
  /** One per equip / unequip in the inventory (equip rate = on ÷ owners, owners come from the server's inventory counters). */
  "social.equip": [SOCIAL_ID, STAT_ONOFF],
  /** One per shop detail opened for an emote / line (preview → purchase conversion divides server-counted purchases by this). */
  "social.preview": [SOCIAL_ID, STAT_WHO],
  /** GROWTH-ANALYTICS-1: one per shop detail opened for a dice / board product (preview → purchase conversion divides server-counted purchases by this). */
  "cosmetic.preview": [COSMETIC_ID, STAT_WHO],
  /** One per equip / unequip of a dice / board product in the shop or inventory. */
  "cosmetic.equip": [COSMETIC_ID, STAT_ONOFF],
} as const satisfies Record<string, readonly (readonly string[] | RegExp)[]>;
export type StatMetric = keyof typeof STAT_METRICS;
/** Keys the client may send (visit.country is server-only). */
export const CLIENT_METRICS: readonly StatMetric[] = (Object.keys(STAT_METRICS) as StatMetric[]).filter((m) => m !== "visit.country");

export const STAT_LIMITS = {
  /** Distinct (day, key) pairs in one batch. */
  batchKeys: 300,
  /** Any one counter in one batch (rolls is a sum of up to ~36 rolls × games). */
  perKey: 200,
  perRollsKey: 4000,
  /** Days a device keeps unsent counters (LEGAL-1: 14 days, then discarded). */
  queueDays: 14,
  /** Days the server keeps daily rows (LEGAL-1: 90 days, then deleted). */
  serverDays: 90,
  /** Distinct keys the server accepts per day (bounds storage against junk keys). */
  serverKeysPerDay: 4000,
  /** Request body bytes. */
  bodyBytes: 16_384,
} as const;

export const BATCH_ID = /^[A-Za-z0-9_-]{16,40}$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** KST calendar day ("YYYY-MM-DD"), the reporting unit (ANALYTICS-1 uses the same rule). */
export function kstDay(t: number): string {
  return new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
}
export function dayNumber(day: string): number {
  return Math.floor(Date.parse(day + "T00:00:00Z") / 86_400_000);
}

export function validKey(key: string, metrics: readonly StatMetric[] = CLIENT_METRICS): boolean {
  if (typeof key !== "string" || key.length > 96) return false;
  const [metric, ...dims] = key.split("|");
  if (!(metrics as readonly string[]).includes(metric)) return false;
  const spec = STAT_METRICS[metric as StatMetric] as readonly (readonly string[] | RegExp)[];
  if (dims.length !== spec.length) return false;
  return spec.every((d, i) => (d instanceof RegExp ? d.test(dims[i]) : d.includes(dims[i])));
}

export const statKey = (metric: StatMetric, ...dims: string[]) => [metric, ...dims].join("|");

export function playersBucket(n: number): (typeof STAT_PLAYERS)[number] {
  return n <= 1 ? "1" : n === 2 ? "2" : n <= 4 ? "3-4" : n <= 8 ? "5-8" : "9+";
}
export function durationBucket(ms: number): (typeof STAT_DURATIONS)[number] {
  const m = ms / 60_000;
  return m < 3 ? "<3m" : m < 6 ? "3-6m" : m < 10 ? "6-10m" : m < 20 ? "10-20m" : "20m+";
}
export function scoreBucket(score: number): (typeof STAT_SCORES)[number] {
  if (!(score >= 0)) return "0";
  return score >= 300 ? "300+" : (String(Math.floor(score / 25) * 25) as (typeof STAT_SCORES)[number]);
}
export function sinceBucket(days: number): (typeof STAT_SINCE)[number] {
  return days <= 0 ? "0" : days === 1 ? "1" : days < 7 ? "2-6" : days < 14 ? "7-13" : days < 30 ? "14-29" : "30+";
}
export function screenTimeBucket(ms: number): (typeof STAT_SCREEN_TIMES)[number] {
  const s = ms / 1000;
  return s < 10 ? "<10s" : s < 30 ? "10-30s" : s < 60 ? "30-60s" : s < 180 ? "1-3m" : "3m+";
}
export function sessionDurBucket(ms: number): (typeof STAT_SESSION_DURS)[number] {
  const s = ms / 1000;
  return s < 30 ? "<30s" : s < 120 ? "30s-2m" : s < 300 ? "2-5m" : s < 900 ? "5-15m" : s < 1800 ? "15-30m" : "30m+";
}
export function sessionPagesBucket(n: number): (typeof STAT_SESSION_PAGES)[number] {
  return n <= 1 ? "1" : n <= 3 ? "2-3" : n <= 7 ? "4-7" : "8+";
}
export function routeBucket(route: string): StatRoute | null {
  return (STAT_ROUTES as readonly string[]).includes(route) ? (route as StatRoute) : null;
}
/** Google's published Web Vitals thresholds (good / poor boundaries). */
export function vitalRating(metric: (typeof STAT_VITALS)[number], v: number): (typeof STAT_RATINGS)[number] {
  const [good, poor] = metric === "lcp" ? [2500, 4000] : metric === "cls" ? [0.1, 0.25] : [800, 1800];
  return v <= good ? "good" : v <= poor ? "ni" : "poor";
}
/** Coarse OS / browser FAMILY from a user-agent string. The string itself is never kept or sent. */
export function osBucket(ua: string): (typeof STAT_OS)[number] {
  return /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : /windows/i.test(ua) ? "windows" : /mac os|macintosh/i.test(ua) ? "mac" : /linux|cros/i.test(ua) ? "linux" : "other";
}
export function browserBucket(ua: string): (typeof STAT_BROWSERS)[number] {
  return /samsungbrowser/i.test(ua) ? "samsung" : /edg\//i.test(ua) ? "edge" : /firefox|fxios/i.test(ua) ? "firefox" : /chrome|crios/i.test(ua) ? "chrome" : /safari/i.test(ua) ? "safari" : "other";
}
export function langBucket(lang: string | undefined): (typeof STAT_LANGS)[number] {
  const p = (lang ?? "").toLowerCase().split("-")[0];
  return (STAT_LANGS as readonly string[]).includes(p) ? (p as (typeof STAT_LANGS)[number]) : "other";
}
export function deviceBucket(width: number): (typeof STAT_DEVICES)[number] {
  return width < 600 ? "phone" : width < 1024 ? "tablet" : "desktop";
}
/** Maps a stored campaign value onto the closed list ("twitter" → "x"; unknown → "other"; empty / "(none)" → "none"). */
export function utmPart(v: string | undefined, list: readonly string[] = UTM_SOURCES): string {
  const s = (v ?? "").trim().toLowerCase();
  if (!s || s === "(none)") return "none";
  const alias: Record<string, string> = { twitter: "x", "t.co": "x", ig: "instagram", fb: "facebook", yt: "youtube", kakaotalk: "kakao", "paid": "cpc", sns: "social" };
  const v2 = alias[s] ?? s;
  return list.includes(v2) ? v2 : "other";
}

/** Upper limit of one counter in one batch. */
export const keyCap = (key: string) => (key.startsWith("rolls|") ? STAT_LIMITS.perRollsKey : STAT_LIMITS.perKey);

export type StatBatch = { id: string; days: Record<string, Record<string, number>> };

/**
 * Strict batch check shared by the queue and the server: known keys only, positive integer counts within caps,
 * days inside the device queue window (today − 14 … today + 1 for clock skew). Returns null on any violation —
 * one bad counter refuses the whole batch, so a client bug is visible instead of silently half-counted.
 */
export function sanitizeBatch(raw: unknown, now: number): StatBatch | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !BATCH_ID.test(r.id) || typeof r.days !== "object" || r.days === null || Array.isArray(r.days)) return null;
  const today = dayNumber(kstDay(now));
  const days: StatBatch["days"] = {};
  let keys = 0;
  for (const [day, counts] of Object.entries(r.days as Record<string, unknown>)) {
    if (!DAY.test(day)) return null;
    const n = dayNumber(day);
    if (!(n >= today - STAT_LIMITS.queueDays && n <= today + 1)) return null;
    if (typeof counts !== "object" || counts === null || Array.isArray(counts)) return null;
    const out: Record<string, number> = {};
    for (const [key, v] of Object.entries(counts as Record<string, unknown>)) {
      if (!validKey(key) || !Number.isInteger(v) || (v as number) < 1 || (v as number) > keyCap(key)) return null;
      out[key] = v as number;
      if (++keys > STAT_LIMITS.batchKeys) return null;
    }
    if (Object.keys(out).length) days[day] = out;
  }
  return keys ? { id: r.id, days } : null;
}
