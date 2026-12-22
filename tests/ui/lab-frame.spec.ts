import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * LAB-INTEGRATED-1 (OWNER 12-22 §10): the game site framed by ANOTHER origin (the admin console) opens the labs and offline
 * practice only; an online or shop screen falls back to the lab with a short note. A same-origin top-level page is unchanged.
 * The parent page is a mocked cross-origin document; no server is reached.
 */
test("framed by another origin: labs and offline practice open, online and shop fall back to the lab", async ({ page, baseURL }) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  const child = new URL("?lab=1#tutorial-lab", baseURL).href;
  // A real loopback page on another port and host name = another origin (a mocked route parent is blocked by private-network rules).
  const parent = createServer((_, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(`<!doctype html><title>console</title><iframe id="f" src="${child}" style="width:1000px;height:700px"></iframe>`); });
  await new Promise<void>((ok) => parent.listen(0, "127.0.0.1", ok));
  try {
  await page.goto(`http://localhost:${(parent.address() as AddressInfo).port}/`);
  const f = page.frameLocator("#f");
  await expect(f.getByRole("heading", { name: "튜토리얼 테스트" })).toBeVisible();
  const frame = page.frames().find((x) => x.url().startsWith(new URL(baseURL!).origin))!;
  for (const blocked of ["online", "shop", "rewards", "friends"]) {
    await frame.evaluate((h) => { location.hash = h; }, blocked);
    await expect.poll(() => frame.evaluate(() => location.hash)).toBe("#tutorial-lab");
  }
  await expect(f.getByText("관리자 연구실 안에서는 열 수 없는 화면이에요.")).toBeVisible();
  await frame.evaluate(() => { location.hash = "learn"; });
  await expect.poll(() => frame.evaluate(() => location.hash)).toBe("#learn");
  } finally {
    parent.close();
  }
});

test("not framed: the same screens open as before", async ({ page }) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("#shop");
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#shop");
});
