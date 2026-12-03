/**
 * SOCIAL-INVENTORY-2 (D-1010~): how the shop and the inventory sort emotes and chat lines when there are many.
 * Pure functions over the existing catalog: nothing here changes an id, price, tier, draw odds or what is sold.
 *
 *  - Emotes: 다이 캐릭터 (drawn by YachtDiceLab: die-c / die specs / scenes) vs 일반 이모지·기호 (Unicode emoji and the red mark emotes).
 *  - Chat lines: by the situation they are used in (인사·마무리, 응원·칭찬, 기대·긴장, 아쉬움·당황, 역전·요트, 장난·도발).
 *  - "신규": the newest catalog revision (the same rule as the 신상품 rail). It moves on by itself when a newer revision ships.
 * Groups are display-only; every item is in exactly one situation group, so the group counts add up to the category.
 */
import { ITEMS, type ItemCategory, type ItemDef } from "../../economy/live/catalog";
import { emoteArt } from "../../emote-art/specs";
import { socialItem, type Emotion } from "../../social/catalog";
import { t } from "../../i18n";
import { newItems } from "./curation";

export type SocialGroup = { id: string; label: string };
type GroupId = "all" | "new" | "dai" | "emoji" | "greet" | "cheer" | "tense" | "regret" | "comeback" | "play";
/** Label is read when shown (LANG-1: the text lives in src/i18n/social-shop.ts). */
const g = (id: GroupId): SocialGroup => ({ id, get label() { return t(`sgroup.${id}` as const); } });
export const GROUP_ALL = g("all");
export const GROUP_NEW = g("new");

export const EMOTE_GROUPS: readonly SocialGroup[] = [
  GROUP_ALL, GROUP_NEW,
  g("dai"),
  g("emoji"),
];
export const CHAT_GROUPS: readonly SocialGroup[] = [
  GROUP_ALL, GROUP_NEW,
  g("greet"),
  g("cheer"),
  g("tense"),
  g("regret"),
  g("comeback"),
  g("play"),
];

type ChatGroup = "greet" | "cheer" | "tense" | "regret" | "comeback" | "play";
/** Lines from before the feeling tags (CHAT-CATALOG-2): placed by hand. Lines with an `emotion` use EMOTION_GROUP. */
const OLD_CHAT: Record<string, ChatGroup> = {
  "chat.hello": "greet", "chat.thanks": "greet", "chat.gg": "greet", "chat.good_luck": "greet", "chat.rematch": "greet",
  "chat.see_you": "greet", "chat.learn": "greet", "chat.christmas_greetings": "greet",
  "chat.fighting": "cheer", "chat.great": "cheer", "chat.nice": "cheer", "chat.congrats": "cheer", "chat.good_pick": "cheer",
  "chat.nice_roll": "cheer", "chat.legend_game": "cheer",
  "chat.wait": "tense", "chat.nervous": "tense", "chat.still_chance": "tense", "chat.dice_help": "tense", "chat.this_time": "tense",
  "chat.calm": "tense", "chat.not_over": "tense", "chat.go_straight": "tense", "chat.bonus_get": "tense",
  "chat.so_close": "regret", "chat.almost": "regret",
  "chat.comeback": "comeback", "chat.turnaround": "comeback", "chat.keep_playing": "comeback", "chat.yacht_chance": "comeback", "chat.it_worked": "comeback",
  "chat.fun_game": "play", "chat.lucky": "play", "chat.lucky_day": "play", "chat.lucky_skill": "play", "chat.planned": "play",
  "chat.my_dice": "play", "chat.the_yacht": "play", "chat.best_try": "play", "chat.brace": "play", "chat.too_easy": "play",
  "chat.try_again": "play", "chat.not_yet": "play",
};
const EMOTION_GROUP: Record<Emotion, ChatGroup> = {
  basic: "greet", friend: "greet", end: "greet",
  praise: "cheer", joy: "cheer",
  hope: "tense", tension: "tense", wait: "tense", think: "tense",
  regret: "regret", shock: "regret", anger: "regret",
  comeback: "comeback", yacht: "comeback",
  fun: "play", confidence: "play",
};

/** The one situation group of a chat line (always defined). */
export function chatGroupOf(id: string): ChatGroup {
  const known = OLD_CHAT[id];
  if (known) return known;
  const s = socialItem(id);
  return s?.emotion ? EMOTION_GROUP[s.emotion] : "play";
}
/** "dai" = a character drawn by YachtDiceLab; everything else (Unicode emoji, mark emotes) is "emoji". */
export function emoteGroupOf(id: string): "dai" | "emoji" {
  const art = emoteArt(id);
  return art && (art.dieC || art.spec || art.scene) ? "dai" : "emoji";
}

const NEW_IDS: ReadonlySet<string> = new Set(newItems(ITEMS).map((i) => i.id));
/** Items of the newest catalog revision (shown with a 신규 chip and under the 신규 group). */
export const isNewItem = (item: ItemDef) => NEW_IDS.has(item.id);

export const groupsFor = (category: ItemCategory | null): readonly SocialGroup[] =>
  category === "emote" ? EMOTE_GROUPS : category === "chat" ? CHAT_GROUPS : [];

export function inGroup(item: ItemDef, group: string): boolean {
  if (group === "all") return true;
  if (group === "new") return isNewItem(item);
  if (item.category === "emote") return emoteGroupOf(item.id) === group;
  if (item.category === "chat") return chatGroupOf(item.id) === group;
  return true;
}

/** Group id → how many of `items` it holds (for the chip labels). */
export function groupCounts(items: readonly ItemDef[], category: ItemCategory | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of groupsFor(category)) out[g.id] = items.filter((i) => i.category === category && inGroup(i, g.id)).length;
  return out;
}
