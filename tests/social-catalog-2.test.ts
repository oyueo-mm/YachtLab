import { describe, expect, it } from "vitest";
import { ITEMS, CATALOG_REV, DEFAULT_LOADOUT, DEFAULT_SLOTS, itemById, priceOf, sellableOn, upgradeCost, validateLoadout } from "../src/economy/live/catalog";
import { drawItems } from "../src/economy/live/draw";
import { SOCIAL_ITEMS, canSend } from "../src/social/catalog";
import { NEW_SOCIAL_ITEMS, SOCIAL_REV } from "../src/social/catalog-v5";
import { EMOTE_FX, EMOTE_LEVEL_TEXT } from "../src/emote-fx";
import { EMOTE_VOICES } from "../src/sound";
import { EMOTE_ART, emoteArt } from "../src/emote-art/specs";
import { knownExtras } from "../src/emote-art/die-art";
import { ko } from "../src/i18n/messages";
import { socialKo } from "../src/i18n/social-ko";
import { chatMoodOf } from "../src/chat/chat-mood";

/** CHAT-CATALOG-2 / EMOTE-CATALOG-2 (catalog rev 5, D-790~): what the new chat lines and emotes must keep. */
const fresh = NEW_SOCIAL_ITEMS;
const shop = fresh.filter((i) => i.acquisition === "shop");
const free = fresh.filter((i) => i.acquisition === "default");

describe("CHAT-CATALOG-2 · EMOTE-CATALOG-2 catalog", () => {
  it("54 shop chat lines, 38 shop emotes and exactly 3 free items (제발!, 아…, 시무룩)", () => {
    expect(shop.filter((i) => i.kind === "chat")).toHaveLength(54);
    expect(shop.filter((i) => i.kind === "emote")).toHaveLength(38);
    expect(free.map((i) => i.id)).toEqual(["chat.please", "chat.sigh", "emote.pensive"]);
    expect(free.every((i) => i.tier === "basic")).toBe(true);
    expect(CATALOG_REV).toBeGreaterThanOrEqual(SOCIAL_REV + 1); // rev 6 = DIE-DESIGN-3 (catalog-v6.ts), on top of rev 5
  });

  it("ids are permanent and unique, the existing 84 social items did not change", () => {
    const ids = SOCIAL_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of fresh) expect(i.id).toMatch(/^(chat|emote)\.[a-z0-9_]+$/);
    const old = SOCIAL_ITEMS.filter((i) => !i.rev);
    expect(old).toHaveLength(84);
    // tier and acquisition of what existed before stay as they were (owners and slot buyers lose nothing)
    expect(itemById("chat.hello")?.acquisition).toBe("default");
    expect(itemById("emote.clap")?.acquisition).toBe("default");
    expect(itemById("emote.fire")?.tier).toBe("common");
    expect(itemById("chat.lucky_day")?.tier).toBe("epic");
    expect(old.filter((i) => i.acquisition === "default").map((i) => i.id)).toEqual(["chat.hello", "chat.fighting", "chat.great", "chat.thanks", "chat.gg", "chat.good_luck", "emote.smile", "emote.party", "emote.clap", "emote.thumbs_up"]);
  });

  it("rarity spread: 26 일반 · 19 고급 · 6 영웅 · 3 전설 lines; 12 · 10 · 8 · 5 · 3 emotes", () => {
    const n = (kind: string, tier: string) => shop.filter((i) => i.kind === kind && i.tier === tier).length;
    expect(["common", "rare", "epic", "legendary", "mythic"].map((t) => n("chat", t))).toEqual([26, 19, 6, 3, 0]);
    expect(["common", "rare", "epic", "legendary", "mythic"].map((t) => n("emote", t))).toEqual([12, 10, 8, 5, 3]);
  });

  it("lines are short Korean, none repeats an existing line, none is a taunt or an insult", () => {
    const texts = SOCIAL_ITEMS.filter((i) => i.kind === "chat").map((i) => i.text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const i of fresh.filter((i) => i.kind === "chat")) {
      expect(i.text.length, i.id).toBeLessThanOrEqual(14);
      expect(i.text, i.id).not.toMatch(/바보|멍청|쓰레기|꺼져|못하|병|죽|망했|탈퇴|사기|꿀먹|운빨/);
      expect(i.textKey, i.id).toBe("social.chat." + i.id.slice(5));
    }
  });

  it("every text lives in the i18n catalogue (LANG-1 keys), not in the catalog file", () => {
    for (const i of fresh) expect(Object.hasOwn(ko, i.textKey!), i.id).toBe(true);
    for (const [k, v] of Object.entries(socialKo)) expect(v.length, k).toBeGreaterThan(0);
  });

  it("new shop items are shop-only: draw pools, odds and tiers are untouched", () => {
    for (const i of shop) expect(itemById(i.id)?.drawExcluded, i.id).toBe(true);
    for (const tier of ["common", "rare", "epic", "legendary", "mythic"] as const)
      expect(drawItems("standard", tier).some((d) => d.rev === SOCIAL_REV)).toBe(false);
    // an older server (revision 4) cannot sell them, a revision-5 server can
    expect(sellableOn(itemById("chat.once")!, 4)).toBe(false);
    expect(sellableOn(itemById("chat.once")!, 5)).toBe(true);
  });

  it("prices come only from the tier list and the category factors (no per-item price)", () => {
    for (const i of shop) expect(ITEMS.find((d) => d.id === i.id)?.price, i.id).toBeUndefined();
    const price = (id: string) => priceOf(itemById(id)!, "coins");
    expect(price("chat.once")).toBe(135); // 일반 chat: 250 × 55 %
    expect(price("chat.perfect")).toBe(385);
    expect(price("chat.jackpot")).toBe(990);
    expect(price("chat.yacht_sail")).toBe(4500); // spark style = 100 % like the existing legendary lines
    expect(price("emote.hope_hands")).toBe(185); // 일반 emote: 250 × 75 %
    expect(price("emote.star_struck")).toBe(525);
    expect(price("emote.head_pop")).toBe(1350);
    expect(price("emote.yacht_row")).toBe(3375);
    expect(price("emote.yacht_voyage")).toBe(8250);
    expect(upgradeCost(itemById("emote.hope_hands")!, 1)).toBe(55);
    expect(itemById("chat.once")!.maxLevel).toBe(1);
    expect(itemById("emote.hope_hands")!.maxLevel).toBe(3);
  });

  it("the default equip is unchanged (original 4 emotes + 6 lines, fits the base slots); free items are owned and sendable once equipped", () => {
    expect(DEFAULT_LOADOUT.emotes).toEqual(["emote.smile", "emote.party", "emote.clap", "emote.thumbs_up"]);
    expect(DEFAULT_LOADOUT.chats).toEqual(["chat.hello", "chat.fighting", "chat.great", "chat.thanks", "chat.gg", "chat.good_luck"]);
    expect(validateLoadout(DEFAULT_LOADOUT, new Map(), DEFAULT_SLOTS).ok).toBe(true);
    // a member can equip a free item without owning it in the inventory, and the server accepts it
    const swap = { ...DEFAULT_LOADOUT, emotes: ["emote.smile", "emote.pensive"], chats: ["chat.please", "chat.sigh"] };
    expect(validateLoadout(swap, new Map(), DEFAULT_SLOTS).ok).toBe(true);
    for (const i of free) expect(canSend(i.id, new Set([i.id]))).toBe(true);
    expect(canSend("chat.once")).toBe(false); // nobody can send a shop item they do not own
  });

  it("the free entreaty and disappointment lines move like the paid ones", () => {
    expect(chatMoodOf("제발!")).toBe("plead");
    expect(chatMoodOf("아…")).toBe("sigh");
    expect(chatMoodOf("한 번만!")).toBe("plead");
  });
});

describe("EMOTE-CATALOG-2 artwork, motion and sound", () => {
  const emotes = fresh.filter((i) => i.kind === "emote");
  it("every new emote has its own artwork, a Lv.3 particle effect, a dedicated sound and level texts", () => {
    for (const e of emotes) {
      expect(emoteArt(e.id), e.id).toBeTruthy();
      expect(EMOTE_FX[e.id], e.id).toBeTruthy();
      expect(EMOTE_VOICES[EMOTE_FX[e.id].voice], e.id).toBeTypeOf("function");
      if (e.acquisition === "shop") {
        expect(EMOTE_FX[e.id].burst?.length, e.id).toBeGreaterThan(0);
        expect(EMOTE_LEVEL_TEXT[e.id]?.every((s) => s.length > 3), e.id).toBe(true);
      }
    }
    expect(Object.keys(EMOTE_ART).sort()).toEqual(emotes.map((e) => e.id).sort());
  });

  it("artwork only uses props that exist, and a fallback emoji stays for plain-text places", () => {
    const extras = new Set(knownExtras());
    for (const [id, a] of Object.entries(EMOTE_ART)) {
      for (const k of [...(a.spec?.extras ?? []), ...(a.spec?.behind ?? [])]) expect(extras.has(k), `${id}: ${k}`).toBe(true);
      expect(a.spec || a.scene, id).toBeTruthy();
    }
    for (const e of emotes) expect(e.text.length, e.id).toBeGreaterThan(0);
  });

  it("legendary and mythic emotes carry richer staging (more props or a whole scene)", () => {
    const weight = (id: string) => { const a = EMOTE_ART[id]; return a.scene ? 99 : (a.spec?.extras?.length ?? 0) + (a.spec?.behind?.length ?? 0); };
    const avg = (tier: string) => { const l = emotes.filter((e) => e.tier === tier); return l.reduce((s, e) => s + weight(e.id), 0) / l.length; };
    expect(avg("legendary")).toBeGreaterThan(avg("common"));
    expect(avg("mythic")).toBeGreaterThan(avg("legendary"));
  });

  it("particle budget: no emote bursts more than 36 particles", () => {
    for (const e of emotes) expect((EMOTE_FX[e.id].burst ?? []).reduce((s, b) => s + b.n, 0), e.id).toBeLessThanOrEqual(36);
  });
});
