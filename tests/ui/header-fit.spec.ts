import { expect, test, type Page } from "@playwright/test";
import { returningVisitorState } from "./visitor";

/**
 * MOBILE-S21-1 (D-860~D-862): the top bar of a Galaxy S21 (360×800 CSS px, DPR 3) — and of any other phone width,
 * system font size or browser zoom — never clips, overlaps or slides off the screen. The row sheds shortcuts it has no
 * room for (header-fit.ts); the side menu keeps them reachable. Emulation only: a real S21 is not part of this test.
 */
const fake = "http://127.0.0.1:9";
const S21_UA = "Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
test.use({
  viewport: { width: 360, height: 800 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: S21_UA,
  storageState: returningVisitorState(),
});
test.beforeEach(({}, info) => { test.skip(info.project.name === "mobile", "S21 환경을 직접 만든다"); });

/** guest wallet + 보관함 on: the busiest header there is (menu, logo, shop, inventory, friends, wallet, mailbox, profile). */
async function openBusyHome(page: Page, hash = "#home") {
  await page.route(`${fake}/api/features`, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { quickMatch: true, signIn: true, guestWallet: true, notices: true, mailbox: true } }));
  await page.route(`${fake}/api/notices`, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { notices: [] } }));
  await page.goto(`?online-server=${encodeURIComponent(fake)}${hash}`);
  await expect(page.locator(".top-wallet")).toBeVisible();
  await expect(page.getByRole("button", { name: "보관함", exact: true })).toBeVisible();
}
/** Real balances in the wallet and a bigger system font (Android "글꼴 크기" scales px text too). */
async function setText(page: Page, scale: number, coins = "123K", gems = "9.9K") {
  await page.evaluate(([scale, coins, gems]) => {
    document.getElementById("fit-scale")?.remove();
    const style = document.createElement("style");
    style.id = "fit-scale";
    style.textContent = `.shell-top .top-wallet { font-size: ${11.5 * Number(scale)}px !important; }`;
    document.head.append(style);
    const compact = document.querySelectorAll(".top-wallet .balance-compact");
    if (compact[0]) compact[0].textContent = String(coins);
    if (compact[1]) compact[1].textContent = String(gems);
  }, [scale, coins, gems] as const);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
}

type Report = { problem: string; fit: string | undefined; shown: string[]; height: number };
const inspect = (page: Page) => page.evaluate((): Report => {
  const header = document.querySelector<HTMLElement>(".shell-top")!;
  const controls = [...header.querySelectorAll<HTMLElement>(".shell-top-left > *, .shell-top-right > *")].filter((n) => n.offsetParent);
  const shown = controls.map((n) => n.getAttribute("data-header-item") ?? n.getAttribute("aria-label")?.split(" ")[0] ?? n.className);
  const base = { fit: header.dataset.fit, shown, height: header.getBoundingClientRect().height };
  let edge = 0;
  for (const node of controls) {
    const r = node.getBoundingClientRect();
    if (r.left < edge - 0.5) return { ...base, problem: `overlap at ${shown[controls.indexOf(node)]}` };
    if (r.left < -0.5 || r.right > innerWidth + 0.5) return { ...base, problem: `off screen ${shown[controls.indexOf(node)]}` };
    if (r.height > 0 && node.matches("button.shell-icon") && (r.width < 39.5 || r.height < 43.5)) return { ...base, problem: `small ${node.getAttribute("aria-label")} ${r.width}x${r.height}` };
    if (r.top < -0.5 || r.bottom > header.getBoundingClientRect().bottom + 0.5) return { ...base, problem: `vertical ${shown[controls.indexOf(node)]}` };
    edge = r.right;
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) return { ...base, problem: "page scrolls sideways" };
  for (const must of ["메뉴", "홈으로", "보관함"]) if (!controls.some((n) => n.getAttribute("aria-label")?.startsWith(must))) return { ...base, problem: `missing ${must}` };
  if (!controls.some((n) => n.classList.contains("top-wallet")) || !controls.some((n) => n.classList.contains("top-profile"))) return { ...base, problem: "missing wallet/profile" };
  return { ...base, problem: "ok" };
});

test("S21 기본(360×800): 헤더 8개 컨트롤이 모두 보이고 겹치거나 잘리지 않는다", async ({ page }) => {
  await openBusyHome(page);
  await setText(page, 1);
  const report = await inspect(page);
  expect(report.problem).toBe("ok");
  expect(report.fit).toBe("0");
  expect(report.shown).toHaveLength(8);
  expect(report.height).toBe(54);
});

test("폭 320~430 × 글자 크기 1~1.6배: 헤더가 화면 안에서 겹침 없이 맞고, 못 들어가는 바로가기는 메뉴에 있다", async ({ page }) => {
  test.setTimeout(90_000);
  await openBusyHome(page);
  for (const width of [320, 340, 360, 375, 390, 412, 430]) {
    for (const scale of [1, 1.3, 1.6]) {
      await page.setViewportSize({ width, height: 800 });
      await setText(page, scale, "1.23M", "99.9K");
      const report = await inspect(page);
      expect(report.problem, `@${width} x${scale} (fit ${report.fit})`).toBe("ok");
      expect(report.height, `@${width} x${scale}`).toBe(54);
      const hidden = ["inventory", "friends", "shop"].filter((item) => !report.shown.includes(item));
      if (hidden.length) {
        await page.getByRole("button", { name: "메뉴", exact: true }).click();
        const menu = page.getByRole("dialog", { name: "메뉴" });
        for (const item of hidden) await expect(menu.getByRole("button", { name: { inventory: "인벤토리", friends: "친구", shop: "상점" }[item]!, exact: true })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
      }
    }
  }
});

test("화면 회전(세로↔가로)과 글자 크기 변경 뒤에도 헤더를 다시 계산한다", async ({ page }) => {
  await openBusyHome(page);
  await setText(page, 1);
  await page.setViewportSize({ width: 320, height: 640 });
  await setText(page, 1.6);
  const narrow = await inspect(page);
  expect(narrow.problem).toBe("ok");
  expect(narrow.fit).not.toBe("0");
  for (const [width, height] of [[800, 360], [360, 800]] as const) {
    await page.setViewportSize({ width, height });
    await setText(page, 1);
    const report = await inspect(page);
    expect(report.problem, `${width}x${height}`).toBe("ok");
    expect(report.fit, `${width}x${height}`).toBe("0"); // room again: the shortcuts return
  }
});

test("가로 S21(800×360)과 짧은 화면에서도 메뉴 끝 항목까지 스크롤로 닿고 닫기 버튼이 있다", async ({ page }) => {
  await openBusyHome(page);
  await page.setViewportSize({ width: 740, height: 300 });
  await setText(page, 1);
  expect((await inspect(page)).problem).toBe("ok");
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "메뉴" });
  await expect(menu.getByRole("button", { name: "메뉴 닫기" })).toBeVisible();
  const last = menu.getByRole("navigation").getByRole("button").last();
  await last.scrollIntoViewIfNeeded();
  const box = (await last.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(300 + 0.5);
});

test("친구 알림이 있어 친구 버튼이 접히면 메뉴 버튼에 점이 대신 뜬다 (CSS)", async ({ page }) => {
  await openBusyHome(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await setText(page, 1.6);
  const dot = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>(".shell-top")!;
    const menu = header.querySelector<HTMLElement>(".header-menu")!;
    const probe = document.createElement("b");
    probe.className = "header-badge menu-alert-dot";
    menu.append(probe);
    const shown = getComputedStyle(probe).display;
    header.dataset.fit = "0";
    const plain = getComputedStyle(probe).display;
    probe.remove();
    return { shown, plain };
  });
  expect(dot.shown).toBe("block");
  expect(dot.plain).toBe("none");
});
