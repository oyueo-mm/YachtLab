import { expect, test } from "@playwright/test";
import { scoreCategory, startAI } from "./helpers";

/** AI-BOARD-SWITCH: my board on my turn, the default board on the AI's turn, mine again after. */
test("AI 대전: 내 차례에는 장착한 보드판, AI 차례에는 기본 보드판, 다시 내 차례에 복원", async ({ page }) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => {
    const u = "u_" + "a".repeat(22);
    localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], board: "board.storm", boardLv: 3 } }));
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
  });
  await startAI(page, { first: "내가 먼저" });
  const board = page.getByRole("region", { name: "게임 보드" });
  await expect(board).toHaveClass(/board-themed/);
  await page.locator(".roll-button").click();
  await scoreCategory(page);
  // the AI's turn: default board while it plays
  await expect(board).not.toHaveClass(/board-themed/, { timeout: 8000 });
  // back to mine
  await expect(board).toHaveClass(/board-themed/, { timeout: 30000 });
});
