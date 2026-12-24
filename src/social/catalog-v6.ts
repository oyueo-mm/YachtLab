import { t, type MessageKey } from "../i18n/messages";
import type { Emotion, SocialItem, SocialTier } from "./catalog";
import { live } from "../i18n/live";


/**
 * DIE-DESIGN-3 (catalog revision 6): the second series of the "다이" character, 12 shop emotes. Chosen from 16 candidates:
 * 멘붕 (≈ 어지러움/기절), 어리둥절 (≈ 고민 + 물음표), 두근두근 (≈ 쿵쾅쿵쾅), 제발 한 번만 (≈ 두 손 모으기) were dropped
 * because an existing emote already says the same thing (docs/design/DIE-SERIES-2.md). Ids are permanent.
 * Shop-only (`drawExcluded`): draw pools, tiers and odds do not change. Nothing here sets a price: the tier decides it
 * with the existing emote factor (the tiers below are a proposal, see the design document).
 * Art, acting and sound live in src/emote-art/die-c (series2-*), text in src/i18n/social-ko.ts.
 */
export const DIE_SERIES2_REV = 6;
type Row = [slug: string, tier: SocialTier, emotion: Emotion, fallback: string];
const ROWS: Row[] = [
  // common (4): everyday reactions
  ["burst_laugh", "common", "joy", "😂"], ["smug_grin", "common", "confidence", "😏"], ["doze_off", "common", "wait", "😴"], ["peek_out", "common", "fun", "🫣"],
  // rare (4): situations
  ["protest", "rare", "anger", "😣"], ["blank", "rare", "regret", "😑"], ["side_eye", "rare", "think", "🤨"], ["crash_flat", "rare", "regret", "🫠"],
  // epic (2): a full scene
  ["wail", "epic", "regret", "😭"], ["flip_back", "epic", "shock", "😳"],
  // legendary (2): props and effects
  ["dice_frenzy", "legendary", "fun", "🎲"], ["luck_burst", "legendary", "joy", "🍀"],
];
const key = (slug: string, suffix = "") => `social.emote.${slug}${suffix}` as MessageKey;
export const DIE_SERIES2_ITEMS: readonly SocialItem[] = live(() => (ROWS.map(([slug, tier, emotion, fallback]) => ({
  id: "emote." + slug, kind: "emote", text: fallback, label: t(key(slug)), tier, acquisition: "shop", style: "default", emotion, textKey: key(slug), rev: DIE_SERIES2_REV,
}))));
export const DIE_SERIES2_SHOP_IDS: ReadonlySet<string> = new Set(DIE_SERIES2_ITEMS.map((i) => i.id));
/** What Lv.2 / Lv.3 add (shop level comparison). */
export const DIE_SERIES2_LEVEL_TEXT: Record<string, [string, string]> = live(() => (Object.fromEntries(
  ROWS.map(([slug]) => ["emote." + slug, [t(key(slug, ".lv2")), t(key(slug, ".lv3"))] as [string, string]]),
)));
