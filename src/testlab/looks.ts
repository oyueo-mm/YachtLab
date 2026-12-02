import { ITEMS, SLOT_POOL_MAX, type ItemCategory, type PublicLook } from "../economy/live/catalog";
import { MAX_LEVEL } from "../economy/live/config";
import { SOCIAL_ITEMS } from "../social/catalog";

/**
 * TEST-LAB-1: looks for lab seats. A lab seat has no account, so its look is chosen here and sanitized by the lab server
 * (catalog ids only). Nothing is bought, owned or spent — a look is only what the table shows.
 */
export type LookPreset = "default" | "random" | "full";
export const LOOK_PRESETS: { id: LookPreset; label: string }[] = [
  { id: "default", label: "기본" },
  { id: "random", label: "무작위 꾸미기(Lv.3)" },
  { id: "full", label: "최대 장착(채팅·이모티콘 가득)" },
];

const SINGLE = ["dice", "board", "bubble", "profile", "nameFx", "fx", "title"] as const satisfies readonly ItemCategory[];
const pickOf = <T,>(list: readonly T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];
const shuffle = <T,>(list: readonly T[], rnd: () => number) => list.map((v) => [rnd(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

/** `null` = the default look (the server's guest look). `rnd` is injectable so a test seed reproduces a look. */
export function buildLook(preset: LookPreset, rnd: () => number = Math.random): PublicLook | null {
  if (preset === "default") return null;
  const look: Record<string, unknown> = {};
  for (const category of SINGLE) {
    const options = ITEMS.filter((i) => i.category === category && !i.retired);
    const item = options.length ? pickOf(options, rnd) : null;
    if (!item) continue;
    look[category] = item.id;
    look[`${category}Lv`] = Math.min(MAX_LEVEL, item.maxLevel);
  }
  const emotes = SOCIAL_ITEMS.filter((s) => s.kind === "emote" && !s.retired);
  const chats = SOCIAL_ITEMS.filter((s) => s.kind === "chat" && !s.retired);
  const half = Math.floor(SLOT_POOL_MAX / 2);
  const chosenEmotes = preset === "full" ? emotes.slice(0, half) : shuffle(emotes, rnd).slice(0, 6);
  const chosenChats = preset === "full" ? chats.slice(0, SLOT_POOL_MAX - chosenEmotes.length) : shuffle(chats, rnd).slice(0, 6);
  look.emotes = chosenEmotes.map((e) => ({ id: e.id, lv: Math.min(MAX_LEVEL, 3) }));
  look.chats = chosenChats.map((c) => c.id);
  return look as unknown as PublicLook;
}

/** Small seeded generator (mulberry32): the same seed gives the same look, so a bug report can name it. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
