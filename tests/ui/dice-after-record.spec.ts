import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import { api, Client, closeAllClients } from "../helpers/online-client";
import { SEEDS, fixSeed, nick, scoreCategory, startAI, withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * NEXT-2 ADDENDUM-4 (P0): after a record with a score moment, the next turn's first throw must be drawn.
 * Reported on real devices (solo and vs AI): dice invisible on that throw, the following throw fine.
 * Headless Chromium + SwiftShader (3D table), not a real device. Checked on the screen (bright die
 * pixels in the canvas), not only in the diagnostics state.
 */
type Drawn = { id: number; value: number; held: boolean; top?: number; y?: number; hidden?: boolean; flying?: boolean };
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice?: { table?: () => Drawn[] } }).__yachtlabDice?.table?.() ?? []);

/** Share of bright (die-face) pixels in a screenshot of the 3D table. */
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
/**
 * The table state and the pixels of the same scene, read in one task: the table draws itself on demand
 * and a canvas can only be read in the task that drew it, so the diagnostics hook draws the scene right
 * there and the pixels are read back at once. A screenshot of the canvas is slower than the AI's next move
 * on a busy runner and may show a later scene than the state read before it (the AI's next throw has
 * started, or its record has cleared the table).
 */
async function sampleFrame(page: Page): Promise<{ dice: Drawn[]; bright: number; landed: number }> {
  return page.evaluate(
    () =>
      new Promise<{ dice: Drawn[]; bright: number; landed: number }>((resolve) =>
        requestAnimationFrame(() => {
          const w = window as unknown as { __yachtlabDice?: { table?: () => Drawn[]; renderNow?: () => void; last?: { endedAt?: number } } };
          w.__yachtlabDice?.renderNow?.();
          const dice = w.__yachtlabDice?.table?.() ?? [];
          const canvas = document.querySelector<HTMLCanvasElement>(".dice-table-stage canvas");
          let bright = 0;
          if (canvas && canvas.width && canvas.height) {
            const c = document.createElement("canvas");
            c.width = canvas.width;
            c.height = canvas.height;
            const g = c.getContext("2d", { willReadFrequently: true })!;
            g.drawImage(canvas, 0, 0);
            const d = g.getImageData(0, 0, c.width, c.height).data;
            for (let i = 0; i < d.length; i += 16) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) bright++;
            bright /= d.length / 16;
          }
          resolve({ dice, bright, landed: w.__yachtlabDice?.last?.endedAt ?? 0 });
        }),
      ),
  );
}
/** Landing marker of the last 3D throw (set when a throw comes to rest). */
const landedAt = (page: Page) =>
  page.evaluate(() => (window as unknown as { __yachtlabDice?: { last?: { endedAt?: number } } }).__yachtlabDice?.last?.endedAt ?? 0);
/**
 * Runs the action that starts a throw, then waits until that throw has landed and the 2D buttons are
 * idle. Waiting on a new landing (not only on ".dice-animating" being gone) keeps the check from
 * passing before an online throw has even started (the server round trip comes first).
 */
const throwAndSettle = async (page: Page, act: () => Promise<unknown>) => {
  const before = await landedAt(page);
  await act();
  await expect.poll(() => landedAt(page), { timeout: 15_000 }).not.toBe(before);
  await expect(page.locator(".dice-animating")).toHaveCount(0, { timeout: 8000 });
  await page.waitForTimeout(300);
};
async function expectDrawn(page: Page, what: string) {
  const dice = await drawn(page);
  expect(dice.filter((d) => d.hidden), `${what}: ${JSON.stringify(dice)}`).toEqual([]);
  for (const d of dice) expect(d.top, `${what}: ${JSON.stringify(dice)}`).toBe(d.value);
  expect(await brightShare(page), `${what}: 화면에 주사위가 보여야 한다`).toBeGreaterThan(0.01);
}
/**
 * The AI's first throw after my record moment, sampled as soon as it lands: the AI goes on by itself
 * (re-roll or record, then the dice fade), so waiting longer would sample a later state. The screen
 * and the state are read back to back; the faces are compared for every die not in a throw in flight.
 */
async function expectAiThrowDrawn(page: Page, act: () => Promise<unknown>, what: string) {
  const before = await landedAt(page);
  await act();
  await expect.poll(() => landedAt(page), { timeout: 20_000 }).not.toBe(before);
  const { dice, bright } = await sampleFrame(page);
  expect(dice.length, `${what}: ${JSON.stringify(dice)}`).toBe(5);
  expect(dice.filter((d) => d.hidden), `${what}: ${JSON.stringify(dice)}`).toEqual([]);
  expect(bright, `${what}: 화면에 주사위가 보여야 한다`).toBeGreaterThan(0.01);
  // The AI may already be throwing again (its next throw's first frames start from these resting poses,
  // still on the floor): only dice that are not part of a throw in flight must show their value.
  for (const d of dice) if (!d.flying) expect(d.top, `${what}: ${JSON.stringify(dice)}`).toBe(d.value);
}

const records = [
  { name: "라지 스트레이트(축하 연출)", seed: SEEDS.large, category: "large" },
  { name: "초이스(축하 연출)", seed: SEEDS.large, category: "choice" },
  { name: "요트(특별 연출)", seed: SEEDS.yacht, category: "yacht" },
  { name: "0점(연출 없음)", seed: SEEDS.large, category: "yacht" },
] as const;
for (const r of records)
  for (const wait of [0, 1200] as const)
    test(`기록 연출 뒤 다음 턴 첫 굴림의 주사위가 화면에 보인다 — 1인, ${r.name}, 버튼이 풀리고 ${wait} ms 뒤 굴림`, async ({ page }, info) => {
      test.skip(info.project.name === "mobile" && wait > 0, "모바일은 한 타이밍만");
      test.setTimeout(60_000);
      await fixSeed(page, r.seed);
      await withMotion(page, "3d");
      await page.goto("#play");
      await expect(page.locator(".physical-dice canvas")).toBeVisible();
      const rollBtn = page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ });
      for (let turn = 0; turn < 3; turn++) {
        await expect(rollBtn).toBeEnabled({ timeout: 10_000 });
        if (turn > 0) await page.waitForTimeout(wait);
        await throwAndSettle(page, () => rollBtn.click());
        await expectDrawn(page, `턴 ${turn + 1} 첫 굴림`);
        await scoreCategory(page, turn === 0 ? r.category : undefined);
      }
    });

test("AI 대전: 내 기록 연출과 AI 기록 연출 뒤 첫 굴림이 모두 보인다(여러 라운드)", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 한 개");
  test.setTimeout(120_000);
  await withMotion(page, "3d");
  await startAI(page, { first: "내가 먼저" });
  await expect(page.locator(".dice-table-stage canvas")).toBeVisible({ timeout: 15_000 });
  const rollBtn = page.locator(".roll-button");
  // my turn: roll once, record choice (always a score moment); then watch the AI's first throw and mine again
  for (let round = 0; round < 4; round++) {
    await expect(rollBtn).toBeEnabled({ timeout: 30_000 });
    await throwAndSettle(page, () => rollBtn.click());
    await expectDrawn(page, `라운드 ${round + 1} 내 첫 굴림`);
    // choice first (always points, so a score moment), then whatever the sheet offers first
    // the AI's first throw after my record moment
    await expectAiThrowDrawn(page, () => page.locator(round === 0 ? '.scoreboard [data-category="choice"] .score-option' : ".scoreboard .score-option").first().click(), `라운드 ${round + 1} AI 첫 굴림`);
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

test("AI 대전 여러 라운드: 던져지는 중이 아닌 주사위의 윗면은 매 프레임 값과 같다(AI의 다음 굴림 첫 프레임 포함)", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 3D 화면 한 개");
  test.setTimeout(90_000);
  await withMotion(page, "3d");
  await startAI(page, { first: "내가 먼저" });
  await expect(page.locator(".dice-table-stage canvas")).toBeVisible({ timeout: 15_000 });
  // every animation frame: a die at rest (not part of the throw being drawn) must show its value
  await page.evaluate(() => {
    const w = window as unknown as { __faceMismatch: string[]; __yachtlabDice?: { table?: () => Drawn[] } };
    w.__faceMismatch = [];
    const tick = () => {
      const bad = (w.__yachtlabDice?.table?.() ?? []).filter((d) => !d.hidden && !d.flying && d.top !== d.value);
      if (bad.length && w.__faceMismatch.length < 5) w.__faceMismatch.push(JSON.stringify(bad));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const rollBtn = page.locator(".roll-button");
  for (let round = 0; round < 4; round++) {
    await expect(rollBtn).toBeEnabled({ timeout: 30_000 });
    await throwAndSettle(page, () => rollBtn.click());
    await page.locator(".scoreboard .score-option").first().click();
  }
  await expect(rollBtn).toBeEnabled({ timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { __faceMismatch: string[] }).__faceMismatch)).toEqual([]);
});

test("온라인: 상대의 기록 연출 뒤 내 첫 굴림의 주사위 5개와 선택 버튼이 보이고, 내 기록 연출 뒤 상대 첫 굴림도 보인다(여러 턴)", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
  test.setTimeout(120_000);
  const created = await api(server.url, "/api/rooms", { name: "상대" });
  const code = created.body.code as string;
  const host = new Client(server.url, code);
  await host.hello(created.body.token);
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1366, height: 900 }, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "no-preference" });
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`?online-server=${encodeURIComponent(server.url)}&room=${code}#online`);
  await nick(page, "손님");
  await page.getByRole("button", { name: "입장하기" }).click();
  await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
  expect((await host.cmd({ type: "start" })).ok).toBe(true);
  await page.waitForFunction(() => !!(window as unknown as { __yachtlabDice?: { table?: unknown } }).__yachtlabDice?.table, null, { timeout: 15_000 });
  await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
  const hostCats = ["choice", "aces", "twos", "threes"];
  let hostTurn = 0;
  const rollBtn = page.locator(".roll-button");
  for (let k = 0; k < 4; k++) {
    if (host.view!.turn!.playerId === host.view!.you!.playerId) {
      // the opponent rolls and records with a score moment; its throw must be drawn too
      await throwAndSettle(page, async () => expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true));
      await expect.poll(async () => (await drawn(page)).filter((d) => !d.hidden).length, { timeout: 10_000 }).toBe(5);
      await expectDrawn(page, `상대 턴 ${k + 1} 첫 굴림`);
      expect((await host.cmd({ type: "score", category: hostCats[hostTurn++] })).ok).toBe(true);
    } else {
      await expect(rollBtn).toBeEnabled({ timeout: 15_000 });
      await throwAndSettle(page, () => rollBtn.click());
      await expectDrawn(page, `내 턴 ${k + 1} 첫 굴림`);
      // the selection buttons exist for all five dice (the live check's "die never became visible")
      await expect(page.locator(".game-board .die-button")).toHaveCount(5);
      await page.locator('.scoreboard [data-category="choice"] .score-option, .scoreboard .score-option').first().click();
    }
    await expect.poll(() => host.view?.turn?.playerId, { timeout: 15_000 }).not.toBe(undefined);
    await page.waitForTimeout(300);
  }
});
