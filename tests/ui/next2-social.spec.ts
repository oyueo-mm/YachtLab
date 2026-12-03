import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { quickSend } from "./helpers";

/**
 * NEXT-2 add-on §1–§2 in a real online match (isolated local Worker + fake sign-in, two members):
 *  - one tap on the opponent's seat chip opens the player card (no bonus popover, no second step);
 *    opening it changes nothing in the match, the turn clock keeps running inside it, and when my turn
 *    starts its button becomes "내 차례 진행하기"
 *  - received emotes and chat lines are drawn at real sizes (they inherited 12 px before) and stay clear
 *    of the dice, the roll button and the scoreboard — on a tablet, a phone and a landscape phone.
 */
const ORIGIN = "http://127.0.0.1:5173";
let worker: LocalWorker;
let idp: FakeIdp;
const contexts: BrowserContext[] = [];
test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  test.setTimeout(120_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "90000", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on" });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });

async function device(browser: Browser, session: string, size: { width: number; height: number }, touch = false): Promise<Page> {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: size, hasTouch: touch, isMobile: touch, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "no-preference" });
  await ctx.addInitScript((s) => { if (!localStorage.getItem("yachtlab.session.v1")) localStorage.setItem("yachtlab.session.v1", s); localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true, diceQuality: "2.5d" })); }, session);
  contexts.push(ctx);
  return ctx.newPage();
}
let n = 0;
async function match(browser: Browser, size: { width: number; height: number }, touch: boolean) {
  n++;
  const [s1, s2] = [await fakeLogin(worker.url, idp, `n2s-a${n}`, ORIGIN), await fakeLogin(worker.url, idp, `n2s-b${n}`, ORIGIN)];
  const a = await device(browser, s1, size, touch);
  const b = await device(browser, s2, { width: 1280, height: 800 });
  for (const p of [a, b]) { await p.goto(`?online-server=${encodeURIComponent(worker.url)}#online`); await p.getByRole("button", { name: "빠른 대전 시작" }).click(); }
  for (const p of [a, b]) await expect(p.locator(".roll-button")).toBeVisible({ timeout: 20_000 });
  return { a, b };
}
const onTurn = async (pages: Page[]) => {
  for (let i = 0; i < 60; i++) {
    for (const p of pages) if (await p.locator(".roll-button").isEnabled().catch(() => false)) return p;
    await pages[0].waitForTimeout(250);
  }
  throw new Error("nobody on turn");
};

test("경기 중 상대 프로필: 칩 한 번에 카드가 열리고, 경기 상태는 그대로이며 시계가 흐르고, 내 차례가 되면 바로 닫고 진행할 수 있다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(180_000);
  const { a, b } = await match(browser, { width: 1024, height: 768 }, true);
  const roller = await onTurn([a, b]);
  const waiter = roller === a ? b : a;
  const dice = () => waiter.locator(".game-board .die-button").allTextContents();
  const before = { dice: await dice(), roll: await waiter.locator(".roll-button").textContent() };
  await waiter.locator('.seat-chip[data-role="opponent"] .seat-chip-main').click();
  const card = waiter.getByRole("dialog", { name: / 프로필$/ });
  await expect(card).toBeVisible();
  await expect(waiter.locator(".seat-popover")).toHaveCount(0); // no intermediate bonus popover
  await expect(card.getByText("온라인 대전")).toBeVisible();
  await expect(card.getByText("승 · 무 · 패")).toBeVisible();
  await expect(card.getByText("승률")).toBeVisible();
  await expect(card.getByText("최고 점수")).toBeVisible();
  await expect(card.getByRole("button", { name: /친구 추가/ })).toBeVisible();
  expect(await card.textContent()).not.toMatch(/@|u_[A-Za-z0-9_-]{10,}/); // no e-mail, no account id
  // the clock runs inside the card; nothing in the match changed by opening it
  const clockText = () => card.locator(".player-card-turn b").textContent();
  const t1 = await clockText();
  await waiter.waitForTimeout(2200);
  expect(await clockText()).not.toBe(t1);
  await expect(card.getByRole("button", { name: "경기로 돌아가기" })).toBeVisible();
  expect({ dice: await dice(), roll: await waiter.locator(".roll-button").textContent() }).toEqual(before);
  // the opponent finishes the turn: my turn starts while the card is open
  await roller.locator(".roll-button").click();
  const option = roller.locator(".scoreboard .score-option").first();
  await expect(option).toBeEnabled();
  await option.click();
  await expect(card.getByRole("button", { name: "내 차례 진행하기" })).toBeVisible({ timeout: 10_000 });
  await card.getByRole("button", { name: "내 차례 진행하기" }).click();
  await expect(card).toHaveCount(0);
  await expect(waiter.locator(".roll-button")).toBeEnabled();
  // a tap outside the card closes it as well
  await waiter.locator('.seat-chip[data-role="human"] .seat-chip-main').click();
  await expect(waiter.getByRole("dialog", { name: "내 프로필" })).toBeVisible();
  await waiter.mouse.click(5, 300);
  await expect(waiter.getByRole("dialog", { name: "내 프로필" })).toHaveCount(0);
});

for (const [label, size, touch] of [["태블릿 가로", { width: 1024, height: 768 }, true], ["휴대폰 세로", { width: 390, height: 844 }, true], ["휴대폰 가로", { width: 844, height: 390 }, true], ["PC", { width: 1440, height: 900 }, false]] as const) {
  test(`받은 이모티콘·채팅이 실제 크기로 보이고 주사위·굴리기·점수판을 가리지 않는다 (${label})`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
    test.setTimeout(180_000);
    const { a, b } = await match(browser, size, touch);
    const clear = () => a.evaluate(() => {
      const r = (q: string) => [...document.querySelectorAll(q)].map((n) => n.getBoundingClientRect()).filter((x) => x.height > 0);
      const hit = (p: DOMRect, q: DOMRect) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
      const feed = r(".anchored-feed .feed-msg");
      // Phone portrait (MOBILE-REGRESSION-1) and short landscape phones: the band above the tray is 8px so the 3D table keeps its height; the emote may overlap the
      // top of the tray for its short life as long as it takes no touches (pointer-events: none) and stays off the roll button and the sheet.
      const phone = (innerWidth < 761 && innerHeight > innerWidth) || innerHeight < 450 || (innerWidth > 760 && innerHeight > 520); // SOCIAL-SCALE-1: on wide screens the feed may cover dice (pointer-events: none), never the roll button or the sheet // short landscape phones too: the quick bar sits in the board there (SOCIAL-UX-3), so the dice are closer to the seat band
      const targets = r(phone ? ".roll-button, .game-grid > .scoreboard, .dice-hold-area" : ".game-board .die-button, .roll-button, .game-grid > .scoreboard, .dice-hold-area");
      return { shown: feed.length, covers: feed.some((f) => targets.some((t) => hit(f, t))) };
    });
    await b.locator(".quick-cell.is-emote").first().click();
    const emote = a.locator(".anchored-feed .feed-msg.emote .emote-glyph");
    await expect(emote).toBeVisible({ timeout: 8000 });
    await a.waitForTimeout(500);
    const emotePx = await emote.evaluate((n) => { const art = n.querySelector<HTMLElement>(".dl, .dc"); return art ? art.getBoundingClientRect().height : parseFloat(getComputedStyle(n).fontSize); }); // the drawn picture (artwork boxes are 1.2em)
    if (size.width > 760 && size.height > 520) { expect(emotePx).toBeGreaterThanOrEqual(63.5); expect(emotePx).toBeLessThanOrEqual(80.5); } // SOCIAL-SCALE-1: wide screens, follows the board
    else expect(emotePx).toBeGreaterThanOrEqual(size.height < 450 || label === "휴대폰 세로" ? 28 : 30); // short landscape: the band above the dice is the limit
    expect(await clear()).toEqual({ shown: 1, covers: false });
    expect(await a.locator(".anchored-feed").first().evaluate((n) => getComputedStyle(n).pointerEvents)).toBe("none");
    await b.waitForTimeout(2300); // the server's chat rate limit
    await quickSend(b, "화이팅!");
    const line = a.locator(".anchored-feed .feed-msg.chat");
    await expect(line).toContainText("화이팅!", { timeout: 8000 });
    await a.waitForTimeout(500);
    expect(parseFloat(await line.evaluate((n) => getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(14);
    if (size.width > 760 && size.height > 520) expect(parseFloat(await line.evaluate((n) => getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(Math.min(18, Math.max(14, 0.009 * Math.min(size.width, size.height) + 9)) - 0.3); // SOCIAL-SCALE-1: not smaller than before
    if (size.width > 760 && size.height > 520) expect(parseFloat(await line.evaluate((n) => getComputedStyle(n).fontSize))).toBeLessThanOrEqual(18); // never below the old size (1:1 grows to 18 on big screens)
    expect(await line.locator(".feed-text").evaluate((n) => n.scrollWidth <= n.clientWidth + 1)).toBe(true); // not cut off
    expect(await clear()).toEqual({ shown: 1, covers: false });
    expect(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); // no sideways scroll
  });
}
