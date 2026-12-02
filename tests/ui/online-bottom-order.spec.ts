import { expect, test } from "@playwright/test";
import { openScenario, VIEWPORTS, type Mode } from "./layout/scenarios";

/**
 * QUICK-BAR-UX-2 (D-788): under the board of an online match the order is board → chat/emote quick bar (with 더보기) →
 * room code / connection / spectate / resign. The bar is the thing a player reaches for during a match, the room tools are not.
 * Covers 2–4 players on a phone (portrait), a landscape phone and a PC; the bar may sit inside the board (phone portrait and
 * landscape 1:1, quick-bar.css `.quick-slot`) or in its own row under it, but never below the room tools.
 */
const CASES: { mode: Mode; vps: string[] }[] = [
  { mode: "online-1v1", vps: ["phone-390x844", "land-844x390", "desktop-1440x900"] },
  { mode: "online-3p", vps: ["phone-390x844", "land-740x360", "desktop-1440x900"] },
  { mode: "online-4p", vps: ["phone-375x667", "land-844x390"] },
];

for (const { mode, vps } of CASES)
  test(`온라인 하단 순서: 보드 → 퀵바 → 방 도구 ${mode}`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(180_000);
    for (const name of vps) {
      const vp = VIEWPORTS.find((v) => v.name === name)!;
      const s = await openScenario(browser, mode, vp);
      try {
        await s.myIdle();
        await s.page.evaluate(() => scrollTo(0, 0));
        await s.page.waitForTimeout(300);
        const r = await s.page.evaluate(() => {
          const box = (el: Element | null) => (el ? el.getBoundingClientRect().toJSON() : null);
          const dock = document.querySelector(".quick-dock");
          const tools = document.querySelector(".game-left .game-tools");
          return { board: box(document.querySelector(".game-left .game-board")), bar: box(dock), tools: box(tools), more: box(dock?.querySelector(".quick-more") ?? null), sideways: document.documentElement.scrollWidth - innerWidth };
        });
        const at = `${mode} ${name}`;
        expect(r.board && r.bar && r.tools && r.more, `${at}: board, bar, tools and the more button exist`).toBeTruthy();
        const { board, bar, tools, more } = r as { board: DOMRect; bar: DOMRect; tools: DOMRect; more: DOMRect };
        expect(bar.top, `${at}: the bar is not above the board`).toBeGreaterThanOrEqual(board.top);
        expect(tools.top, `${at}: the room tools come after the bar`).toBeGreaterThanOrEqual(bar.bottom - 1);
        expect(tools.top, `${at}: the room tools come after the board`).toBeGreaterThanOrEqual(board.bottom - 1);
        expect(more.right, `${at}: 더보기 is inside the bar`).toBeLessThanOrEqual(bar.right + 1);
        expect(r.sideways, `${at}: no sideways scroll`).toBeLessThanOrEqual(1);
      } finally {
        await s.close();
      }
    }
  });
