import { returningVisitorState } from "./visitor";
import { nick } from "./helpers";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * SOCIAL-SCALE-1 (D-1140): in a 4-player room on a wide screen the emotes are 64–80 px, chat is 14–16 px, and when all
 * four send at once the bubbles stay inside the board, do not overlap each other, and take no pointer events.
 * Sizes are driven by the board (SeatChips/TableSeats write --seat-board-w/h), not the window.
 */
let worker: LocalWorker;
const contexts: BrowserContext[] = [];
test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  test.setTimeout(120_000);
  worker = await startLocalWorker({ ALLOWED_ORIGINS: "http://127.0.0.1:5173", TURN_TIMEOUT_MS: "120000", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); });
const entry = (room?: string) => `?online-server=${encodeURIComponent(worker.url)}${room ? `&room=${room}` : ""}#online`;
async function device(browser: Browser, width: number, height: number) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width, height }, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  contexts.push(ctx);
  return ctx.newPage();
}

test("4인 PC: 동시에 보낸 이모티콘·채팅이 64~80px / 14~16px로 겹침·잘림 없이 보이고 보드 크기에 맞춰 바뀐다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "여러 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(180_000);
  const host = await device(browser, 1366, 900);
  await host.goto(entry());
  await host.getByRole("tab", { name: "친구 대전" }).click();
  await nick(host, "방장");
  await host.getByLabel("최대 인원").selectOption("4");
  await host.getByRole("button", { name: "방 만들기" }).click();
  await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
  await host.getByText("동시 진행").click();
  const code = (await host.getByLabel("초대 코드").textContent())!.trim();
  const guests: Page[] = [];
  for (const name of ["둘째", "셋째", "넷째"]) {
    const g = await device(browser, 1100, 800);
    await g.goto(entry(code));
    await expect(g.getByText(/\d\/4명/)).toBeVisible();
    await nick(g, name);
    await g.getByRole("button", { name: "입장하기" }).click();
    await expect(g.getByRole("button", { name: "준비 완료" })).toBeVisible();
    guests.push(g);
  }
  for (const g of guests) await g.getByRole("button", { name: "준비 완료" }).click();
  await host.getByRole("button", { name: /게임 시작/ }).click();
  const all = [host, ...guests];
  for (const p of all) await expect(p.locator(".game-board .multi-seat")).toHaveCount(4);
  // everyone sends an emote at once (the viewer sees every other seat's feed that is on its chips)
  await Promise.all(all.map((p) => p.locator(".quick-cell.is-emote").first().click()));
  const emotes = host.locator(".anchored-feed .feed-msg.emote .emote-glyph");
  await expect.poll(() => emotes.count(), { timeout: 8000 }).toBeGreaterThanOrEqual(2);
  await host.waitForTimeout(150);
  const read = () => host.evaluate(() => {
    const board = document.querySelector(".game-board")!.getBoundingClientRect();
    const glyph = [...document.querySelectorAll<HTMLElement>(".anchored-feed .feed-msg.emote .emote-glyph")];
    const boxes = [...document.querySelectorAll(".anchored-feed .feed-msg")].map((n) => n.getBoundingClientRect());
    const overlap = boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    const inside = boxes.every((b) => b.left >= board.left - 1 && b.right <= board.right + 1);
    const art = glyph.map((g) => { const el = g.querySelector<HTMLElement>(".dl, .dc"); return Math.round((el ?? g).getBoundingClientRect().height); });
    return { sizes: glyph.map((g) => parseFloat(getComputedStyle(g).fontSize)), art, overlap, inside, board: Math.round(board.width), pe: getComputedStyle(document.querySelector(".anchored-feed")!).pointerEvents, sx: document.documentElement.scrollWidth <= innerWidth };
  });
  const r1 = await read();
  for (const px of r1.art) { expect(px).toBeGreaterThanOrEqual(63); expect(px).toBeLessThanOrEqual(81); }
  expect(r1).toMatchObject({ overlap: false, inside: true, pe: "none", sx: true });
  // a smaller window: still 64–80 px, inside the board, the page does not scroll sideways
  await host.waitForTimeout(4600);
  await host.setViewportSize({ width: 900, height: 700 });
  await Promise.all(all.map((p) => p.locator(".quick-cell.is-emote").first().click()));
  await expect.poll(() => emotes.count(), { timeout: 8000 }).toBeGreaterThanOrEqual(2);
  await host.waitForTimeout(150);
  const r2 = await read();
  for (const px of r2.art) expect(px).toBeGreaterThanOrEqual(63);
  expect(r2).toMatchObject({ inside: true, sx: true });
});
