import { t, type MessageKey } from "../i18n/messages";
import type { Emotion, SocialItem, SocialTier } from "./catalog";
import { live } from "../i18n/live";


/**
 * CHAT-CATALOG-2 / EMOTE-CATALOG-2 (catalog revision 5, D-790~): 54 shop chat lines, 38 shop emotes and 3 free
 * items (chat 제발!, 아…, emote 시무룩). Chats and emotes are planned together by feeling (`emotion`), see
 * docs/economy/SOCIAL-CATALOG-2.md. Ids are permanent. Text lives in src/i18n/social-ko.ts (LANG-1 keys);
 * the emote artwork in src/emote-art, their motion/particles/sound in src/emote-fx-v5.ts and src/sound.ts.
 * New shop items are shop-only (`drawExcluded`, like the nature collection): the draw pools, tiers and odds
 * do not change. Prices follow TIER_PRICES with the existing category factors; nothing here sets a price.
 */
export const SOCIAL_REV = 5;

type ChatRow = [slug: string, tier: SocialTier, emotion: Emotion, style?: SocialItem["style"]];
type EmoteRow = [slug: string, tier: SocialTier, emotion: Emotion, fallback: string];

/** Shop chat lines, 54. Order = shelf order inside a rarity. Free lines (please, sigh) are listed in FREE_CHATS. */
const CHAT_ROWS: ChatRow[] = [
  // 기대·간절함
  ["once", "common", "hope"], ["this_one", "common", "hope"], ["just_one", "common", "hope"], ["come_on", "rare", "hope"],
  // 기쁨·성취
  ["nice_one", "common", "joy"], ["finally", "common", "joy"], ["good_one", "common", "joy"], ["perfect", "rare", "joy"], ["jackpot", "epic", "joy"],
  // 아쉬움·실망
  ["one_more", "common", "regret"], ["so_near", "common", "regret"], ["of_all", "common", "regret"], ["cant_be", "rare", "regret"],
  // 당황·충격
  ["no_way", "rare", "shock"], ["what_now", "rare", "shock"], ["doubt_eyes", "epic", "shock"],
  // 답답함
  ["dice_ya", "common", "anger"], ["why_today", "common", "anger"], ["too_much", "common", "anger"],
  // 고민·전략
  ["hmm", "common", "think"], ["showdown", "common", "think"], ["what_do", "common", "think"], ["all_in", "rare", "think"], ["reroll_idea", "rare", "think"],
  // 자신감
  ["not_known", "common", "confidence"], ["catch_up", "rare", "confidence"], ["from_now", "rare", "confidence"],
  // 접전·긴장
  ["nervous_more", "common", "tension"], ["to_end", "rare", "tension"], ["heart_pound", "rare", "tension"], ["breathless", "epic", "tension"],
  // 칭찬·인정
  ["wow_good", "common", "praise"], ["acknowledge", "common", "praise"], ["good_play", "common", "praise"], ["nice_choice", "rare", "praise"], ["one_up", "epic", "praise"],
  // 요트
  ["go_yacht", "rare", "yacht"], ["one_more_yacht", "rare", "yacht"], ["maybe_yacht", "epic", "yacht"], ["yacht_sail", "legendary", "yacht", "spark"],
  // 역전·위기
  ["uh_oh", "common", "comeback"], ["danger", "common", "comeback"], ["flip_it", "rare", "comeback"], ["no_giveup", "rare", "comeback"], ["comeback_start", "legendary", "comeback", "spark"],
  // 장난·유머
  ["dice_hates", "rare", "fun"], ["share_luck", "rare", "fun"], ["luck_gone", "epic", "fun"], ["dice_fairy", "legendary", "fun", "spark"],
  // 경기 종료
  ["gg_cap", "common", "end"], ["next_time", "common", "end"], ["had_fun", "common", "end"], ["meet_again", "common", "end"], ["great_game", "rare", "end"],
];

/** Shop emotes, 38: the YachtDiceLab die character ("다이") and its friends. `fallback` is the plain emoji used where no art can be drawn. */
const EMOTE_ROWS: EmoteRow[] = [
  // common (12): many faces and small gestures
  ["hope_hands", "common", "hope", "🙏"], ["glitter_eyes", "common", "hope", "🥺"], ["banzai", "common", "joy", "🙌"], ["heart_die", "common", "friend", "🥰"],
  ["wave_hi", "common", "friend", "👋"], ["sigh_puff", "common", "regret", "😮‍💨"], ["teary", "common", "regret", "🥲"], ["steaming", "common", "anger", "😤"],
  ["mull_over", "common", "think", "🤔"], ["wait_tap", "common", "wait", "⏳"], ["tongue_out", "common", "fun", "😛"], ["wink_pose", "common", "friend", "😉"],
  // rare (10): character designs with a simple staging
  ["star_struck", "rare", "joy", "🤩"], ["v_sign", "rare", "joy", "✌️"], ["jaw_drop", "rare", "shock", "😱"], ["knocked_out", "rare", "regret", "😵"],
  ["rain_cloud", "rare", "anger", "🌧️"], ["cold_sweat", "rare", "tension", "😰"], ["flex_die", "rare", "confidence", "💪"], ["dizzy_spin", "rare", "fun", "😵‍💫"],
  ["bow_nod", "rare", "praise", "🙇"], ["siren_alert", "rare", "comeback", "🚨"],
  // epic (8): distinct animation and a dedicated sound
  ["head_pop", "epic", "shock", "🤯"], ["magma_die", "epic", "anger", "🌋"], ["heart_pound", "epic", "tension", "💓"], ["gold_medal", "epic", "joy", "🥇"],
  ["standing_ovation", "epic", "praise", "👏"], ["comeback_flame", "epic", "comeback", "🔥"], ["ghost_die", "epic", "fun", "👻"], ["hug_die", "epic", "friend", "🤗"],
  // legendary (5): original designs with special effects
  ["yacht_row", "legendary", "yacht", "🎲"], ["golden_six", "legendary", "yacht", "🎲"], ["reversal_bolt", "legendary", "comeback", "⚡"],
  ["lucky_halo", "legendary", "hope", "😇"], ["challenge_flame", "legendary", "confidence", "🔥"],
  // mythic (3): composite staging
  ["yacht_voyage", "mythic", "yacht", "⛵"], ["dice_galaxy", "mythic", "joy", "🌌"], ["champion_crown", "mythic", "praise", "🏆"],
];

const shop = { acquisition: "shop", rev: SOCIAL_REV } as const;
const key = (kind: "chat" | "emote", slug: string) => `social.${kind}.${slug}` as MessageKey;

const chats: SocialItem[] = live(() => (CHAT_ROWS.map(([slug, tier, emotion, style]) => {
  const textKey = key("chat", slug);
  const text = t(textKey);
  return { id: "chat." + slug, kind: "chat", text, label: text, tier, style: style ?? "default", emotion, textKey, ...shop };
})));
const emotes: SocialItem[] = live(() => (EMOTE_ROWS.map(([slug, tier, emotion, fallback]) => {
  const textKey = key("emote", slug);
  return { id: "emote." + slug, kind: "emote", text: fallback, label: t(textKey), tier, style: "default", emotion, textKey, ...shop };
})));

/** Free for everyone (acquisition "default"): the two missing basic feelings — entreaty and disappointment. */
const free: SocialItem[] = live(() => ([
  { id: "chat.please", kind: "chat", text: t(key("chat", "please")), label: t(key("chat", "please")), tier: "basic", acquisition: "default", style: "default", emotion: "hope", textKey: key("chat", "please"), rev: SOCIAL_REV },
  { id: "chat.sigh", kind: "chat", text: t(key("chat", "sigh")), label: t(key("chat", "sigh")), tier: "basic", acquisition: "default", style: "default", emotion: "regret", textKey: key("chat", "sigh"), rev: SOCIAL_REV },
  { id: "emote.pensive", kind: "emote", text: "😔", label: t(key("emote", "pensive")), tier: "basic", acquisition: "default", style: "default", emotion: "regret", textKey: key("emote", "pensive"), rev: SOCIAL_REV },
]));

export const NEW_SOCIAL_ITEMS: readonly SocialItem[] = [...free, ...chats, ...emotes];
export const NEW_SOCIAL_SHOP_IDS: ReadonlySet<string> = new Set([...chats, ...emotes].map((i) => i.id));
