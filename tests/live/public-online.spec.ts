import { expect, test, devices, type Browser, type Page } from "@playwright/test";
import { returningVisitorState } from "../ui/visitor";
import { nick, scoreCategory } from "../ui/helpers";

/**
 * Two separate browsers (desktop + phone) play a full online game on the public site (the official
 * domain; the old GitHub Pages address now moves players there), which connects to the deployed Worker by itself (no ?online-server parameter).
 */
// DOMAIN-2: the same game on the official domain when LIVE_SITE_URL is set (playwright.live.config.ts).
const SITE_URL = process.env.LIVE_SITE_URL || "https://yachtdicelab.app/";
const SITE_ORIGIN = new URL(SITE_URL).origin;
async function device(browser: Browser, kind: "desktop" | "phone") {
  // A returning visitor (no first-visit tours), like the CI two-browser test (tests/ui/online.spec.ts).
  const ctx = await browser.newContext({ storageState: returningVisitorState(SITE_ORIGIN), ...(kind === "phone" ? devices["Pixel 7"] : { viewport: { width: 1280, height: 900 } }), reducedMotion: "reduce" });
  return ctx.newPage();
}

/** Online entry on the 친구 대전 tab (the public server opens on 빠른 대전). */
async function openFriend(p: Page, url = "#online") {
  await p.goto(url);
  const friend = p.getByRole("tab", { name: "친구 대전" });
  await expect(p.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
  if (await friend.count()) await friend.click();
}

test("공개 사이트: 두 브라우저가 초대 링크로 만나 12라운드를 완주한다", async ({ browser }) => {
  const a = await device(browser, "desktop");
  const b = await device(browser, "phone");
  // The nickname is edited on the profile page, not on the online screens.
  await a.goto("#online");
  await nick(a, "공개A");
  await openFriend(a);
  await a.getByRole("button", { name: "방 만들기" }).click();
  await expect(a.getByRole("heading", { name: "대기실" })).toBeVisible();
  const code = (await a.getByLabel("초대 코드").textContent())!.trim();
  // The link from the waiting room is the public site URL with the room code and the closed invite attribution (GROWTH-ANALYTICS-1, client.ts inviteLink).
  const link = await a.getByLabel("초대 링크").inputValue();
  expect(link).toBe(`${SITE_URL}?room=${code}&utm_source=invite&utm_medium=invite#online`);
  await b.goto(link);
  await expect(b.getByText("공개A 님의 방에 초대받았어요")).toBeVisible();
  await nick(b, "공개B");
  await b.getByRole("button", { name: "입장하기" }).click();
  await expect(a.getByRole("list", { name: "참가자" })).toContainText("공개B");
  await a.getByRole("button", { name: "게임 시작" }).click();
  for (let turn = 0; turn < 24; turn++) {
    let current: Page | null = null;
    await expect(async () => {
      for (const p of [a, b]) if (await p.locator(".roll-button:not(.waiting):enabled").count()) current = p;
      expect(current).not.toBeNull();
    }).toPass({ timeout: 20_000 });
    const page = current!;
    await page.locator(".roll-button").click();
    await expect(page.locator(".board-top b")).toHaveText("1");
    if (turn === 0) {
      // hold C → A on one screen: both screens show the same dice, held set and shelf order
      const other = page === a ? b : a;
      for (const id of [2, 0]) await page.locator(`.game-board .die-button[aria-label^="주사위 ${id + 1},"]`).click();
      for (const p of [page, other]) await expect(p.locator("[data-hold-order]")).toHaveAttribute("data-hold-order", "2,0");
      const shown = (p: Page) => p.evaluate(() => [...document.querySelectorAll(".game-board .die-button")].map((d) => d.getAttribute("aria-label")).join("|"));
      await expect.poll(() => shown(other)).toBe(await shown(page));
    }
    if (turn === 1) {
      // refresh mid-turn: same seat, same roll
      await page.reload();
      await expect(page.locator(".board-top b")).toHaveText("1");
    }
    await scoreCategory(page);
    await expect(page.locator(".roll-button.waiting")).toBeVisible();
  }
  // The online result screen (A3), as in tests/ui/online.spec.ts.
  for (const p of [a, b]) await expect(p.locator(".a3-result")).toBeVisible();
  const sa = (await a.locator(".a3-result .online-final").textContent())!.split(":").map((s) => Number(s.trim()));
  const sb = (await b.locator(".a3-result .online-final").textContent())!.split(":").map((s) => Number(s.trim()));
  expect(sb).toEqual([sa[1], sa[0]]);
});
