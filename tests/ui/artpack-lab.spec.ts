import { expect, test, type Locator } from "@playwright/test";
import { deflateSync } from "node:zlib";

const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/** A solid or patterned PNG made in the test (no image library needed): `px(x, y)` returns r, g, b, a. */
function png(w: number, h: number, px: (x: number, y: number) => [number, number, number, number]): Buffer {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1); raw[o] = 0; raw.set(px(x, y), o + 1 + x * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/**
 * ART-RESET-1 (admin art pack lab): technical checks only. The lab starts on request, the test packs draw in all three themes and every comparison mode
 * without a shader, pack or context error, the dice events reach the layer, files picked in the lab become a pack (with and without a manifest) and a bad
 * pack is reported rather than crashing. How anything looks is the OWNER's call (VERIFY-SPLIT); CI renders in software, so no frame rate is asserted.
 */
test.beforeEach(async ({ page }) => {
  test.setTimeout(150000);
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  (page as unknown as { calls: string[] }).calls = calls;
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
});

test("아트 팩 연구실은 켜기 전에는 그리지 않고, 세 테마와 비교 방식이 모두 오류 없이 그려진다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "viewport-independent");
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("apl-lab-idle")).toBeVisible({ timeout: 40000 });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  await tap(page.getByTestId("apl-start"));
  const lab = page.getByTestId("apl-lab");
  await expect(lab).toBeVisible();
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  for (const theme of ["심해", "벚꽃", "대리석"]) {
    await tap(lab.getByRole("button", { name: theme, exact: true }));
    for (const mode of ["하나만 보기", "팩 비교(왼쪽 | 오른쪽)", "Lv.1 | Lv.2 | Lv.3"]) {
      await tap(lab.getByRole("button", { name: mode, exact: true }));
      await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
      await page.waitForTimeout(250);
      await expect(page.getByTestId("apl-error")).toHaveCount(0);
    }
  }
  // the test chart reports its parts: 3 sprites, 3 emitters, 2 overlays; the estimate and the call count are shown
  await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: { stats: () => { sprites: number; emitters: number; overlays: number } | null } }).__yachtlabArtPack.stats()?.sprites), { timeout: 20000 }).toBe(3);
  const st = await page.evaluate(() => (window as unknown as { __yachtlabArtPack: { stats: () => { emitters: number; overlays: number; drawCalls: number } } }).__yachtlabArtPack.stats());
  expect(st.emitters).toBe(3);
  expect(st.overlays).toBe(2);
  expect(st.drawCalls).toBeGreaterThan(8);
  await expect(page.getByTestId("apl-mb")).toContainText("MB");
  // dice events at Lv.3 are taken without error
  await page.evaluate(() => {
    const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
    const r = tray.getBoundingClientRect();
    const emit = (window as unknown as { __yachtlabArtPack: { emitFx: (e: unknown) => void } }).__yachtlabArtPack.emitFx;
    for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["trail", 0.45, 0.52], ["impact", 0.5, 0.5], ["land", 0.55, 0.5], ["yacht", 0.5, 0.5]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
  });
  await page.waitForTimeout(500);
  await expect(page.getByTestId("apl-error")).toHaveCount(0);
  expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
});

test("고른 파일은 팩이 된다: manifest 없이 이름 규칙으로, 기반 그림이 없으면 오류로 알려 준다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "viewport-independent");
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("apl-start"));
  const lab = page.getByTestId("apl-lab");
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  await tap(lab.getByRole("button", { name: "대리석", exact: true }));
  await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
  await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  const grey = (v: number) => (): [number, number, number, number] => [v, v, v, 255];
  await page.getByTestId("apl-files").setInputFiles([
    { name: "base.png", mimeType: "image/png", buffer: png(160, 100, (x, y) => [60 + x, 90 + y, 140, 255]) },
    { name: "depth.png", mimeType: "image/png", buffer: png(80, 50, (x) => [x * 3, x * 3, x * 3, 255]) },
    { name: "interact.png", mimeType: "image/png", buffer: png(80, 50, grey(255)) },
    { name: "sprite-a.png", mimeType: "image/png", buffer: png(32, 64, (x, y) => (Math.hypot(x - 16, y - 20) < 14 ? [220, 200, 120, 255] : [0, 0, 0, 0])) },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") },
  ]);
  await expect(page.getByTestId("apl-pack").filter({ hasText: "내 파일" })).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("apl-info")).toContainText("manifest.json");
  await expect(page.getByTestId("apl-info")).toContainText("notes.txt");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: { views: () => { id: string }[] } }).__yachtlabArtPack.views()[0]?.id)).toBe("marble.files");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: { stats: () => { sprites: number } | null } }).__yachtlabArtPack.stats()?.sprites)).toBe(1);
  await expect(page.getByTestId("apl-error")).toHaveCount(0);

  // a folder of files without a base picture is reported, not drawn
  await page.getByTestId("apl-files").setInputFiles([{ name: "depth.png", mimeType: "image/png", buffer: png(8, 8, grey(100)) }]);
  await expect(page.getByTestId("apl-pack").filter({ hasText: "base.png" }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("apl-info")).toContainText("오류");
});
