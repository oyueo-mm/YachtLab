import { describe, expect, it } from "vitest";
import { CATALOG_REV, ITEMS, itemById, lookAt, sellableOn } from "../src/economy/live/catalog";
import { isOnSale } from "../src/economy/live/catalog";
import { COLLECTIONS, collectionById, collectionItems, collectionProgress, collectionsOf, synergyOf } from "../src/economy/live/collections";
import { DRAW_TIERS, drawItems } from "../src/economy/live/draw";
import { DICE_FX } from "../src/dice3d/dice-fx";
import { BOARD_FX } from "../src/board-fx";
import { contrast } from "../src/dice3d/face-paint";

describe("테마 컬렉션 (2026-11-27)", () => {
  it("모든 컬렉션은 실제 상품의 주사위와 보드판을 가지고, 우선 테마 10개를 덮는다", () => {
    expect(COLLECTIONS.map((c) => c.id).slice(0, 10)).toEqual(["lightning", "meadow", "bloom", "sakura", "forest", "abyss", "lava", "frost", "cosmos", "aurora"]); // later collections (COLLECTION-2: zen, cafe …) are appended
    for (const c of COLLECTIONS) {
      expect(c.dice.length, c.id).toBeGreaterThan(0);
      expect(c.boards.length, c.id).toBeGreaterThan(0);
      for (const id of [...c.dice, ...c.boards, ...c.extras]) expect(itemById(id), `${c.id}: ${id}`).not.toBeNull();
      for (const id of c.dice) expect(itemById(id)!.category).toBe("dice");
      for (const id of c.boards) expect(itemById(id)!.category).toBe("board");
    }
  });
  it("신규 상품은 고유 연출·판매 전용(뽑기 확률 불변)·카탈로그 2판", () => {
    const fresh = ITEMS.filter((i) => i.rev === 2);
    expect(fresh.map((i) => i.id).sort()).toEqual(["board.flower_field", "board.forest", "board.meadow", "board.sakura", "board.storm", "board.volcano", "dice.abyss", "dice.flower", "dice.meadow", "dice.sakura", "dice.thunder"]);
    for (const i of fresh) {
      expect(i.drawExcluded, i.id).toBe(true);
      expect(i.maxLevel).toBe(3);
      expect(collectionsOf(i.id).length, i.id).toBeGreaterThan(0);
      if (i.category === "dice") {
        expect(DICE_FX[i.id], i.id).toBeTruthy();
        const l = lookAt(i, 1).dice!;
        expect(contrast(l.face, l.pip), i.id).toBeGreaterThan(4.5); // pips stay readable
      } else expect(BOARD_FX[i.id], i.id).toBeTruthy();
    }
    // pale dice keep dark, readable pips at every level (no pip glow)
    for (const id of ["dice.meadow", "dice.flower", "dice.sakura"]) expect(lookAt(itemById(id), 3).dice!.glow, id).toBeUndefined();
    // the random draw pools contain exactly the launch items (odds of existing items unchanged)
    for (const tier of DRAW_TIERS) expect(drawItems("standard", tier).some((i) => i.rev === 2)).toBe(false);
    expect(CATALOG_REV).toBeGreaterThanOrEqual(6); // rev 9 = COSMETIC-COLLECTION-2 (수묵화); rev 8 = COSMETIC-COLLECTION-2 (레트로 아케이드·항해 지도); rev 7 = COSMETIC-COLLECTION-2 (고요한 정원·디저트 카페); rev 6 = the 12 emotes of the second Die series (DIE-DESIGN-3); rev 5 = 92 shop chat lines and emotes + 3 free (CHAT-CATALOG-2); rev 4 = upgrade support for four bubbles (BAL option E); rev 3 = C5 activity-streak titles only (achievement-only, never sold)
    // an older server (no revision) cannot sell them; a revision-2 server can
    const thunder = itemById("dice.thunder")!;
    expect(sellableOn(thunder, undefined)).toBe(false);
    expect(sellableOn(thunder, 2)).toBe(true);
    expect(sellableOn(itemById("dice.lava")!, undefined)).toBe(true);
  });
  it("레트로 아케이드·항해 지도(카탈로그 8판): 레어 주사위 Lv.1, 에픽 보드판 Lv.1~3, 상점 먼저(GACHA-POOL-3@2부터 뽑기 포함), 짝 시너지", () => {
    const fresh = ITEMS.filter((i) => i.rev === 8 && ["arcade", "nautical"].some((c) => collectionsOf(i.id).some((x) => x.id === c)));
    expect(fresh.map((i) => i.id).sort()).toEqual(["board.arcade_screen", "board.sea_chart", "dice.brass_parchment", "dice.pixel_cube"]);
    for (const i of fresh) {
      expect(i.drawExcluded, i.id).toBeFalsy();
      expect(i.tier, i.id).toBe(i.category === "dice" ? "rare" : i.id === "board.arcade_screen" ? "legendary" : "epic"); // BOARD-TUNING-2 §4: 아케이드 보드판 전설
      expect(i.maxLevel, i.id).toBe(i.category === "dice" ? 1 : 3);
      if (i.category === "dice") {
        const l = lookAt(i, 1).dice!;
        expect(contrast(l.face, l.pip), i.id).toBeGreaterThan(4.5);
      } else expect(BOARD_FX[i.id], i.id).toBeTruthy();
    }
    expect(synergyOf("dice.pixel_cube", "board.arcade_screen")?.kind).toBe("arcade");
    expect(synergyOf("dice.brass_parchment", "board.sea_chart")?.kind).toBe("nautical");
    expect(synergyOf("dice.pixel_cube", "board.sea_chart")).toBeNull();
    for (const id of fresh.map((i) => i.id)) expect(DRAW_TIERS.some((tier) => drawItems("standard", tier).some((i) => i.id === id)), id).toBe(true);
  });
  it("수묵화(카탈로그 9판): 에픽 주사위·보드판 Lv.1~3, 판매 전용, 짝 시너지", () => {
    const fresh = ITEMS.filter((i) => i.rev === 9);
    expect(fresh.map((i) => i.id).sort()).toEqual(["board.ink_landscape", "dice.ink_hanji"]);
    for (const i of fresh) {
      expect(i.drawExcluded, i.id).toBe(true);
      expect(i.tier, i.id).toBe("epic");
      expect(i.maxLevel, i.id).toBe(3);
    }
    expect(BOARD_FX["board.ink_landscape"]).toBeTruthy();
    const l = lookAt(itemById("dice.ink_hanji")!, 1).dice!;
    expect(contrast(l.face, l.pip)).toBeGreaterThan(4.5);
    expect(synergyOf("dice.ink_hanji", "board.ink_landscape")?.kind).toBe("ink");
    expect(synergyOf("dice.ink_hanji", "board.sea_chart")).toBeNull();
    for (const tier of DRAW_TIERS) expect(drawItems("standard", tier).some((i) => i.rev === 9)).toBe(false);
  });
  it("황금·네온 컬렉션(카탈로그 10판): 전설 주사위·보드판 Lv.1~3, 판매 전용, 기존 황금·네온 상품과 한 컬렉션, 짝 시너지", () => {
    const fresh = ITEMS.filter((i) => i.rev === 10);
    expect(fresh.map((i) => i.id).sort()).toEqual(["board.bronze_plate", "board.gold_vault", "board.neon_grid", "board.silver_plate", "dice.gold_ruby", "dice.neon_cyan"]);
    for (const i of fresh) {
      expect(i.drawExcluded, i.id).toBe(true);
      expect(i.tier, i.id).toBe(/silver|bronze/.test(i.id) ? "epic" : "legendary");
      expect(i.maxLevel, i.id).toBe(3);
      if (i.category === "dice") {
        const l = lookAt(i, 1).dice!;
        expect(contrast(l.face, l.pip), i.id).toBeGreaterThan(4.5);
      } else expect(BOARD_FX[i.id], i.id).toBeTruthy();
    }
    expect(synergyOf("dice.silver", "board.silver_plate")?.kind).toBe("silver");
    expect(synergyOf("dice.bronze", "board.bronze_plate")?.kind).toBe("bronze");
    expect(synergyOf("dice.silver", "board.bronze_plate")).toBeNull();
    const gold = collectionById("gold")!, neon = collectionById("neon")!;
    expect([...gold.dice, ...gold.boards].sort()).toEqual(["board.gold_table", "board.gold_vault", "dice.gold", "dice.gold_ruby"]);
    expect([...neon.dice, ...neon.boards].sort()).toEqual(["board.neon", "board.neon_grid", "dice.neon_cyan", "dice.neon_green", "dice.neon_pink"]);
    // existing items keep their ids and tiers; they only join a collection
    for (const id of ["dice.gold", "board.gold_table", "dice.neon_pink", "dice.neon_green", "board.neon"]) expect(itemById(id)!.tier).toBe("legendary");
    expect(synergyOf("dice.gold_ruby", "board.gold_vault")?.kind).toBe("gold");
    expect(synergyOf("dice.gold", "board.gold_vault")?.kind).toBe("gold");
    expect(synergyOf("dice.neon_cyan", "board.neon")?.kind).toBe("neon");
    expect(synergyOf("dice.neon_pink", "board.neon_grid")?.kind).toBe("neon");
    expect(synergyOf("dice.gold_ruby", "board.neon_grid")).toBeNull();
    for (const tier of DRAW_TIERS) expect(drawItems("standard", tier).some((i) => i.rev === 10)).toBe(false);
  });
  it("시너지는 같은 컬렉션의 주사위와 보드판을 함께 장착했을 때만", () => {
    expect(synergyOf("dice.thunder", "board.storm")?.kind).toBe("lightning");
    expect(synergyOf("dice.lava", "board.volcano")?.kind).toBe("lava");
    expect(synergyOf("dice.galaxy", "board.space")?.kind).toBe("cosmos");
    expect(synergyOf("dice.thunder", "board.space")).toBeNull();
    expect(synergyOf("dice.classic", "board.charcoal")).toBeNull();
    const c = COLLECTIONS.find((x) => x.id === "lava")!;
    expect(collectionProgress(c, new Set(["dice.lava"]))).toMatchObject({ have: 1, synergyReady: false });
    expect(collectionProgress(c, new Set(["dice.lava", "board.volcano"]))).toMatchObject({ synergyReady: true });
  });
  it("판매 종료 상품은 보유자에게만 분모에 들어간다: 신규 이용자는 지금 얻을 수 있는 상품만으로 100%", () => {
    const lava = COLLECTIONS.find((x) => x.id === "lava")!; // extras: emote.fire (off sale)
    const fresh = collectionProgress(lava, new Set());
    const owner = collectionProgress(lava, new Set(["emote.fire"]));
    expect(owner.total).toBe(fresh.total + 1);
    expect(owner.have).toBe(1);
    for (const c of COLLECTIONS) {
      const all = collectionItems(c).filter(isOnSale).map((i) => i.id);
      expect(collectionProgress(c, new Set(all))).toMatchObject({ have: all.length, total: all.length }); // 100% without any off-sale item
    }
  });
});

import { SEASONS, remainingText, seasonActive, seasonUpcoming } from "../src/economy/live/seasons";
describe("기간 한정 판매 (서버 시간 기준)", () => {
  const s = SEASONS["christmas-2026"];
  it("판매 전·중·후를 서버 시각으로 구분하고, 끝난 뒤에도 거짓 연장 없이 종료로 본다", () => {
    expect(seasonActive("christmas-2026", s.start - 1)).toBe(false);
    expect(seasonUpcoming("christmas-2026", s.start - 86_400_000)).toBe(true);
    expect(seasonUpcoming("christmas-2026", s.start - 30 * 86_400_000)).toBe(false); // announced at most 14 days ahead
    expect(seasonActive("christmas-2026", s.start)).toBe(true);
    expect(remainingText("christmas-2026", s.end - 3 * 86_400_000 - 2 * 3_600_000)).toBe(" · 남은 기간 3일 2시간");
    expect(seasonActive("christmas-2026", s.end)).toBe(false);
    expect(remainingText("christmas-2026", s.end + 1)).toBe("");
    expect(s.rerun).toMatch(/재판매/);
  });
});
