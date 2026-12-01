import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * MOBILE-REGRESSION-1: on the online 1:1 phone-portrait table the dice tray kept 20–60 px on 568–740 px tall phones (the board's minimum
 * was the AI board's 180 px, but the online board also holds the seat chips and the turn clock), so no 3D table was made and the
 * 2.5D dice were clipped to a strip. The tray must keep the 72 px the 3D table needs, with the roll button on the first screen.
 */
for (const [W, H] of [[320, 568], [375, 667], [360, 740], [390, 844], [430, 932]])
  test(`온라인 1:1 ${W}×${H}: 주사위 트레이가 3D 테이블이 만들어지는 높이를 유지하고 굴리기 버튼이 첫 화면 안`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "두 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(90_000);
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
      const m = await b.evaluate(() => {
        const box = (s: string) => document.querySelector(s)?.getBoundingClientRect();
        return { tray: Math.round(box(".game-board .physical-dice")?.height ?? 0), canvas: Math.round(box(".game-board canvas")?.height ?? 0), rollBottom: Math.round(box(".roll-button")?.bottom ?? 9999), sw: document.documentElement.scrollWidth, vw: innerWidth };
      });
      // The roll area is compact up to 800 px tall (48 px button, 46 px picks, #382), and the quick bar now sits in the board
      // (SOCIAL-UX-3, D-784/D-785, 44 px cells; 40 px on ≤600 px phones): the tray keeps the 3D table's 72 px minimum on every phone (74 px at 375×667, 72 px at 568), ≥ 84 px from 740 px up (89 px at 360×740).
      const min = H >= 740 ? 84 : 72;
      expect(m.canvas, "3D 테이블(canvas)").toBeGreaterThanOrEqual(min);
      expect(m.tray).toBeGreaterThanOrEqual(min);
      expect(m.rollBottom).toBeLessThanOrEqual(H);
      expect(m.sw).toBeLessThanOrEqual(m.vw);
    } finally {
      await server.close();
    }
  });
