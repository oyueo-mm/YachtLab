import { describe, expect, it } from "vitest";
import { DEFAULT_LOADOUT, SLOT_POOL_MAX, publicLook, sanitizeLook, sanitizeLoadout, slotPool, validateLoadout, type Loadout, type Owned, type Slots } from "../src/economy/live/catalog";
import { SLOTS } from "../src/economy/live/config";
import { SOCIAL_ITEMS } from "../src/social/catalog";
import { interleaveQuick, normalizeQuick, quickKeyIndex, quickSplit, replaceQuick } from "../src/social/quick";

/** SOCIAL-UX-3 / QUICK-CHAT-1: ordering rules and the no-loss compatibility of the pooled slots (D-780). */
const shopEmotes = SOCIAL_ITEMS.filter((s) => s.kind === "emote" && s.acquisition === "shop" && !s.retired).map((s) => s.id);
const shopChats = SOCIAL_ITEMS.filter((s) => s.kind === "chat" && s.acquisition === "shop" && !s.retired).map((s) => s.id);
const ownedAll: Owned = new Map([...shopEmotes, ...shopChats].map((id) => [id, 1]));
const base: Slots = { emote: SLOTS.emote.base, chat: SLOTS.chat.base };
const draft = (emotes: string[], chats: string[], quick?: string[]): Loadout => ({ ...DEFAULT_LOADOUT, emotes, chats, quick, levels: {} });
const defaultEmotes = DEFAULT_LOADOUT.emotes;
const defaultChats = DEFAULT_LOADOUT.chats;

describe("quick order helpers", () => {
  it("interleaves emote and line, keeps every item", () => {
    expect(interleaveQuick(["e1", "e2", "e3"], ["c1", "c2"])).toEqual(["e1", "c1", "e2", "c2", "e3"]);
    expect(interleaveQuick([], ["c1", "c2"])).toEqual(["c1", "c2"]);
  });
  it("normalizes a saved order against what is equipped", () => {
    expect(normalizeQuick(["c2", "x", "c2", "e1"], ["e1", "e2"], ["c1", "c2"])).toEqual(["c2", "e1", "c1", "e2"]);
    expect(normalizeQuick(undefined, ["e1"], ["c1"])).toEqual(["e1", "c1"]);
    expect(normalizeQuick("bad", ["e1"], [])).toEqual(["e1"]);
  });
  it("splits bar and rest, and maps Shift+1…6 by the physical key", () => {
    expect(quickSplit([1, 2, 3, 4, 5, 6, 7], 6)).toEqual({ quick: [1, 2, 3, 4, 5, 6], more: [7] });
    expect(quickKeyIndex({ code: "Digit1", shiftKey: true })).toBe(0);
    expect(quickKeyIndex({ code: "Digit6", shiftKey: true })).toBe(5);
    expect(quickKeyIndex({ code: "Digit7", shiftKey: true })).toBeNull();
    expect(quickKeyIndex({ code: "Digit1", shiftKey: false })).toBeNull(); // plain 1–5 still hold dice
    expect(quickKeyIndex({ code: "Digit1", shiftKey: true, ctrlKey: true })).toBeNull();
  });
});

describe("default loadout", () => {
  it("has a mixed default quick order covering every default item once", () => {
    const quick = DEFAULT_LOADOUT.quick!;
    expect([...quick].sort()).toEqual([...defaultEmotes, ...defaultChats].sort());
    const firstSix = quick.slice(0, 6).map((id) => id.split(".")[0]);
    expect(firstSix).toContain("emote");
    expect(firstSix).toContain("chat");
  });
});

describe("pooled equip slots", () => {
  it("accepts a mixed loadout inside the pool and writes the quick order", () => {
    const r = validateLoadout(draft(shopEmotes.slice(0, 2), [...defaultChats, ...shopChats.slice(0, 2)]), ownedAll, base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.loadout.quick).toHaveLength(r.loadout.emotes.length + r.loadout.chats.length);
  });
  it("lets one kind use the whole pool, and allows zero emotes", () => {
    const chats = [...defaultChats, ...shopChats.slice(0, 4)];
    expect(chats).toHaveLength(slotPool(base));
    expect(validateLoadout(draft([], chats), ownedAll, base).ok).toBe(true);
    expect(validateLoadout(draft(shopEmotes.slice(0, 10), []), ownedAll, base).ok).toBe(true);
  });
  it("refuses more than the pool and an empty loadout", () => {
    expect(validateLoadout(draft(shopEmotes.slice(0, 5), [...defaultChats, ...shopChats.slice(0, 5)]), ownedAll, base).ok).toBe(false);
    expect(validateLoadout(draft([], []), ownedAll, base).ok).toBe(false);
  });
  it("still refuses items that are not owned or equipped twice", () => {
    expect(validateLoadout(draft([shopEmotes[0]], defaultChats), new Map(), base).ok).toBe(false);
    expect(validateLoadout(draft([defaultEmotes[0], defaultEmotes[0]], defaultChats), ownedAll, base).ok).toBe(false);
  });
  it("keeps the player's order, drops stale ids and appends missing ones", () => {
    const worn = draft([defaultEmotes[0], defaultEmotes[1]], [defaultChats[0]], [defaultChats[0], "gone", defaultEmotes[0]]);
    const r = validateLoadout(worn, ownedAll, base);
    expect(r.ok && r.loadout.quick).toEqual([defaultChats[0], defaultEmotes[0], defaultEmotes[1]]);
  });
  it("NO LOSS: every loadout valid under the old per-kind caps stays valid, at every slot count a buyer can have", () => {
    const rng = (() => { let s = 7; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();
    const pick = <T,>(list: readonly T[], n: number) => [...list].sort(() => rng() - 0.5).slice(0, n);
    for (let emoteSlots = SLOTS.emote.base; emoteSlots <= SLOTS.emote.max; emoteSlots++) {
      for (let chatSlots = SLOTS.chat.base; chatSlots <= SLOTS.chat.max; chatSlots++) {
        const slots = { emote: emoteSlots, chat: chatSlots };
        for (let round = 0; round < 6; round++) {
          const emotes = pick([...defaultEmotes, ...shopEmotes], 1 + Math.floor(rng() * emoteSlots));
          const chats = pick([...defaultChats, ...shopChats], 1 + Math.floor(rng() * chatSlots));
          const old = draft(emotes, chats);
          const r = validateLoadout(old, ownedAll, slots);
          expect(r.ok, `${emoteSlots}/${chatSlots}`).toBe(true);
          if (r.ok) {
            expect(new Set(r.loadout.emotes)).toEqual(new Set(emotes)); // same items worn
            expect(new Set(r.loadout.chats)).toEqual(new Set(chats));
          }
        }
        expect(slotPool(slots)).toBeGreaterThanOrEqual(slotPool(base)); // a purchase only ever adds room
      }
    }
  });
  it("sanitize keeps the saved order and cuts to the pool (never grows it)", () => {
    const many = draft(shopEmotes.slice(0, 8), shopChats.slice(0, 8));
    const out = sanitizeLoadout(many, ownedAll, base);
    expect(out.emotes.length + out.chats.length).toBe(slotPool(base));
    expect(out.quick).toEqual(normalizeQuick(many.quick, many.emotes, many.chats).slice(0, slotPool(base)));
    expect(sanitizeLoadout({}, new Map(), base).emotes).toEqual(defaultEmotes);
  });
  it("the public look carries the order and a received look is bounded by the pool maximum", () => {
    const look = publicLook({ ...DEFAULT_LOADOUT, quick: [...DEFAULT_LOADOUT.quick!].reverse() }, new Map());
    expect(look.quick![0]).toBe([...DEFAULT_LOADOUT.quick!].reverse()[0]);
    const big = sanitizeLook({ ...look, chats: Array(40).fill(defaultChats[0]) });
    expect(big.chats.length).toBeLessThanOrEqual(SLOT_POOL_MAX);
  });
});

describe("replaceQuick (INVENTORY-SWAP-1)", () => {
  it("replaces in place and keeps every other slot's position", () => {
    expect(replaceQuick(["a", "b", "c", "d"], "b", "x")).toEqual(["a", "x", "c", "d"]);
  });
  it("is a no-op for an unknown slot or an item already equipped", () => {
    expect(replaceQuick(["a", "b"], "z", "x")).toEqual(["a", "b"]);
    expect(replaceQuick(["a", "b"], "a", "b")).toEqual(["a", "b"]);
  });
});
