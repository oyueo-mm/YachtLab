import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";
import { SERVER, drawAccount, drawServer } from "./draw-mock";

/**
 * GACHA-CRANE-4 measurement (not a regression test: it only runs with CRANE_MEASURE=1 and writes /tmp/crane-measure-<label>.json).
 * Timeline marks come from src/lab/crane/perf.ts; "cold" is a fresh browser context, "warm" the second draw in the same page.
 * Software rendering (no GPU) in this environment: the numbers compare before / after, they are not a phone's frame times.
 */
const url = `?online-server=${encodeURIComponent(SERVER)}#draw`;
test.skip(process.env.CRANE_MEASURE !== "1", "measurement only");
const marks = (page: Page) => page.evaluate(() => (window as unknown as { __cranePerf?: { name: string; t: number }[] }).__cranePerf ?? []);
const clear = (page: Page) => page.evaluate(() => { (window as unknown as { __cranePerf?: unknown[] }).__cranePerf = []; });

async function oneDraw(page: Page, label: string, out: Record<string, unknown>, ten = false) {
  await clear(page);
  const t0 = await page.evaluate(() => performance.now());
  if (ten) { await page.getByRole("radio", { name: "10회" }).click(); await page.locator(".draw-main").click(); await page.getByRole("dialog").getByRole("button", { name: /코인 사용/ }).click(); }
  else await page.locator(".draw-main").click();
  await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-standby", "0", { timeout: 120000 });
  await expect.poll(async () => (await marks(page)).some((m) => m.name === "shop:armed"), { timeout: 120000 }).toBe(true);
  const tMachine = await page.evaluate(() => performance.now());
  // skip the machine, then open
  await page.locator(".draw-main").click();
  if (ten) {
    await expect(page.getByTestId("ten-host")).toBeVisible({ timeout: 120000 });
    await expect.poll(async () => (await marks(page)).some((m) => m.name === "ten:frame1"), { timeout: 60000 }).toBe(true);
    const b = page.getByRole("button", { name: "캡슐 1 열기" }); await b.focus(); await b.press("Enter");
  } else {
    await expect(page.getByTestId("crane-shop")).toHaveAttribute("data-reveal", "sealed", { timeout: 120000 });
    const b = page.getByRole("button", { name: "캡슐 열기" }); await b.focus(); await b.press("Enter");
  }
  await expect(page.locator(".crane-result")).toBeVisible({ timeout: 120000 });
  const m = await marks(page);
  const at = (n: string) => m.find((x) => x.name === n)?.t;
  out[label] = { t0, marks: m.map((x) => ({ name: x.name, ms: Math.round(x.t - t0) })), machineShownMs: Math.round(tMachine - t0), at: Object.fromEntries(m.map((x) => [x.name, Math.round(x.t - t0)])) };
  void at;
}

test("measure shop draw timeline", async ({ page }) => {
  test.setTimeout(600000);
  const label = process.env.CRANE_LABEL ?? "run";
  await withMotion(page, "3d");
  await page.addInitScript(() => localStorage.removeItem("yachtlab.draw.classic"));
  const snap = drawAccount(9000);
  await drawServer(page, snap, [{ hand: "full", itemId: "dice.ruby" }]);
  const nav0 = Date.now();
  await page.goto(url);
  await expect(page.locator(".draw-main")).toBeVisible();
  const out: Record<string, unknown> = { pageReadyMs: Date.now() - nav0 };
  // the draw screen's default: the machine standing by. When is it on screen (second frame drawn)?
  await expect.poll(async () => (await marks(page)).some((m) => m.name === "engine:frame2"), { timeout: 120000 }).toBe(true);
  out.standbyShownMs = Date.now() - nav0; out.standbyMarks = (await marks(page)).map((x) => ({ name: x.name, t: Math.round(x.t) }));
  await oneDraw(page, "single-cold", out);
  await page.locator(".crane-result").getByRole("button", { name: /돌아가기/ }).click();
  // second draw (warm): same page, same JS, shaders compiled, textures cached
  await oneDraw(page, "single-warm", out);
  await page.locator(".crane-result").getByRole("button", { name: /돌아가기/ }).click();
  await oneDraw(page, "ten", out, true);
  // repeated draws: GPU objects and canvases must not pile up (the same renderer serves every draw)
  const info = () => page.evaluate(() => { const e = (window as unknown as { __craneShop?: { renderer: { info: { memory: { geometries: number; textures: number }; programs?: unknown[] } } } }).__craneShop; return e ? { geometries: e.renderer.info.memory.geometries, textures: e.renderer.info.memory.textures, programs: e.renderer.info.programs?.length ?? 0, canvases: document.querySelectorAll("canvas").length } : null; });
  const leak: unknown[] = [await info()];
  // leave the ten tray: close the single look, open the rest, then the summary's 돌아가기 returns to the standing machine
  await page.locator(".crane-result").getByRole("button", { name: /돌아가기/ }).click();
  await page.getByRole("button", { name: "모두 열기" }).click();
  for (let i = 0; i < 3; i++) { await page.locator(".crane-r-back, .crane-result .crane-r-btn").filter({ hasText: "돌아가기" }).first().click(); await oneDraw(page, "repeat" + i, out); leak.push(await info()); }
  out.leak = leak;
  out.contexts = await page.evaluate(() => document.querySelectorAll("canvas").length);
  out.heap = await page.evaluate(() => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null));
  writeFileSync(`/tmp/crane-measure-${label}.json`, JSON.stringify(out, null, 1));
});
