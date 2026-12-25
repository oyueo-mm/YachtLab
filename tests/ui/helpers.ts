import { expect, type Locator, type Page } from "@playwright/test";
import { gameDifficulties } from "../../src/GameDifficulty";

export async function chooseAlgorithm(page: Page, label: string, value: string) {
  const box = page.getByRole("combobox", { name: label, exact: true });
  if (await box.evaluate((node) => node.tagName === "SELECT")) {
    await box.selectOption(value);
    return;
  }
  await box.click();
  const option = page.getByRole("option", { name: value, exact: true });
  if (!(await option.isVisible())) {
    for (const tier of ["매우 쉬움", "쉬움", "보통", "어려움", "매우 어려움"]) {
      await page.getByRole("button", { name: tier, exact: true }).click();
      if (await option.isVisible()) break;
    }
  }
  await option.click();
}

export async function scoreCategory(page: Page, category?: string) {
  // The score button + sheet exist only in the portrait phone layout; landscape phones show the sheet (D-250).
  const mobile = (page.viewportSize()?.width ?? 1024) <= 760 && (await page.getByRole("button", { name: "점수판 열기" }).isVisible());
  if (mobile) {
    await page.getByRole("button", { name: "점수판 열기" }).click();
    const dialog = page.getByRole("dialog", { name: "점수판" });
    await dialog.locator(category ? `[data-category="${category}"] .score-option` : `.score-option`).first().click();
  } else {
    await page.locator(category ? `[data-category="${category}"] .score-option` : `.score-option`).first().click();
  }
}

/** `speed: "빠르게"` halves the AI's pacing delays (a user setting, no test-only code). Use it where the test only needs a finished game, never where AI timing or animation is asserted. */
/** "게임 시작" on a setup screen; an unfinished game (RESUME-1) is thrown away for the new one. */
async function startNewGame(page: Page) {
  const unfinished = await page.locator(".setup-resume").count();
  await page.getByRole("button", { name: "게임 시작" }).click();
  if (unfinished) await page.getByRole("button", { name: "새로 시작" }).click();
}
type AiOptions = { algorithm?: string; name?: string; first?: "무작위" | "내가 먼저" | "AI 먼저"; speed?: "빠르게" };
/** Human vs AI through the setup screen (the play screen has no settings anymore). */
export async function startAI(page: Page, options: AiOptions = {}) {
  const level = gameDifficulties.find((d) => d.algorithm === options.algorithm);
  await page.goto(options.algorithm && !level ? "?lab=1#play-setup" : "#play-setup");
  if (options.algorithm) {
    if (level) await page.getByRole("radiogroup", { name: "AI 난이도" }).getByText(level.name, { exact: true }).click();
    else {
      await page.getByText("고급 설정", { exact: true }).click();
      await page.getByText("연구용 알고리즘 직접 선택").click();
      await chooseAlgorithm(page, "연구용 알고리즘", options.algorithm);
    }
  }
  if (options.speed) {
    const advanced = page.locator(".setup-advanced");
    if (!(await advanced.evaluate((d) => (d as HTMLDetailsElement).open))) await advanced.locator("summary").click();
    await page.getByRole("radiogroup", { name: "AI 행동 속도" }).getByText(options.speed, { exact: true }).click();
  }
  if (options.name !== undefined) await page.getByLabel("내 이름").fill(options.name);
  if (options.first) await page.getByRole("radiogroup", { name: "선공" }).getByText(options.first, { exact: true }).click();
  await startNewGame(page);
  await expect(page.getByRole("region", { name: "게임 보드" })).toBeVisible();
}

type LocalOptions = { count?: number; names?: string[]; order?: "입력한 순서" | "무작위" };
/** Local multiplayer through the setup screen. Counts above 4 use the advanced section. */
export async function startLocal(page: Page, options: LocalOptions = {}) {
  await page.goto("#pvp-setup");
  const count = options.count ?? 2;
  if (count <= 4) await page.getByRole("radiogroup", { name: "참가 인원" }).getByText(`${count}명`, { exact: true }).click();
  else {
    const advanced = page.locator(".setup-advanced");
    if (!(await advanced.evaluate((d) => (d as HTMLDetailsElement).open))) await advanced.locator("summary").click();
    await page.getByLabel("참가 인원 직접 입력").fill(String(count));
  }
  for (const [i, name] of (options.names ?? []).entries()) await page.getByLabel(`플레이어 ${i + 1} 이름`).fill(name);
  if (options.order) await page.getByRole("radiogroup", { name: "시작 순서" }).getByText(options.order, { exact: true }).click();
  await startNewGame(page);
  await expect(page.getByRole("region", { name: "사람 vs 사람 게임 보드" })).toBeVisible();
}

/** Opt a test back into dice motion (the suite runs with reduced motion by default for speed). */
export async function withMotion(page: Page, quality: "auto" | "3d-high" | "3d" | "2.5d" = "auto") {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  if (quality !== "auto")
    await page.addInitScript((q) => {
      try {
        const key = "yachtlab.settings.v1";
        const current = JSON.parse(localStorage.getItem(key) || "{}");
        localStorage.setItem(key, JSON.stringify({ ...current, diceQuality: q }));
      } catch {
        // ignore
      }
    }, quality);
}

/** First-roll combinations (player 0) for fixed game seeds — found by search over the real engine. */
export const SEEDS = { threes: 3, full: 20, large: 29, four: 45, yacht: 563, smallNoDup: 5900, none: 6515, small12341: 10173 } as const;
/** Make every new game use this seed (the games read `crypto.getRandomValues(new Uint32Array(1))`). */
export async function fixSeed(page: Page, seed: number) {
  await page.addInitScript((value) => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = ((array: ArrayBufferView) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = value;
        return array;
      }
      return original(array as Uint8Array);
    }) as typeof crypto.getRandomValues;
  }, seed);
}

/** Set the nickname this browser uses online (it is edited on the profile page, not on the online screens). */
export async function nick(page: import("@playwright/test").Page, name: string) {
  await page.evaluate((n) => {
    localStorage.setItem("yachtlab.online.name", n);
    window.dispatchEvent(new Event("yachtlab-nickname"));
  }, name);
}

/** Choose an option of a custom dropdown (src/ui/kit.tsx Select): open it, click the option. */
export async function pickOption(scope: Page | import("@playwright/test").Locator, label: string, option: string) {
  await scope.getByRole("combobox", { name: label, exact: true }).click();
  await scope.getByRole("option", { name: option, exact: true }).click();
}

/**
 * SHOP-FILTER-2: currency, price band, theme and ownership filters live under "상세 필터" (an inline panel on a
 * desktop, a bottom sheet on a phone). Opens it when needed, picks the option and closes the sheet again.
 */
export async function pickDetail(page: Page, label: string, option: string) {
  const toggle = page.getByRole("button", { name: /^상세 필터/ });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await pickOption(page, label, option);
  const sheet = page.locator("dialog.shop-filter-sheet");
  if (await sheet.count()) await sheet.getByRole("button", { name: /개 보기$/ }).click();
}

/**
 * UI-3 (D-381): settings open from the profile menu (the header gear stays only during a game, where it is
 * the quickest way to sound and screen settings).
 */
export async function openSettings(page: Page, group?: SettingsGroup) {
  const gear = page.getByRole("banner").getByRole("button", { name: "설정", exact: true });
  if (await gear.count()) await gear.click();
  else {
    await page.getByRole("button", { name: "프로필 메뉴" }).click();
    await page.locator(".top-profile-panel").getByRole("button", { name: "설정", exact: true }).click();
  }
  if (group) await settingsGroup(page, group);
}

type SettingsGroup = "사운드" | "게임" | "화면" | "언어" | "개인정보" | "도움말";
/** The settings show one group at a time (DESIGN-REVIEW-1); the sound group is open first. */
export async function settingsGroup(page: Page, group: SettingsGroup) {
  await page.locator(".settings-next .st-tab").filter({ hasText: group }).click();
}

/**
 * MOBILE-3 (D-506): phone portrait games default to the "점수판 함께" layout (src/ui/portrait.css). Tests that
 * check the earlier big-dice layout (the "점수 기록" button and its sheet) opt back into it — it stays a setting.
 */
export async function dicePortrait(page: Page) {
  await page.addInitScript(() => {
    try {
      const key = "yachtlab.settings.v1";
      const current = JSON.parse(localStorage.getItem(key) || "{}");
      localStorage.setItem(key, JSON.stringify({ ...current, portraitLayout: "dice" }));
    } catch {
      // ignore
    }
  });
}

/**
 * Sets the page's wall clock to a chosen day (it keeps running from there: a frozen Date breaks code that measures elapsed time, e.g. the shop's still-image batching). The shop shows period-limited items by the clock
 * (src/economy/live/seasons.ts), so tests that count catalog items must not depend on the day CI runs: the Christmas
 * season (2026-12-01 KST) made them fail the moment it started. `BEFORE_SEASONS` is a day with no season on sale or
 * announced within the "판매 예정" lead; `DURING_CHRISTMAS` is inside the 2026 Christmas sale.
 */
export const BEFORE_SEASONS = "2026-11-10T12:00:00+09:00";
export const DURING_CHRISTMAS = "2026-12-10T12:00:00+09:00";
export async function fixClock(page: Page, iso: string) {
  await page.clock.setSystemTime(new Date(iso));
}

/**
 * QUICK-POPUP-1: send one reaction. The table shows one speech-bubble button; every equipped reaction is two taps through its popup,
 * which closes after the send.
 */
export async function quickSend(page: Page, label: string, timeout = 2000) {
  const popup = page.getByRole("dialog", { name: "빠른 반응", exact: true });
  if (!(await popup.isVisible())) await page.getByRole("button", { name: /^빠른 반응/ }).click({ timeout });
  await popup.getByRole("button", { name: label, exact: true }).click({ timeout });
}

/** QUICK-POPUP-1: open the reaction popup and send the first equipped emote (the popup closes after the send). */
export async function quickFirstEmote(page: Page, timeout = 2000) {
  const popup = page.getByRole("dialog", { name: "빠른 반응", exact: true });
  if (!(await popup.isVisible())) await page.getByRole("button", { name: /^빠른 반응/ }).click({ timeout });
  await popup.locator(".quick-cell.is-emote").first().click({ timeout });
}

/**
 * FRIEND-ROOM-1: a friend room starts with the participants who are connected (no ready step), so before the host
 * presses start, wait until `count` participants are listed and every one of them is connected.
 */
export async function lobbyConnected(page: { locator(selector: string): Locator }, count: number) {
  const rows = page.locator(".lobby-panel .online-players li[data-player]");
  await expect(rows).toHaveCount(count);
  await expect(rows.locator(".online-dot.on")).toHaveCount(count);
}
