import { describe, expect, it } from "vitest";
import { ITEMS } from "../src/economy/live/catalog";
import { SOCIAL_ITEMS } from "../src/social/catalog";
import { CHAT_GROUPS, EMOTE_GROUPS, chatGroupOf, emoteGroupOf, groupCounts, groupsFor, inGroup, isNewItem } from "../src/shell/shop/social-groups";
import { MAX_FAVORITES, favoritesFirst, loadFavorites, storeFavorites, toggleFavorite } from "../src/shell/shop/favorites";
import { sanitizeBatch, statKey, validKey } from "../src/analytics/play-stats-contract";

const emotes = ITEMS.filter((i) => i.category === "emote");
const chats = ITEMS.filter((i) => i.category === "chat");

describe("SOCIAL-INVENTORY-2 shop groups", () => {
  it("every emote is in exactly one of 다이 / 이모지, and the counts add up", () => {
    for (const e of emotes) expect(["dai", "emoji"]).toContain(emoteGroupOf(e.id));
    const c = groupCounts(emotes, "emote");
    expect(c.all).toBe(emotes.length);
    expect(c.dai + c.emoji).toBe(emotes.length);
    expect(c.dai).toBeGreaterThanOrEqual(14); // the 14 original-C Dai emotes at least
  });
  it("every chat line is in exactly one situation group (no line falls back silently)", () => {
    const ids = new Set(CHAT_GROUPS.map((g) => g.id));
    for (const c of chats) {
      expect(ids.has(chatGroupOf(c.id)), c.id).toBe(true);
      const hits = CHAT_GROUPS.filter((g) => !["all", "new"].includes(g.id) && inGroup(c, g.id));
      expect(hits.length, c.id).toBe(1);
    }
    const tally = groupCounts(chats, "chat");
    const sum = CHAT_GROUPS.filter((g) => !["all", "new"].includes(g.id)).reduce((n, g) => n + tally[g.id], 0);
    expect(sum).toBe(chats.length);
    // old lines (no feeling tag) must be placed by hand, not by the "play" fallback of an unknown id
    for (const s of SOCIAL_ITEMS) if (s.kind === "chat" && !s.emotion) expect(chatGroupOf(s.id)).toBeDefined();
  });
  it("신규 is the newest catalog revision only and 전체 never filters", () => {
    for (const i of ITEMS) expect(inGroup(i, "all")).toBe(true);
    const fresh = ITEMS.filter(isNewItem);
    expect(fresh.length).toBeGreaterThan(0);
    for (const i of fresh) expect(i.rev ?? 1).toBe(Math.max(...fresh.map((x) => x.rev ?? 1)));
  });
  it("only emotes and chats have groups", () => {
    expect(groupsFor("dice")).toEqual([]);
    expect(groupsFor("emote")).toBe(EMOTE_GROUPS);
    expect(groupsFor("chat")).toBe(CHAT_GROUPS);
  });
});

describe("SOCIAL-INVENTORY-2 favorites (device-local)", () => {
  it("toggle, cap, order and storage round trip", () => {
    let f: string[] = [];
    f = toggleFavorite(f, "emote.a");
    f = toggleFavorite(f, "chat.b");
    expect(f).toEqual(["emote.a", "chat.b"]);
    expect(toggleFavorite(f, "emote.a")).toEqual(["chat.b"]);
    const full = Array.from({ length: MAX_FAVORITES }, (_, n) => "chat.x" + n);
    expect(toggleFavorite(full, "chat.new")).toEqual(full);
    expect(favoritesFirst([{ id: "a" }, { id: "b" }, { id: "c" }], new Set(["c", "b"])).map((x) => x.id)).toEqual(["b", "c", "a"]);
    // no localStorage in node: loading is safe and empty, storing reports failure instead of throwing
    expect(loadFavorites("acc")).toEqual([]);
    expect(storeFavorites("acc", f)).toBe(false);
  });
});

describe("SOCIAL-ANALYTICS-1 counters", () => {
  it("accept catalog ids with closed dimensions and nothing else", () => {
    expect(validKey(statKey("social.send", "emote.hope_hands", "bar", "member"))).toBe(true);
    expect(validKey(statKey("social.send", "chat.once", "more", "guest"))).toBe(true);
    expect(validKey(statKey("social.equip", "emote.heart_die", "on"))).toBe(true);
    expect(validKey(statKey("social.preview", "chat.once", "guest"))).toBe(true);
    // free text / nicknames / unknown surfaces never form a key
    expect(validKey("social.send|안녕하세요!|bar|member")).toBe(false);
    expect(validKey("social.send|chat.once|bar|friend-nick")).toBe(false);
    expect(validKey("social.send|chat.once|popup|member")).toBe(false);
    expect(validKey("social.send|Chat.Once|bar|member")).toBe(false);
    expect(validKey("social.send|chat.once|bar")).toBe(false);
  });
  it("every shipped item id is a valid key part", () => {
    for (const s of SOCIAL_ITEMS) {
      expect(validKey(statKey("social.send", s.id, "bar", "guest")), s.id).toBe(true);
      expect(statKey("social.send", s.id, "more", "member").length).toBeLessThanOrEqual(96);
    }
  });
  it("a batch with the new keys passes the strict batch check", () => {
    const now = Date.parse("2026-12-02T03:00:00Z");
    const b = sanitizeBatch({ id: "abcdefghijklmnop", days: { "2026-12-02": { "social.send|emote.hope_hands|bar|member": 3, "social.preview|chat.once|guest": 1 } } }, now);
    expect(b).not.toBeNull();
  });
});
