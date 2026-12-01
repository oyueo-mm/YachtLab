import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { quickSend } from "./helpers";

/**
 * SOCIAL-UX-3 / QUICK-CHAT-1 in real online matches (isolated local Worker + fake sign-in):
 *  - the unified quick bar: emotes and lines mixed in the owner's saved order, one tap sends, "더보기" has the rest
 *  - the inventory's one mixed order (move buttons) is what the bar shows, saved automatically
 *  - Shift+1…6 send quick slots on PC
 *  - the popup and the drawn reactions never move or block the table (dice, roll button, score buttons)
 *  - 320–430 px phones, a short phone and a landscape phone: the bar is inside the screen, touchable and clear of the match
 * Emulated viewports only; real devices are listed as unverified in the task record.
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
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: size, hasTouch: touch, isMobile: touch, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "reduce" });
  await ctx.addInitScript((s) => { if (!localStorage.getItem("yachtlab.session.v1")) localStorage.setItem("yachtlab.session.v1", s); localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true, diceQuality: "2.5d" })); }, session);
  contexts.push(ctx);
  return ctx.newPage();
}
let n = 0;
async function match(browser: Browser, size: { width: number; height: number }, touch: boolean, sessions?: [string, string]) {
  n++;
  const [s1, s2] = sessions ?? [await fakeLogin(worker.url, idp, `qb-a${n}`, ORIGIN, `10.7.${n}.1`), await fakeLogin(worker.url, idp, `qb-b${n}`, ORIGIN, `10.7.${n}.2`)];
  const a = await device(browser, s1, size, touch);
  const b = await device(browser, s2, { width: 1280, height: 800 });
  for (const p of [a, b]) { await p.goto(`?online-server=${encodeURIComponent(worker.url)}#online`); await p.getByRole("button", { name: "빠른 대전 시작" }).click(); }
  for (const p of [a, b]) await expect(p.locator(".roll-button")).toBeVisible({ timeout: 20_000 });
  return { a, b };
}
const rect = (p: Page, q: string) => p.locator(q).first().boundingBox();

test("인벤토리의 혼합 순서가 경기 퀵바가 되고, Shift+숫자로 보내진다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(180_000);
  const member = await fakeLogin(worker.url, idp, "qb-member", ORIGIN, "10.7.100.1");
  const inv = await device(browser, member, { width: 1366, height: 900 });
  await inv.goto(`?online-server=${encodeURIComponent(worker.url)}#inventory`);
  await inv.getByRole("tab", { name: /^이모티콘/ }).click();
  // one mixed order for emotes and lines, the first six are the in-match bar
  const order = inv.getByRole("list", { name: "빠른 반응 순서" });
  await expect(order.locator("li")).toHaveCount(10);
  await expect(order.locator("li.in-bar")).toHaveCount(6);
  await expect(order.locator("li.kind-emote")).not.toHaveCount(0);
  await expect(order.locator("li.kind-chat")).not.toHaveCount(0);
  // free the emote 🙂 and move "화이팅!" to the front with its ↑ button
  await inv.getByRole("button", { name: "미소 해제" }).click();
  await expect(order.locator("li")).toHaveCount(9);
  for (let i = 0; i < 8; i++) {
    const up = order.getByRole("button", { name: "화이팅! 앞으로" });
    if (await up.isDisabled()) break;
    await up.click();
  }
  await expect(inv.locator(".loadout-save")).toContainText("저장됨");
  // a reload keeps it (server-validated, per account)
  await inv.reload();
  await inv.getByRole("tab", { name: /^이모티콘/ }).click();
  await expect(inv.getByRole("list", { name: "빠른 반응 순서" }).locator("li").first()).toContainText("화이팅!");

  const other = await device(browser, await fakeLogin(worker.url, idp, "qb-other", ORIGIN, "10.7.100.2"), { width: 1280, height: 800 });
  const m = await device(browser, member, { width: 1366, height: 900 });
  for (const p of [m, other]) { await p.goto(`?online-server=${encodeURIComponent(worker.url)}#online`); await p.getByRole("button", { name: "빠른 대전 시작" }).click(); }
  for (const p of [m, other]) await expect(p.locator(".roll-button")).toBeVisible({ timeout: 20_000 });
  const cells = m.getByRole("group", { name: "빠른 반응" }).getByRole("button");
  await expect(cells.first()).toHaveText("화이팅!");
  await expect(cells).toHaveCount(7); // six slots + 더보기
  await expect(m.getByRole("group", { name: "빠른 반응" }).getByRole("button", { name: "미소" })).toHaveCount(0);
  // PC shortcut: Shift+1 sends slot 1
  await m.locator("body").click({ position: { x: 5, y: 5 } });
  await m.keyboard.press("Shift+Digit1");
  await expect(other.locator(".table-feed .feed-msg:not(.mine) .feed-text")).toHaveText("화이팅!", { timeout: 8000 });
  await expect(m.locator(".table-feed .feed-msg.mine .feed-text").first()).toHaveText("화이팅!");
});

test("더보기 팝업은 경기판을 밀지 않고, 항목을 보내면 닫히며, 받은 반응은 주사위 조작을 막지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(180_000);
  const { a, b } = await match(browser, { width: 1366, height: 900 }, false);
  const before = { board: await rect(a, ".game-board"), roll: await rect(a, ".roll-button"), bar: await rect(a, ".quick-bar") };
  await a.getByRole("button", { name: /^더보기/ }).click();
  const popup = a.getByRole("dialog", { name: "더보기", exact: true });
  await expect(popup).toBeVisible();
  expect({ board: await rect(a, ".game-board"), roll: await rect(a, ".roll-button"), bar: await rect(a, ".quick-bar") }).toEqual(before);
  // the popup floats above the bar (it may cover the board while open)
  const pb = (await popup.boundingBox())!;
  expect(pb.y + pb.height).toBeLessThanOrEqual(before.bar!.y + 1);
  expect(before.bar!.y).toBeGreaterThanOrEqual(before.board!.y + before.board!.height - 1); // under the board, not over it
  // Escape closes; reopening and sending closes and sends
  await a.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await a.getByRole("button", { name: /^더보기/ }).click();
  await popup.getByRole("button", { name: "감사합니다!", exact: true }).click();
  await expect(popup).toHaveCount(0);
  await expect(b.locator(".table-feed .feed-msg:not(.mine) .feed-text")).toHaveText("감사합니다!", { timeout: 8000 });
  // a reaction drawn on a's board does not take taps: the roll button under/near it still works
  await b.waitForTimeout(2300);
  await quickSend(b, "박수");
  await expect(a.locator(".anchored-feed .feed-msg.emote")).toBeVisible({ timeout: 8000 });
  const pe = await a.evaluate(() => [...document.querySelectorAll(".anchored-feed, .anchored-feed *")].every((n) => getComputedStyle(n).pointerEvents === "none"));
  expect(pe).toBe(true);
  expect(await rect(a, ".game-board")).toEqual(before.board); // nothing moved
});

for (const [label, size] of [["320x568", { width: 320, height: 568 }], ["375x667 짧은 폰", { width: 375, height: 667 }], ["360x740", { width: 360, height: 740 }], ["390x844", { width: 390, height: 844 }], ["430x932", { width: 430, height: 932 }], ["844x390 가로", { width: 844, height: 390 }]] as const) {
  test(`휴대폰 퀵바: 첫 화면 안에 있고 누르기 쉬우며 경기 조작과 겹치지 않는다 (${label})`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
    test.setTimeout(180_000);
    const portrait = size.height > size.width;
    const { a, b } = await match(browser, size, true);
    await a.waitForTimeout(4500); // the "VS" intro card
    const read = () => a.evaluate(() => {
      const box = (n: Element) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
      const bar = document.querySelector(".quick-bar")!;
      const cells = [...bar.querySelectorAll("button")].map(box);
      const hit = (p: ReturnType<typeof box>, q: ReturnType<typeof box>) => p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b;
      const targets = [...document.querySelectorAll(".game-board .die-button, .roll-button, .dice-hold-area, .quick-pick")].map(box).filter((x) => x.h > 0);
      const board = document.querySelector(".game-board")!;
      const dice = document.querySelector(".game-board :is(.physical-dice, .dice-row)")?.getBoundingClientRect();
      const roll = document.querySelector(".roll-button")!.getBoundingClientRect();
      return {
        cells, bar: box(bar), covers: cells.some((c) => targets.some((t) => hit(c, t))), sideways: document.documentElement.scrollWidth > innerWidth, vw: innerWidth, vh: innerHeight,
        inBoard: !!board.querySelector(".quick-bar"), board: box(board), dice: dice ? { y: dice.y, b: dice.bottom, h: dice.height } : null, roll: { y: roll.y, b: roll.bottom },
        picks: [...document.querySelectorAll(".quick-pick")].map(box), docH: document.documentElement.scrollHeight,
      };
    });
    const m = await read();
    expect(m.covers).toBe(false);
    expect(m.sideways).toBe(false);
    // the bar is on the FIRST screen (a short phone used to need a scroll to reach it)
    expect(m.bar.b, "퀵바 하단이 화면 높이 안").toBeLessThanOrEqual(m.vh);
    expect(m.bar.y).toBeGreaterThanOrEqual(0);
    expect(m.roll.b, "굴리기 버튼도 화면 안").toBeLessThanOrEqual(m.vh);
    // phones (portrait and landscape): the bar sits INSIDE the board between the dice and the roll button
    expect(m.inBoard).toBe(true);
    expect(m.dice!.b).toBeLessThanOrEqual(m.bar.y + 1);
    expect(m.bar.b).toBeLessThanOrEqual(m.roll.y + 1);
    expect(m.dice!.h, "주사위 줄이 잘리지 않음(트레이 72px 기준은 online-tray-phone.spec이 기본 화질로 확인)").toBeGreaterThanOrEqual(58);
    // touch size: 44px high cells on portrait phones from 601px up, 40px on the shortest (568px) ones, 36px in landscape (D-785)
    const minH = !portrait ? 36 : size.height > 600 ? 43.5 : 39.5;
    for (const c of m.cells) {
      expect(c.h).toBeGreaterThanOrEqual(minH);
      expect(c.w).toBeGreaterThanOrEqual(44);
    }
    for (const c of m.cells) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.r).toBeLessThanOrEqual(m.vw + 1);
    }
    // the document does not scroll on the phones whose first screen can hold the whole table (taller ones; 568/667 keep the
    // secondary tools row below the board, as before this change)
    if (portrait && size.height >= 844) expect(m.docH).toBeLessThanOrEqual(m.vh);
    // after a roll the quick score picks are on the first screen too, and the bar still clears them
    // (the first seat is random: only the player on turn can roll)
    if (portrait && (await a.locator(".roll-button").isEnabled())) {
      await a.locator(".roll-button").tap();
      await expect(a.locator(".quick-pick").first()).toBeVisible({ timeout: 10_000 });
      await a.waitForTimeout(2500);
      const after = await read();
      expect(after.covers).toBe(false);
      expect(after.picks.length).toBeGreaterThan(0);
      // the label and the value sit inside the pick (the label's top was cut off at 375×667)
      const clipped = await a.evaluate(() => [...document.querySelectorAll(".quick-pick:not(.zero)")].filter((p) => {
        const r = p.getBoundingClientRect(), l = p.querySelector("span")!.getBoundingClientRect(), v = p.querySelector("strong")!.getBoundingClientRect();
        return l.top < r.top + 1 || v.bottom > r.bottom - 1;
      }).length);
      expect(clipped, "추천 점수 칸의 라벨·점수가 칸 안에 들어옴").toBe(0);
      // (on a 568px phone they were already below the fold before the bar; 667px and taller keep them on the first screen)
      if (size.height >= 667) for (const p of after.picks) expect(p.b, "빠른 점수 선택이 화면 안").toBeLessThanOrEqual(after.vh + 1);
      expect(after.roll.b).toBeLessThanOrEqual(after.vh);
    }
    // one tap on a slot sends; the rest are in 더보기 (nothing lost on a narrow phone); the popup stays on screen and moves nothing
    await a.locator(".quick-bar .quick-cell").first().tap();
    await expect(b.locator(".table-feed .feed-msg:not(.mine) .feed-text")).toBeVisible({ timeout: 8000 });
    const slots = await a.locator(".quick-bar .quick-cell").count();
    const before = await rect(a, ".game-board");
    await a.getByRole("button", { name: /^더보기/ }).tap();
    const pop = await a.locator(".quick-popup").boundingBox();
    expect(pop!.y).toBeGreaterThanOrEqual(0);
    expect(pop!.x + pop!.width).toBeLessThanOrEqual(size.width + 1);
    expect(pop!.y + pop!.height).toBeLessThanOrEqual(size.height + 1);
    expect(slots + (await a.locator(".quick-popup-grid .quick-cell").count())).toBe(10);
    expect(await rect(a, ".game-board")).toEqual(before);
  });
}
