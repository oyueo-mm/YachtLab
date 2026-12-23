import { isOnSale, itemById, type ItemDef } from "./catalog";
import { COLLECTION2_KO as C2 } from "../../i18n/collection2-ko";
import { COLLECTION3_KO as C3 } from "../../i18n/collection3-ko";
import { COLLECTION4_KO as C4 } from "../../i18n/collection4-ko";
import { COLLECTION6_KO as C6 } from "../../i18n/collection6-ko";
import { COLLECTION5_KO as C5 } from "../../i18n/collection5-ko";
import { COLLECTION7_KO as C7 } from "../../i18n/collection7-ko";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


/**
 * Theme collections (2026-11-27). A collection links items that share one theme — at least a die and a
 * board — across new and existing items (existing ids, prices and tiers are untouched). Data only: the
 * server and the client read the same table.
 *
 *  - Browsing: the shop can show every item of a theme together.
 *  - Synergy: a die and a board of the same collection equipped together add a presentation-only effect
 *    (src/play/board-synergy.ts). Dice values, physics, scores and the AI never read it.
 *  - Completion: owned / total per collection on the profile. Completion rewards are NOT active (an
 *    economy decision for the owner, see docs/context/COLLECTIONS-2026-11-27.md).
 */
export type SynergyKind = "lightning" | "meadow" | "bloom" | "sakura" | "forest" | "abyss" | "lava" | "frost" | "cosmos" | "aurora" | "sea" | "zen" | "cafe" | "arcade" | "nautical" | "ink" | "gold" | "neon" | "silver" | "bronze" | "marble" | "christmas" | "heaven" | "hell";
export type Collection = {
  id: string;
  name: string;
  /** One line on the synergy, shown in the shop and the inventory. */
  synergy: string;
  kind: SynergyKind;
  dice: string[];
  boards: string[];
  /** Other items of the theme (emotes, bubbles, profiles, effects…). */
  extras: string[];
  /** Theme colour for chips and headers. */
  color: string;
};

export const COLLECTIONS: readonly Collection[] = live(() => ([
  { id: "lightning", name: tr("번개"), kind: "lightning", color: "#8fb4ff", dice: ["dice.thunder"], boards: ["board.storm"], extras: ["emote.bolt"],
    synergy: tr("구르는 길이 전선처럼 지지직 빛나고, 멈춘 주사위 사이로 연쇄 번개가 튀어요") },
  { id: "meadow", name: tr("초원"), kind: "meadow", color: "#8cc152", dice: ["dice.meadow"], boards: ["board.meadow"], extras: ["emote.clover", "profile.clover"],
    synergy: tr("주사위가 지나간 길로 풀이 빗질되고, 멈춘 주사위들을 풀잎 줄기가 이어요") },
  { id: "bloom", name: tr("꽃밭"), kind: "bloom", color: "#ff8fb0", dice: ["dice.flower", "dice.pastel_peach"], boards: ["board.flower_field"], extras: [],
    synergy: tr("구르는 길을 따라 작은 꽃이 줄지어 피고, 멈춘 주사위들이 꽃줄로 이어져요") },
  { id: "sakura", name: tr("벚꽃"), kind: "sakura", color: "#ffb7c9", dice: ["dice.sakura"], boards: ["board.sakura"], extras: ["profile.blossom"],
    synergy: tr("주사위 뒤로 꽃잎이 따라 날리고, 멈춘 주사위들을 꽃가지가 이어요") },
  { id: "forest", name: tr("숲"), kind: "forest", color: "#6fae6a", dice: ["dice.wood_oak", "dice.wood_walnut"], boards: ["board.forest", "board.wood_oak"], extras: [],
    synergy: tr("지나간 길에 덩굴과 잎이 자라고, 멈춘 주사위들을 뿌리가 이어요") },
  { id: "abyss", name: tr("심해"), kind: "abyss", color: "#3fe0d0", dice: ["dice.abyss", "dice.sapphire"], boards: ["board.deep_sea"], extras: ["emote.whale", "profile.wave"],
    synergy: tr("지나간 자리에 빛나는 물길과 기포가 남고, 멈춘 주사위들을 빛의 물결이 이어요") },
  { id: "lava", name: tr("용암"), kind: "lava", color: "#ff6a1a", dice: ["dice.lava"], boards: ["board.volcano"], extras: ["emote.fire"],
    synergy: tr("지나간 길이 용암 자국으로 달아올랐다 식고, 멈춘 주사위 사이로 용암이 흘러요") },
  { id: "frost", name: tr("얼음"), kind: "frost", color: "#bfe9ff", dice: ["dice.frost", "dice.glass_blue"], boards: ["board.ice"], extras: ["bubble.frost"],
    synergy: tr("지나간 길이 얼어붙어 결정이 돋고, 멈춘 주사위들을 얼음 다리가 이어요") },
  { id: "cosmos", name: tr("우주"), kind: "cosmos", color: "#c6a3ff", dice: ["dice.galaxy"], boards: ["board.space"], extras: ["profile.planet"],
    synergy: tr("주사위가 혜성처럼 꼬리를 남기고, 멈춘 주사위들을 별자리가 이어요") },
  { id: "aurora", name: tr("오로라"), kind: "aurora", color: "#7dffcb", dice: ["dice.aurora"], boards: ["board.aurora"], extras: ["bubble.aurora"],
    synergy: tr("구르는 길을 따라 오로라 띠가 흐르고, 멈춘 주사위 위로 빛의 아치가 걸려요") },
  // COSMETIC-COLLECTION-2 (2026-12-03, catalog rev 7)
  { id: "zen", name: C2.collection.zen.name, kind: "zen", color: "#e8d9a0", dice: ["dice.pebble"], boards: ["board.zen_garden"], extras: [],
    synergy: C2.collection.zen.synergy },
  { id: "cafe", name: C2.collection.cafe.name, kind: "cafe", color: "#ffb7c9", dice: ["dice.cookie"], boards: ["board.cafe"], extras: [],
    synergy: C2.collection.cafe.synergy },
  { id: "arcade", name: tr("레트로 아케이드"), kind: "arcade", color: "#35f0ff", dice: ["dice.pixel_cube"], boards: ["board.arcade_screen"], extras: [],
    synergy: tr("주사위가 굴러간 길에 픽셀 블록이 찍히고, 멈출 때마다 +점수 글자가 튀며 CRT 줄무늬가 번쩍여요") },
  { id: "nautical", name: tr("항해 지도"), kind: "nautical", color: "#c9a14a", dice: ["dice.brass_parchment"], boards: ["board.sea_chart"], extras: [],
    synergy: tr("주사위가 굴러간 길이 항로 점선으로 남고, 멈춘 주사위들 사이로 점선이 이어지며 작은 배가 지나가요") },
  { id: "ink", name: C3.collection.ink.name, kind: "ink", color: "#8e8c86", dice: ["dice.ink_hanji"], boards: ["board.ink_landscape"], extras: [],
    synergy: C3.collection.ink.synergy },
  // ART-NEXT-GENERATION-1 §5 (catalog rev 11): 바다 separated from 심해 (own die + board synergy)
  { id: "sea", name: C5.collection.sea.name, kind: "sea", color: "#46d8c8", dice: ["dice.sea_pearl"], boards: ["board.ocean"], extras: [],
    synergy: C5.collection.sea.synergy },
  // COSMETIC-COLLECTION-4 (2026-12-11, catalog rev 10): the existing 황금·네온 items plus a new die and board each
  { id: "gold", name: C4.collection.gold.name, kind: "gold", color: "#ffd75e", dice: ["dice.gold", "dice.gold_ruby"], boards: ["board.gold_table", "board.gold_vault"], extras: ["profile.golden_die"],
    synergy: C4.collection.gold.synergy },
  { id: "neon", name: C4.collection.neon.name, kind: "neon", color: "#ff4fcf", dice: ["dice.neon_pink", "dice.neon_green", "dice.neon_cyan"], boards: ["board.neon", "board.neon_grid"], extras: ["bubble.neon"],
    synergy: C4.collection.neon.synergy },
  { id: "silver", name: C4.collection.silver.name, kind: "silver", color: "#d7dbe0", dice: ["dice.silver"], boards: ["board.silver_plate"], extras: [],
    synergy: C4.collection.silver.synergy },
  { id: "bronze", name: C4.collection.bronze.name, kind: "bronze", color: "#d08a4a", dice: ["dice.bronze"], boards: ["board.bronze_plate"], extras: [],
    synergy: C4.collection.bronze.synergy },
  // COLLECTION-6 (2026-12-13): 대리석 (existing dice + board) and 크리스마스 (all existing Christmas items, always on sale)
  { id: "marble", name: C6.collection.marble.name, kind: "marble", color: "#d9dee8", dice: ["dice.marble_white", "dice.marble_black"], boards: ["board.marble"], extras: [],
    synergy: C6.collection.marble.synergy },
  { id: "christmas", name: C6.collection.christmas.name, kind: "christmas", color: "#ff6a5a", dice: ["dice.christmas"], boards: ["board.christmas"],
    extras: ["profile.santa_penguin", "profile.rudolph", "profile.snowman", "bubble.christmas", "title.christmas", "fx.christmas", "chat.christmas_greetings", "emote.christmas_gift"],
    synergy: C6.collection.christmas.synergy },
  // CELESTIAL-INFERNAL-3 (2026-12-14, catalog rev 12): two independent mythic collections, a die and a board each
  { id: "heaven", name: C7.collection.heaven.name, kind: "heaven", color: "#ffe9a0", dice: ["dice.heaven_wing"], boards: ["board.heaven"], extras: [],
    synergy: C7.collection.heaven.synergy },
  { id: "hell", name: C7.collection.hell.name, kind: "hell", color: "#ff6a2a", dice: ["dice.hell_ember"], boards: ["board.hell"], extras: [],
    synergy: C7.collection.hell.synergy },
]));

export const collectionById = (id: string) => COLLECTIONS.find((c) => c.id === id) ?? null;
/** Every collection an item belongs to (an item may belong to more than one theme). */
export const collectionsOf = (itemId: string) => COLLECTIONS.filter((c) => c.dice.includes(itemId) || c.boards.includes(itemId) || c.extras.includes(itemId));
/**
 * The items of a collection. An item that is off sale (discontinued, D-880) counts only for someone who owns it:
 * a new player's denominator is what can be obtained today (100% stays reachable), and an owner's progress is never
 * reduced (SOCIAL-CATALOG-FINAL). Without `owned` every item is listed (data view).
 */
export const collectionItems = (c: Collection, owned?: ReadonlySet<string>): ItemDef[] =>
  [...c.dice, ...c.boards, ...c.extras].map((id) => itemById(id)).filter((i): i is ItemDef => !!i && (!owned || isOnSale(i) || owned.has(i.id)));
/** The synergy of an equipped die and board, if both belong to one collection. */
export function synergyOf(diceId: string | undefined, boardId: string | undefined): Collection | null {
  if (!diceId || !boardId) return null;
  return COLLECTIONS.find((c) => c.dice.includes(diceId) && c.boards.includes(boardId)) ?? null;
}
/**
 * CELESTIAL-INFERNAL-3: the two collections also react to each other — a heaven die on the hell board and a hell die on the heaven board
 * (presentation only, like every synergy: the dice, physics, scores and the AI never read it). `board` is the collection whose board is equipped.
 */
export type CrossSynergy = { board: "heaven" | "hell"; dice: "heaven" | "hell"; text: string };
export function crossSynergyOf(diceId: string | undefined, boardId: string | undefined): CrossSynergy | null {
  if (diceId === "dice.heaven_wing" && boardId === "board.hell") return { board: "hell", dice: "heaven", text: C7.cross.heavenOnHell };
  if (diceId === "dice.hell_ember" && boardId === "board.heaven") return { board: "heaven", dice: "hell", text: C7.cross.hellOnHeaven };
  return null;
}
export function collectionProgress(c: Collection, owned: ReadonlySet<string>) {
  const all = collectionItems(c, owned);
  return { have: all.filter((i) => owned.has(i.id)).length, total: all.length, synergyReady: c.dice.some((d) => owned.has(d)) && c.boards.some((b) => owned.has(b)) };
}
