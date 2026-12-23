import { returningVisitorState } from "./visitor";
import { devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { openSettings } from "./helpers";
import { dayStart } from "../../src/daily/calendar";

/**
 * DAILY-TUTORIAL-1 / ONBOARDING-3: the 오늘의 요트 guide (practice puzzles on the real puzzle UI, no writes), the
 * service intro folded into the first-visit welcome, replay from the settings help, and a shared link that keeps
 * its own purpose. The local Worker has DAILY on and a fixed clock.
 */
let worker: LocalWorker;
let idp: FakeIdp;
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-03";
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({ TEST_OIDC_ISSUER: idp.issuer, ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", DAILY: "on", DAILY_SECRET: "ui-dtut-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()) });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });

const at = (hash: string, query = "") => `?online-server=${encodeURIComponent(worker.url)}${query}#${hash}`;
async function browserPage(browser: Browser, opts: { fresh?: boolean; width?: number } = {}): Promise<Page> {
  const width = opts.width;
  const ctx = await browser.newContext({
    storageState: opts.fresh ? { cookies: [], origins: [] } : returningVisitorState(),
    ...(width && width < 760 ? { ...devices["Pixel 7"], viewport: { width, height: 700 } } : { viewport: { width: width ?? 1280, height: 900 } }),
    baseURL: ORIGIN + "/YachtLab/", reducedMotion: "reduce",
  });
  contexts.push(ctx);
  return ctx.newPage();
}
const guide = (page: Page) => page.locator("dialog.daily-tutorial");
const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

for (const width of [320, 390, 1280]) {
  test(`처음 방문하면 안내가 열리고 연습 퍼즐은 서버에 아무것도 쓰지 않는다 ${width}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await browserPage(browser, { fresh: true, width });
    const writes: string[] = [];
    page.on("request", (r) => { if (r.url().startsWith(worker.url) && r.method() !== "GET" && r.method() !== "OPTIONS") writes.push(r.method() + " " + r.url()); });
    // a brand-new browser opening #daily directly: no welcome popup, the daily guide is the only dialog
    await page.goto(at("daily"));
    const g = guide(page);
    await expect(g).toBeVisible();
    await expect(page.locator("dialog.onboarding-dialog[open]")).toHaveCount(1);
    await expect(g.getByRole("heading", { name: "전략 퍼즐은 이렇게 풀어요" })).toBeVisible();
    await expect(g.getByTestId("spotlight")).toBeVisible();
    await page.waitForTimeout(1500); // page-load requests (guest wallet, play ticket) settle before the guide is measured
    const before = writes.length;
    // step 1: pick a level — the guide moves on by itself
    await g.getByRole("group", { name: "난이도" }).getByRole("button").first().click();
    // practice 1: keep the three 5s. A wrong pick explains and can be retried.
    await expect(g.getByRole("heading", { name: "남길 주사위 고르기" })).toBeVisible();
    const dice = g.locator(".die-button");
    await dice.nth(3).click();
    await g.getByRole("button", { name: /굴리기/ }).click();
    await expect(g.getByText("아쉬워요")).toBeVisible();
    await g.getByRole("button", { name: "다시 해 보기" }).click();
    await dice.nth(0).click();
    await dice.nth(1).click();
    await dice.nth(2).click();
    await g.getByRole("button", { name: "3개 남기고 2개 굴리기" }).click();
    await expect(g.getByText("정답이에요!")).toBeVisible();
    await g.getByRole("button", { name: "다음 연습" }).click();
    // practice 2: keep 2·3·4·5
    await expect(g.getByRole("heading", { name: "스트레이트 노리기" })).toBeVisible();
    for (const i of [0, 1, 2, 3]) await dice.nth(i).click();
    await g.getByRole("button", { name: "4개 남기고 1개 굴리기" }).click();
    await expect(g.getByText("정답이에요!")).toBeVisible();
    await g.getByRole("button", { name: "다음 연습" }).click();
    // practice 3: record the large straight on the scoreboard
    await expect(g.getByRole("heading", { name: "기록할 칸 고르기" })).toBeVisible();
    await g.locator('[data-category="choice"] .score-option').first().click();
    await expect(g.getByText("아쉬워요")).toBeVisible();
    await g.getByRole("button", { name: "다시 해 보기" }).click();
    await g.locator('[data-category="large"] .score-option').first().click();
    await expect(g.getByText("정답이에요!")).toBeVisible();
    await noHorizontalScroll(page);
    await expect(g).toHaveCount(0, { timeout: 8000 }); // the last right answer closes the guide by itself
    expect(writes.slice(before), "the guide and its practice puzzles send no write").toEqual([]);
    // seen: a reload does not open it again; the 사용법 button does
    await page.reload();
    await expect(page.locator(".daily-cards")).toBeVisible();
    await page.waitForTimeout(900);
    await expect(guide(page)).toHaveCount(0);
    await page.getByRole("button", { name: "사용법" }).click();
    await expect(guide(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guide(page)).toHaveCount(0);
    expect(writes.filter((w) => w.includes("/api/daily"))).toEqual([]);
  });
}

test("친구가 공유한 오늘의 요트 링크는 안내나 소개를 띄우지 않는다", async ({ browser }) => {
  const page = await browserPage(browser, { fresh: true, width: 390 });
  await page.goto(at("daily", "&daily=2026-12-02"));
  await expect(page.locator(".daily-cards")).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.getByText(/친구가 12\/02 오늘의 요트 결과를 공유했어요/)).toBeVisible();
});

test("로그인하지 않은 방문자가 오늘 날짜 공유 링크를 열면 가입 없이 어제의 도전을 바로 시작한다", async ({ browser }) => {
  const page = await browserPage(browser, { fresh: true, width: 390 });
  const writes: string[] = [];
  page.on("request", (r) => { if (r.url().startsWith(worker.url) && r.method() !== "GET" && r.method() !== "OPTIONS" && r.url().includes("/api/daily")) writes.push(r.method() + " " + r.url()); });
  await page.goto(at("daily", `&daily=${DATE}`));
  const note = page.getByRole("note").filter({ has: page.getByRole("button", { name: "어제의 도전 해보기" }) });
  await expect(note).toBeVisible();
  await expect(note.getByRole("button", { name: "어제의 도전 해보기" })).toBeVisible();
  await noHorizontalScroll(page);
  await note.getByRole("button", { name: "어제의 도전 해보기" }).click();
  await expect(page.locator(".daily-cards")).toHaveCount(0);
  await expect(page.locator(".die-button").first()).toBeVisible();
  expect(writes).toEqual([]);
});

test("첫 방문 화면에 서비스 소개가 들어 있고 규칙을 아는 사람은 바로 시작한다", async ({ browser }) => {
  const page = await browserPage(browser, { fresh: true, width: 320 });
  await page.goto("");
  const welcome = page.locator("dialog.onboarding-dialog");
  await expect(welcome).toBeVisible();
  const tiles = welcome.getByRole("list", { name: "요트다이스랩에서 할 수 있는 것" });
  for (const title of ["온라인 대전", "혼자 플레이", "오늘의 요트", "수집과 꾸미기"]) await expect(tiles).toContainText(title);
  await noHorizontalScroll(page);
  await welcome.getByRole("button", { name: /규칙을 알아요/ }).click();
  await expect(welcome).toHaveCount(0);
});

test("설정 도움말에서 서비스 소개와 오늘의 요트 사용법을 다시 볼 수 있다", async ({ browser }) => {
  const page = await browserPage(browser, { width: 1280 });
  await page.goto(at("home"));
  await openSettings(page, "도움말");
  await page.getByRole("button", { name: "서비스 소개 다시 보기" }).click();
  const intro = page.locator("dialog.onboarding-dialog");
  await expect(intro.getByRole("heading", { name: "요트다이스랩 소개" })).toBeVisible();
  await expect(intro).toContainText("오늘의 요트");
  await intro.getByRole("button", { name: "닫기" }).click();
  await expect(intro).toHaveCount(0);
  await openSettings(page, "도움말");
  await page.getByRole("button", { name: "오늘의 요트", exact: true }).click();
  await expect(guide(page)).toBeVisible();
});
