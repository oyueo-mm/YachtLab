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
 * GACHA-POOL-2 (D-1060, OWNER final emote allowlist 2026-12-02): emotes taken off sale (`discontinued`) are no longer drawn,
 * in the standard and in every season pool. New players can no longer get them at all and the other items of the tier share
 * their probability. Hand odds, tier odds, the 250 price (2,500 for ten) and the duplicate refunds do not change. Owners keep
 * what they own. Chat lines are not covered: the draw policy for chat items stays as it was (discontinued chat lines are
 * still drawn). Part of the exported policy data on purpose: it changes the draw policy fingerprint (the Worker release needs
 * the owner's approval, scripts/ci/policy-gate.mjs). Adding a category here, or changing it, needs a new `rev`.
 * `mergedSeasons` (D-1064, OWNER 12-03): one draw pool and one screen. The listed seasons' items are drawn from the standard pool
 * while the season is on sale; the draw tables of the tiers, 250 price and refunds stay.
 */
export const DRAW_POOL_POLICY = { rev: "GACHA-POOL-2@3", excludeDiscontinuedCategories: ["emote"], mergedSeasons: ["christmas-2026"] } as const;
const excludedWhenDiscontinued: readonly string[] = DRAW_POOL_POLICY.excludeDiscontinuedCategories;

export type DrawPoolOptions = {
  /** Only to recognise a Worker released before GACHA-POOL-2 (its pool still contains the discontinued emotes). */
  includeDiscontinued?: boolean;
  /** Server time: the standard pool then also holds the items of the merged seasons that are on sale at `now`. */
  now?: number;
};

export function drawItems(pool: DrawPool, tier: DrawTier, options: DrawPoolOptions = {}) {
  return ITEMS.filter((item) => item.tier === tier && !item.retired && !item.drawExcluded &&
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
  const key = `${pool}:${legacyDailyLimit ?? ""}:${options.includeDiscontinued ? "all" : ""}:${pool === "standard" ? mergedSeasonsAt(options.now).join(",") : ""}`;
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
 */
export function clientOdds(pool: DrawPool, serverVersion?: string, now?: number): { version: string; legacy: boolean; previousPool: boolean } {
  const legacy = drawOdds(pool, LEGACY_DRAW_DAILY_LIMIT, { includeDiscontinued: true }).version;
  if (serverVersion && serverVersion === legacy) return { version: legacy, legacy: true, previousPool: false };
  // GACHA-POOL-2: a Worker that has not been released yet (its manual approval is pending) still draws from the pool that
  // contains the discontinued items. Show and send exactly that table until it reports the new version, so draws keep working.
  const current = drawOdds(pool, undefined, { now }).version;
  // (a Worker before GACHA-POOL-2 had no merged season items in the standard pool, whatever the date)
  const previous = drawOdds(pool, undefined, { includeDiscontinued: true }).version;
  if (serverVersion && previous !== current && serverVersion === previous) return { version: previous, legacy: false, previousPool: true };
  return { version: current, legacy: false, previousPool: false };
}
