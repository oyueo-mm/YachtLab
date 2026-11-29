import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick, scoreCategory } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * NEXT-2 §3.2 (D-364): on the online 1:1 table the roll button, the turn timer, the quick picks,
 * the board, the score sheet and the seat chips keep their place and size through the opponent's
 * turn, my turn and every roll. Local Node server; Chromium emulation.
 */
for (const [W, H] of [[844, 390], [1280, 900], [390, 844], [768, 1024]])
  test(`온라인 1:1 ${W}×${H}: 차례·굴림이 바뀌어도 굴리기 버튼·타이머·빠른 기록·좌석 칩이 움직이지 않는다`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "두 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(120_000);
    const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 60_000 });
    const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
    const make = async (w: number, h: number) =>
      (await browser.newContext({ storageState: returningVisitorState(), viewport: { width: w, height: h }, isMobile: w < 1100, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" })).newPage();
    try {
      const a = await make(1280, 900);
      const b = await make(W, H);
      await a.goto(entry());
      const friend = a.getByRole("tab", { name: "친구 대전" });
      await expect(a.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
      if (await friend.count()) await friend.click();
      await nick(a, "민수");
      await a.getByRole("button", { name: "방 만들기" }).click();
      // Read the code only in the waiting room: the friend tab has an empty "초대 코드" input too.
      await expect(a.getByRole("heading", { name: "대기실" })).toBeVisible();
      const code = (await a.getByLabel("초대 코드").textContent())!.trim();
      expect(code).toMatch(/^[A-Z2-9]{6}$/);
      await b.goto(entry(code));
      await expect(b.getByText(`초대 코드 ${code}`)).toBeVisible();
      await nick(b, "지민");
      await b.getByRole("button", { name: "입장하기" }).click();
      await expect(a.getByRole("list", { name: "참가자" })).toContainText("지민");
      await a.getByRole("button", { name: "게임 시작" }).click();
      const place = () =>
        b.evaluate(() => {
          const r = (s: string) => {
            const e = document.querySelector(s);
            const x = e?.getBoundingClientRect();
            if (!x || !x.width) return null;
            return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)].join(",");
          };
          // The board may grow at the bottom when the first-turn hint shows under the controls.
          const board = document.querySelector(".game-board")!.getBoundingClientRect();
          return {
            roll: r(".game-board .roll-button"),
            timer: r(".online-turn-line .turn-timer"),
            picks: r(".roll-area .quick-picks, .roll-area [role=group]"),
            board: [Math.round(board.left), Math.round(board.top), Math.round(board.width)].join(","),
            sheet: r(".game-grid .scoreboard"),
            chips: [...document.querySelectorAll(".seat-bar .seat-chip")].map((e) => { const x = e.getBoundingClientRect(); return `${Math.round(x.left)},${Math.round(x.width)}x${Math.round(x.height)}`; }).join(" "),
          };
        });
      await expect(b.locator(".online-turn-line .turn-timer")).toBeVisible();
      const first = await place();
      expect(first.roll).not.toBeNull();
      const picksShown = W < 761;
      await a.locator(".roll-button:enabled").click();
      await b.waitForTimeout(500);
      expect(await place(), "상대가 굴린 뒤").toEqual(first);
      await scoreCategory(a);
      await expect(b.locator(".roll-button:not(.waiting):enabled")).toBeVisible({ timeout: 15_000 });
      expect(await place(), "내 차례").toEqual(first);
      for (const n of [1, 2, 3]) {
        await b.locator(".roll-button").click();
        await expect(b.locator(".roll-button")).toContainText(`${3 - n}회 남음`);
        await b.waitForTimeout(400);
        const now = await place();
        // Phones reserve the quick-pick row from the start; wider screens score from the sheet.
        if (picksShown) expect(now.picks, `${n}번째 굴림 뒤 빠른 기록`).toBe(first.picks);
        expect({ ...now, picks: null }, `${n}번째 굴림 뒤`).toEqual({ ...first, picks: null });
      }
    } finally {
      await server.close();
    }
  });
