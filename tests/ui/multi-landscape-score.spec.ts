import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * MOBILE-REGRESSION-2 (VISUAL-QA-1 `score-unreachable`): in 3- and 4-player online rooms a short landscape phone (≤ 520px high) shows the
 * score sheet beside the board and hides the score button and the quick picks (landscape.css). The phone block of multi-table.css used to
 * turn the grid into one column and hide that sheet too, so after a roll there was no score control on screen at all.
 * The sheet must be on screen, inside the viewport horizontally, and one tap on it must record a score. Portrait keeps the button + picks.
 */
for (const [players, W, H] of [[3, 568, 320], [4, 740, 360]] as const)
  test(`${players}인 온라인 방 ${W}×${H} 가로: 굴린 뒤 점수판이 화면 안에 있고 탭 한 번으로 기록된다`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "여러 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(180_000);
    const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 120_000 });
    const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
    const make = async (w: number, h: number) =>
      (await browser.newContext({ storageState: returningVisitorState(), viewport: { width: w, height: h }, isMobile: w < 1100, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "no-preference" })).newPage();
    try {
      const host = await make(1280, 900);
      await host.goto(entry());
      const friend = host.getByRole("tab", { name: "친구 대전" });
      await expect(host.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
      if (await friend.count()) await friend.click();
      await nick(host, "방장");
      await host.getByLabel("최대 인원").selectOption(String(players));
      await host.getByRole("button", { name: "방 만들기" }).click();
      await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
      const code = (await host.getByLabel("초대 코드").textContent())!.trim();
      const guests: Page[] = [];
      for (let i = 1; i < players; i++) {
        const g = await make(i === 1 ? W : 1000, i === 1 ? H : 800); // the first guest is the landscape phone
        await g.goto(entry(code));
        await nick(g, `게스트${i}`);
        await g.getByRole("button", { name: "입장하기" }).click();
        await expect(g.getByRole("button", { name: "준비 완료" })).toBeVisible();
        guests.push(g);
      }
      for (const g of guests) await g.getByRole("button", { name: "준비 완료" }).click();
      await host.getByRole("button", { name: /게임 시작/ }).click();
      const phone = guests[0];
      const others = [host, ...guests.slice(1)];
      const roll = phone.locator(".roll-button");
      await expect(roll).toBeVisible({ timeout: 15_000 });
      // let the others play until it is the phone's turn (turn order is random)
      await expect(async () => {
        if (await roll.isEnabled()) return;
        for (const p of others) {
          if (await p.locator(".roll-button:enabled").count()) {
            await p.locator(".roll-button:enabled").click({ timeout: 1000 }).catch(() => undefined);
            await p.waitForTimeout(1800);
            await p.locator(".multi-scores .score-option").first().click({ timeout: 2000 }).catch(() => undefined);
          }
        }
        await expect(roll).toBeEnabled({ timeout: 1500 });
      }).toPass({ timeout: 60_000 });
      await roll.click();
      await phone.waitForTimeout(2500);
      const m = await phone.evaluate(() => {
        const vis = (s: string) => [...document.querySelectorAll(s)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== "none"; });
        const sheet = document.querySelector(".multi-scores")?.getBoundingClientRect();
        return { options: vis(".multi-scores .score-option").length, sheetLeft: Math.round(sheet?.left ?? -1), sheetRight: Math.round(sheet?.right ?? -1), vw: innerWidth, sw: document.documentElement.scrollWidth };
      });
      expect(m.options, "점수 칸(탭해서 기록)").toBeGreaterThan(0);
      expect(m.sheetLeft).toBeGreaterThanOrEqual(0);
      expect(m.sheetRight).toBeLessThanOrEqual(m.vw + 1);
      expect(m.sw, "가로 넘침 없음").toBeLessThanOrEqual(m.vw);
      const option = phone.locator(".multi-scores .score-option").first();
      await option.scrollIntoViewIfNeeded();
      await option.click();
      // recorded: it is no longer the phone's turn to roll
      await expect(roll).toBeDisabled({ timeout: 10_000 });
    } finally {
      await server.close();
    }
  });

test("4인 온라인 방 375×667 세로: 점수 기록 버튼으로 점수판을 열어 모든 족보에 기록할 수 있고(추천 점수 줄은 없음) 인라인 점수판은 숨겨진다", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "여러 브라우저 컨텍스트를 직접 만든다");
  test.setTimeout(150_000);
  const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 120_000 });
  const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
  const make = async (w: number, h: number) =>
    (await browser.newContext({ storageState: returningVisitorState(), viewport: { width: w, height: h }, isMobile: w < 1100, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "no-preference" })).newPage();
  try {
    const host = await make(1280, 900);
    await host.goto(entry());
    const friend = host.getByRole("tab", { name: "친구 대전" });
    await expect(host.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
    if (await friend.count()) await friend.click();
    await nick(host, "방장");
    await host.getByLabel("최대 인원").selectOption("4");
    await host.getByRole("button", { name: "방 만들기" }).click();
    await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
    const code = (await host.getByLabel("초대 코드").textContent())!.trim();
    const phone = await make(375, 667);
    const guests: Page[] = [phone];
    await phone.goto(entry(code));
    await nick(phone, "게스트1");
    await phone.getByRole("button", { name: "입장하기" }).click();
    for (const n of [2, 3]) {
      const g = await make(1000, 800);
      await g.goto(entry(code));
      await nick(g, `게스트${n}`);
      await g.getByRole("button", { name: "입장하기" }).click();
      guests.push(g);
    }
    for (const g of guests) await g.getByRole("button", { name: "준비 완료" }).click();
    await host.getByRole("button", { name: /게임 시작/ }).click();
    await expect(phone.locator(".roll-button")).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByRole("button", { name: "점수판 열기" })).toBeVisible();
    await expect(phone.locator(".multi-scores")).toBeHidden();
    // BOARD-SPACE-3: the quick-pick row is gone; scoring goes through the score sheet (every open category, one tap on a cell).
    await expect(phone.getByRole("group", { name: "추천 점수 바로 기록" })).toHaveCount(0);
    const others = [host, ...guests.slice(1)];
    // let the others play until it is the phone's turn (turn order is random), then roll once
    await expect(async () => {
      if (await phone.locator(".roll-button").isEnabled()) return;
      for (const p of others) {
        if (await p.locator(".roll-button:enabled").count()) {
          await p.locator(".roll-button:enabled").click({ timeout: 1000 }).catch(() => undefined);
          await p.waitForTimeout(1800);
          await p.locator(".multi-scores .score-option").first().click({ timeout: 2000 }).catch(() => undefined);
        }
      }
      await expect(phone.locator(".roll-button")).toBeEnabled({ timeout: 1500 });
    }).toPass({ timeout: 90_000 });
    await phone.locator(".roll-button").click();
    await phone.waitForTimeout(2500);
    await phone.getByRole("button", { name: "점수판 열기" }).click();
    const sheet = phone.getByRole("dialog", { name: "점수판" });
    await expect(sheet.locator(".mobile-quick-score-button")).toHaveCount(12);
  } finally {
    await server.close();
  }
});
