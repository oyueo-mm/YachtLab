import { expect, test, type Page } from "@playwright/test";
import { returningVisitorState } from "./visitor";

/**
 * QUICK-POPUP-1: every live chat line and emote of the lab's audit section, in the popup the speech-bubble button opens (the real
 * SocialDock), at the widths a match gives the bar. Emotes are a grid of touch-sized cells, lines are readable rows (15px) that may
 * wrap at spaces; nothing is clipped, the popup stays inside the screen and the page does not scroll sideways.
 */
test.use({ storageState: returningVisitorState() });
const open = async (page: Page, width: number) => {
  await page.goto("?lab=1&labitem=quick#cosmetics-lab");
  await expect(page.getByTestId("quick-audit")).toBeVisible();
  await page.getByTestId("quick-audit-width").fill(String(width));
  await expect(page.locator(".quick-audit-dock .quick-bubble").first()).toBeVisible();
};

for (const [label, width, vp] of [["320px 폰", 302, { width: 320, height: 568 }], ["390px 폰", 352, { width: 390, height: 844 }], ["PC", 620, { width: 1366, height: 768 }]] as const)
  // in two halves (every other dock): one test over all 30-50 popups took 47 s of its 45 s on a loaded runner (CI 12-25)
  for (const half of [0, 1]) test(`빠른 반응 팝업 전체 문구·이모티콘: 잘림 없음·화면 안 (${label}, ${half + 1}/2)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await open(page, width);
    const docks = page.locator(".quick-audit-dock");
    const n = await docks.count();
    expect(n).toBeGreaterThan(20);
    let lines = 0;
    for (let i = half; i < n; i += 2) {
      const d = docks.nth(i);
      const group = (await d.getAttribute("data-group")) ?? String(i);
      await d.locator(".quick-bubble").scrollIntoViewIfNeeded();
      await d.locator(".quick-bubble").click();
      const r = await d.locator(".quick-popup").evaluate((pop) => {
        const b = pop.getBoundingClientRect();
        const cells = [...pop.querySelectorAll<HTMLElement>(".quick-cell")];
        return {
          inside: b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.top >= -0.5 && b.bottom <= innerHeight + 0.5,
          cells: cells.length,
          emoteH: Math.min(...cells.filter((c) => c.classList.contains("is-emote")).map((c) => c.getBoundingClientRect().height), 999),
          clipped: cells.filter((c) => c.classList.contains("is-chat")).filter((c) => { const t = c.querySelector<HTMLElement>(".quick-text")!; return t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().height > c.getBoundingClientRect().height - 2; }).map((c) => c.getAttribute("aria-label")),
          chatFont: parseFloat(getComputedStyle(cells.find((c) => c.classList.contains("is-chat"))?.querySelector(".quick-text") ?? pop).fontSize),
          chats: cells.filter((c) => c.classList.contains("is-chat")).length,
        };
      });
      expect(r.inside, `${group}: 팝업이 화면 안`).toBe(true);
      expect(r.clipped, `${group}: 잘린 문구`).toEqual([]);
      if (r.emoteH < 999) expect(r.emoteH, `${group}: 이모티콘 칸 높이`).toBeGreaterThanOrEqual(40);
      if (r.chats) expect(r.chatFont, `${group}: 문구 글자 크기`).toBeGreaterThanOrEqual(14);
      lines += r.chats;
      await page.keyboard.press("Escape");
    }
    expect(lines).toBeGreaterThanOrEqual(45); // 90 or more over both halves
  });
