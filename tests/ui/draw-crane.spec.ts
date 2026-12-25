import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";
import { SERVER, drawAccount, drawServer } from "./draw-mock";
// @ts-expect-error plain .mjs build script
import { cspReportOnly, inlineScriptHashes } from "../../scripts/site/build-site.mjs";

/**
 * GACHA-CRANE-3: the shop draw is played on the claw machine. The mock server decides and charges before the machine appears; these tests check
 * what the screen asks for and shows (cost before "한 번 더", server-given new / duplicate / refund, skip, recovery), not how it looks or sounds.
 * The machine is WebGL under software rendering in CI, so the heavy flows run with CRANE_FULL=1 (the same rule as gacha-crane-lab.spec.ts).
 */
const FULL = process.env.CRANE_FULL === "1";
const url = `?online-server=${encodeURIComponent(SERVER)}#draw`;
// specs written for the earlier reveal keep it through the emergency switch (visitor.ts); this one plays the machine
const useMachine = async (page: Page) => { await withMotion(page, "3d"); await page.addInitScript(() => localStorage.removeItem("yachtlab.draw.classic")); };
/** Every control of a result stays inside its card on a 320 px phone (한 번 더 and the fifth tray column used to be cut off). */
const staysInside = async (page: Page, card: string, controls: string) => {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(() => page.evaluate(([card, controls]) => {
    const box = document.querySelector(card)!.getBoundingClientRect();
    return [...document.querySelectorAll(controls)].filter((el) => { const r = el.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).map((el) => el.textContent);
  }, [card, controls] as const)).toEqual([]);
  await page.setViewportSize(size);
};
const skipMachine = async (page: Page) => { await expect(page.locator(".draw-main")).toContainText("연출 건너뛰기"); await page.locator(".draw-main").click(); };

test("1회: 뽑는 즉시 서버가 확정·차감하고, 기계를 건너뛰어 캡슐을 열면 F안 결과에 서버의 신규 표시와 한 번 더 비용이 보인다", async ({ page }) => {
  test.setTimeout(170000);
  await useMachine(page);
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await page.locator(".draw-main").dblclick(); // a double click must still be one request
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "0", { timeout: 60000 });
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
  await skipMachine(page);
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-reveal", "sealed", { timeout: 90000 });
  const open = page.getByRole("button", { name: "캡슐 열기" }); await open.focus(); await open.press("Enter");
  const card = page.locator(".crane-result");
  await expect(card).toBeVisible({ timeout: 90000 });
  await expect(card).toContainText("NEW");
  await expect(card.getByRole("button", { name: /한 번 더/ })).toContainText("250코인 차감");
  await staysInside(page, ".crane-result", ".crane-result button");
  expect(server.submitted).toHaveLength(1); // nothing was charged again by showing the result
  await card.getByRole("button", { name: /돌아가기/ }).click();
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "1"); // back to the standing machine, same canvas
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
});

test("중복이면 서버가 준 환급액을 보이고, 한 번 더는 눌러야만 다시 차감한다", async ({ page }) => {
  test.skip(!FULL, "기계 전체 흐름: CRANE_FULL=1 일 때만");
  test.setTimeout(170000);
  await useMachine(page);
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "pair", itemId: "dice.mint", duplicate: true }, { hand: "pair", itemId: "dice.mint" }]);
  await page.goto(url);
  await page.locator(".draw-main").click();
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "0", { timeout: 60000 });
  await skipMachine(page);
  const open = page.getByRole("button", { name: "캡슐 열기" }); await expect(open).toBeAttached({ timeout: 90000 }); await open.focus(); await open.press("Enter");
  const card = page.locator(".crane-result");
  await expect(card).toContainText("+25 코인", { timeout: 90000 });
  await page.waitForTimeout(1500); expect(server.submitted).toHaveLength(1);
  await card.getByRole("button", { name: /한 번 더/ }).click();
  await expect.poll(() => server.submitted.length, { timeout: 20000 }).toBe(2);
});

test("10연: 확인 뒤 열 번 요청하고 기계 한 번 뒤 트레이에서 캡슐을 눌러 열며, 한 번 더는 확인창을 먼저 연다", async ({ page }) => {
  test.skip(!FULL, "기계 전체 흐름: CRANE_FULL=1 일 때만");
  test.setTimeout(200000);
  await useMachine(page);
  const snap = drawAccount(5000);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }, { hand: "pair", itemId: "dice.mint", duplicate: true }, { hand: "pair" }]);
  await page.goto(url);
  await page.getByRole("radio", { name: "10회" }).click();
  await page.locator(".draw-main").click();
  await page.getByRole("dialog").getByRole("button", { name: /코인 사용/ }).click();
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "0", { timeout: 90000 });
  expect(server.submitted).toHaveLength(10);
  await skipMachine(page);
  const host = page.getByTestId("ten-host"); await expect(host).toBeVisible({ timeout: 90000 });
  const one = page.getByRole("button", { name: "캡슐 3 열기" }); await one.focus(); await one.press("Enter");
  await expect(page.locator(".crane-result")).toBeVisible({ timeout: 90000 });
  // GACHA-CRANE-6: an opened result can be worn from its detail view, one slot, nothing charged
  const wear = page.locator(".crane-result").getByTestId("crane-equip"); const dieId = "dice.mint";
  if (snap.loadout.dice !== dieId) { await wear.click(); await expect(wear).toHaveText("장착 중"); expect(server.loadouts.at(-1)).toMatchObject({ dice: dieId }); expect(snap.wallet.coins).toBe(5000 - 2500 + 25); } else await expect(wear).toHaveText("장착 중");
  await page.getByRole("button", { name: /돌아가기/ }).click();
  await page.getByRole("button", { name: "모두 열기" }).click();
  await expect(host).toHaveAttribute("data-opened", "10", { timeout: 90000 });
  await expect(page.locator(".crane-sum")).toContainText("NEW");
  await staysInside(page, "[data-testid=ten-host]", ".crane-tile, .crane-sum-bar button");
  await page.getByRole("button", { name: /한 번 더/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(server.submitted).toHaveLength(10); // asking is not charging
});

test("새 외형 파일을 못 받으면 기존 외형의 기계가 열리고, 그 사이 뽑은 결과와 건너뛰기도 그대로 이어진다", async ({ page }) => {
  test.setTimeout(170000);
  await useMachine(page);
  let release = () => {}; const clicked = new Promise<void>((r) => { release = r; });
  await page.route(/crane-skin(\.ts|-[\w-]+\.js)/, async (route) => { await clicked; await route.fulfill({ status: 404, body: "not found" }); });
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await expect(page.getByTestId("crane-shop-host")).toHaveAttribute("data-look", "loading", { timeout: 60000 });
  await page.locator(".draw-main").click(); release();
  await expect(page.getByTestId("crane-shop-host")).toHaveAttribute("data-look", "current", { timeout: 60000 });
  await skipMachine(page);
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-reveal", "sealed", { timeout: 90000 });
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
});

test("새 외형이 기본이고, ?draw=current면 기존 외형으로 연다", async ({ page }) => {
  test.setTimeout(170000);
  await useMachine(page);
  await drawServer(page, drawAccount(1500), []);
  let asked = 0; page.on("request", (r) => { if (/crane-skin(\.ts|-[\w-]+\.js)/.test(r.url())) asked++; });
  await page.goto(url.replace("?", "?draw=current&"));
  await expect(page.getByTestId("crane-shop-host")).toHaveAttribute("data-look", "current", { timeout: 60000 });
  await expect(page.getByTestId("crane-shop-host").locator("canvas")).toBeVisible({ timeout: 60000 });
  expect(asked).toBe(0);
  await page.goto(url);
  await expect.poll(() => asked, { timeout: 60000 }).toBeGreaterThan(0);
});

test("실제 사이트와 같은 보안 헤더(CSP) 아래에서도 새 외형이 열리고 막히는 파일이 없다", async ({ page }) => {
  test.setTimeout(170000);
  // The preview server sends no policy, the site does: 12-24 a small picture packed into the script was refused there only, and the old machine opened.
  const refused: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) refused.push(m.text().slice(0, 300)); });
  const sounds = new Set<string>(); page.on("response", (r) => { const m = /(machine|arrival)[^/]*\.mp3/.exec(r.url()); if (m && r.ok()) sounds.add(m[1]); });
  await useMachine(page);
  await page.route("**/*", async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback();
    const res = await route.fetch(); const html = await res.text();
    const csp = cspReportOnly({ apiUrl: SERVER, legacyOrigin: "https://oyueo-mm.github.io", scriptHashes: inlineScriptHashes(html) }).replaceAll(`https://${new URL(SERVER).host}`, SERVER);
    await route.fulfill({ response: res, body: html, headers: { ...res.headers(), "content-security-policy": csp } });
  });
  await drawServer(page, drawAccount(1500), []);
  const opened = await page.goto(url);
  expect(opened!.headers()["content-security-policy"]).toContain("connect-src 'self'");
  await expect(page.getByTestId("crane-shop-host")).toHaveAttribute("data-look", "next", { timeout: 60000 });
  await expect.poll(() => [...sounds].sort(), { timeout: 30000 }).toEqual(["arrival", "machine"]); // the recorded sounds come with the machine
  expect(refused).toEqual([]);
});

test("기계를 만들 수 없으면(WebGL 실패) 같은 영수증을 기존 결과 화면으로 보여 준다", async ({ page }) => {
  test.setTimeout(120000);
  await useMachine(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __noGL?: boolean }; w.__noGL = true; // the machine stands by when the screen opens, so it already fails there
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (w.__noGL && /webgl/.test(type)) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
    } as typeof orig;
  });
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await expect(page.locator(".draw-main")).toBeVisible();
  await page.locator(".draw-main").click();
  await expect(page.locator(".draw-result, .draw-showcase-wrap").first()).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId("crane-shop")).toHaveCount(0); // the pedestal screen replaced the machine
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
});

test("서버가 답한 직후, 결과가 기계에 닿기 전에 기계가 실패해도 같은 영수증을 기존 결과 화면으로 보여 준다", async ({ page }) => {
  // D-1198: the machine waits for its files, so it may be built (and fail) while the shortest charge still runs; the screen then stayed empty with only "연출 건너뛰기"
  test.setTimeout(120000);
  await useMachine(page);
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) { return /webgl/.test(type) ? null : (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never; } as typeof orig;
  });
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  await page.route(/crane-skin(\.ts|-[\w-]+\.js)/, async (route) => { await expect.poll(() => server.submitted.length, { intervals: [20], timeout: 30000 }).toBe(1); await route.fulfill({ status: 404, body: "not found" }); });
  await page.goto(url);
  await expect(page.getByTestId("crane-shop-host")).toHaveAttribute("data-look", "loading", { timeout: 60000 });
  await page.locator(".draw-main").click();
  await expect(page.locator(".draw-result, .draw-showcase-wrap").first()).toBeVisible({ timeout: 60000 });
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
});

test("기계 코드 조각을 못 받아도(배포 직후 옛 탭) 앱이 사라지지 않고 같은 영수증을 기존 결과 화면으로 보여 준다", async ({ page }) => {
  test.setTimeout(120000);
  await useMachine(page);
  await page.route(/CraneShopStage-.*\.js/, (route) => route.fulfill({ status: 404, body: "not found" }));
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await expect(page.locator(".draw-main")).toBeVisible();
  await page.locator(".draw-main").click();
  await expect(page.locator(".draw-result, .draw-showcase-wrap").first()).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".draw-main")).toBeVisible(); // the screen is still there
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
});

test("기계 코드 조각이 결제 중에 뒤늦게 실패해도(느린 연결) 서버가 확정한 영수증은 기존 결과 화면으로 보인다", async ({ page }) => {
  // DEVOPS-8: CI hung here for 60 s in about 1 run in 25. The chunk failure used to land while the draw request was in flight:
  // it switched the machine off, then the response asked for the machine ("crane" phase) and nothing was drawn. Made deterministic:
  // the 404 arrives after the click and before the server answers.
  // GACHA-CRANE-6: the 404 used to be on a 1.2 s timer from the page load, so a slow runner could click after it had already landed (the failure then arrived
  // before the draw, a different path) and the old reveal's throw then ran longer than 15 s under software rendering. The 404 now waits for the click itself,
  // so it always lands while the request is in flight, and the old reveal gets the same 60 s as the sibling test above.
  test.setTimeout(90000);
  await useMachine(page);
  let release = () => {}; const clicked = new Promise<void>((r) => { release = r; });
  await page.route(/CraneShopStage-.*\.js/, async (route) => { await clicked; await new Promise((r) => setTimeout(r, 300)); await route.fulfill({ status: 404, body: "not found" }); });
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }], { delayMs: 3500 });
  await page.goto(url);
  await expect(page.locator(".draw-main")).toBeVisible();
  await page.locator(".draw-main").click(); release();
  await expect(page.locator(".draw-result, .draw-showcase-wrap").first()).toBeVisible({ timeout: 60000 });
  expect(server.submitted).toHaveLength(1);
  expect(snap.wallet.coins).toBe(1250);
});

test("결과 화면에서 바로 장착: 눌러도 결과 화면이 그대로이고 장착 중이 되며, 추가 차감 없이 이 칸만 바뀐다", async ({ page }) => {
  test.skip(!FULL, "기계 전체 흐름: CRANE_FULL=1 일 때만");
  test.setTimeout(170000);
  await useMachine(page);
  const snap = drawAccount(1500);
  const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await page.locator(".draw-main").click();
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "0", { timeout: 60000 });
  await skipMachine(page);
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-reveal", "sealed", { timeout: 90000 });
  const open = page.getByRole("button", { name: "캡슐 열기" }); await open.focus(); await open.press("Enter");
  const card = page.locator(".crane-result");
  await expect(card).toBeVisible({ timeout: 90000 });
  const equip = card.getByTestId("crane-equip");
  await expect(equip).toHaveText("바로 장착");
  const board = snap.loadout.board;
  await equip.click();
  await expect(equip).toHaveText("장착 중");
  await expect(card).toBeVisible(); // the result stays
  expect(server.loadouts).toHaveLength(1);
  expect(server.loadouts[0]).toMatchObject({ dice: "dice.ruby", board });
  expect(snap.wallet.coins).toBe(1250); // nothing more was charged
  expect(server.submitted).toHaveLength(1);
});

test("장착이 실패하면 결과 화면은 그대로이고 이유를 보여 주며 장착 상태는 바뀌지 않는다", async ({ page }) => {
  test.skip(!FULL, "기계 전체 흐름: CRANE_FULL=1 일 때만");
  test.setTimeout(170000);
  await useMachine(page);
  const snap = drawAccount(1500);
  await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }], { loadoutFails: true });
  await page.goto(url);
  await page.locator(".draw-main").click();
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "0", { timeout: 60000 });
  await skipMachine(page);
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-reveal", "sealed", { timeout: 90000 });
  const open = page.getByRole("button", { name: "캡슐 열기" }); await open.focus(); await open.press("Enter");
  const card = page.locator(".crane-result");
  await expect(card).toBeVisible({ timeout: 90000 });
  await card.getByTestId("crane-equip").click();
  await expect(card.getByRole("alert")).toContainText("저장하지 못했어요");
  await expect(card.getByTestId("crane-equip")).toHaveText("바로 장착");
});
