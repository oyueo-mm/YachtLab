import { returningVisitorState } from "./visitor";
import { devices, expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";

/**
 * DAILY-REWARD-1 UI (headless Chromium emulation, not a real device): the puzzle home card and puzzle screen show the
 * per-level coins and the all-clear progress, an answer shows the verdict, my value vs the best, the recommended action,
 * the top 3 (full list folded) and the next-level button; the layout does not overflow on phones.
 * Worker: ECONOMY + RETENTION on so the reward amounts are shown.
 */
let worker: LocalWorker;
let idp: FakeIdp;
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-04";
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-reward-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });
const at = (hash: string) => `?online-server=${encodeURIComponent(worker.url)}#${hash}`;

async function visitor(browser: Browser, session: string, width?: number) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(width ? { ...devices["Pixel 7"], viewport: { width, height: 800 } } : { viewport: { width: 1280, height: 900 } }) });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  contexts.push(ctx);
  return ctx.newPage();
}
const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [undefined, 360, 320] as const) {
  test(`퍼즐: 보상 표시·즉시 결과·최선 비교·다음 난이도 (${width ?? "데스크톱"})`, async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const session = await fakeLogin(worker.url, idp, `reward-ui-${testInfo.project.name}-${width ?? "pc"}`, ORIGIN);
    const page = await visitor(browser, session, width);
    await page.goto(at("daily"));
    const home = page.locator("#daily-card-puzzle").locator("..");
    await expect(home).toContainText("쉬움 · 10코인");
    await expect(home).toContainText("보통 · 20코인");
    await expect(home).toContainText("어려움 · 35코인");
    await expect(home).toContainText("전체 클리어 0/3 · 보너스 +30코인");
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    const progress = page.getByLabel("오늘의 퍼즐 현황");
    await expect(progress).toContainText("전체 클리어 0/3 · 보너스 +30코인");
    await expect(page.getByRole("tab", { name: /쉬움/ })).toContainText("10코인");
    await expect(page.getByRole("tab", { name: /보통/ })).toContainText("20코인");
    await expect(page.getByRole("tab", { name: /어려움/ })).toContainText("35코인");
    // one compact row: the three levels sit side by side and the old progress card is gone (DAILY-PUZZLE-UX-2)
    const tabs = await page.getByRole("tab").all();
    const tops = await Promise.all(tabs.map(async (t) => (await t.boundingBox())!.y));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
    await expect(page.locator(".daily-progress")).toHaveCount(0);
    await expect(page.locator(".daily-chip")).toHaveCount(0);

    const card = page.locator(".daily-puzzle-card");
    const coins = page.getByTestId("coins").first();
    const before = Number(await coins.getAttribute("data-value"));
    const choice = card.locator(".daily-choices button").first();
    if (await choice.count()) await choice.click();
    else await card.locator(".score-option").first().click();

    // a correct first answer opens the reward popup (DAILY-PUZZLE-REWARD-FX); close it to read the result
    const popup = page.getByRole("dialog", { name: /정답이에요/ });
    const result = card.getByRole("region", { name: /결과와 해설/ });
    await expect(result).toBeVisible();
    if (await popup.waitFor({ timeout: 1500 }).then(() => true, () => false)) {
      await popup.getByRole("button", { name: "계속하기" }).click();
      await expect(popup).toHaveCount(0);
      await expect(coins).toHaveAttribute("data-value", String(before + 10));
    } else await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(result.locator(".daily-verdict h3")).toHaveText(/정답이에요!|아쉬워요/);
    const correct = (await result.locator(".daily-verdict h3").innerText()).includes("정답");
    const summary = result.getByLabel("내 선택과 최선 비교");
    // a correct answer is stated once; a wrong one shows mine, the best and the loss (DAILY-PUZZLE-RESULT-2)
    if (correct) await expect(summary).toContainText("내 선택 · 최선");
    else await expect(summary).toContainText("내 선택");
    await expect(result.locator(".daily-core")).toContainText("핵심 전략");
    await expect(result.locator("details.daily-detail")).toHaveCount(1);
    await expect(result.locator(".daily-reco, .daily-compare, .daily-values-wrap table")).toHaveCount(0);
    // a correct first answer shows the coins the server paid; a wrong one says the free try is used
    if (correct) await expect(result.locator(".daily-coin")).toContainText(/\+10코인/);
    else await expect(result.locator(".daily-coin")).toContainText("내일 다시 도전");
    await expect(page.getByRole("tab", { name: /쉬움/ })).toContainText(correct ? "클리어" : "오답");
    await expect(result.getByRole("button", { name: "다음 난이도 풀기" })).toBeVisible();
    // top 3 by default; the full list folds out (a probability question has no list)
    const rows = result.locator(".daily-values li");
    if (await result.getByRole("button", { name: /전체 \d+개 비교 펼치기/ }).count()) {
      expect(await rows.count()).toBeLessThanOrEqual(4);
      await result.getByRole("button", { name: /전체 \d+개 비교 펼치기/ }).click();
      expect(await rows.count()).toBeGreaterThan(3);
    }
    if (process.env.REWARD_SHOT) await page.screenshot({ path: `${process.env.REWARD_SHOT}/puzzle-result-${width ?? "pc"}.png`, fullPage: true });
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await result.getByRole("button", { name: "다음 난이도 풀기" }).click();
    await expect(page.getByRole("tab", { name: /보통/ })).toHaveAttribute("aria-selected", "true");
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    if (width) for (const b of await page.locator(".daily-next button, .daily-level-tabs button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(36);
  });
}

/** 오늘의 요트 개선: the puzzle table is the player's own (equipped board surface), as in a real game. */
test("퍼즐 보드: 장착한 보드판이 판 위에 적용된다", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "layout is the same on both; one run is enough");
  test.setTimeout(90_000);
  const session = await fakeLogin(worker.url, idp, `puzzle-look-${testInfo.project.name}`, ORIGIN);
  const page = await visitor(browser, session);
  await page.route("**/api/me/economy*", async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    j.snapshot.look = { ...j.snapshot.look, dice: "dice.bronze", diceLv: 1, board: "board.volcano", boardLv: 1 };
    await route.fulfill({ response: res, json: j });
  });
  await page.goto(at("daily"));
  await page.getByRole("button", { name: "퍼즐 풀기" }).click();
  // the first puzzle may be a probability question (no table): go to a level that shows the board
  for (const level of [/쉬움/, /보통/, /어려움/]) {
    await page.getByRole("tab", { name: level }).click();
    if (await page.locator(".daily-puzzle-board").count()) break;
  }
  const board = page.locator(".daily-puzzle-board");
  await expect(board).toHaveClass(/board-themed/);
});
/** DAILY-PUZZLE-COMPACT-1: on a phone held upright the dice and the whole 12-row sheet share one screen (upper / lower halves side by side). */
for (const width of [360, 320] as const) {
  test(`퍼즐 모바일: 주사위와 12행 점수판이 한 화면 (${width})`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "the browser context is made here");
    test.setTimeout(90_000);
    const session = await fakeLogin(worker.url, idp, `puzzle-compact-${width}`, ORIGIN);
    const page = await visitor(browser, session, width);
    await page.goto(at("daily"));
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    for (const level of [/쉬움/, /보통/, /어려움/]) {
      await page.getByRole("tab", { name: level }).click();
      if (await page.locator(".daily-puzzle-board").count()) break;
    }
    const sheet = page.locator(".daily-puzzle-card .ui1-sheet");
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
      return { vh: innerHeight, sheetBottom: r(".ui1-sheet").bottom, upperLeft: r(".score-upper").left, lowerLeft: r(".score-lower").left, upperRight: r(".score-upper").right };
    });
    expect(m.lowerLeft).toBeGreaterThanOrEqual(m.upperRight - 1); // two columns, not one tall stack
    if (width === 360) expect(m.sheetBottom).toBeLessThanOrEqual(m.vh); // 360×800: whole sheet visible without scrolling
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });
}

/** The reward popup: only after the server paid, with the real coins, the top bar follows, and a reload never replays it. */
for (const mode of ["motion", "reduced"] as const) {
  test(`정답 팝업: 서버 지급 확인 뒤 한 번만, 잔액 반영 (${mode === "reduced" ? "모션 감소" : "기본"})`, async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const session = await fakeLogin(worker.url, idp, `reward-popup-${mode}-${testInfo.project.name}`, ORIGIN);
    const page = await visitor(browser, session, 390);
    if (mode === "motion") await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(at("daily"));
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    const card = page.locator(".daily-puzzle-card");
    await card.waitFor();
    const right = card.locator(".daily-choices button", { hasText: "8.3%" });
    test.skip((await right.count()) === 0, "문제 은행이 바뀌어 쉬움 문제의 정답 선택지를 찾지 못함");
    const coins = page.getByTestId("coins").first();
    const before = Number(await coins.getAttribute("data-value"));
    await right.click();
    const popup = page.getByRole("dialog", { name: "정답이에요!" });
    await expect(popup).toBeVisible();
    await expect(popup).toContainText("+10코인");
    await expect(popup.getByRole("button", { name: "계속하기" })).toBeFocused();
    if (mode === "reduced") expect(await popup.evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
    // nothing is paid on screen before the server says so: the balance is still the old one while the popup is open
    await expect(coins).toHaveAttribute("data-value", String(before));
    await popup.getByRole("button", { name: "다음 난이도 풀기" }).waitFor();
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(coins).toHaveAttribute("data-value", String(before + 10));
    await expect(card.getByRole("region", { name: /결과와 해설/ })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    // reload and revisit: the saved result shows, the popup does not come back
    await page.reload();
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    await expect(page.locator(".daily-puzzle-card").getByRole("region", { name: /결과와 해설/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("coins").first()).toHaveAttribute("data-value", String(before + 10));
  });
}

/** Popup copy follows what the server reported: no grant → "not confirmed" (never coins), retry shows the grant; all-clear lists the bonus. */
test("정답 팝업: 지급 미확인·재확인·전체 클리어 표시", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const session = await fakeLogin(worker.url, idp, `reward-popup-states-${testInfo.project.name}`, ORIGIN);
  const page = await visitor(browser, session, 390);
  await page.goto(at("daily"));
  await page.getByRole("button", { name: "퍼즐 풀기" }).click();
  const card = page.locator(".daily-puzzle-card");
  await card.waitFor();
  const right = card.locator(".daily-choices button", { hasText: "8.3%" });
  test.skip((await right.count()) === 0, "문제 은행이 바뀌어 쉬움 문제의 정답 선택지를 찾지 못함");
  // 1st response: judged correct but no grant reported; 2nd (the re-check): an all-clear grant
  let calls = 0;
  await page.route("**/api/daily/puzzles/answer", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    calls += 1;
    body.reward = calls === 1 ? null : { coins: 10, allClear: 30 };
    await route.fulfill({ response: res, json: body });
  });
  await right.click();
  const popup = page.getByRole("dialog", { name: "정답이에요!" });
  await expect(popup).toContainText("코인 지급을 확인하지 못했어요");
  await expect(popup).not.toContainText("+");
  await popup.getByRole("button", { name: "지급 다시 확인" }).click();
  const all = page.getByRole("dialog", { name: "오늘의 퍼즐 전체 클리어!" });
  await expect(all).toContainText("+40코인");
  await expect(all).toContainText("전체 클리어 보너스 30코인");
  await all.getByRole("button", { name: "계속하기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
