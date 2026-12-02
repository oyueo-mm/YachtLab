import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick, scoreCategory } from "./helpers";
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
    const canvas = r(".game-board canvas");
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
      share: board && tray ? tray.height / board.height : 0,
      empty: board ? Math.round(board.bottom - low) : 999,
      rollTop: Math.round(roll?.top ?? 0),
      rollBottom: Math.round(roll?.bottom ?? 9999),
      sw: document.documentElement.scrollWidth,
      vw: innerWidth,
    };
  });

// [width, height, min tray px, min tray share of the board]
const PORTRAIT: [number, number, number, number][] = [
  [320, 568, 72, 0.24],
  [375, 667, 90, 0.28],
  [360, 740, 100, 0.32],
  [390, 844, 150, 0.4],
  [430, 932, 160, 0.42],
];
for (const [W, H, minTray, minShare] of PORTRAIT)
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
      expect(opp.share, "트레이가 보드에서 차지하는 비율").toBeGreaterThanOrEqual(minShare);
      expect(opp.empty, "보드 콘텐츠 아래 빈 공간(px)").toBeLessThanOrEqual(14);
      expect(opp.rollBottom).toBeLessThanOrEqual(H);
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

      // rotation: landscape uses the width (two columns), the canvas follows the tray, and portrait comes back unchanged
      await b.setViewportSize({ width: H, height: W });
      await b.waitForTimeout(1500);
      const land = await measure(b);
      expect(land.canvas, "가로 canvas").toBeGreaterThanOrEqual(100);
      expect(Math.abs(land.canvas - land.tray), "canvas가 트레이를 따라 다시 계산됨").toBeLessThanOrEqual(2);
      expect(land.empty, "가로 보드 하단 빈 공간").toBeLessThanOrEqual(14);
      expect(land.sw).toBeLessThanOrEqual(land.vw);
      await b.setViewportSize({ width: W, height: H });
      await b.waitForTimeout(1500);
      const back = await measure(b);
      expect(back.tray).toBe(opp.tray);
      expect(Math.abs(back.canvas - back.tray)).toBeLessThanOrEqual(2);
    } finally {
      await server.close();
    }
  });
