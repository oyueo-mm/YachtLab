import { expect, test } from "@playwright/test";

/**
 * MOBILE-LANDSCAPE-1: on a landscape phone the setup screens keep the start button beside the options,
 * never over them, and it is reachable without scrolling. Chromium emulation; real devices are checked separately.
 */
const SIZES = [
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 844, height: 390 },
];

for (const route of ["play-setup", "pvp-setup"]) {
  test(`가로 휴대폰: ${route} 시작 버튼이 선택지를 가리지 않고 스크롤 없이 보인다`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`./#${route}`);
      const start = page.locator(".setup-start");
      await expect(start).toBeVisible();
      const m = await page.evaluate(() => {
        const s = document.querySelector(".setup-start")!.getBoundingClientRect();
        const body = document.querySelector(".setup-body")!.getBoundingClientRect();
        const opts = [...document.querySelectorAll(".setup-body label, .setup-body button, .setup-body input")]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0);
        const overlap = opts.some((r) => r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top);
        return { top: s.top, bottom: s.bottom, left: s.left, height: s.height, bodyRight: body.right, overlap, scrollW: document.documentElement.scrollWidth };
      });
      const label = `${route} ${size.width}×${size.height}`;
      expect(m.overlap, `${label} 시작 버튼이 선택지와 겹침`).toBe(false);
      expect(m.bottom, `${label} 시작 버튼이 화면 안`).toBeLessThanOrEqual(size.height);
      expect(m.left, `${label} 시작 버튼이 옆 열`).toBeGreaterThanOrEqual(m.bodyRight - 1);
      expect(m.height).toBeGreaterThanOrEqual(44);
      expect(m.scrollW).toBeLessThanOrEqual(size.width);
    }
  });
}
