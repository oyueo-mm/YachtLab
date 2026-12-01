import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import type { DiceSource } from "../../src/online/dice-source";
import { api, Client, closeAllClients } from "../helpers/online-client";
import { SEEDS, fixSeed, nick, scoreCategory, withMotion } from "./helpers";

/**
 * FX-2: automatic combo moments when a throw lands — yacht (5), large straight (4), full house (3), small
 * straight (2). Each has its own picture and sound; only the strongest open one plays; a category already
 * recorded still plays when a new throw makes it (COMBO-FX-2); the same combo is not replayed within a turn; the moment never blocks input and
 * follows the sound / effect settings. Headless Chromium + SwiftShader (3D table), not a real device.
 */
type Logged = { key: number; kind: string; sig: string };
const combos = (page: Page) => page.evaluate(() => ((window as unknown as { __yachtlabCombo?: Logged[] }).__yachtlabCombo ?? []).map((x) => ({ ...x })));
const fxTypes = (page: Page) => page.evaluate(() => ((window as unknown as { __yachtlabFxEvents?: { type: string }[] }).__yachtlabFxEvents ?? []).map((e) => e.type));
const sounds = (page: Page) => page.evaluate(() => ((window as unknown as { __yachtlabSound?: { log: { name: string; played: boolean }[] } }).__yachtlabSound?.log ?? []).map((e) => ({ ...e })));
const landedAt = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice?: { last?: { endedAt?: number } } }).__yachtlabDice?.last?.endedAt ?? 0);
const clearLogs = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__yachtlabCombo = [];
    w.__yachtlabFxEvents = [];
  });
/** Runs the action that starts a throw and waits until that throw has landed (and its moment had a frame). */
async function landing(page: Page, act: () => Promise<unknown>) {
  const before = await landedAt(page);
  await act();
  await expect.poll(() => landedAt(page), { timeout: 15_000 }).not.toBe(before);
  await page.waitForTimeout(120);
}
type Seen = { cls: string; level: string | null; label: string; dice: number; triple: number; pair: number; sheen: number };
/** Every moment element as it appears (read at once: the moments are short, a slow screen may miss them otherwise). */
const watchMoments = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __seen: Seen[] };
    w.__seen = [];
    new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.addedNodes) {
          if (!(n instanceof HTMLElement) || !/(yacht|straight|full|small)-flash/.test(n.className)) continue;
          w.__seen.push({
            cls: n.className,
            level: n.getAttribute("data-level"),
            label: n.querySelector(".straight-label, .full-label, .small-label")?.textContent ?? n.textContent ?? "",
            dice: n.querySelectorAll(".straight-die, .full-die, .small-die").length,
            triple: n.querySelectorAll(".full-group.triple .full-die").length,
            pair: n.querySelectorAll(".full-group.pair .full-die").length,
            sheen: n.querySelectorAll(".small-sheen").length,
          });
        }
    }).observe(document, { childList: true, subtree: true });
  });
const seen = (page: Page) => page.evaluate(() => (window as unknown as { __seen: Seen[] }).__seen.map((x) => ({ ...x })));
async function solo(page: Page, seed: number, settings?: Record<string, unknown>, table = true) {
  await watchMoments(page);
  if (settings) await page.addInitScript((s) => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ ...JSON.parse(localStorage.getItem("yachtlab.settings.v1") || "{}"), ...s })), settings);
  await fixSeed(page, seed);
  await withMotion(page, "3d");
  await page.goto("#play");
  const roll = page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ });
  if (!table) {
    // "효과 줄이기" shows the dice without the 3D table
    await roll.click();
    await expect(page.locator(".dice-animating")).toHaveCount(0, { timeout: 8000 });
    return roll;
  }
  await expect(page.locator(".physical-dice canvas")).toBeVisible();
  await landing(page, () => roll.click());
  return roll;
}

test("풀 하우스로 멈추면 3단계 전용 연출(3개·2개 묶음이 합쳐짐, 이름표, 화음, 보드 반응)이 한 번, 기록할 때 다시 나오지 않는다", async ({ page }) => {
  await solo(page, SEEDS.full);
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  const [m] = await seen(page);
  expect(m).toMatchObject({ level: "3", label: "풀 하우스", triple: 3, pair: 2 });
  expect(m.cls).toContain("full-flash");
  expect((await combos(page)).map((c) => c.kind)).toEqual(["full"]);
  expect(await fxTypes(page)).toContain("full");
  expect((await sounds(page)).map((s) => s.name)).toContain("fullHit");
  await expect(page.locator(".full-flash")).toHaveCount(0, { timeout: 2000 });
  // recording the full house shows the record label, not the combo picture again
  await scoreCategory(page, "full");
  await expect(page.locator(".score-fx-label")).toContainText("풀 하우스");
  await page.waitForTimeout(900);
  expect(await seen(page)).toHaveLength(1);
  expect((await combos(page)).map((c) => c.kind)).toEqual(["full"]);
  expect((await fxTypes(page)).filter((t) => t === "full")).toHaveLength(1);
});

test("스몰 스트레이트로 멈추면 2단계 전용 연출(네 눈 위를 지나는 빛, 이름표, 짧은 효과음)이 한 번", async ({ page }) => {
  await solo(page, SEEDS.small12341);
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  const [m] = await seen(page);
  expect(m).toMatchObject({ level: "2", label: "스몰 스트레이트", dice: 4, sheen: 1 });
  expect(m.cls).toContain("small-flash");
  expect(await combos(page)).toEqual([expect.objectContaining({ kind: "small", sig: "small:1" })]);
  expect(await fxTypes(page)).toContain("small");
  expect((await sounds(page)).map((s) => s.name)).toContain("smallHit");
  await expect(page.locator(".small-flash")).toHaveCount(0, { timeout: 1500 });
});

test("라지 스트레이트면 라지만(스몰은 함께 나오지 않는다), 기존 4단계 연출 그대로", async ({ page }) => {
  await solo(page, SEEDS.large);
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  expect((await seen(page))[0]).toMatchObject({ level: "4", label: "라지 스트레이트", dice: 5 });
  await page.waitForTimeout(800);
  expect(await seen(page)).toHaveLength(1);
  expect((await combos(page)).map((c) => c.kind)).toEqual(["large"]);
  expect((await sounds(page)).map((s) => s.name)).not.toContain("smallHit");
});

test("요트는 기존 5단계 연출 그대로, 다른 족보 연출은 함께 나오지 않는다", async ({ page }) => {
  await solo(page, SEEDS.yacht);
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  expect((await seen(page))[0]).toMatchObject({ level: "5" });
  expect((await combos(page)).map((c) => c.kind)).toEqual(["yacht"]);
});

test("연출 중에도 바로 다시 굴릴 수 있고, 새 굴림이 시작되면 연출은 즉시 끝난다", async ({ page }) => {
  const roll = await solo(page, SEEDS.small12341);
  await expect.poll(async () => (await combos(page)).length).toBe(1);
  // still inside the 0.75 s moment: the roll button is free and the moment never takes the pointer
  await expect(roll).toBeEnabled();
  const before = await landedAt(page);
  await roll.click();
  await expect(page.locator(".small-flash")).toHaveCount(0, { timeout: 300 });
  await expect.poll(() => landedAt(page), { timeout: 15_000 }).not.toBe(before);
});

test("효과음 끄기: 연출은 보이고 효과음은 실제로 나지 않는다", async ({ page }) => {
  await solo(page, SEEDS.small12341, { sfx: false });
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  expect((await sounds(page)).filter((s) => s.name === "smallHit" && s.played)).toEqual([]);
});

test("효과 줄이기: 움직임 없는 이름표만(같은 내용)", async ({ page }) => {
  await solo(page, SEEDS.full, { reducedEffects: true }, false);
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  const [m] = await seen(page);
  expect(m.cls).toContain("static");
  expect(m).toMatchObject({ level: "3", label: "풀 하우스" });
});

/* ------------------------------------------------- online: the opponent's throws on my screen ------------------------------------------------- */

let server: RunningOnlineServer;
const ORIGIN = "http://127.0.0.1:5173";
const nextDice: number[] = [];
const scripted = (): DiceSource => ({ rollDie: () => (nextDice.length ? nextDice.shift()! : 1 + (crypto.getRandomValues(new Uint8Array(1))[0] % 6)) });
test.describe("온라인", () => {
  test.beforeAll(async ({}, info) => {
    if (info.project.name === "mobile") return;
    server = await startOnlineServer({ port: 0, dataDir: null, allowedOrigins: [ORIGIN], turnTimeoutMs: null, dice: scripted() });
  });
  const contexts: import("@playwright/test").BrowserContext[] = [];
  test.afterEach(async () => {
    closeAllClients();
    nextDice.length = 0;
    await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
  });
  test.afterAll(async () => {
    await server?.close();
  });
  async function seat(browser: Browser, code: string, holdable = false): Promise<Page> {
    const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1366, height: 900 }, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "no-preference" });
    contexts.push(ctx);
    const page = await ctx.newPage();
    await watchMoments(page);
    // A slow screen in a bottle: while __holdWs is on, socket messages wait and are then delivered together in
    // one task (as when the main thread is busy, e.g. building the 3D table, and both arrive before a frame).
    if (holdable)
      await page.addInitScript(() => {
        const w = window as unknown as { __holdWs: boolean; __heldWs: string[]; __heldRun: (() => void)[]; __releaseWs: () => void };
        w.__holdWs = false;
        w.__heldWs = [];
        w.__heldRun = [];
        w.__releaseWs = () => {
          w.__holdWs = false;
          w.__heldWs = [];
          for (const run of w.__heldRun.splice(0)) run();
        };
        const desc = Object.getOwnPropertyDescriptor(WebSocket.prototype, "onmessage")!;
        Object.defineProperty(WebSocket.prototype, "onmessage", {
          configurable: true,
          get() {
            return desc.get!.call(this);
          },
          set(fn: ((e: MessageEvent) => void) | null) {
            const ws = this as WebSocket;
            desc.set!.call(ws, fn && ((e: MessageEvent) => {
              if (!w.__holdWs) return fn.call(ws, e);
              w.__heldWs.push(String(e.data));
              w.__heldRun.push(() => fn.call(ws, e));
            }));
          },
        });
      });
    await page.goto(`?online-server=${encodeURIComponent(server.url)}&room=${code}#online`);
    await nick(page, "손님");
    await page.getByRole("button", { name: "입장하기" }).click();
    return page;
  }
  /** My (the browser's) turn: one throw without a combo, recorded on the first open row. */
  async function myPlainTurn(page: Page, host: Client) {
    const roll = page.locator(".roll-button");
    await expect(roll).toBeEnabled({ timeout: 15_000 });
    nextDice.push(1, 1, 2, 4, 6);
    await landing(page, () => roll.click());
    await page.locator(".scoreboard .score-option").first().click();
    await expect.poll(() => host.view?.turn?.playerId, { timeout: 15_000 }).toBe(host.view!.you!.playerId);
    await page.waitForTimeout(1600); // that record moment is over
  }

  test("상대 굴림: 풀 하우스는 곧바로 기록해도 한 번, 이미 기록한 풀 하우스도 새 굴림이면 연출, 스몰은 한 번이고 같은 조합으로 다시 굴리면 반복하지 않는다", async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
    test.setTimeout(120_000);
    const created = await api(server.url, "/api/rooms", { name: "상대" });
    const code = created.body.code as string;
    const host = new Client(server.url, code);
    await host.hello(created.body.token);
    const page = await seat(browser, code);
    await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
    expect((await host.cmd({ type: "start" })).ok).toBe(true);
    await expect(page.locator(".game-board")).toBeVisible();
    await page.waitForFunction(() => !!(window as unknown as { __yachtlabDice?: { table?: unknown } }).__yachtlabDice?.table, null, { timeout: 15_000 });
    await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
    if (host.view!.turn!.playerId !== host.view!.you!.playerId) await myPlainTurn(page, host);

    // 1) a full house, recorded at once (while my screen still draws the throw): one moment
    await clearLogs(page);
    nextDice.push(3, 3, 3, 5, 5);
    await landing(page, async () => {
      expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
      expect((await host.cmd({ type: "score", category: "full" })).ok).toBe(true);
    });
    await page.waitForTimeout(1200);
    expect((await combos(page)).map((c) => c.sig)).toEqual(["full:35"]);
    expect((await seen(page)).filter((m) => m.cls.includes("full-flash"))).toEqual([expect.objectContaining({ level: "3", triple: 3, pair: 2 })]);
    expect((await fxTypes(page)).filter((t) => t === "full")).toHaveLength(1);
    await myPlainTurn(page, host);

    // 2) full house again with the row already recorded: it still plays (COMBO-FX-2); then a small straight, then the same small again
    await clearLogs(page);
    nextDice.push(2, 2, 2, 6, 6);
    await landing(page, async () => expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true));
    await expect.poll(async () => (await combos(page)).map((c) => c.sig)).toEqual(["full:26"]);
    await page.waitForTimeout(1200);
    await clearLogs(page);
    nextDice.push(1, 2, 3, 4, 6);
    await landing(page, async () => expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true));
    await expect.poll(async () => (await combos(page)).map((c) => c.sig)).toEqual(["small:1"]);
    expect((await seen(page)).filter((m) => m.cls.includes("small-flash"))).toEqual([expect.objectContaining({ level: "2", dice: 4 })]);
    const ids = (host.view!.turn!.dice as number[]).map((v, i) => (v === 6 ? -1 : i)).filter((i) => i >= 0); // keep 1-2-3-4, re-roll the 6
    nextDice.push(6);
    await landing(page, async () => expect((await host.cmd({ type: "roll", keep: ids })).ok).toBe(true));
    await page.waitForTimeout(400);
    expect((await combos(page)).map((c) => c.sig), "the same 1-2-3-4 again in the same turn").toEqual(["small:1"]);
    expect((await fxTypes(page)).filter((t) => t === "small")).toHaveLength(1);
  });
  test("내 풀 하우스 기록 연출 중에 상대가 풀 하우스를 굴리면, 상대 점수판 기준으로(상대 칸은 비었음) 연출이 나온다", async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
    test.setTimeout(90_000);
    const created = await api(server.url, "/api/rooms", { name: "상대" });
    const code = created.body.code as string;
    const host = new Client(server.url, code);
    await host.hello(created.body.token);
    const page = await seat(browser, code);
    await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
    expect((await host.cmd({ type: "start" })).ok).toBe(true);
    await expect(page.locator(".game-board")).toBeVisible();
    await page.waitForFunction(() => !!(window as unknown as { __yachtlabDice?: { table?: unknown } }).__yachtlabDice?.table, null, { timeout: 15_000 });
    await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
    if (host.view!.turn!.playerId === host.view!.you!.playerId) {
      nextDice.push(1, 1, 2, 4, 6);
      await landing(page, async () => {
        expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
        expect((await host.cmd({ type: "score", category: "aces" })).ok).toBe(true);
      });
      await page.waitForTimeout(1600);
    }

    // my full house, recorded; the opponent throws its own full house while my record moment is still on
    const roll = page.locator(".roll-button");
    await expect(roll).toBeEnabled({ timeout: 15_000 });
    nextDice.push(3, 3, 3, 5, 5);
    await landing(page, () => roll.click());
    await page.waitForTimeout(1600); // my landing moment is over
    await clearLogs(page);
    await scoreCategory(page, "full");
    await expect.poll(() => host.view?.turn?.playerId, { timeout: 15_000 }).toBe(host.view!.you!.playerId);
    const mine = (host.view!.players as { playerId: string }[]).find((x) => x.playerId !== host.view!.you!.playerId)!.playerId;
    expect(await page.locator(".game-board").getAttribute("data-stage"), "my record moment is still on").toBe(mine);
    nextDice.push(2, 2, 2, 6, 6);
    await landing(page, async () => expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true));
    await expect.poll(async () => (await combos(page)).map((c) => c.sig), { message: "the opponent's full row is open" }).toEqual(["full:26"]);
  });
  test("상대의 굴림과 기록이 한 화면 갱신에 함께 도착해도(3D 테이블을 띄우는 중인 느린 화면) 그 굴림의 연출은 상대의 기록 전 점수판 기준으로 한 번", async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
    test.setTimeout(90_000);
    const created = await api(server.url, "/api/rooms", { name: "상대" });
    const code = created.body.code as string;
    const host = new Client(server.url, code);
    await host.hello(created.body.token);
    const page = await seat(browser, code, true);
    await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
    expect((await host.cmd({ type: "start" })).ok).toBe(true);
    await expect(page.locator(".game-board")).toBeVisible();
    await page.waitForFunction(() => !!(window as unknown as { __yachtlabDice?: { table?: unknown } }).__yachtlabDice?.table, null, { timeout: 15_000 });
    await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
    if (host.view!.turn!.playerId === host.view!.you!.playerId) {
      nextDice.push(1, 1, 2, 4, 6);
      await landing(page, async () => {
        expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
        expect((await host.cmd({ type: "score", category: "aces" })).ok).toBe(true);
      });
      await page.waitForTimeout(1600);
    }
    // my full house is recorded: on my sheet the row is closed, on the opponent's it is open
    const roll = page.locator(".roll-button");
    await expect(roll).toBeEnabled({ timeout: 15_000 });
    nextDice.push(4, 4, 4, 1, 1);
    await landing(page, () => roll.click());
    await page.waitForTimeout(1600);
    await scoreCategory(page, "full");
    await expect.poll(() => host.view?.turn?.playerId, { timeout: 15_000 }).toBe(host.view!.you!.playerId);
    await page.waitForTimeout(1800);
    await clearLogs(page);
    // the opponent rolls a full house and records it at once; my screen takes both updates in one task
    await page.evaluate(() => ((window as unknown as { __holdWs: boolean }).__holdWs = true));
    nextDice.push(2, 2, 2, 5, 5);
    expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
    expect((await host.cmd({ type: "score", category: "full" })).ok).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __heldWs: string[] }).__heldWs.filter((m) => m.includes("categoryScored")).length)).toBeGreaterThan(0);
    await page.evaluate(() => (window as unknown as { __releaseWs: () => void }).__releaseWs());
    // the table is already back at roll 0 with the record's faces (no throw to draw): the moment still plays once
    await expect.poll(async () => (await combos(page)).map((c) => c.sig), { message: "the opponent's throw, on the opponent's sheet before its record" }).toEqual(["full:25"]);
    await page.waitForTimeout(1500);
    expect((await combos(page)).map((c) => c.sig)).toEqual(["full:25"]);
    expect((await fxTypes(page)).filter((t) => t === "full")).toHaveLength(1);
  });
});
