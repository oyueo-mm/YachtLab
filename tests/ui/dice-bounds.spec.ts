import { expect, test, type Page } from "@playwright/test";
import { SEEDS, fixSeed, scoreCategory, withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * Phone screens change height while the dice are on the table (the browser's address bar slides away,
 * the keyboard or a bar opens). Dice must always rest inside the tray, never past its edge or in the
 * hold shelf unless held. Headless Chromium + SwiftShader (3D table), not a real device.
 */
type Die = { id: number; held: boolean; x?: number; z?: number; zone?: string; hidden?: boolean; flying?: boolean };
const table = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice?: { table?: () => Die[] } }).__yachtlabDice?.table?.() ?? []);
const bounds = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice?: { bounds?: () => { W: number; trayH: number } | null } }).__yachtlabDice?.bounds?.() ?? null);
const landedAt = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice?: { last?: { endedAt?: number } } }).__yachtlabDice?.last?.endedAt ?? 0);

async function expectInside(page: Page, what: string) {
  // dice in flight are in transit: the bounds are for dice at rest
  await expect.poll(async () => (await table(page)).some((d) => d.flying), { timeout: 10_000, message: `${what}: 굴림이 끝나야 한다` }).toBe(false);
  const b = await bounds(page);
  expect(b, what).not.toBeNull();
  // A die that was moved back inside slides there (MOVE_MS, slower on a loaded runner), so it is read once
  // it stops moving; what it rests at must be inside the tray, with no tolerance beyond the edge margin.
  let dice = await table(page);
  let still = 0;
  let prev = JSON.stringify(dice.map((d) => [d.id, d.x, d.z]));
  for (let i = 0; i < 40 && still < 3; i++) {
    await page.waitForTimeout(100);
    dice = await table(page);
    const now = JSON.stringify(dice.map((d) => [d.id, d.x, d.z]));
    still = now === prev ? still + 1 : 0;
    prev = now;
  }
  expect(still, `${what}: 주사위가 멈춰야 한다`).toBeGreaterThanOrEqual(3);
  for (const d of dice) {
    if (d.hidden || d.held) continue;
    const at = `${what}: ${JSON.stringify(d)} in ${JSON.stringify(b)}`;
    expect(d.x!, at).toBeGreaterThanOrEqual(0.5 - 1e-6);
    expect(d.x!, at).toBeLessThanOrEqual(b!.W - 0.5 + 1e-6);
    expect(d.z!, at).toBeGreaterThanOrEqual(0.5 - 1e-6);
    expect(d.z!, at).toBeLessThanOrEqual(b!.trayH - 0.5 + 1e-6);
  }
}

// Getting taller in flight is the harmful direction (the tray is simulated for a wide table, then shrinks);
// each pair throws six times in three turns, alternating, so both directions and several landings are checked.
for (const [low, high] of [
  [780, 915],
  [700, 915],
  [640, 780],
] as const)
  test(`폰 화면 높이가 ${low}↔${high} px로 던지는 중에 바뀌어도(주소창·키보드) 멈춘 뒤 주사위는 판 안에 있다`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "PC 프로젝트에서 폰 크기로 확인");
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ viewport: { width: 412, height: high }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await fixSeed(page, SEEDS.large);
      await withMotion(page, "3d");
      await page.goto("#play");
      await expect(page.locator(".physical-dice[data-ready=true]")).toBeVisible({ timeout: 20_000 });
      const roll = page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ });
      let height: number = high;
      for (let k = 0; k < 6; k++) {
        const before = await landedAt(page);
        await expect(roll).toBeEnabled({ timeout: 10_000 });
        await roll.click();
        await page.waitForTimeout(250); // in flight
        height = height === high ? low : high;
        await page.setViewportSize({ width: 412, height });
        await expect.poll(() => landedAt(page), { timeout: 15_000 }).not.toBe(before);
        await page.waitForTimeout(400);
        await expectInside(page, `굴림 ${k + 1} 뒤(${height}px)`);
        if (k % 2 === 1) await scoreCategory(page); // two throws per turn, then a new turn
      }
    } finally {
      await ctx.close();
    }
  });

for (const [w, h] of [
  [360, 740],
  [360, 640],
  [412, 780],
] as const)
  test(`좁은 폰 ${w}×${h}: 주사위 칸이 낮아도 3D 판이 바로 준비되고 굴릴 수 있고 주사위가 판 안에 선다`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "PC 프로젝트에서 폰 크기로 확인");
    test.setTimeout(60_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await fixSeed(page, SEEDS.large);
      await withMotion(page, "3d");
      await page.goto("#play");
      // ready within the time a table needs to load, not after the 12 s fallback
      await expect(page.locator(".physical-dice[data-ready=true]")).toBeVisible({ timeout: 8000 });
      const roll = page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ });
      await expect(roll).toBeEnabled({ timeout: 8000 });
      const before = await landedAt(page);
      await roll.click();
      await expect.poll(() => landedAt(page), { timeout: 15_000 }).not.toBe(before);
      await page.waitForTimeout(400);
      await expectInside(page, `${w}×${h}`);
    } finally {
      await ctx.close();
    }
  });

test("아주 낮은 주사위 칸(86 px)에서도 3D 판이 준비되고 굴릴 수 있고 주사위가 판 안에 선다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "PC 프로젝트에서 폰 크기로 확인");
  test.setTimeout(60_000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
  const page = await ctx.newPage();
  try {
    await fixSeed(page, SEEDS.large);
    await withMotion(page, "3d");
    await page.addInitScript(() => {
      const style = document.createElement("style");
      style.textContent = ".app-shell.shell-game .game-board > .physical-dice { height: 86px !important; flex: none !important; }";
      document.addEventListener("DOMContentLoaded", () => document.head.append(style));
    });
    await page.goto("#play");
    await expect(page.locator(".physical-dice[data-ready=true]")).toBeVisible({ timeout: 8000 });
    expect((await page.locator(".physical-dice").boundingBox())!.height).toBeLessThanOrEqual(90);
    const before = await landedAt(page);
    await page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ }).click();
    await expect.poll(() => landedAt(page), { timeout: 15_000 }).not.toBe(before);
    await page.waitForTimeout(400);
    await expectInside(page, "86 px");
  } finally {
    await ctx.close();
  }
});
