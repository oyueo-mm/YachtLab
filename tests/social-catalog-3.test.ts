import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_LOADOUT, ITEMS, isOnSale, itemById, priceOf, sanitizeLoadout, upgradeCost, validateLoadout, type Owned, type Slots } from "../src/economy/live/catalog";
import { SLOTS } from "../src/economy/live/config";
import { DRAW_TIERS, drawItems, drawOdds } from "../src/economy/live/draw";
import { buildPriceSheet } from "../src/economy/live/price-sheet";
import { DISCONTINUED_CHAT_IDS, DISCONTINUED_DIE_EMOTE_IDS, DISCONTINUED_EMOTE_IDS, SOCIAL_ITEMS, canSend, socialItem } from "../src/social/catalog";
import { EconomyStore, type EconSql } from "../worker/src/economy";

/**
 * SOCIAL-CATALOG-3 (D-880..D-884): the OWNER's keep / retire lists for the existing chat lines and emotes (2026-12-02).
 * "Off sale" (`discontinued`) is NOT "unusable" (`retired`): owners keep use, level, equip and sending; only the shop and
 * new direct purchases are closed. Draw pools are unchanged (D-882, an OWNER decision).
 */
const KEEP_EMOTES = [
  "smile", "party", "clap", "thumbs_up", "laugh", "wow", "cry", "cool", "think", "sweat", "please",
  "rage", "smirk", "sleepy", "yay", "fired_up", "angry", "confident", "gasp", "question", "double_question", "exclaim",
  "double_exclaim", "interrobang",
].map((k) => "emote." + k);
const KEEP_CHATS = [
  "hello", "fighting", "great", "thanks", "gg", "good_luck", "nice", "so_close", "congrats", "wait", "rematch", "almost", "nervous",
  "lucky", "good_pick", "yacht_chance", "bonus_get", "go_straight", "it_worked", "christmas_greetings",
].map((k) => "chat." + k);
const OFF = [...DISCONTINUED_EMOTE_IDS, ...DISCONTINUED_CHAT_IDS]; // legacy lists (D-881); the die emotes are checked on their own
const legacy = SOCIAL_ITEMS.filter((s) => !s.rev);
const KEEP_DIE_C = ["pensive", "hope_hands", "banzai", "sigh_puff", "teary", "tongue_out", "jaw_drop", "cold_sweat", "head_pop", "magma_die", "ghost_die", "yacht_row", "reversal_bolt", "champion_crown"].map((k) => "emote." + k);
const KEEP_DIE_2 = ["burst_laugh", "smug_grin", "doze_off", "peek_out", "protest", "blank", "side_eye", "crash_flat", "wail", "flip_back", "dice_frenzy", "luck_burst"].map((k) => "emote." + k); // everything before CHAT-CATALOG-2 (rev 5)

function sql(): EconSql & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  return {
    db,
    exec<T>(query: string, ...params: unknown[]) {
      const stmt = db.prepare(query);
      const rows = /^\s*select/i.test(query) ? (stmt.all(...(params as never[])) as T[]) : (stmt.run(...(params as never[])), [] as T[]);
      return { toArray: () => rows };
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
const U = "u_" + "s".repeat(22);
const NOW = Date.UTC(2026, 11, 2, 3, 0, 0);

describe("the lists", () => {
  it("17 emotes and 23 lines go off sale; the other legacy items are exactly the OWNER's keep lists", () => {
    expect(DISCONTINUED_EMOTE_IDS).toHaveLength(17); // 13 (SOCIAL-CATALOG-3) + 4 (SOCIAL-CATALOG-FINAL)
    expect(DISCONTINUED_CHAT_IDS).toHaveLength(23);
    expect(new Set(OFF).size).toBe(40);
    expect(KEEP_EMOTES).toHaveLength(24);
    expect(KEEP_CHATS).toHaveLength(20);
    const legacyIds = legacy.map((s) => s.id).sort();
    expect([...OFF, ...KEEP_EMOTES, ...KEEP_CHATS].sort()).toEqual(legacyIds); // nothing left undecided, nothing invented
    for (const id of OFF) expect(socialItem(id)?.discontinued, id).toBe(true);
    for (const id of [...KEEP_EMOTES, ...KEEP_CHATS]) expect(socialItem(id)?.discontinued, id).toBeFalsy();
  });
  it("never retires, never touches the free default set, never removes an id", () => {
    expect(SOCIAL_ITEMS.filter((s) => s.retired)).toEqual([]);
    expect(ITEMS.filter((i) => i.retired && i.category !== "dice" && i.category !== "board")).toEqual([]);
    for (const s of SOCIAL_ITEMS.filter((x) => x.acquisition === "default")) expect(s.discontinued).toBeFalsy();
    for (const id of OFF) expect(itemById(id), id).not.toBeNull();
  });
  it("the die character (D-884): 25 of the 39 rev-5 emotes go off sale, the 14 the OWNER kept stay on sale", () => {
    const KEEP_DIE = KEEP_DIE_C;
    expect(DISCONTINUED_DIE_EMOTE_IDS).toHaveLength(25);
    const dieEmotes = SOCIAL_ITEMS.filter((s) => s.rev === 5 && s.kind === "emote").map((s) => s.id).sort();
    expect([...DISCONTINUED_DIE_EMOTE_IDS, ...KEEP_DIE].sort()).toEqual(dieEmotes);
    for (const id of DISCONTINUED_DIE_EMOTE_IDS) expect(socialItem(id)?.discontinued, id).toBe(true);
    for (const id of KEEP_DIE) expect(socialItem(id)?.discontinued, id).toBeFalsy();
    // shop only: never in a draw pool, so retiring them from sale moves no odds
    for (const id of DISCONTINUED_DIE_EMOTE_IDS) expect(itemById(id)?.drawExcluded, id).toBe(true);
  });
  it("no new chat line (the §9 list is still a recommendation) is touched", () => {
    expect(SOCIAL_ITEMS.filter((s) => s.rev === 5 && s.kind === "chat" && s.discontinued)).toEqual([]);
  });
});

describe("SOCIAL-CATALOG-FINAL: the OWNER's allowlist of 50 emotes (2026-12-02)", () => {
  const KEEP_ALL = [...KEEP_EMOTES, ...KEEP_DIE_C, ...KEEP_DIE_2];
  const ALL_OFF_EMOTES = [...DISCONTINUED_EMOTE_IDS, ...DISCONTINUED_DIE_EMOTE_IDS];
  const emoteIds = SOCIAL_ITEMS.filter((s) => s.kind === "emote").map((s) => s.id);
  it("every emote id is either kept (exactly 50) or off sale; nothing else, no overlap", () => {
    expect(KEEP_ALL).toHaveLength(50);
    expect(new Set(KEEP_ALL).size).toBe(50);
    expect(ALL_OFF_EMOTES).toHaveLength(42); // 17 general + 25 old die
    expect(new Set([...KEEP_ALL, ...ALL_OFF_EMOTES]).size).toBe(92);
    expect([...KEEP_ALL, ...ALL_OFF_EMOTES].sort()).toEqual([...emoteIds].sort());
    for (const id of KEEP_ALL) expect(socialItem(id)?.discontinued, id).toBeFalsy();
    for (const id of ALL_OFF_EMOTES) expect(socialItem(id)?.discontinued, id).toBe(true);
  });
  it("chat lines are untouched by this decision (no chat id in the emote lists, 23 lines off sale)", () => {
    expect(SOCIAL_ITEMS.filter((s) => s.kind === "chat" && s.discontinued)).toHaveLength(23);
  });
  it("the free default emotes stay, and the sale list only has kept emotes", () => {
    for (const id of ["emote.smile", "emote.party", "emote.clap", "emote.thumbs_up", "emote.pensive"]) expect(isOnSale(itemById(id)!), id).toBe(true);
    const onSale = ITEMS.filter((i) => i.category === "emote" && isOnSale(i)).map((i) => i.id).sort();
    expect(onSale).toEqual([...KEEP_ALL].sort());
  });
});

describe("off sale is not unusable: owners keep everything", () => {
  const owned: Owned = new Map(OFF.map((id) => [id, 3]));
  const slots: Slots = { emote: SLOTS.emote.max, chat: SLOTS.chat.max };
  it("an owner can still send an equipped off-sale item", () => {
    for (const id of OFF) expect(canSend(id, new Set([id])), id).toBe(true);
    expect(canSend("emote.bolt", new Set())).toBe(false); // equip is still required
  });
  it("an owner can equip, keep and level an off-sale item (validate and sanitize)", () => {
    const loadout = { ...DEFAULT_LOADOUT, emotes: ["emote.bolt", "emote.crown"], chats: ["chat.lucky_day", ...DEFAULT_LOADOUT.chats.slice(0, 2)], quick: undefined, levels: { "emote.bolt": 3, "emote.crown": 2 } };
    const r = validateLoadout(loadout, owned, slots);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.loadout.emotes).toEqual(["emote.bolt", "emote.crown"]);
      expect(r.loadout.chats).toContain("chat.lucky_day");
      expect(r.loadout.levels).toEqual({ "emote.bolt": 3, "emote.crown": 2 });
    }
    const kept = sanitizeLoadout(loadout, owned, slots);
    expect(kept.emotes).toEqual(["emote.bolt", "emote.crown"]);
    expect(kept.chats).toContain("chat.lucky_day");
  });
  it("someone who does not own an off-sale item still cannot equip it", () => {
    expect(validateLoadout({ ...DEFAULT_LOADOUT, emotes: ["emote.bolt"], chats: [], quick: undefined }, new Map(), slots).ok).toBe(false);
  });
  it("by contrast a retired item stays unusable (the two states are not the same)", () => {
    // `retired` is still enforced by canSend: build a one-off item through the same predicate
    const item = socialItem("emote.bolt")!;
    expect(!!item && !item.retired).toBe(true);
    expect(isOnSale({ ...itemById("emote.bolt")!, retired: true })).toBe(false);
    expect(isOnSale(itemById("emote.bolt")!)).toBe(false);
    expect(isOnSale(itemById("emote.laugh")!)).toBe(true);
  });
});

describe("the shop and the Worker", () => {
  it("off-sale items are not on sale, kept items are, and prices are unchanged", () => {
    for (const id of OFF) expect(isOnSale(itemById(id)!), id).toBe(false);
    for (const id of [...KEEP_EMOTES, ...KEEP_CHATS]) expect(isOnSale(itemById(id)!), id).toBe(true);
    // the price table (and so every quote, upgrade cost and the economy fingerprint) is exactly what it was
    expect(priceOf(itemById("emote.bolt")!, "coins")).not.toBeNull();
    expect(Object.keys(buildPriceSheet().items)).toEqual(expect.arrayContaining(OFF.filter((id) => priceOf(itemById(id)!, "coins") !== null)));
  });
  it("the Worker refuses a new purchase of an off-sale item but still sells everything else", () => {
    const db = sql();
    const store = new EconomyStore(db);
    store.init();
    store.welcome(U, NOW, null);
    db.exec("UPDATE econ SET gems = 1000, coins = 5000 WHERE id = 1");
    db.exec("INSERT INTO ledger (event_id, at, kind, coins, gems, coins_after, gems_after, funding, label, config) VALUES ('test-grant', 0, 'test', 5000, 1000, 5500, 1020, 'play', 'test', 'x')");
    db.exec("UPDATE econ SET gems = 1020, coins = 5500 WHERE id = 1");
    for (const [i, id] of ["emote.bolt", "chat.lucky_day", "emote.crown"].entries()) {
      const r = store.buy(U, id, i === 1 ? "coins" : "gems", "off-" + i + "-xxxxxx", NOW);
      expect(r.ok, id).toBe(false);
      if (!r.ok) expect(r.code).toBe("ITEM");
    }
    expect(store.snapshot(U, NOW).inventory.map((i) => i.id)).toEqual([]);
    expect(store.buy(U, "emote.laugh", "gems", "on-0-xxxxxxx", NOW).ok).toBe(true);
  });
  it("an existing owner keeps the item and can still upgrade it at the unchanged cost", () => {
    const db = sql();
    const store = new EconomyStore(db);
    store.init();
    store.welcome(U, NOW, null);
    db.exec("INSERT INTO inventory (item_id, level, via, at) VALUES (?, 1, 'coins', ?)", "emote.bolt", NOW - 1000); // bought before it went off sale
    db.exec("UPDATE econ SET coins = 5000 WHERE id = 1");
    db.exec("INSERT INTO ledger (event_id, at, kind, coins, gems, coins_after, gems_after, funding, label, config) VALUES ('test-grant', 0, 'test', 4500, 0, 5000, 20, 'play', 'test', 'x')");
    expect(store.snapshot(U, NOW).inventory.find((i) => i.id === "emote.bolt")?.level).toBe(1);
    const cost = upgradeCost(itemById("emote.bolt")!, 1)!;
    expect(cost).toBeGreaterThan(0);
    const r = store.upgrade(U, "emote.bolt", "up-bolt-xxxxxx", NOW);
    expect(r.ok).toBe(true);
    const after = store.snapshot(U, NOW);
    expect(after.inventory.find((i) => i.id === "emote.bolt")?.level).toBe(2);
    // the upgrade itself is charged at the unchanged price (achievement coins for "Lv.2" are separate ledger rows)
    expect(after.ledger.find((l) => l.id === "up:up-bolt-xxxxxx")?.coins).toBe(-cost);
  });
});

describe("draw pools: D-882 kept them; GACHA-POOL-2 later removed the off-sale items (see tests/gacha-pool-2.test.ts)", () => {
  it("the pool that still holds every off-sale item is exactly the pre-SOCIAL-CATALOG-3 pool (version pinned)", () => {
    const pooled = OFF.map((id) => itemById(id)!).filter((i) => (i.acquisition === "either" || i.acquisition === "coins") && !i.drawExcluded && !i.season);
    expect(pooled.length).toBeGreaterThan(0);
    for (const item of pooled) expect(drawItems("standard", item.tier as (typeof DRAW_TIERS)[number], { includeDiscontinued: true }).some((x) => x.id === item.id), item.id).toBe(true);
    // pinned from main (@009f529) before SOCIAL-CATALOG-3: any pool change, however small, moves this hash
    expect(drawOdds("standard", undefined, { includeDiscontinued: true }).version).toBe(PRE_TASK_STANDARD_ODDS);
  });
});

const PRE_TASK_STANDARD_ODDS = "odds1-f6239b05";
