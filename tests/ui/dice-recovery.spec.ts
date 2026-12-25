import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import { api, Client, closeAllClients } from "../helpers/online-client";
import { nick, startAI, withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * DICE-RECOVERY (P0): dice must never go missing after the tab was in the background.
 * Emulation (headless Chromium + SwiftShader, not a real device): a hidden tab gets no animation
 * frames, so `requestAnimationFrame` callbacks are held back while `document.visibilityState` is
 * "hidden" and released when it is "visible" again, as browsers do. Timers keep running (the AI
 * keeps playing after each throw's safety timeout).
 */
async function emulateBackgroundTabs(page: Page) {
  await page.addInitScript(() => {
    let hidden = false;
    const held: [number, FrameRequestCallback][] = [];
    const raf = window.requestAnimationFrame.bind(window);
    const caf = window.cancelAnimationFrame.bind(window);
    let nextId = 1e9;
    window.requestAnimationFrame = (cb) => {
      if (!hidden) return raf(cb);
      const id = nextId++;
      held.push([id, cb]);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      const k = held.findIndex(([h]) => h === id);
      if (k >= 0) held.splice(k, 1);
      else caf(id);
    };
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    const w = window as unknown as { __tab: (h: boolean) => void };
    w.__tab = (h: boolean) => {
      hidden = h;
      document.dispatchEvent(new Event("visibilitychange"));
      if (!h) held.splice(0).forEach(([, cb]) => raf(cb));
    };
  });
}

type Drawn = { id: number; value: number; held: boolean; top?: number; y?: number; hidden?: boolean; zone?: string };
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice?: { table?: () => Drawn[] } }).__yachtlabDice?.table?.() ?? []);

for (const scenario of ["ai", "own"] as const)
  test(`탭을 숨겼다 돌아와도 주사위 5개가 모두 보이고 윗면이 결과와 같다 (${scenario === "ai" ? "AI 턴 중 숨김" : "내 굴림 직후 숨김"})`, async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "PC 3D 화면 한 개로 충분");
    test.setTimeout(120_000);
    await emulateBackgroundTabs(page);
    await withMotion(page, "3d");
    await startAI(page, { first: scenario === "ai" ? "AI 먼저" : "내가 먼저" });
    await expect(page.locator(".dice-table-stage canvas")).toBeVisible({ timeout: 15_000 });
    if (scenario === "own") {
      const roll = page.locator(".roll-button");
      await expect(roll).toBeEnabled({ timeout: 15_000 });
      await roll.click();
      await page.waitForTimeout(150);
    }
    for (let round = 0; round < 3; round++) {
      await page.evaluate(() => (window as unknown as { __tab: (h: boolean) => void }).__tab(true));
      await page.waitForTimeout(scenario === "ai" ? 9_000 : 4_000);
      await page.evaluate(() => (window as unknown as { __tab: (h: boolean) => void }).__tab(false));
      // The AI keeps playing once the tab is back (rolls, holds that slide to the shelf, score moments),
      // so a single sample can catch a die in motion. What must hold is that the table settles into a
      // consistent state: every die drawn, its top face = the engine's value, held dice on the shelf.
      let last = "";
      await expect
        .poll(
          async () => {
            const dice = await drawn(page);
            last = JSON.stringify(dice);
            if (await page.locator(".score-fx-label").count()) return "score moment";
            if (!dice.some((d) => !d.hidden)) return "ok"; // between turns: an empty table
            if (dice.some((d) => d.hidden)) return "hidden die";
            if (dice.some((d) => (d.y ?? 0) >= 0.56)) return "in motion";
            if (dice.some((d) => d.top !== d.value)) return "wrong face";
            if (dice.some((d) => d.zone !== (d.held ? "hold" : "tray"))) return "wrong zone";
            return "ok";
          },
          { timeout: 12_000, message: "the table never settled into a consistent state (see the last sample in the log)" },
        )
        .toBe("ok")
        .catch((e) => {
          console.log("last sample", last);
          throw e;
        });
      if (scenario === "own") {
        // hold two dice, re-roll, hide again
        const r = page.locator(".roll-button");
        if (await r.isEnabled()) {
          await r.click();
          await page.waitForTimeout(150);
        }
      }
    }
  });

let server: RunningOnlineServer;
const ORIGIN = "http://127.0.0.1:5173";
test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  server = await startOnlineServer({ port: 0, dataDir: null, allowedOrigins: [ORIGIN], turnTimeoutMs: null });
});
const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  closeAllClients();
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await server?.close();
});
async function seat(browser: Browser, code: string) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1366, height: 900 }, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "no-preference" });
  contexts.push(ctx);
  const page = await ctx.newPage();
  await emulateBackgroundTabs(page);
  await page.goto(`?online-server=${encodeURIComponent(server.url)}&room=${code}#online`);
  await expect(page.getByText("상대 님의 방에 초대받았어요")).toBeVisible({ timeout: 30_000 }); // a click before the invite screen is up lands on the room form
  await nick(page, "손님");
  await page.getByRole("button", { name: "입장하기" }).click();
  return page;
}
const tab = (page: Page, hidden: boolean) => page.evaluate((h) => (window as unknown as { __tab: (h: boolean) => void }).__tab(h), hidden);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

for (const variant of ["hold-reroll", "show-mid-turn"] as const)
  test(`온라인: 탭이 숨겨진 동안 상대가 굴리고 고정하고 다시 굴려도, 돌아오면 주사위 5개가 결과대로 보인다 (${variant})`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
    test.setTimeout(120_000);
    const created = await api(server.url, "/api/rooms", { name: "상대" });
    const code = created.body.code as string;
    const host = new Client(server.url, code);
    await host.hello(created.body.token);
    const page = await seat(browser, code);
    await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
    expect((await host.cmd({ type: "start" })).ok).toBe(true);
    await page.waitForFunction(() => !!(window as unknown as { __yachtlabDice?: { table?: unknown } }).__yachtlabDice?.table, null, { timeout: 15_000 });
    await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
    if (host.view!.turn!.playerId !== host.view!.you!.playerId) {
      const roll = page.locator(".roll-button");
      await expect(roll).toBeEnabled({ timeout: 15_000 });
      await roll.click();
      await page.waitForTimeout(2500);
      await page.locator('.scoreboard [data-category="choice"] .score-option').click({ timeout: 15_000 });
      await expect.poll(() => host.view?.turn?.playerId, { timeout: 15_000 }).toBe(host.view!.you!.playerId);
      await page.waitForTimeout(2500);
    }
    // the socket player's first roll is drawn; then the tab goes to the background
    expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
    await page.waitForTimeout(300);
    await tab(page, true);
    await sleep(400);
    expect((await host.cmd({ type: "roll", keep: [0, 1] })).ok).toBe(true);
    await sleep(400);
    if (variant === "show-mid-turn") {
      await tab(page, false);
      await page.waitForTimeout(300);
      await tab(page, true);
    }
    expect((await host.cmd({ type: "roll", keep: [0, 1, 2] })).ok).toBe(true);
    await sleep(800);
    await tab(page, false);
    await page.waitForTimeout(3000);
    const dice = await drawn(page);
    expect(dice.filter((d) => d.hidden), JSON.stringify(dice)).toEqual([]);
    for (const d of dice) expect(d.top, JSON.stringify(dice)).toBe(d.value);
    for (const d of dice) expect(d.zone, JSON.stringify(dice)).toBe(d.held ? "hold" : "tray");
  });

test("온라인: 차례 중에 새로고침해도 3D 주사위 판이 그대로 열린다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
  test.setTimeout(120_000);
  const created = await api(server.url, "/api/rooms", { name: "상대" });
  const code = created.body.code as string;
  const host = new Client(server.url, code);
  await host.hello(created.body.token);
  const page = await seat(browser, code);
  await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
  expect((await host.cmd({ type: "start" })).ok).toBe(true);
  await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
  if (host.view!.turn!.playerId === host.view!.you!.playerId) expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
  else {
    const roll = page.locator(".roll-button");
    await expect(roll).toBeEnabled({ timeout: 15_000 });
    await roll.click();
  }
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.locator(".dice-table-stage canvas").first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await drawn(page)).filter((d) => !d.hidden).length, { timeout: 15_000 }).toBe(5);
});

/** Share of bright (die-face) pixels in a screenshot of the 3D table (decoded in the page). */
async function brightShare(page: Page) {
  const png = (await page.locator(".dice-table-stage canvas").first().screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let bright = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) bright++;
    return bright / (d.length / 16);
  }, png);
}

test("WebGL 컨텍스트를 잃었다가 되찾아도(백그라운드 탭에서 흔함) 주사위가 다시 그려진다", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 3D 화면 한 개로 충분");
  test.setTimeout(60_000);
  await emulateBackgroundTabs(page);
  await withMotion(page, "3d");
  await startAI(page, { first: "내가 먼저" });
  const roll = page.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 15_000 });
  await roll.click();
  await page.waitForTimeout(3000);
  const before = await brightShare(page);
  expect(before, "굴린 뒤 주사위가 보여야 한다").toBeGreaterThan(0.01);
  await tab(page, true);
  await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".dice-table-stage canvas")!;
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext;
    const ext = gl.getExtension("WEBGL_lose_context")!;
    (window as unknown as { __lose: WEBGL_lose_context }).__lose = ext;
    ext.loseContext();
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
  await page.waitForTimeout(300);
  await tab(page, false);
  await page.waitForTimeout(1500);
  const after = await brightShare(page);
  console.log("bright before/after", before, after);
  expect(after, "컨텍스트 복구 뒤에도 주사위가 보여야 한다").toBeGreaterThan(before * 0.6);
  const dice = await drawn(page);
  expect(dice.filter((d) => d.hidden)).toEqual([]);
  for (const d of dice) expect(d.top).toBe(d.value);
});

test("WebGL 컨텍스트가 돌아오지 않으면 2.5D 주사위로 바뀌어 결과가 계속 보인다", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 3D 화면 한 개로 충분");
  test.setTimeout(60_000);
  await emulateBackgroundTabs(page);
  await withMotion(page, "3d");
  await startAI(page, { first: "내가 먼저" });
  const roll = page.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 15_000 });
  await roll.click();
  await page.waitForTimeout(3000);
  const values = (await drawn(page)).map((d) => d.value);
  expect(values).toHaveLength(5);
  await tab(page, true);
  await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".dice-table-stage canvas")!;
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext;
    gl.getExtension("WEBGL_lose_context")!.loseContext();
  });
  await page.waitForTimeout(1000);
  await tab(page, false);
  // no restore: after ~2.5 s in view the board shows the 2.5D dice with the same faces
  await expect(page.locator(".dice-table-stage canvas")).toHaveCount(0, { timeout: 8_000 });
  const buttons = page.locator(".game-board .die-button");
  await expect(buttons).toHaveCount(5);
  const faces = await buttons.evaluateAll((els) => els.map((b) => Number(/^주사위 \d+, (\d)/.exec(b.getAttribute("aria-label") ?? "")?.[1] ?? NaN)));
  expect([...faces].sort()).toEqual([...values].sort());
});
