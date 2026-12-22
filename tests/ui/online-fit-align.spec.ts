import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick } from "./helpers";
import { returningVisitorState } from "./visitor";
import { openScenario } from "./layout/scenarios";

/** UI-UX-1: in a 3-player online room on a PC the sheet ends on the board's bottom line, and a throw does not move the board. */
for (const [W, H] of [[1366, 768], [1920, 1080]] as const)
  test(`3인 온라인 방 PC ${W}×${H}: 점수판 아래 줄이 보드와 맞고 굴려도 보드가 움직이지 않는다`, async ({ browser }, info) => {
    test.skip(info.project.name !== "desktop", "여러 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(120_000);
    const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 120_000 });
    const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
    const make = async () => (await browser.newContext({ storageState: returningVisitorState(), viewport: { width: W, height: H }, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "no-preference" })).newPage();
    const rect = (p: Page, s: string) => p.evaluate((sel) => { const b = document.querySelector(sel)!.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), width: Math.round(b.width) }; }, s);
    try {
      const host = await make();
      await host.goto(entry());
      const friend = host.getByRole("tab", { name: "친구 대전" });
      await expect(host.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
      if (await friend.count()) await friend.click();
      await nick(host, "방장");
      await host.getByLabel("최대 인원").selectOption("3");
      await host.getByRole("button", { name: "방 만들기" }).click();
      await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
      const code = (await host.getByLabel("초대 코드").textContent())!.trim();
      const guests: Page[] = [];
      for (let i = 1; i < 3; i++) {
        const g = await make();
        await g.goto(entry(code));
        await nick(g, `게스트${i}`);
        await g.getByRole("button", { name: "입장하기" }).click();
        await expect(g.getByRole("button", { name: "준비 완료" })).toBeVisible();
        guests.push(g);
      }
      for (const g of guests) await g.getByRole("button", { name: "준비 완료" }).click();
      await host.getByRole("button", { name: /게임 시작/ }).click();
      await expect(host.locator(".multi-scores")).toBeVisible({ timeout: 15_000 });
      await host.waitForTimeout(1500);
      const board0 = await rect(host, ".game-board");
      const sheet = await rect(host, ".multi-scores");
      expect(Math.abs(board0.bottom - sheet.bottom), "아래 줄").toBeLessThanOrEqual(4);
      expect(Math.abs(board0.top - sheet.top), "위 줄").toBeLessThanOrEqual(2);
      for (const p of [host, ...guests]) {
        if (await p.locator(".roll-button:enabled").count()) { await p.locator(".roll-button:enabled").click().catch(() => undefined); await p.waitForTimeout(3000); }
      }
      expect(await rect(host, ".game-board"), "굴린 뒤").toEqual(board0);
      expect(await host.evaluate(() => document.documentElement.scrollWidth - innerWidth), "가로 넘침").toBeLessThanOrEqual(0);
      if (H >= 900) expect(await host.evaluate(() => document.documentElement.scrollHeight - innerHeight), "세로 넘침").toBeLessThanOrEqual(0);
    } finally {
      await server.close?.();
    }
  });

/** 1:1 online and spectating use a shorter board than AI games (items.css); the sheet's rows follow it. */
for (const mode of ["online-1v1", "spectate"] as const)
  for (const [W, H] of [[1366, 768], [1440, 900], [1920, 1080]] as const)
    test(`${mode} PC ${W}×${H}: 점수판 아래 줄이 보드 아래 줄과 맞는다`, async ({ browser }, info) => {
      test.skip(info.project.name !== "desktop", "PC 프로젝트");
      test.setTimeout(180_000);
      const s = await openScenario(browser, mode, { name: `d${W}x${H}`, w: W, h: H, mobile: false } as never);
      try {
        await s.page.waitForTimeout(2000);
        const r = await s.page.evaluate(() => {
          const f = (q: string) => { const b = document.querySelector(q)!.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
          return { board: f(".game-board"), sheet: f(".game-grid > .scoreboard"), ov: document.documentElement.scrollWidth - innerWidth, oh: document.documentElement.scrollHeight - innerHeight, boardH: Math.round(document.querySelector(".game-board")!.getBoundingClientRect().height) };
        });
        expect(Math.abs(r.board.bottom - r.sheet.bottom), "아래 줄").toBeLessThanOrEqual(4);
        expect(Math.abs(r.board.top - r.sheet.top), "위 줄").toBeLessThanOrEqual(2);
        expect(r.ov, "가로 넘침").toBeLessThanOrEqual(0);
        // QUICK-POPUP-1 follow-up: on a tall PC the board uses the height the reaction row gave back, and the page still does not scroll
        if (H >= 900) {
          expect(r.oh, "세로 넘침").toBeLessThanOrEqual(0);
          expect(r.boardH, "보드 높이(100dvh − 240px)").toBeGreaterThanOrEqual(H - 240 - 2);
        }
      } finally {
        await s.close();
      }
    });
