import { getLocaleVersion, localeTag } from "../../i18n/locale";
import { itemById } from "../../economy/live/catalog";
import { HANDS, drawOdds, enumerateDrawHands, mergedSeasonsAt, type DrawHand, type DrawPool, type DrawTier } from "../../economy/live/draw";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


/**
 * What the draw screen shows about odds (DRAW-UI, D-270). Everything is read from `drawOdds(pool)`, the
 * same versioned table the Worker computes, reports with the draw status and checks on every draw
 * (ODDS_CHANGED), so the page cannot show odds that differ from the ones the server draws with.
 * Presentation only: nothing here changes a probability, a price or a pool.
 */
export type OddsView = {
  version: string;
  pool: DrawPool;
  combinations: number;
  tiers: { tier: DrawTier; combos: number; chance: number; items: { id: string; name: string; category: string; chance: number }[] }[];
  hands: { hand: DrawHand; title: string; tier: DrawTier; combos: number; chance: number }[];
};

/** The order the server judges a roll in: the first hand that matches wins (src/economy/live/draw.ts drawHand). */
export const HAND_PRIORITY: readonly DrawHand[] = ["yacht", "large", "four", "full", "small", "triple", "twoPair", "pair", "none"];

let handCounts: Record<DrawHand, number> | null = null;
const views = new Map<string, OddsView>();
let viewsLocale = -1;

/**
 * `previousPool`: the table of a Worker whose pool release is still pending (see clientOdds): `true`/`"pool1"` = before
 * GACHA-POOL-2 (every category, discontinued items still drawn), `"pool2"` = GACHA-POOL-2 but not GACHA-POOL-3 (every category).
 */
export function oddsView(pool: DrawPool, previousPool: boolean | "pool1" | "pool2" | "pool3" | "pool4" | "pool5" | "pool6" = false, now?: number): OddsView {
  const previous = previousPool === true ? "pool1" : previousPool;
  const merged = previous === "pool1" ? "" : mergedSeasonsAt(now).join(",");
  const cacheKey = previous === "pool1" ? `${pool}:previous` : previous === "pool2" ? `${pool}:pool2:${merged}` : previous === "pool3" ? `${pool}:pool3:${merged}` : previous === "pool4" ? `${pool}:pool4:${merged}` : previous === "pool5" ? `${pool}:pool5:${merged}` : previous === "pool6" ? `${pool}:pool6:${merged}` : merged ? `${pool}:${merged}` : pool;
  // Item names are part of the view: rebuild it after a language change.
  if (viewsLocale !== getLocaleVersion()) { views.clear(); viewsLocale = getLocaleVersion(); }
  const cached = views.get(cacheKey);
  if (cached) return cached;
  const table = previous === "pool1" ? drawOdds(pool, undefined, { includeDiscontinued: true })
    : previous === "pool2" ? drawOdds(pool, undefined, { pool2: true, now }) : previous === "pool3" ? drawOdds(pool, undefined, { waves: 0, now }) : previous === "pool4" ? drawOdds(pool, undefined, { pool4: true, now }) : previous === "pool5" ? drawOdds(pool, undefined, { pool5: true, now }) : previous === "pool6" ? drawOdds(pool, undefined, { pool6: true, now }) : drawOdds(pool, undefined, { now });
  handCounts ??= enumerateDrawHands();
  const counts = handCounts;
  const view: OddsView = {
    version: table.version,
    pool,
    combinations: table.combinations,
    tiers: table.tiers.map(({ tier, combos, items }) => {
      const chance = combos / table.combinations;
      return {
        tier, combos, chance,
        items: items.map((id) => {
          const item = itemById(id);
          return { id, name: item?.name ?? id, category: item?.category ?? "", chance: items.length ? chance / items.length : 0 };
        }).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, localeTag())),
      };
    }),
    hands: HAND_PRIORITY.map((hand) => ({ hand, title: HANDS[hand].title, tier: HANDS[hand].tier, combos: counts[hand], chance: counts[hand] / table.combinations })),
  };
  views.set(cacheKey, view);
  return view;
}

const FLOOR = 0.0001; // percent
const wide = live(() => (new Intl.NumberFormat(localeTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })));
const narrow = live(() => (new Intl.NumberFormat(localeTag(), { maximumSignificantDigits: 2 })));
/**
 * A probability (0–1) as a percentage a player can read: one decimal from 1%, two significant digits
 * below it. A chance above zero is never written as "0%": two significant digits keep it visible, and
 * anything under 0.0001% reads "0.0001% 미만".
 */
export function formatChance(p: number): string {
  if (!(p > 0)) return "0%";
  if (p >= 1) return "100%";
  const percent = p * 100;
  if (percent < FLOOR) return tr("{FLOOR}% 미만", { FLOOR });
  if (percent >= 1) {
    const text = wide.format(percent);
    // 99.96% must not read as 100% while it is not certain.
    return text === "100.0" ? "99.9%" : `${text}%`;
  }
  return `${narrow.format(percent)}%`;
}
