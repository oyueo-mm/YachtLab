import { score } from "../../engine";
import { ITEMS } from "./catalog";
import { SEASONS, seasonActive, type SeasonId } from "./seasons";

export const DRAW_COST = 250;
/**
 * Coins paid back when the drawn item is already owned. M3i-W30@4 (D-566, OWNER adopted 2026-11-30): by the drawn
 * item's tier; cost, hands, tiers and pools are unchanged. Was a flat 25 until then.
 */
export const DUPLICATE_COINS_BY_TIER = { common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 } as const;
export const duplicateCoins = (tier: DrawTier): number => DUPLICATE_COINS_BY_TIER[tier];
/** The per-day limit that existed until 2026-11-29. Only used to recognise Workers released before it was removed. */
export const LEGACY_DRAW_DAILY_LIMIT = 5;
/** The flat duplicate refund until M3i-W30@4 (only for recognising the legacy odds table). */
export const LEGACY_DUPLICATE_COINS = 25;
export const DRAW_COMBINATIONS = 6 ** 5;

export const HANDS = {
  none: { title: "노 페어", tier: "common" },
  pair: { title: "원 페어", tier: "common" },
  twoPair: { title: "투 페어", tier: "rare" },
  triple: { title: "트리플", tier: "rare" },
  small: { title: "스몰 스트레이트", tier: "epic" },
  full: { title: "풀 하우스", tier: "epic" },
  four: { title: "포카드", tier: "legendary" },
  large: { title: "라지 스트레이트", tier: "legendary" },
  yacht: { title: "요트", tier: "mythic" },
} as const;
export type DrawHand = keyof typeof HANDS;
export type DrawTier = (typeof HANDS)[DrawHand]["tier"];
export type DrawPool = "standard" | SeasonId;
export type DrawReceipt = {
  requestId: string;
  at: number;
  pool: DrawPool;
  dice: number[];
  hand: DrawHand;
  itemId: string;
  cost: number;
  duplicateCoins: number;
};
/** `odds` is the version of the server's own draw tables (absent on Workers before SEC-10). */
export type DrawStatus = {
  now: number;
  /** Present only from Workers released before the daily limit was removed. */
  remaining?: number; history: DrawReceipt[];
  odds?: Partial<Record<DrawPool, string>>;
};
export const DRAW_TIERS: readonly DrawTier[] = ["common", "rare", "epic", "legendary", "mythic"];

export function drawHand(dice: number[]): DrawHand {
  if (score(dice, "yacht")) return "yacht";
  if (score(dice, "large")) return "large";
  if (score(dice, "four")) return "four";
  if (score(dice, "full")) return "full";
  if (score(dice, "small")) return "small";
  const counts = Array<number>(7).fill(0);
  for (const value of dice) counts[value]++;
  if (counts.includes(3)) return "triple";
  const pairs = counts.filter((count) => count === 2).length;
  return pairs === 2 ? "twoPair" : pairs === 1 ? "pair" : "none";
}

export function drawPool(input: unknown): DrawPool | null {
  if (input === "standard") return input;
  return typeof input === "string" && Object.hasOwn(SEASONS, input) ? input as SeasonId : null;
}

/**
 * GACHA-POOL-2 (D-1064): the seasons listed in `DRAW_POOL_POLICY.mergedSeasons` have no pool of their own. Their items are drawn
 * from the standard pool, only while the season's sale window is open on the server clock (the period limit is unchanged).
 * Every other season keeps an own, selectable pool.
 */
export function mergedSeasonsAt(now: number | undefined): SeasonId[] {
  if (now === undefined) return [];
  return (DRAW_POOL_POLICY.mergedSeasons as readonly SeasonId[]).filter((id) => seasonActive(id, now));
}
/** Season pools that are drawn separately (the player picks them while they are open). */
export function separateSeasonPools(): SeasonId[] {
  return (Object.keys(SEASONS) as SeasonId[]).filter((id) => !(DRAW_POOL_POLICY.mergedSeasons as readonly string[]).includes(id));
}
export function drawAvailable(pool: DrawPool, now: number) {
  if (pool === "standard") return true;
  return !(DRAW_POOL_POLICY.mergedSeasons as readonly string[]).includes(pool) && seasonActive(pool, now);
}

/**
 * GACHA-POOL-3 (OWNER adopted 2026-12-03): the draw is about dice and boards. `categories` lists the only item categories the
 * standard pool draws; emotes, chat lines, bubbles, profile frames, titles, name effects and win effects are bought in the shop
 * instead (every one of them has a shop price; the discontinued chat lines and emotes are off sale and no longer drawn, like the
 * discontinued emotes since GACHA-POOL-2). Hand odds, tier odds, the 250 price (2,500 for ten) and the duplicate refunds do not
 * change. Owners keep what they own (ownership, levels, equipment, favourites and collection records are untouched).
 *
 * GACHA-POOL-2 (D-1060, OWNER final emote allowlist 2026-12-02): `excludeDiscontinuedCategories` is the earlier rule (emotes taken
 * off sale left the pool). It is kept in the policy data because the table of a Worker released with GACHA-POOL-2 is still
 * recognised (`pool2` option), and it is part of the policy fingerprint on purpose: the Worker release needs the owner's approval
 * (scripts/ci/policy-gate.mjs). Changing any of these needs a new `rev`.
 * `mergedSeasons` (D-1064, OWNER 12-03): one draw pool and one screen. The listed seasons' items are drawn from the standard pool
 * while the season is on sale (only their dice and boards since GACHA-POOL-3); the draw tables of the tiers, 250 price and refunds stay.
 */
export const DRAW_POOL_POLICY = {
  rev: "GACHA-POOL-3@2",
  categories: ["dice", "board"],
  excludeDiscontinuedCategories: ["emote"],
  mergedSeasons: ["christmas-2026"],
} as const;
/**
 * GACHA-POOL-3@2 (OWNER 2026-12-03: "신규 상품 추가와 함께 풀을 확대"): new dice and boards ship in the shop first and join the standard
 * pool in a wave. Wave 0 is the GACHA-POOL-3@1 pool; wave 1 adds the four garden/cafe (#481) and four arcade/nautical (#483) items.
 * Only the shop-only dice and boards of earlier series (nature collection, DIE-DESIGN-3, BOARD-ART) stay outside the pool.
 * `DrawPoolOptions.waves` = how many waves a recognised earlier table contained (see clientOdds).
 */
export const DRAW_POOL_WAVES: readonly { rev: string; ids: readonly string[] }[] = [
  { rev: "GACHA-POOL-3@2", ids: ["dice.cookie", "dice.pebble", "board.cafe", "board.zen_garden", "dice.pixel_cube", "dice.brass_parchment", "board.arcade_screen", "board.sea_chart"] },
  // CELESTIAL-INFERNAL-3 (OWNER 2026-12-14; "신규 상품 추가와 함께 풀을 확대"): the four 천국·지옥 mythic items. The mythic pool goes from 5 to 9 items; hand odds, tier odds, price and refunds do not change.
  { rev: "GACHA-POOL-3@3", ids: ["dice.heaven_wing", "dice.hell_ember", "board.heaven", "board.hell"] },
];
function waveExcluded(id: string, waves: number) {
  return DRAW_POOL_WAVES.some((wave, index) => index >= waves && wave.ids.includes(id));
}
/**
 * ART-NEXT-GENERATION-1 §5 (OWNER 2026-12-12): 바다 보드판이 에픽에서 전설로 올랐다. 이 변경 전 풀(이미 배포된 Worker, Pages 먼저 나간 동안)의 표는
 * 에픽 기준이므로, 이전 세대 표(`pool1`~`pool4`)를 인식할 때는 아래 등급을 쓴다. 현재 표만 카탈로그의 등급을 쓴다.
 */
export const DRAW_TIER_BEFORE_POOL_5: Readonly<Record<string, DrawTier>> = { "board.ocean": "epic", "board.arcade_screen": "epic" };
/** BOARD-TUNING-2 §4 (OWNER 2026-12-13): the 아케이드 보드판 also became legendary. The table of the Worker that is live before that release (바다 already legendary) is `pool5`. */
export const DRAW_TIER_BEFORE_POOL_6: Readonly<Record<string, DrawTier>> = { "board.arcade_screen": "epic" };
const excludedWhenDiscontinued: readonly string[] = DRAW_POOL_POLICY.excludeDiscontinuedCategories;
const drawnCategories: readonly string[] = DRAW_POOL_POLICY.categories;

export type DrawPoolOptions = {
  /** Only to recognise a Worker released before GACHA-POOL-2 (its pool still contains the discontinued emotes and every category). */
  includeDiscontinued?: boolean;
  /** Only to recognise a Worker released with GACHA-POOL-2 but before GACHA-POOL-3 (every category, discontinued emotes excluded). */
  pool2?: boolean;
  /** Only to recognise a Worker released with GACHA-POOL-3@1 but before a later wave: the number of pool waves it already contained (default: all). */
  waves?: number;
  /** Only to recognise a Worker released before the 바다 보드판 became legendary (GACHA-POOL-3@2 pool, earlier tier of that board). */
  pool4?: boolean;
  /** Only to recognise the Worker released with the 바다 upgrade but before the 아케이드 보드판 became legendary. */
  pool5?: boolean;
  /** Only to recognise the Worker released with the 아케이드 upgrade but before the 천국·지옥 wave (CELESTIAL-INFERNAL-3): today's tiers, one wave fewer. */
  pool6?: boolean;
  /** Server time: the standard pool then also holds the items of the merged seasons that are on sale at `now`. */
  now?: number;
};

export function drawItems(pool: DrawPool, tier: DrawTier, options: DrawPoolOptions = {}) {
  const earlier = options.includeDiscontinued || options.pool2;
  // the tables of Workers released before the newest wave (pool4, pool5, pool6) did not contain that wave
  const waves = earlier ? 0 : options.waves ?? (options.pool4 || options.pool5 || options.pool6 ? DRAW_POOL_WAVES.length - 1 : DRAW_POOL_WAVES.length);
  const oldTiers = earlier || options.pool4 || options.waves !== undefined;
  const tierOf = (item: (typeof ITEMS)[number]) => (oldTiers ? DRAW_TIER_BEFORE_POOL_5[item.id] ?? item.tier : options.pool5 ? DRAW_TIER_BEFORE_POOL_6[item.id] ?? item.tier : item.tier);
  return ITEMS.filter((item) => tierOf(item) === tier && !item.retired && !item.drawExcluded && !waveExcluded(item.id, waves) &&
    (earlier || drawnCategories.includes(item.category)) &&
    (options.includeDiscontinued || !(item.discontinued && excludedWhenDiscontinued.includes(item.category))) &&
    (item.acquisition === "either" || item.acquisition === "coins") &&
    (pool === "standard" ? !item.season || mergedSeasonsAt(options.now).includes(item.season) : item.season === pool));
}

export function enumerateDrawHands() {
  const counts = Object.fromEntries(Object.keys(HANDS).map((hand) => [hand, 0])) as Record<DrawHand, number>;
  for (let i = 0; i < DRAW_COMBINATIONS; i++) {
    const dice = Array.from({ length: 5 }, (_, position) => Math.floor(i / 6 ** position) % 6 + 1);
    counts[drawHand(dice)]++;
  }
  return counts;
}

/**
 * The draw table a pool actually uses, as one versioned object (SEC-10 / B-22). The Worker computes it
 * from its own catalog and reports it with the draw status. The page computes the same thing from its
 * bundle, shows those odds, and sends the version with a draw. A Worker whose pool differs (Pages and
 * Worker built from different catalogs) refuses the draw with ODDS_CHANGED, so a player never draws
 * on odds that differ from the ones shown. Nothing here changes the odds themselves.
 */
export type DrawOdds = {
  version: string;
  pool: DrawPool;
  cost: number;
  /** Per tier (@4); a flat number only in the legacy table. */
  duplicateCoins: Readonly<Record<DrawTier, number>> | number;
  /** Only in the legacy table (Workers before the limit was removed). */
  dailyLimit?: number;
  combinations: number;
  tiers: { tier: DrawTier; combos: number; items: string[] }[];
};
const oddsCache = new Map<string, DrawOdds>();
let handCounts: Record<DrawHand, number> | null = null;
function fnvHex(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
export function drawOdds(pool: DrawPool, legacyDailyLimit?: number, options: DrawPoolOptions = {}): DrawOdds {
  const key = `${pool}:${legacyDailyLimit ?? ""}:${options.includeDiscontinued ? "all" : options.pool2 ? "pool2" : options.pool4 ? "pool4" : options.pool5 ? "pool5" : options.pool6 ? "pool6" : options.waves !== undefined ? `w${options.waves}` : ""}:${pool === "standard" ? mergedSeasonsAt(options.now).join(",") : ""}`;
  const cached = oddsCache.get(key);
  if (cached) return cached;
  handCounts ??= enumerateDrawHands();
  const counts = handCounts;
  const tiers = DRAW_TIERS.map((tier) => ({
    tier,
    combos: (Object.keys(HANDS) as DrawHand[]).filter((hand) => HANDS[hand].tier === tier).reduce((sum, hand) => sum + counts[hand], 0),
    items: drawItems(pool, tier, options).map((item) => item.id).sort(),
  }));
  // the legacy table (Workers before the limit was removed) had the flat 25-coin refund
  const body = { pool, cost: DRAW_COST, duplicateCoins: legacyDailyLimit === undefined ? DUPLICATE_COINS_BY_TIER : LEGACY_DUPLICATE_COINS, ...(legacyDailyLimit === undefined ? {} : { dailyLimit: legacyDailyLimit }), combinations: DRAW_COMBINATIONS, tiers };
  const odds: DrawOdds = { version: `odds1-${fnvHex(JSON.stringify({ ...body, hands: Object.entries(HANDS).map(([hand, h]) => [hand, h.tier, counts[hand as DrawHand]]) }))}`, ...body };
  oddsCache.set(key, odds);
  return odds;
}

/**
 * Which odds table the page should send. A Worker released before the daily limit was removed reports the
 * legacy version (its hash includes the limit); the page then sends that version and keeps the old
 * remaining-count display. Any other server (or none reporting) gets the current table.
 * `previous` names the table of a Worker whose release is still pending (the manual approval of a pool change): `pool1` = before
 * GACHA-POOL-2, `pool2` = GACHA-POOL-2 but not yet GACHA-POOL-3, `pool3` = GACHA-POOL-3@1 (dice and boards, before the new-product wave). The page shows and sends exactly that table until the Worker
 * reports the current version, so a draw is never refused for it and the shown odds are the odds drawn with.
 */
export type ClientOdds = { version: string; legacy: boolean; previousPool: boolean; previous?: "pool1" | "pool2" | "pool3" | "pool4" | "pool5" | "pool6" };
export function clientOdds(pool: DrawPool, serverVersion?: string, now?: number): ClientOdds {
  const legacy = drawOdds(pool, LEGACY_DRAW_DAILY_LIMIT, { includeDiscontinued: true }).version;
  if (serverVersion && serverVersion === legacy) return { version: legacy, legacy: true, previousPool: false };
  const current = drawOdds(pool, undefined, { now }).version;
  // GACHA-POOL-2 / -3: a Worker that has not been released yet (its manual approval is pending) still draws from the earlier pool.
  // (a Worker before GACHA-POOL-2 had no merged season items in the standard pool, whatever the date)
  const pool2 = drawOdds(pool, undefined, { pool2: true, now }).version;
  const pool1 = drawOdds(pool, undefined, { includeDiscontinued: true }).version;
  const pool3 = drawOdds(pool, undefined, { waves: 0, now }).version;
  const pool4 = drawOdds(pool, undefined, { pool4: true, now }).version;
  const pool5 = drawOdds(pool, undefined, { pool5: true, now }).version;
  const pool6 = drawOdds(pool, undefined, { pool6: true, now }).version;
  if (serverVersion && pool6 !== current && serverVersion === pool6) return { version: pool6, legacy: false, previousPool: true, previous: "pool6" };
  if (serverVersion && pool5 !== current && serverVersion === pool5) return { version: pool5, legacy: false, previousPool: true, previous: "pool5" };
  if (serverVersion && pool4 !== current && serverVersion === pool4) return { version: pool4, legacy: false, previousPool: true, previous: "pool4" };
  if (serverVersion && pool3 !== current && serverVersion === pool3) return { version: pool3, legacy: false, previousPool: true, previous: "pool3" };
  if (serverVersion && pool2 !== current && serverVersion === pool2) return { version: pool2, legacy: false, previousPool: true, previous: "pool2" };
  if (serverVersion && pool1 !== current && serverVersion === pool1) return { version: pool1, legacy: false, previousPool: true, previous: "pool1" };
  return { version: current, legacy: false, previousPool: false };
}
