import { expect, test, type Page } from "@playwright/test";
import { returningVisitorState } from "./visitor";

/**
 * QUICK-BAR-UX-2: every live chat line and emote in the real quick bar (the lab's audit section renders SocialDock for all of
 * them) at the width the bar has in a match: 337px (375px phone), 302px (320px), 352px (390px), 392px (430px), 374px (412px, a
 * Galaxy S21 class phone) and 620px (PC). Short lines on one line, breaks only at spaces, no punctuation alone, one font size per
 * bar, "…" on every shortened line, nothing clipped, cells at the bar's height.
 */
test.use({ storageState: returningVisitorState() });
const open = async (page: Page, width: number) => {
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("quick-audit")).toBeVisible();
  await page.getByTestId("quick-audit-width").fill(String(width));
  await expect(page.locator(".quick-audit-dock .quick-bar").first()).toBeVisible();
};
const measure = (page: Page) => page.locator(".quick-audit-dock").evaluateAll((docks) => docks.map((d) => {
  const bar = d.querySelector(".quick-bar")!;
  const cells = [...bar.querySelectorAll<HTMLElement>(".quick-cell")];
  const chatCells = cells.filter((c) => c.classList.contains("is-chat"));
  const fonts = new Set(chatCells.map((c) => getComputedStyle(c.querySelector(".quick-text")!).fontSize));
  return {
    group: d.getAttribute("data-group")!,
    cells: cells.length,
    cellH: Math.round(cells[0].getBoundingClientRect().height),
    cellW: Math.round(cells[0].getBoundingClientRect().width),
    fonts: fonts.size,
    font: [...fonts][0] ?? "",
    chats: chatCells.map((c) => {
      const lines = [...c.querySelectorAll<HTMLElement>(".quick-line")];
      const cell = c.getBoundingClientRect();
      const text = c.querySelector<HTMLElement>(".quick-text")!.getBoundingClientRect();
      return {
        full: c.getAttribute("aria-label")!, lines: lines.map((l) => l.textContent!), short: c.querySelector(".quick-text")!.hasAttribute("data-short"),
        clipped: lines.some((l) => l.scrollWidth > l.clientWidth + 1) || text.width > cell.width - 2 || text.height > cell.height - 2,
      };
    }),
    emoteSize: [...new Set(cells.filter((c) => c.classList.contains("is-emote")).map((c) => Math.round(c.querySelector(".quick-glyph")!.getBoundingClientRect().height)))],
    more: bar.querySelector(".quick-more") ? { w: Math.round(bar.querySelector(".quick-more")!.getBoundingClientRect().width), badge: (() => { const b = bar.querySelector(".quick-more-count"); if (!b) return null; const m = bar.querySelector(".quick-more")!.getBoundingClientRect(), r = b.getBoundingClientRect(); return r.left >= m.left && r.right <= m.right + 0.5 && r.top >= m.top && r.bottom <= m.bottom; })() } : null,
    sideways: d.scrollWidth > d.clientWidth + 1,
  };
}));

for (const [label, width] of [["320px 폰", 302], ["375px 폰", 337], ["390px 폰", 352], ["S21급 412px 폰", 374], ["430px 폰", 392], ["PC", 620]] as const) {
  test(`퀵바 전체 문구·이모티콘: 한 줄·공백에서만 줄바꿈·구두점 단독 줄 없음·잘림 없음 (${label}, 바 ${width}px)`, async ({ page }) => {
    await open(page, width);
    const docks = await measure(page);
    expect(docks.length).toBeGreaterThan(20);
    let shortened = 0, total = 0, oneLine = 0;
    for (const d of docks) {
      expect(d.sideways, d.group).toBe(false);
      expect(d.cellH, `${d.group} 칸 높이`).toBeGreaterThanOrEqual(36);
      expect(d.fonts, `${d.group}: 한 바에 한 글자 크기`).toBeLessThanOrEqual(1);
      if (d.font) expect(parseFloat(d.font)).toBeGreaterThanOrEqual(width < 330 ? 10 : 11);
      expect(d.emoteSize.length, `${d.group}: 이모티콘 크기가 한 가지`).toBeLessThanOrEqual(1);
      for (const c of d.chats) {
        total++;
        expect(c.lines.length, c.full).toBeLessThanOrEqual(2);
        expect(c.clipped, `${c.full} 잘림`).toBe(false);
        for (const l of c.lines) expect(l, `${c.full}: 구두점만 있는 줄`).not.toMatch(/^[!.?…,\s]*$/u);
        if (c.short) { shortened++; expect(c.lines.at(-1), `${c.full}: 축약은 …로 표시`).toMatch(/…$/u); }
        else {
          // nothing cut inside a word: the displayed words are the line's own words
          const shown = c.lines.join(" ");
          expect(c.full.replace(/\s+/g, " ").startsWith(shown), `${c.full} → ${shown}`).toBe(true);
        }
        if (c.lines.length === 1) oneLine++;
      }
    }
    expect(total).toBeGreaterThanOrEqual(90);
    // phones (4 cells per bar): the longest lines (7+ character words, three long words) are shortened with a marked "…" — under 7% from a
    // 340px bar up, under 14% on the narrowest 302px one; the wide bar (6 cells, 620px) almost none
    expect(shortened / total, `shortened ${shortened}/${total}`).toBeLessThan(width >= 480 ? 0.03 : width >= 340 ? 0.07 : 0.14);
    expect(oneLine / total).toBeGreaterThan(0.55);
    console.log(`QUICKLABEL ${label} bar ${width}px: cells ${docks[1]?.cellW}x${docks[1]?.cellH}, ${total} lines: ${oneLine} one-line, ${total - oneLine - shortened} two-line, ${shortened} shortened`);
  });
}

test("더보기: 숫자 배지는 칸 안쪽에 있고 버튼은 44px 이상, 팝업의 긴 문구도 잘리지 않는다", async ({ page }) => {
  await open(page, 337);
  const mixed = page.locator('.quick-audit-dock[data-group="혼합"]');
  const more = mixed.getByRole("button", { name: /^더보기/ });
  const m = await measure(page);
  const g = m.find((x) => x.group === "혼합")!;
  expect(g.more!.badge, "배지가 더보기 칸 안쪽").toBe(true);
  expect(g.more!.w).toBeGreaterThanOrEqual(44);
  await more.click();
  const cells = await mixed.locator(".quick-popup-grid .quick-cell.is-chat").evaluateAll((cs) => cs.map((c) => {
    const l = [...c.querySelectorAll<HTMLElement>(".quick-line")];
    return { name: c.getAttribute("aria-label"), lines: l.length, clipped: l.some((x) => x.scrollWidth > x.clientWidth + 1) };
  }));
  expect(cells.length).toBeGreaterThan(0);
  for (const c of cells) { expect(c.lines, c.name!).toBeLessThanOrEqual(2); expect(c.clipped, c.name!).toBe(false); }
  await page.screenshot({ path: "test-results/quick-more-popup.png" });
});
