import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick, scoreCategory, withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * MOBILE-REGRESSION-1/2: the dice tray (the 3D rolling table) is the main thing on the online 1:1 table. It must keep the 72 px the
 * 3D table needs and a fair share of the board on every phone, the board must not leave empty space under its content, the layout
 * must not move between my turn and the opponent's, and rotating the phone must resize the canvas with the tray.
 * Emulation only: real phones are checked by the OWNER (docs/operations/MOBILE-REGRESSION-2.md).
 */
const measure = (page: Page) =>
  page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)?.getBoundingClientRect();
    const board = r(".game-board");
    const tray = r(".game-board .physical-dice");
    const canvas = r(".game-board .dice-table-canvas"); // the dice table (a board skin adds its own, shorter, canvas)
    const surface = r(".game-board .dice-tray-area");
    const roll = r(".roll-button");
    let low = 0;
    document.querySelectorAll(".game-board *").forEach((e) => {
      const b = e.getBoundingClientRect();
      if (b.width > 4 && b.height > 4 && getComputedStyle(e).position !== "absolute") low = Math.max(low, b.bottom);
    });
    return {
      tray: Math.round(tray?.height ?? 0),
      trayTop: Math.round(tray?.top ?? 0),
      canvas: Math.round(canvas?.height ?? 0),
      surface: Math.round(surface?.height ?? 0),
      share: board && tray ? tray.height / board.height : 0,
      empty: board ? Math.round(board.bottom - low) : 999,
      rollTop: Math.round(roll?.top ?? 0),
      rollBottom: Math.round(roll?.bottom ?? 9999),
      sw: document.documentElement.scrollWidth,
      vw: innerWidth,
    };
  });

// [width, height, min tray px, min tray share of the board, min rolling surface px (the board-skin surface above the keep shelf)]
const PORTRAIT: [number, number, number, number, number][] = [
  [320, 568, 72, 0.3, 40],
  [375, 667, 140, 0.44, 95],
  [360, 740, 160, 0.49, 112],
  [390, 844, 230, 0.56, 170],
  [430, 932, 290, 0.62, 215],
];
for (const [W, H, minTray, minShare, minSurface] of PORTRAIT)
  test(`온라인 1:1 ${W}×${H}: 트레이 비율·빈 공간·턴 전환·회전`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "두 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(120_000);
    const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 120_000 });
    const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
    const make = async (w: number, h: number) =>
      (await browser.newContext({ storageState: returningVisitorState(), viewport: { width: w, height: h }, isMobile: w < 1100, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "no-preference" })).newPage();
    try {
      const a = await make(1280, 900);
      const b = await make(W, H);
      await a.goto(entry());
      const friend = a.getByRole("tab", { name: "친구 대전" });
      await expect(a.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
      if (await friend.count()) await friend.click();
      await nick(a, "민수");
      await a.getByRole("button", { name: "방 만들기" }).click();
      await expect(a.getByRole("heading", { name: "대기실" })).toBeVisible();
      const code = (await a.getByLabel("초대 코드").textContent())!.trim();
      await b.goto(entry(code));
      await nick(b, "지민");
      await b.getByRole("button", { name: "입장하기" }).click();
      await expect(a.getByRole("list", { name: "참가자" })).toContainText("지민");
      await a.getByRole("button", { name: "게임 시작" }).click();
      await expect(b.locator(".online-turn-line .turn-timer")).toBeVisible();
      await b.waitForTimeout(3000);

      // opponent's turn (the host moves first)
      const opp = await measure(b);
      // The roll area is compact up to 800 px tall (48 px button, 46 px picks) and the turn clock sits on the roll button's edge
      // (MOBILE-REGRESSION-2), so the tray keeps ≥ 72 px on 568 px phones and a quarter to half of the board above that.
      expect(opp.canvas, "3D 테이블(canvas)").toBeGreaterThanOrEqual(72);
      expect(opp.tray).toBeGreaterThanOrEqual(minTray);
      expect(opp.surface, "굴리는 면(.dice-tray-area)").toBeGreaterThanOrEqual(minSurface);
      expect(opp.share, "트레이가 보드에서 차지하는 비율").toBeGreaterThanOrEqual(minShare);
      expect(opp.empty, "보드 콘텐츠 아래 빈 공간(px)").toBeLessThanOrEqual(14);
      expect(opp.rollBottom, "굴리기·추천 점수 줄이 첫 화면 안").toBeLessThanOrEqual(H);
      expect(opp.sw).toBeLessThanOrEqual(opp.vw);

      // my turn: nothing moves when the turn changes
      await a.locator(".roll-button:enabled").click();
      await a.waitForTimeout(2200);
      await scoreCategory(a);
      await expect(b.locator(".roll-button:not(.waiting):enabled")).toBeVisible({ timeout: 15_000 });
      await b.waitForTimeout(600);
      const mine = await measure(b);
      expect(mine.tray).toBe(opp.tray);
      expect(Math.abs(mine.trayTop - opp.trayTop)).toBeLessThanOrEqual(1);
      expect(Math.abs(mine.rollTop - opp.rollTop)).toBeLessThanOrEqual(1);
      expect(mine.empty).toBeLessThanOrEqual(14);

      // my roll: the recommended scores appear beside the roll button in the same row — nothing moves, nothing overlaps, targets stay ≥ 40px
      await b.locator(".roll-button").click();
      await expect(b.locator(".roll-area .quick-pick").first()).toBeVisible({ timeout: 15_000 });
      await b.waitForTimeout(1800);
      const rolled = await measure(b);
      expect(rolled.tray).toBe(opp.tray);
      expect(Math.abs(rolled.trayTop - opp.trayTop)).toBeLessThanOrEqual(1);
      expect(Math.abs(rolled.rollTop - opp.rollTop)).toBeLessThanOrEqual(1);
      expect(rolled.rollBottom).toBeLessThanOrEqual(H);
      const row = await b.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect();
        const btn = r(document.querySelector(".roll-area .roll-button")!);
        const area = r(document.querySelector(".roll-area")!);
        return {
          btnRight: Math.round(btn.right),
          btnW: Math.round(btn.width),
          picks: [...document.querySelectorAll(".roll-area .quick-pick")].map((e) => ({ l: Math.round(r(e).left), rt: Math.round(r(e).right), t: Math.round(r(e).top), b: Math.round(r(e).bottom), h: Math.round(r(e).height), w: Math.round(r(e).width) })),
          area: { l: Math.round(area.left), r: Math.round(area.right), t: Math.round(area.top), b: Math.round(area.bottom) },
        };
      });
      expect(row.btnW, "굴리기 버튼 너비").toBeGreaterThanOrEqual(100);
      for (const p of row.picks) {
        expect(p.l, "추천 점수가 굴리기 버튼과 겹치지 않음").toBeGreaterThanOrEqual(row.btnRight);
        expect(p.rt).toBeLessThanOrEqual(row.area.r + 1);
        expect(p.t).toBeGreaterThanOrEqual(row.area.t - 1);
        expect(p.b).toBeLessThanOrEqual(row.area.b + 1);
        expect(p.h, "추천 점수 터치 높이").toBeGreaterThanOrEqual(44);
        expect(p.w, "추천 점수 터치 너비").toBeGreaterThanOrEqual(44);
      }

      // rotation: landscape uses the width (two columns), the canvas follows the tray, and portrait comes back unchanged
      await b.setViewportSize({ width: H, height: W });
      await b.waitForTimeout(1500);
      await expect.poll(async () => (await measure(b)).canvas, { timeout: 10_000 }).toBeGreaterThanOrEqual(100);
      const land = await measure(b);
      expect(land.canvas, "가로 canvas").toBeGreaterThanOrEqual(100);
      expect(Math.abs(land.canvas - land.tray), "canvas가 트레이를 따라 다시 계산됨").toBeLessThanOrEqual(2);
      expect(land.empty, "가로 보드 하단 빈 공간").toBeLessThanOrEqual(14);
      expect(land.sw).toBeLessThanOrEqual(land.vw);
      await b.setViewportSize({ width: W, height: H });
      await b.waitForTimeout(1500);
      // the table is measured again after the resize (a loaded machine may take a moment): wait for it instead of a fixed pause
      await expect.poll(async () => (await measure(b)).tray, { timeout: 10_000 }).toBe(opp.tray);
      const back = await measure(b);
      expect(Math.abs(back.canvas - back.tray)).toBeLessThanOrEqual(2);
    } finally {
      await server.close();
    }
  });

/**
 * Cosmetic combinations (the OWNER asked for volcano / lava / metal): a board skin and a dice skin are backgrounds, shadows and
 * absolutely placed canvases, so the tray, the roll area and the empty space must equal those of the default look. The server's
 * "looks" messages are rewritten in the guest's page so its table is dressed like a member's with that equipment (Lv.3, full 3D).
 */
const COMBOS: [string, string][] = [
  ["board.volcano", "dice.lava"],
  ["board.gold_table", "dice.silver"],
  ["board.storm", "dice.thunder"],
];
for (const [W, H] of [[375, 667], [360, 740]])
  for (const [board, dice] of COMBOS)
    test(`온라인 1:1 ${W}×${H}: ${board}+${dice} 꾸미기 조합에서도 트레이·빈 공간이 기본 외형과 같다`, async ({ browser }, testInfo) => {
      test.skip(testInfo.project.name === "mobile", "두 브라우저 컨텍스트를 직접 만든다");
      test.setTimeout(120_000);
      const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 120_000 });
      const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
      const make = async (w: number, h: number) =>
        (await browser.newContext({ storageState: returningVisitorState(), viewport: { width: w, height: h }, isMobile: w < 1100, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "no-preference" })).newPage();
      try {
        const a = await make(1280, 900);
        const b = await make(W, H);
        await withMotion(b, "3d"); // full 3D table and board effects: the heaviest the layout will see
        await b.addInitScript(
          ([bd, dc]) => {
            const desc = Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data")!;
            Object.defineProperty(MessageEvent.prototype, "data", {
              get() {
                const raw = desc.get!.call(this);
                if (typeof raw !== "string" || !raw.includes('"looks"')) return raw;
                try {
                  const msg = JSON.parse(raw);
                  if (!msg.looks || typeof msg.looks !== "object") return raw;
                  for (const id of Object.keys(msg.looks)) Object.assign(msg.looks[id], { board: bd, boardLv: 3, dice: dc, diceLv: 3 });
                  return JSON.stringify(msg);
                } catch {
                  return raw;
                }
              },
            });
          },
          [board, dice],
        );
        await a.goto(entry());
        const friend = a.getByRole("tab", { name: "친구 대전" });
        await expect(a.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
        if (await friend.count()) await friend.click();
        await nick(a, "민수");
        await a.getByRole("button", { name: "방 만들기" }).click();
        await expect(a.getByRole("heading", { name: "대기실" })).toBeVisible();
        const code = (await a.getByLabel("초대 코드").textContent())!.trim();
        await b.goto(entry(code));
        await nick(b, "지민");
        await b.getByRole("button", { name: "입장하기" }).click();
        await expect(a.getByRole("list", { name: "참가자" })).toContainText("지민");
        await a.getByRole("button", { name: "게임 시작" }).click();
        await expect(b.locator(".online-turn-line .turn-timer")).toBeVisible();
        await b.waitForTimeout(3000);
        const m = await measure(b);
        const dressed = await b.evaluate(() => ({ fx: document.querySelectorAll(".board-fx-canvas").length, synergy: document.querySelector(".game-board")?.getAttribute("data-synergy") ?? "", board: document.querySelector(".game-board")?.className ?? "" }));
        console.log(`COMBO ${W}x${H} ${board}+${dice} tray ${m.tray} canvas ${m.canvas} surface ${m.surface} empty ${m.empty}`);
        // the dressing really reached the table (an animated board layer exists), otherwise the comparison proves nothing
        expect(dressed.fx, "보드 효과 레이어").toBeGreaterThan(0);
        // the default-look numbers of the same phone (see the first test): 375×667 → 150, 360×740 → 169
        expect(m.tray, "트레이").toBe(H === 667 ? 150 : 169);
        expect(m.surface, "굴리는 면").toBe(H === 667 ? 102 : 120);
        expect(m.canvas).toBe(m.tray);
        expect(m.empty).toBeLessThanOrEqual(14);
        expect(m.rollBottom).toBeLessThanOrEqual(H);
        expect(m.sw).toBeLessThanOrEqual(m.vw);
      } finally {
        await server.close();
      }
    });
