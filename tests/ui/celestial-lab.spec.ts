import { expect, test, type Locator } from "@playwright/test";

/** Press through the DOM: another lab panel's content can sit over a control on a phone and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * CELESTIAL-INFERNAL-1 (admin lab): technical checks only. Both prototypes draw at every level in both directions without a shader or context error, the dice
 * events and the dice affinity reach them, the Canvas2D twin paints when the WebGL2 layer is off, and nothing calls the economy. How it looks is the OWNER's call.
 */
// D-1694: the first pass (".v1" drafts), the second pass the game drew until 12-24 (".v2"), and the boards in use, which have one direction only
const DRAFTS = ["천국 1차 (시제품)", "지옥 1차 (시제품)", "천국 2차 (이전 상품)", "지옥 2차 (이전 상품)"], IN_USE = ["천국", "지옥"];

test.beforeEach(async ({ page }) => {
  test.setTimeout(290000);
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  (page as unknown as { calls: string[] }).calls = calls;
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
});

for (const [title, boards, variants] of [["시제품은 Lv.1~3과 두 시안,", DRAFTS, [1, 0]], ["현재 보드는 Lv.1~3,", IN_USE, [null]]] as const) test(`천국·지옥 ${title} 주사위 조합에서 오류 없이 그려지고 Canvas2D 폴백도 그려진다`, async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  for (const board of boards) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.getByTestId("ngx-affinity")).toBeVisible();
    for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
      await tap(lab.getByRole("button", { name: level, exact: true }));
      await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    // the two directions and the dice affinity, with synthetic dice events and every big moment
    if (variants[0] === null) await expect(page.locator("[data-testid^=ngx-variant-]")).toHaveCount(0);
    for (const variant of variants) {
      if (variant !== null) await tap(page.getByTestId(`ngx-variant-${variant}`));
      for (const aff of [1, 2, 0]) {
        await tap(page.getByTestId(`ngx-aff-${aff}`));
        await page.evaluate(() => {
          const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
          const r = tray.getBoundingClientRect();
          const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
          for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.7], ["land", 0.4, 0.8], ["yacht", 0.5, 0.5]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
        });
        await page.waitForTimeout(250);
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
    }
    // the prototype dice (look override on the real table): each one lands without an error and drives the collection the board reacts to
    for (const key of ["heaven-a", "heaven-b", "hell-a", "hell-b"]) {
      await tap(page.getByTestId(`ngx-dice-${key}`));
      await tap(page.getByTestId("ngx-roll"));
      await page.waitForTimeout(200);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    for (const k of ["small", "straight", "bonus", "full", "yacht", "win"]) {
      await tap(page.getByTestId(`ngx-moment-${k}`));
      await page.waitForTimeout(150);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    // the Canvas2D twin: paints into the tray when the WebGL2 layer is not the one shown
    await tap(lab.getByRole("button", { name: "기존 Canvas2D" }));
    await expect(page.locator(".ngx-stage canvas.celestial-fb")).toBeVisible();
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
    // the twin paints on its next animation frame (and a second-pass board swaps in the WebGL2 still a moment later): wait for lit pixels instead of reading at once
    const paintedNow = () => page.locator(".ngx-stage canvas.celestial-fb").evaluate((c: HTMLCanvasElement) => {
      const g = c.getContext("2d")!;
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 30) lit++;
      return lit;
    });
    await expect.poll(paintedNow, { timeout: 20000 }).toBeGreaterThan(50);
    if (board.includes("2차")) {
      // once the still has settled the picture is still lit (a blank still must never cover the painted floor)
      await page.waitForTimeout(2500);
      expect(await paintedNow()).toBeGreaterThan(50);
    }
    await tap(lab.getByRole("button", { name: "차세대 WebGL2" }));
  }
  expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
});

// CELESTIAL-INFERNAL-4: the third-pass proposals (lab only) draw at every level in all three directions, with every dice collection and every big moment, without a shader or context error
test("천국·지옥 3차 개선안은 Lv.1~3, 세 시안, 주사위 조합, 모든 족보 연출에서 오류 없이 그려진다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  for (const board of ["천국 3차 개선안 (비교)", "지옥 3차 개선안 (비교)"]) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator("[data-testid^=ngx-variant-]")).toHaveCount(3);
    for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
      await tap(lab.getByRole("button", { name: level, exact: true }));
      await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    for (const variant of [2, 1, 0]) {
      await tap(page.getByTestId(`ngx-variant-${variant}`));
      for (const aff of [1, 2, 0]) {
        await tap(page.getByTestId(`ngx-aff-${aff}`));
        await page.evaluate(() => {
          const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
          const r = tray.getBoundingClientRect();
          const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
          for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.7], ["land", 0.4, 0.8]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
        });
        await page.waitForTimeout(200);
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
    }
    for (const k of ["small", "straight", "bonus", "full", "yacht", "win"]) {
      await tap(page.getByTestId(`ngx-moment-${k}`));
      await page.waitForTimeout(150);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
  }
});

test("천국·지옥 품질 후보(.r4)는 네 시안·Lv.1~3·주사위 조합에서 오류 없이 그려지고, 0번은 이전 상품 그림과 같다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  const canvas = page.locator(".ngx-stage canvas.nextgfx-canvas");
  const pixels = test.info().project.name === "desktop";   // a phone's scaled, device-pixel-ratio canvas moves edge pixels too much for a fixed threshold: there it only checks that the candidates draw
  // the same picture up to float noise of a differently compiled shader (edge pixels): the share of pixels with no match within a pixel closer than 8/255 in every channel
  const differing = (a: Buffer, b: Buffer) => page.evaluate(async ([x, y]) => {
    const load = async (b64: string) => { const bm = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()); const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext("2d")!; g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height); };
    const [p, q] = [await load(x), await load(y)];
    if (p.width !== q.width || p.height !== q.height) return 1;
    let n = 0;
    const W = p.width, H = p.height;
    const dist = (i: number, j: number) => Math.max(Math.abs(p.data[i] - q.data[j]), Math.abs(p.data[i + 1] - q.data[j + 1]), Math.abs(p.data[i + 2] - q.data[j + 2]));
    for (let yy = 3; yy < H - 3; yy++) for (let xx = 3; xx < W - 3; xx++) {   // the outer rows of a fractionally laid out canvas are a blend: leave a border out
      const i = (yy * W + xx) * 4;
      if (dist(i, i) <= 8) continue;
      let best = 255;                                    // an edge that moved by a pixel is the same picture: look for a match within one pixel
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x2 = xx + dx, y2 = yy + dy;
        if (x2 >= 0 && y2 >= 0 && x2 < W && y2 < H) best = Math.min(best, dist(i, (y2 * W + x2) * 4));
      }
      if (best > 8) n++;
    }
    return n / ((W - 6) * (H - 6));
  }, [a.toString("base64"), b.toString("base64")] as const);
  const still = async () => { await tap(lab.getByRole("button", { name: "Lv.1", exact: true })); await expect(canvas).toBeVisible({ timeout: 60000 }); await page.waitForTimeout(1200); return canvas.screenshot(); };
  for (const [product, candidates] of [["천국 2차 (이전 상품)", "천국 품질 후보 (이전 그림 + 조명·재질·깊이)"], ["지옥 2차 (이전 상품)", "지옥 품질 후보 (이전 그림 + 조명·재질·깊이)"]] as const) {
    await tap(lab.getByRole("button", { name: "해상도 ×1", exact: true }));
    await tap(lab.getByRole("button", { name: product, exact: true }));
    const prod = await still();
    await tap(lab.getByRole("button", { name: candidates, exact: true }));
    await expect(page.locator("[data-testid^=ngx-variant-]")).toHaveCount(4);
    await tap(page.getByTestId("ngx-variant-0"));
    if (pixels) expect(await differing(await still(), prod), `${product}: 0번 시안은 이전 그림과 같아야 해요`).toBeLessThan(0.002);
    for (const variant of [3, 2, 1]) {
      await tap(lab.getByRole("button", { name: "해상도 ×1", exact: true }));
      await tap(page.getByTestId(`ngx-variant-${variant}`));
      if (pixels) expect(await differing(await still(), prod), `${product}: ${variant}번 시안은 이전 그림과 달라야 해요`).toBeGreaterThan(0.01);
      await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
      for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
        await tap(lab.getByRole("button", { name: level, exact: true }));
        await expect(canvas).toBeVisible({ timeout: 60000 });
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
      for (const aff of [1, 2, 0]) {
        await tap(page.getByTestId(`ngx-aff-${aff}`));
        await page.evaluate(() => {
          const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
          const r = tray.getBoundingClientRect();
          const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
          for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.7], ["land", 0.4, 0.8]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
        });
        await page.waitForTimeout(200);
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
    }
  }
});

test("천국·지옥 새 그림(.r5)은 Lv.1~3·주사위 조합에서 오류 없이 그려지고 운영 그림과 한눈에 다르다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  const canvas = page.locator(".ngx-stage canvas.nextgfx-canvas");
  // the share of pixels that moved by more than 40/255 in some channel: a redrawn scene shares almost nothing with the product picture (a regrade moves colours by a few percent)
  const moved = (a: Buffer, b: Buffer) => page.evaluate(async ([x, y]) => {
    const load = async (b64: string) => { const bm = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()); const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext("2d")!; g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height); };
    const [p, q] = [await load(x), await load(y)];
    if (p.width !== q.width || p.height !== q.height) return 1;
    let n = 0;
    for (let i = 0; i < p.data.length; i += 4) if (Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2])) > 40) n++;
    return n / (p.data.length / 4);
  }, [a.toString("base64"), b.toString("base64")] as const);
  const still = async () => { await tap(lab.getByRole("button", { name: "Lv.1", exact: true })); await expect(canvas).toBeVisible({ timeout: 60000 }); await page.waitForTimeout(1200); return canvas.screenshot(); };
  for (const [product, redrawn] of [["천국", "천국 새 그림 (날개 달린 빛의 문)"], ["지옥", "지옥 새 그림 (뿔 달린 해골 문)"]] as const) {
    await tap(lab.getByRole("button", { name: product, exact: true }));
    const prod = await still();
    await tap(lab.getByRole("button", { name: redrawn, exact: true }));
    await expect(page.locator("[data-testid^=ngx-variant-]")).toHaveCount(0);
    expect(await moved(await still(), prod), `${product}: 새 그림은 운영 그림과 달라야 해요`).toBeGreaterThan(0.05);
    await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
    for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
      await tap(lab.getByRole("button", { name: level, exact: true }));
      await expect(canvas).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
    for (const aff of [1, 2, 0]) {
      await tap(page.getByTestId(`ngx-aff-${aff}`));
      await page.evaluate(() => {
        const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
        const r = tray.getBoundingClientRect();
        const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
        for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.7], ["land", 0.4, 0.8]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
      });
      await page.waitForTimeout(200);
      await expect(page.getByTestId("ngx-error")).toHaveCount(0);
    }
  }
});

test("천국·지옥 새 그림(.r6)은 그림마다 오류 없이 그려지고 Lv.1~3에서 그림이 보인다", async ({ page }) => {
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  const canvas = page.locator(".ngx-stage canvas.nextgfx-canvas");
  // mean brightness of the canvas as the user sees it
  const lit = async () => {
    const b64 = (await canvas.screenshot()).toString("base64");
    return page.evaluate(async (x) => {
      const bm = await createImageBitmap(await (await fetch(`data:image/png;base64,${x}`)).blob());
      const c = new OffscreenCanvas(64, 32); const g = c.getContext("2d")!; g.drawImage(bm, 0, 0, 64, 32);
      const d = g.getImageData(0, 0, 64, 32).data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      return sum / (d.length / 4) / 3;
    }, b64);
  };
  for (const [name, count] of [["천국 새 그림 (그린 장면)", 3], ["지옥 새 그림 (그린 장면)", 4]] as const) {
    await tap(lab.getByRole("button", { name, exact: true }));
    await expect(page.locator("[data-testid^=ngx-variant-]")).toHaveCount(count);
    for (let v = 0; v < count; v++) {
      await tap(page.getByTestId(`ngx-variant-${v}`));
      for (const level of ["Lv.1", "Lv.2", "Lv.3"]) {
        await tap(lab.getByRole("button", { name: level, exact: true }));
        await expect(canvas).toBeVisible({ timeout: 60000 });
        await expect(page.getByTestId("ngx-error")).toHaveCount(0);
      }
      // the picture is on the canvas (not black) once its files have loaded
      await expect.poll(lit, { timeout: 60000 }).toBeGreaterThan(12);
    }
  }
});
