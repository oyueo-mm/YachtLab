import { expect, test, type Page } from "@playwright/test";
import { returningVisitorState } from "./visitor";

/**
 * UX-AUDIT-1 (D-1291, F-02): no control a finger has to hit is smaller than the WCAG 2.5.8 floor (24 px), and the page
 * screens' text/icon buttons reach 44 px. Emulation only. The check reads the real hit area: it taps (elementFromPoint) at the
 * edges of a 24 / 44 px square centred on the control, so a control that is drawn small but extended still passes.
 */
const fake = "http://127.0.0.1:9";
test.use({ storageState: returningVisitorState(), hasTouch: true, isMobile: true });

async function reaches(page: Page, selector: string, size: number) {
  return page.evaluate(([selector, size]) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (!el.checkVisibility()) continue; // inside a closed <details>, display:none …
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, h = size / 2 - 1;
      const pts: [number, number][] = [[cx - h, cy], [cx + h, cy], [cx, cy - h], [cx, cy + h]];
      const miss = pts.filter(([x, y]) => { const hit = document.elementFromPoint(x, y); return !(hit && (hit === el || el.contains(hit))); });
      if (miss.length) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}:${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 16)} ${Math.round(r.width * 10) / 10}x${Math.round(r.height * 10) / 10} at ${Math.round(cx)},${Math.round(cy)} hit=${miss.map(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName.toLowerCase() + "." + String(e.className).split(" ")[0] : "none"; }).join("|")}`);
    }
    return out;
  }, [selector, size] as const);
}

for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`헤더 지갑 칩과 상점 캐러셀 점은 24px 하한을 지킨다 (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.route(`${fake}/api/features`, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { quickMatch: true, signIn: true, guestWallet: true, notices: true, mailbox: true } }));
    await page.route(`${fake}/api/notices`, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { notices: [] } }));
    await page.goto(`?online-server=${encodeURIComponent(fake)}#home`);
    await expect(page.locator(".top-wallet")).toBeVisible();
    expect(await reaches(page, ".shell-top .top-wallet", 24)).toEqual([]);

    await page.goto("#shop");
    // SHOP-UX-1: a portrait phone shows "n / N" and the arrows instead of 25 dots; the arrows must still be reachable.
    await expect(page.locator(".promo-controls")).toBeVisible();
    if (await page.locator(".promo-dots").isVisible()) {
      await expect(page.locator(".promo-dots button").first()).toBeVisible();
      expect(await reaches(page, ".promo-dots button", 24)).toEqual([]);
    } else {
      await expect(page.locator(".promo-count")).toBeVisible();
      expect(await reaches(page, ".promo-controls .icon-button", 24)).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`게스트 지갑 안내는 한 줄이고 개인정보 안내는 한 번 눌러 열린다 (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.route(`${fake}/api/features`, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { quickMatch: true, signIn: true, guestWallet: true, notices: true, mailbox: true } }));
    await page.route(`${fake}/api/notices`, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { notices: [] } }));
    await page.goto(`?online-server=${encodeURIComponent(fake)}#quests`);
    const note = page.locator(".guest-wallet-note");
    await expect(note).toBeVisible();
    await expect(note.locator(":scope > p")).toHaveCount(1);
    await expect(note).toContainText("180일");
    const details = note.locator("details.guest-wallet-privacy");
    await expect(details).not.toHaveAttribute("open", "");
    expect(await reaches(page, ".guest-wallet-privacy summary", 44)).toEqual([]);
    await details.locator("summary").click();
    await expect(details.getByRole("heading", { name: "개인정보 처리 안내" })).toBeVisible();
    await expect(details).toContainText("다른 기기·브라우저를 쓰면 다시 찾을 수 없고");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`페이지 화면의 텍스트·아이콘 버튼은 44px에 닿는다 (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    for (const hash of ["#play-setup", "#pvp-setup", "#account"]) {
      await page.goto(hash);
      await expect(page.locator("main").first()).toBeVisible();
      const under = await reaches(page, ".shell-page main :is(.text-button, .setup-back, .icon-button):not(.coach-skip)", 44);
      expect(under, hash).toEqual([]);
    }
  });
}
