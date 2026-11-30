import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import WebSocket from "ws";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { Client, closeAllClients } from "../helpers/online-client";
import { returningVisitorState } from "./visitor";

/**
 * VERIFY-LIVE (2026-11-29): the signed-in paths that the cloud environment cannot try on the live site
 * (workers.dev is unreachable and there is no real Google session there), run end to end against the real
 * Worker code under `wrangler dev --local` with the PRODUCTION `[vars]` of worker/wrangler.toml (ECONOMY,
 * DICE_DRAW, RETENTION, GUEST_WALLET, OFFLINE_REWARDS, SOCIAL_V2 on). Only the sign-in is a fake local
 * provider (accepted for a loopback APP_URL only) and the coins are earned by playing quick matches against
 * guests — no test grants, no real account, nothing outside this machine.
 *
 *  1. shop purchase → upgrade → dice draw through the real pages; the page's balance equals the server's,
 *     each step writes exactly one ledger row and a retried request changes nothing
 *  2. a 1인 플레이 game played with the network off is kept on the device and reaches the account by itself
 *     when the network returns; a second device of the same account shows it
 *
 * Desktop project only, about 30 s (plays ~25 short server matches against guests to earn the coins).
 */
const ORIGIN = "http://127.0.0.1:5173";
let worker: LocalWorker;
let idp: FakeIdp;
const contexts: BrowserContext[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  test.setTimeout(120_000);
  idp = await startFakeIdp();
  // Production [vars] stay as they are; only what a local run needs is added (origin, test sign-in, rate limits).
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500",
    GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40),
    APP_URL: ORIGIN + "/YachtLab/", TEST_OIDC_ISSUER: idp.issuer,
  });
});
test.afterEach(async () => {
  closeAllClients();
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await worker?.stop();
  idp?.close();
});

const call = async (session: string, path: string, body?: unknown) => {
  const r = await fetch(worker.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + session }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
};
function queue(session: string | null, name: string, n: number) {
  return new Promise<Record<string, any>>((resolve, reject) => {
    const ws = new WebSocket(worker.url.replace("http", "ws") + "/ws/match", { origin: ORIGIN });
    const timer = setTimeout(() => reject(new Error("no match")), 10_000);
    ws.on("open", () => ws.send(JSON.stringify({ t: "queue", name, ticket: ("ticket" + n + Date.now()).padEnd(30, "t"), device: ("device" + n).padEnd(30, "d"), ...(session ? { session } : {}) })));
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.t === "matched" || m.t === "error") {
        clearTimeout(timer);
        ws.close();
        resolve(m);
      }
    });
  });
}
async function playOut(clients: Client[]) {
  for (let guard = 0; guard < 400; guard++) {
    await new Promise((r) => setTimeout(r, 5));
    if (clients.some((c) => c.view?.status === "finished")) return;
    const current = clients.find((c) => c.view?.legal);
    if (!current) continue;
    if (current.view!.turn!.rolls === 0) await current.cmd({ type: "roll", keep: [] });
    else await current.cmd({ type: "score", category: [...current.view!.legal!.scores].sort((x, y) => y.points - x.points)[0].category });
  }
}
/** Earn coins the way a player does: finished quick matches against rival members (server-verified rewards). */
const rivals = new Map<number, string>();
async function earn(session: string, target: number) {
  for (let i = 0; i < 60; i++) {
    const coins = (await call(session, "/api/me/economy")).body.snapshot.wallet.coins as number;
    if (coins >= target) return coins;
    // EA-1: guest opponents are rewarded 5 times a day and the matchmaker pairs the same two members only once,
    // so every earning match uses a new rival member
    const rival = rivals.get(i) ?? (await fakeLogin(worker.url, idp, "verify-rival-" + i, ORIGIN, `10.7.${Math.floor(i / 200)}.${i % 200 + 1}`));
    rivals.set(i, rival);
    const [x, y] = await Promise.all([queue(session, "검증", 100 + i), queue(rival, "상대" + i, 300 + i)]);
    const cx = new Client(worker.url, x.code);
    const cy = new Client(worker.url, y.code);
    await cx.hello(x.token);
    await cy.hello(y.token);
    await playOut([cx, cy]);
    await new Promise((r) => setTimeout(r, 300)); // reward outbox
  }
  throw new Error("could not earn " + target);
}
async function device(browser: Browser, session: string) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: ORIGIN + "/YachtLab/", reducedMotion: "reduce" });
  await ctx.addInitScript((s) => {
    if (!localStorage.getItem("yachtlab.session.v1")) localStorage.setItem("yachtlab.session.v1", s);
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
  }, session);
  contexts.push(ctx);
  return { ctx, page: await ctx.newPage() };
}
const at = (hash: string) => `?online-server=${encodeURIComponent(worker.url)}#${hash}`;
const shownCoins = async (p: Page) => Number(((await p.getByTestId("coins").first().textContent()) ?? "").replace(/[^0-9]/g, "") || NaN);

test("로그인 회원: 상점 구매 → 강화 → 뽑기가 실제 Worker(운영 플래그)에서 잔액·장부와 일치한다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "one desktop run");
  test.setTimeout(300_000);
  const session = await fakeLogin(worker.url, idp, "verify-economy", ORIGIN);
  const e0 = (await call(session, "/api/me/economy")).body.snapshot;
  expect(e0.wallet).toEqual({ coins: 200, gems: 20 }); // new-member grant, once
  // 대단해요 (common emote): 225 coins, upgrade Lv.1→2 110 coins; one draw 250 coins
  await earn(session, 225 + 110 + 250);
  const { page } = await device(browser, session);

  // 1) purchase in the shop
  await page.goto(at("shop"));
  const start = (await call(session, "/api/me/economy")).body.snapshot;
  await expect.poll(() => shownCoins(page)).toBe(start.wallet.coins);
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  await page.getByRole("button", { name: "대단해요 자세히", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "대단해요 상세" });
  await detail.getByRole("button", { name: /^대단해요 코인 225.*구매$/ }).click();
  await page.getByRole("dialog", { name: "구매할까요?" }).getByRole("button", { name: "구매", exact: true }).click();
  await expect(page.locator('[data-item="emote.fire"]').first()).toContainText("보유 중");
  const afterBuy = (await call(session, "/api/me/economy")).body.snapshot;
  expect(afterBuy.wallet.coins).toBe(start.wallet.coins - 225);
  expect(afterBuy.inventory).toEqual(expect.arrayContaining([expect.objectContaining({ id: "emote.fire", level: 1 })]));
  await expect.poll(() => shownCoins(page)).toBe(afterBuy.wallet.coins);

  // 2) upgrade Lv.1 → Lv.2 in the inventory (the shop detail links there: "인벤토리에서 강화·장착 관리")
  await page.keyboard.press("Escape");
  await page.goto(at("inventory"));
  await page.getByRole("tab", { name: /^이모티콘/ }).click();
  await page.getByRole("button", { name: "대단해요 자세히", exact: true }).first().click();
  const owned = page.getByRole("dialog", { name: "대단해요 상세" });
  await owned.getByRole("button", { name: "대단해요 Lv.2 강화" }).click();
  await page.getByRole("dialog", { name: "강화할까요?" }).getByRole("button", { name: "강화", exact: true }).click();
  await expect(owned.getByText(/보유 Lv\.2/)).toBeVisible();
  const afterUp = (await call(session, "/api/me/economy")).body.snapshot;
  // the upgrade row is exactly the cost; an achievement it unlocks (ACHIEVE-2, e.g. u.lv2.1) is its own a:<id> row
  const seen = new Set(afterBuy.ledger.map((l: { id: string }) => l.id));
  const fresh = afterUp.ledger.filter((l: { id: string }) => !seen.has(l.id));
  expect(fresh.filter((l: { coins: number }) => l.coins < 0).map((l: { coins: number }) => l.coins)).toEqual([-110]);
  const achieved = fresh.filter((l: { id: string }) => l.id.startsWith("a:")).reduce((a: number, l: { coins: number }) => a + l.coins, 0);
  expect(fresh.every((l: { id: string; coins: number }) => l.coins < 0 || l.id.startsWith("a:"))).toBe(true);
  expect(afterUp.wallet.coins).toBe(afterBuy.wallet.coins - 110 + achieved);
  expect(afterUp.inventory).toEqual(expect.arrayContaining([expect.objectContaining({ id: "emote.fire", level: 2 })]));
  await expect.poll(() => shownCoins(page)).toBe(afterUp.wallet.coins);
  await page.keyboard.press("Escape");

  // 3) one dice draw
  await page.goto(at("draw"));
  await page.getByRole("button", { name: "250코인으로 1회 뽑기" }).click();
  await page.getByRole("dialog", { name: "주사위를 굴릴까요?" }).getByRole("button", { name: "뽑기", exact: true }).click();
  const skip = page.getByRole("button", { name: /건너뛰기/ });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(page.locator(".draw-result")).toBeVisible({ timeout: 20_000 });
  const draws = (await call(session, "/api/me/shop/draw")).body.draw;
  expect(draws.history).toHaveLength(1);
  const receipt = draws.history[0];
  const afterDraw = (await call(session, "/api/me/economy")).body.snapshot;
  // the draw can unlock an achievement too (ACHIEVE-2, e.g. owning more items after a non-duplicate result): its own a:<id> row
  const seenUp = new Set(afterUp.ledger.map((l: { id: string }) => l.id));
  const drawAchieved = afterDraw.ledger
    .filter((l: { id: string }) => !seenUp.has(l.id) && l.id.startsWith("a:"))
    .reduce((a: number, l: { coins: number }) => a + l.coins, 0);
  expect(afterDraw.wallet.coins).toBe(afterUp.wallet.coins - 250 + (receipt.duplicateCoins ?? 0) + drawAchieved);
  if (!receipt.duplicateCoins) expect(afterDraw.inventory.map((i: { id: string }) => i.id)).toContain(receipt.itemId);
  await expect.poll(() => shownCoins(page)).toBe(afterDraw.wallet.coins);

  // the ledger tells the same story: one row per step, balances chained
  const rows = (afterDraw.ledger as { id: string; kind: string; coins: number; coinsAfter: number }[]).slice(0, 3);
  const kinds = ["draw", "upgrade", "purchase"];
  const steps = kinds.map((k) => (afterDraw.ledger as typeof rows).find((r) => r.kind === k)!);
  expect(steps.map((r) => r.coins)).toEqual([-250, -110, -225]);
  expect(steps.map((r) => r.coinsAfter)).toEqual([afterUp.wallet.coins - 250, afterBuy.wallet.coins - 110, afterBuy.wallet.coins]);
  expect((afterDraw.ledger as typeof rows).filter((r) => kinds.includes(r.kind))).toHaveLength(3);
  expect(rows[0].coinsAfter).toBe(afterDraw.wallet.coins);
  // a retried purchase request id does not charge twice
  const again = await call(session, "/api/me/shop/draw", { pool: "standard", requestId: receipt.requestId });
  expect(again.status).toBe(200);
  expect((await call(session, "/api/me/economy")).body.snapshot.wallet).toEqual(afterDraw.wallet);
  await info.attach("economy-run.json", { body: JSON.stringify({ start: start.wallet, afterBuy: afterBuy.wallet, afterUp: afterUp.wallet, afterDraw: afterDraw.wallet, receipt, ledger: rows }, null, 2), contentType: "application/json" });
});

test("오프라인에서 끝낸 1인 플레이 기록이 연결이 돌아오면 계정에 저절로 올라가고 다른 기기에서 보인다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "one desktop run");
  test.setTimeout(180_000);
  const session = await fakeLogin(worker.url, idp, "verify-sync", ORIGIN);
  const a = await device(browser, session);
  await a.page.goto(at("solo"));
  await expect(a.page.locator(".solo-summary .round strong")).toContainText("1");
  await a.ctx.setOffline(true);
  await a.page.locator("body").click({ position: { x: 3, y: 300 } });
  for (let round = 1; round <= 12; round++) {
    await expect(a.page.locator(".solo-summary .round strong")).toContainText(String(round));
    await a.page.locator(".roll-button").click();
    await expect(a.page.locator(".roll-button")).toContainText("2회 남음");
    await a.page.locator("body").click({ position: { x: 3, y: 300 } });
    await a.page.keyboard.press("ArrowDown");
    await a.page.keyboard.press("Enter");
    await expect(a.page.locator(".game-grid .scoreboard .fixed-score")).toHaveCount(round);
  }
  await expect(a.page.getByRole("dialog", { name: "첫 기록 완성" })).toBeVisible({ timeout: 15_000 });
  const saved = await a.page.evaluate(() => JSON.parse(localStorage.getItem("yachtlab.solo-records.v1") ?? "[]"));
  expect(saved).toHaveLength(1);
  // still offline: nothing reached the server
  expect((await call(session, "/api/me/solo")).body.records ?? []).toEqual([]);
  await a.ctx.setOffline(false); // the page's `online` event starts the sync
  await expect.poll(async () => JSON.stringify((await call(session, "/api/me/solo")).body), { timeout: 30_000 }).toContain(saved[0].recordId);
  // a second device of the same account (fresh browser storage) shows the record
  const b = await device(browser, session);
  await b.page.goto(at("records"));
  const panel = b.page.getByRole("region", { name: "1인 플레이 개인 기록" });
  await expect(panel).toContainText(String(saved[0].score), { timeout: 20_000 });
  await info.attach("sync-run.json", { body: JSON.stringify({ local: saved[0], server: (await call(session, "/api/me/solo")).body }, null, 2), contentType: "application/json" });
});
