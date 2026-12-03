import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import { startLocalWorker } from "../helpers/wrangler";
import { scoreCategory, nick } from "./helpers";

/**
 * RESULT-LATENCY-1 (online): last score click → server final state on screen → popup open, on both players' screens.
 * Measurement only, so it runs when RESULT_LATENCY_ONLINE=1 (it plays two full matches per case).
 * Cases: local Node server / Worker + Durable Object (wrangler dev), normal and with every server message delayed
 * (RESULT_LATENCY_DELAY_MS, default 400), and a reload right after the match (reconnect path).
 */
const ORIGINS = ["http://127.0.0.1:5173"];
test.skip(!process.env.RESULT_LATENCY_ONLINE, "measurement run (RESULT_LATENCY_ONLINE=1)");
const DELAY = Number(process.env.RESULT_LATENCY_DELAY_MS ?? 400);
let node: RunningOnlineServer;
let worker: Awaited<ReturnType<typeof startLocalWorker>>;
const contexts: BrowserContext[] = [];

test.beforeAll(async ({}, info) => {
  test.setTimeout(120_000);
  if (info.project.name === "mobile") return;
  node = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-latency-")), allowedOrigins: ORIGINS, turnTimeoutMs: null });
  worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGINS.join(","), TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
});
test.afterAll(async () => { await node?.close(); await worker?.stop(); });
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });

async function device(browser: Browser, delayMs: number) {
  const context = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "no-preference" });
  contexts.push(context);
  const page = await context.newPage();
  if (delayMs > 0) {
    // Every server → client message arrives late (a slow link); client → server stays direct.
    await page.routeWebSocket(/.*/, (ws) => {
      const server = ws.connectToServer();
      server.onMessage((message) => setTimeout(() => ws.send(message), delayMs));
      ws.onMessage((message) => server.send(message));
      ws.onClose((code, reason) => server.close({ code, reason }));
      server.onClose((code, reason) => ws.close({ code, reason }));
    });
  }
  return page;
}

const probe = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __t?: { click?: number; mount?: number; open?: number } };
  w.__t = {};
  document.addEventListener("click", (e) => { if ((e.target as Element | null)?.closest(".score-option")) w.__t!.click = Date.now(); }, true);
  new MutationObserver(() => {
    if (!w.__t!.mount && document.querySelector(".a3-result-dialog")) w.__t!.mount = Date.now();
    if (!w.__t!.open && document.querySelector(".a3-result-dialog[open]")) w.__t!.open = Date.now();
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"], childList: true });
});
const times = (page: Page) => page.evaluate(() => (window as unknown as { __t: { click?: number; mount?: number; open?: number } }).__t);

async function playTurn(pages: Page[]) {
  let current: Page | null = null;
  await expect(async () => {
    for (const p of pages) if (await p.locator(".roll-button:not(.waiting):enabled").count()) current = p;
    expect(current).not.toBeNull();
  }).toPass({ timeout: 15000 });
  const page = current!;
  await page.locator(".roll-button").click();
  await expect(page.locator(".turn-indicator")).toContainText("나의 차례");
  await scoreCategory(page);
  return page;
}

for (const kind of ["node", "workers"] as const) {
  for (const [label, delay] of [["normal", 0], ["slow", DELAY]] as const) {
    test(`${kind} ${label}: 마지막 점수 → 최종 상태 → 팝업`, async ({ browser }, info) => {
      test.skip(info.project.name === "mobile", "desktop only");
      test.setTimeout(300_000);
      const url = (kind === "node" ? node.url : worker.url);
      const entry = (room?: string) => `?online-server=${encodeURIComponent(url)}${room ? `&room=${room}` : ""}#online`;
      const a = await device(browser, delay);
      const b = await device(browser, delay);
      await a.goto(entry());
      const friend = a.getByRole("tab", { name: "친구 대전" });
      await expect(a.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
      if (await friend.count()) await friend.click();
      await nick(a, "민수");
      await a.getByRole("button", { name: "방 만들기" }).click();
      await expect(a.getByRole("heading", { name: "대기실" })).toBeVisible();
      const code = (await a.getByLabel("초대 코드").textContent())!.trim();
      await b.goto(entry(code));
      await nick(b, "지민");
      await b.getByRole("button", { name: "입장하기" }).click();
      await a.getByRole("button", { name: /게임 시작/ }).click();
      await probe(a); await probe(b);
      let last: Page = a;
      for (let turn = 0; turn < 24; turn++) last = await playTurn([a, b]);
      await expect(a.locator(".a3-result-dialog[open]")).toBeVisible({ timeout: 20000 });
      await expect(b.locator(".a3-result-dialog[open]")).toBeVisible({ timeout: 20000 });
      const [ta, tb] = [await times(a), await times(b)];
      const scorer = last === a ? ta : tb;
      const click = scorer.click!;
      const row = (name: string, t: typeof ta) => `${name} click→final ${t.mount! - click}ms, final→open ${t.open! - t.mount!}ms, click→open ${t.open! - click}ms`;
      console.log(`RESULT_ONLINE ${kind} ${label} scorer=${last === a ? "a" : "b"} | ${row("a", ta)} | ${row("b", tb)}`);
      // Reconnect path: reload a finished room's screen and time reload → popup.
      const t0 = Date.now();
      await a.reload();
      await expect(a.locator(".a3-result-dialog[open]")).toBeVisible({ timeout: 20000 }).catch(() => undefined);
      console.log(`RESULT_ONLINE ${kind} ${label} reload→popup ${(await a.locator(".a3-result-dialog[open]").count()) ? Date.now() - t0 + "ms" : "no popup after reload"}`);
    });
  }
}
