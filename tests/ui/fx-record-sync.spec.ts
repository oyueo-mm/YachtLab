import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import type { DiceSource } from "../../src/online/dice-source";
import { api, Client, closeAllClients } from "../helpers/online-client";
import { nick } from "./helpers";

/**
 * NEXT-2 §7 (P0): the score moment (label "요트 +50", the raised dice, the dice skin) must show the dice
 * of the record itself — never the next turn's dice, a throw still in flight, or the skin of the player
 * who moves next. The opponent is a raw socket client that scores right after its roll (like the server
 * AI, 0.7 s per step, or a fast player on a slow tablet), so the score event reaches the browser while its
 * own 3D throw is still being drawn. Every animation frame is sampled while the label is up.
 * Headless Chromium + SwiftShader (3D table), not a real device.
 */
let server: RunningOnlineServer;
const ORIGIN = "http://127.0.0.1:5173";
/** Fair dice; `armYacht()` makes the next five dice 3s (the socket player's scripted yacht). */
let yachtDice = 0;
const armYacht = () => (yachtDice = 5);
/** Exact next dice (taken before the scripted yacht). */
const nextDice: number[] = [];
function openingYacht(): DiceSource {
  return { rollDie: () => (nextDice.length ? nextDice.shift()! : yachtDice > 0 ? (yachtDice--, 3) : 1 + (crypto.getRandomValues(new Uint8Array(1))[0] % 6)) };
}
test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  server = await startOnlineServer({ port: 0, dataDir: null, allowedOrigins: [ORIGIN], turnTimeoutMs: null, dice: openingYacht() });
});
const contexts: import("@playwright/test").BrowserContext[] = [];
test.afterEach(async () => {
  closeAllClients();
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await server?.close();
});

async function browserSeat(browser: Browser, code: string, motion: "no-preference" | "reduce" = "no-preference"): Promise<Page> {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1366, height: 900 }, baseURL: ORIGIN + "/YachtLab/", reducedMotion: motion });
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`?online-server=${encodeURIComponent(server.url)}&room=${code}#online`);
  await nick(page, "손님");
  await page.getByRole("button", { name: "입장하기" }).click();
  return page;
}

/** Waits until the socket player is on turn; if the browser player moves first it plays one chance turn. */
async function hostOnTurn(host: Client, page: Page) {
  await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
  if (host.view!.turn!.playerId === host.view!.you!.playerId) return;
  const roll = page.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 15_000 });
  await roll.click();
  await page.locator('.scoreboard [data-category="choice"] .score-option').click({ timeout: 15_000 });
  await expect.poll(() => host.view?.turn?.playerId, { timeout: 15_000 }).toBe(host.view!.you!.playerId);
  await page.waitForTimeout(2500); // that moment is over
  await page.evaluate(() => ((window as unknown as { __yachtlabFx?: unknown[] }).__yachtlabFx = []));
}

type Sample = { at: number; label: string | null; fx: { key: number; values: Record<number, number>; ids: number[]; owner?: string | null } | null; tops: (number | null)[] | null; stage: string | null };
/** Sample every animation frame for `ms`: the score label, the current score moment and the drawn top faces. */
const sampleFrames = (page: Page, ms: number) =>
  page.evaluate(
    (ms) =>
      new Promise<Sample[]>((resolve) => {
        const out: Sample[] = [];
        const end = performance.now() + ms;
        const w = window as unknown as { __yachtlabFx?: Sample["fx"][]; __yachtlabDice?: { table?: () => { top?: number; hidden?: boolean }[] } };
        const tick = () => {
          const label = document.querySelector(".score-fx-label")?.textContent ?? null;
          const fx = label ? (w.__yachtlabFx?.at(-1) ?? null) : null;
          // 3D: the top faces drawn on the table; 2.5D row: the faces of the die buttons.
          const row = [...document.querySelectorAll(".game-board .die-button")].map((b) => Number(/^주사위 \d+, (\d)/.exec(b.getAttribute("aria-label") ?? "")?.[1] ?? NaN));
          const tops = w.__yachtlabDice?.table ? w.__yachtlabDice.table().map((d) => (d.hidden ? null : d.top ?? null)) : row.length ? row.map((v) => (Number.isNaN(v) ? null : v)) : null;
          const stage = document.querySelector(".game-board")?.getAttribute("data-stage") ?? null;
          out.push({ at: performance.now(), label, fx, tops, stage });
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve(out);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );

for (const motion of ["no-preference", "reduce"] as const)
test(`상대가 굴린 직후 요트를 기록해도 요트 +50 연출의 주사위는 기록 당시 눈(3×5)과 같고, 기록자의 테이블을 유지하며 한 번만 재생된다 (${motion === "reduce" ? "2.5D·저감 모션" : "3D"})`, async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
  test.setTimeout(90_000);
  const created = await api(server.url, "/api/rooms", { name: "상대" });
  const code = created.body.code as string;
  const host = new Client(server.url, code);
  await host.hello(created.body.token);
  const page = await browserSeat(browser, code, motion);
  await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
  expect((await host.cmd({ type: "start" })).ok).toBe(true);
  await expect(page.locator(".game-board")).toBeVisible();
  if (motion === "no-preference") await page.waitForFunction(() => !!(window as unknown as { __yachtlabDice?: { table?: unknown } }).__yachtlabDice?.table, null, { timeout: 15_000 });
  await hostOnTurn(host, page);

  // the socket player (first to move) rolls the scripted yacht and records it 250 ms later
  const sampling = sampleFrames(page, 4200);
  armYacht();
  expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
  await new Promise((r) => setTimeout(r, 250));
  expect((await host.cmd({ type: "score", category: "yacht" })).ok).toBe(true);
  const frames = await sampling;

  const shown = frames.filter((f) => f.label);
  expect(shown.length, "요트 +50 라벨이 보여야 한다").toBeGreaterThan(0);
  expect(shown[0].label).toContain("요트");
  expect(shown[0].label).toContain("+50");
  // the moment carries the record's dice and who recorded it
  const fx = shown[0].fx!;
  expect(Object.values(fx.values)).toEqual([3, 3, 3, 3, 3]);
  expect(fx.owner).toBe(host.view?.you?.playerId);
  // while the label is up, every die drawn on the table shows the recorded face
  expect(shown.some((f) => f.tops?.length === 5), "주사위 눈을 읽을 수 있어야 한다").toBe(true);
  const wrong = shown.filter((f) => f.tops && f.tops.some((t) => t !== null && t !== 3));
  expect(wrong.length, `기록과 다른 눈이 그려진 프레임 ${wrong.length}/${shown.length}: ${JSON.stringify(wrong[0]?.tops)}`).toBe(0);
  // the table keeps the recorder's look for the moment (not the next player's)
  expect(shown.every((f) => f.stage === fx.owner)).toBe(true);
  // one moment per record (no replay from re-renders or repeated views)
  const keys = await page.evaluate(() => ((window as unknown as { __yachtlabFx?: { event?: string }[] }).__yachtlabFx ?? []).map((x) => x.event));
  expect(keys).toHaveLength(1);
});

test("내가 기록한 직후 상대가 바로 굴리면 기록 연출(라벨)은 즉시 끝나고 새 주사위 위에 남지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
  test.setTimeout(90_000);
  const created = await api(server.url, "/api/rooms", { name: "상대" });
  const code = created.body.code as string;
  const host = new Client(server.url, code);
  await host.hello(created.body.token);
  const page = await browserSeat(browser, code);
  await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
  expect((await host.cmd({ type: "start" })).ok).toBe(true);
  // the socket player opens with chance (if it moves first), then the browser player rolls and records
  await expect.poll(() => host.view?.turn?.playerId ?? "", { timeout: 15_000 }).not.toBe("");
  if (host.view!.turn!.playerId === host.view!.you!.playerId) {
    expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
    const ack = await host.cmd({ type: "score", category: "choice" });
    expect(ack.ok, JSON.stringify(ack)).toBe(true);
  }
  const roll = page.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 15_000 });
  await roll.click();
  await expect(page.locator('.scoreboard [data-category="choice"] .score-option').first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  await page.locator('.scoreboard [data-category="choice"] .score-option').click();
  await expect(page.locator(".score-fx-label")).toBeVisible();
  // the opponent rolls 300 ms into my moment
  const sampling = sampleFrames(page, 2500);
  await new Promise((r) => setTimeout(r, 300));
  expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
  const rolledAt = await page.evaluate(() => performance.now());
  const frames = await sampling;
  const late = frames.filter((f) => f.at > rolledAt + 200 && f.label);
  expect(late.length, "상대의 새 굴림이 도착한 뒤에도 남은 기록 라벨 프레임").toBe(0);
});

test("상대의 0점 기록도 내 0점과 같은 알림으로 한 번(이름·상대 색), 성공 연출은 없고 새로고침 뒤 다시 뜨지 않는다 (§6)", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "소켓 상대 + PC 화면 한 개");
  test.setTimeout(90_000);
  const created = await api(server.url, "/api/rooms", { name: "상대" });
  const code = created.body.code as string;
  const host = new Client(server.url, code);
  await host.hello(created.body.token);
  const page = await browserSeat(browser, code, "reduce");
  await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
  expect((await host.cmd({ type: "start" })).ok).toBe(true);
  await expect(page.locator(".game-board")).toBeVisible();
  await hostOnTurn(host, page);
  // five scripted 3s recorded as aces: a 0-point record
  armYacht();
  expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
  expect((await host.cmd({ type: "score", category: "aces" })).ok).toBe(true);
  const toast = page.locator(".a3-zero-toast");
  await expect(toast).toHaveText(/상대 · 에이스 \(1\) 0점 기록/);
  await expect(toast).toHaveAttribute("data-tone", "opp");
  // no success moment for a 0-point record
  await expect(page.locator(".score-fx-label")).toHaveCount(0);
  await expect(toast).toHaveCount(0, { timeout: 4000 });
  // the opponent's cell now shows 0 (recorded), not the empty mark
  await expect(page.locator('.scoreboard tr[data-category="aces"] .fixed-score')).toHaveText("0");
  // a refresh (catch-up view) does not show it again
  await page.reload();
  await expect(page.locator(".game-board")).toBeVisible();
  await page.waitForTimeout(800);
  await expect(toast).toHaveCount(0);
});

test("상대가 굴린 직후 풀 하우스를 기록해도 풀 하우스 연출(보드 반응·효과음)은 기록 한 번에 한 번만 재생된다 — 3D 테이블이 뜨는 중이라 화면이 바뀌어도 (PR #216 검증 M-1)", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "소켓 상대 + PC 3D 화면 한 개");
  test.setTimeout(150_000);
  for (let run = 0; run < 5; run++) {
    const created = await api(server.url, "/api/rooms", { name: "상대" });
    const code = created.body.code as string;
    const host = new Client(server.url, code);
    await host.hello(created.body.token);
    const page = await browserSeat(browser, code);
    await page.setViewportSize({ width: 1440, height: 1000 }); // the size the duplicate was found on
    await expect(page.getByRole("list", { name: "참가자" })).toContainText("손님");
    expect((await host.cmd({ type: "start" })).ok).toBe(true);
    await expect(page.locator(".game-board")).toBeVisible();
    await hostOnTurn(host, page);
    await page.evaluate(() => ((window as unknown as { __yachtlabFxEvents?: unknown[] }).__yachtlabFxEvents = []));
    nextDice.push(2, 2, 2, 5, 5);
    expect((await host.cmd({ type: "roll", keep: [] })).ok).toBe(true);
    expect((await host.cmd({ type: "score", category: "full" })).ok).toBe(true);
    await expect.poll(() => page.evaluate(() => ((window as unknown as { __yachtlabFull?: unknown[] }).__yachtlabFull ?? []).length), { timeout: 8000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    const got = await page.evaluate(() => {
      const w = window as unknown as { __yachtlabFull?: { triple: number; pair: number }[]; __yachtlabFxEvents?: { type: string }[] };
      return { fulls: w.__yachtlabFull ?? [], bus: (w.__yachtlabFxEvents ?? []).filter((e) => e.type === "full").length };
    });
    expect(got.fulls, `run ${run}`).toHaveLength(1);
    expect([got.fulls[0].triple, got.fulls[0].pair]).toEqual([2, 5]);
    expect(got.bus, `run ${run}: "full" events on the fx bus`).toBe(1);
    closeAllClients();
    await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
  }
});
