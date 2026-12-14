import { expect, test } from "@playwright/test";
import { returningVisitorState } from "./visitor";
import { scoreCategory, startAI } from "./helpers";

/**
 * UX-AUDIT-1 (F-16): the upper-bonus progress ("11/63") sits in a 30-33 px cell on phones and used to be cut to "11 / 6".
 * The test reads the real cell in a started game and also widens the text to the worst case two-digit score ("88/63", the
 * widest digits) with the product's own CSS. Emulation only.
 */
test.use({ storageState: returningVisitorState(), hasTouch: true, isMobile: true });

for (const [w, h] of [[320, 568], [360, 740], [390, 844], [412, 915]]) {
  test(`상단 보너스 진행 글자가 칸 안에 들어간다 (${w}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await startAI(page, { algorithm: "Random", first: "내가 먼저", speed: "빠르게" });
    await page.getByRole("button", { name: "주사위 굴리기" }).click();
    await scoreCategory(page);
    await page.getByRole("button", { name: "주사위 굴리기" }).waitFor({ timeout: 60_000 });
    const clipped = (texts?: string) => page.evaluate((texts) => [...document.querySelectorAll<HTMLElement>(".bonus-progress strong")]
      .filter((el) => el.offsetParent)
      .map((el) => { if (texts) el.textContent = texts; return { t: el.textContent, sw: el.scrollWidth, cw: el.clientWidth }; })
      .filter((m) => m.sw > m.cw), texts);
    expect(await clipped()).toEqual([]);
    expect(await clipped("88/63")).toEqual([]);
    expect(await clipped("98/63")).toEqual([]);
  });
}
