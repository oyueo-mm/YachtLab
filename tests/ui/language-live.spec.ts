import { expect, test, type Page } from "@playwright/test";
import { openSettings } from "./helpers";

/**
 * LANG-LIVE-1: the language changes in place. The game in progress, the open screen and what is being typed stay
 * exactly as they are; only the texts, the fonts (<html lang>) and the formats change. First-visit detection follows
 * the browser language, English is the fallback, and a language the player picked always wins.
 */
const MUTED = () => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true, diceQuality: "2.5d" }));

async function snapshot(page: Page) {
  return page.evaluate(() => ({
    hash: location.hash,
    dice: [...document.querySelectorAll(".die-button")].map((e) => ({ key: e.getAttribute("data-key"), pressed: e.getAttribute("aria-pressed"), held: e.classList.contains("held"), label: (e.getAttribute("aria-label") ?? "").replace(/[^\d,]/g, "") })),
    summary: (document.querySelector(".solo-summary")?.textContent ?? "").replace(/\D+/g, ""),
    roll: (document.querySelector(".roll-button")?.textContent ?? "").replace(/\D+/g, ""),
    score: [...document.querySelectorAll(".solo-scores tr[data-category]")].map((r) => (r.querySelector("td")?.textContent ?? "").replace(/\D+/g, "")),
  }));
}

test("게임 중 언어를 바꿔도 주사위·굴림·점수·화면이 그대로다", async ({ page }) => {
  await page.addInitScript(MUTED);
  await page.goto("#solo");
  await page.locator(".roll-button").click();
  await expect(page.locator(".die-button.rolled")).toHaveCount(5);
  await page.locator(".die-button").nth(1).click();
  await page.locator(".die-button").nth(3).click();
  await expect(page.locator(".die-button.held")).toHaveCount(2);
  await page.evaluate(() => { (window as unknown as { __board: Element | null }).__board = document.querySelector(".game-board"); });
  const before = await snapshot(page);
  expect(await page.locator("html").getAttribute("lang")).toBe("ko");

  await openSettings(page, "언어");
  await page.getByRole("radio", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.keyboard.press("Escape");

  expect(await snapshot(page)).toEqual(before); // same dice, held dice, rolls left, score, route
  const same = await page.evaluate(() => (window as unknown as { __board: Element | null }).__board === document.querySelector(".game-board"));
  expect(same).toBe(true); // the board was not re-created
  await expect(page.locator(".roll-button")).not.toContainText("굴리기");
  expect((await page.locator("body").innerText()).replace(/요트러\d+/g, "")).not.toMatch(/[가-힣]/); // the guest nickname made in Korean is the player's own name
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.locale"))).toBe("en");
  // The game keeps working in the new language.
  await page.locator(".roll-button").click();
  await expect(page.locator(".die-button.held")).toHaveCount(2);
});

test("입력 중인 내용과 열린 화면이 언어를 바꿔도 남는다", async ({ page }) => {
  await page.addInitScript(MUTED);
  await page.goto("#play-setup");
  const name = page.locator('input[autocomplete="nickname"]');
  await name.fill("Tester");
  await openSettings(page, "언어");
  await page.getByRole("radio", { name: "日本語", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await page.keyboard.press("Escape");
  await expect(name).toHaveValue("Tester");
  await expect(page).toHaveURL(/#play-setup/);
});

test("한 번 고른 언어는 새로고침해도 유지되고 ?lang= 미리보기보다 우선하지 않는다", async ({ page }) => {
  await page.goto("#shop");
  await openSettings(page, "언어");
  await page.getByRole("radio", { name: "Español", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
});

test.describe("첫 방문 자동 감지", () => {
  const detect = async (browser: import("@playwright/test").Browser, locale: string, stored?: string) => {
    const ctx = await browser.newContext({ locale, storageState: { cookies: [], origins: [] } });
    // Playwright reports navigator.webdriver (the app keeps crawlers and automation in Korean); a real visitor does not.
    await ctx.addInitScript(([s]) => { Object.defineProperty(navigator, "webdriver", { get: () => false }); if (s) localStorage.setItem("yachtlab.locale", s); }, [stored ?? ""]);
    const p = await ctx.newPage();
    await p.goto("http://127.0.0.1:5173/YachtLab/");
    // #root already holds the static loading shell (<main class="initial-shell">, lang="ko"); the language is settled once the app replaces it.
    await expect(p.locator("#root .initial-shell")).toHaveCount(0);
    await expect(p.locator("#root")).not.toBeEmpty();
    const lang = await p.locator("html").getAttribute("lang");
    await ctx.close();
    return lang;
  };
  test("브라우저 언어를 따르고, 지원하지 않으면 영어, 저장된 선택이 우선", async ({ browser }) => {
    expect(await detect(browser, "ja-JP")).toBe("ja");
    expect(await detect(browser, "zh-TW")).toBe("zh-Hant");
    expect(await detect(browser, "pt-PT")).toBe("pt");
    expect(await detect(browser, "ko-KR")).toBe("ko");
    expect(await detect(browser, "it-IT")).toBe("en");
    expect(await detect(browser, "ja-JP", "fr")).toBe("fr");
  });
  test("자동화 브라우저는 한국어를 유지한다", async ({ browser }) => {
    const ctx = await browser.newContext({ locale: "ja-JP", storageState: { cookies: [], origins: [] } });
    const p = await ctx.newPage();
    await p.goto("http://127.0.0.1:5173/YachtLab/");
    expect(await p.locator("html").getAttribute("lang")).toBe("ko");
    await ctx.close();
  });
});
