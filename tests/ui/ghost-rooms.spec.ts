import { expect, test } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * BUG-ROOM (NEXT-2 §2.3): "참가 중인 방" shows only rooms the server still holds this browser's seat in, a room
 * can be left from the list, and opening a room that was cleaned up ends with a message instead of reconnecting
 * forever. Local Node server only; nothing external is contacted.
 */
let server: RunningOnlineServer;
let worker: LocalWorker | null = null;
test.beforeAll(async () => {
  server = await startOnlineServer({ port: 0, dataDir: null, allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: null });
});
test.afterAll(async () => {
  await Promise.all([server?.close(), worker?.stop()]);
});

const post = async (path: string, body: unknown, base = server.url) => {
  const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", origin: "http://127.0.0.1:5173" }, body: JSON.stringify(body) });
  return (await res.json()) as { code: string; playerId: string; token: string };
};

test("참가 중인 방: 정리된 방은 사라지고, 남은 방은 상태와 함께 보이며 목록에서 나갈 수 있다", async ({ page }) => {
  const live = await post("/api/rooms", { name: "방장" });
  const mine = await post(`/api/rooms/${live.code}/join`, { name: "나" });
  const seats = {
    [live.code]: { ...mine, name: "나", at: Date.now() },
    ZZZZZZ: { code: "ZZZZZZ", playerId: "p_gone", token: "t".repeat(40), name: "나", at: Date.now() - 60_000 },
    YYYYYY: { code: "YYYYYY", playerId: "p_old", token: "u".repeat(40), name: "나", at: Date.now() - 6 * 86_400_000 },
  };
  await page.addInitScript((value) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("yachtlab.online.seats", value);
      sessionStorage.setItem("seeded", "1");
    }
  }, JSON.stringify(seats));
  await page.goto(`?online-server=${encodeURIComponent(server.url)}#online`);
  const friend = page.getByRole("tab", { name: "친구 대전" });
  if (await friend.count()) await friend.click();
  const list = page.locator(".online-resume");
  await expect(list.getByText("대기 중")).toBeVisible();
  await expect(list.locator(".online-resume-row")).toHaveCount(1);
  await expect(list).toContainText(live.code);
  await expect(list).not.toContainText("ZZZZZZ");
  const stored = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("yachtlab.online.seats") ?? "{}")));
  expect(stored).toEqual([live.code]);
  // the row fits the screen (no horizontal overflow)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await list.getByRole("button", { name: `${live.code} 방 나가기` }).click();
  await expect(list).toHaveCount(0);
  const summary = await (await fetch(`${server.url}/api/rooms/${live.code}`)).json();
  expect(summary.players).toEqual(["방장"]);
});

for (const backend of ["node", "workers"] as const) {
  test(`정리된 방의 좌석으로 들어가면 계속 재연결하지 않고 안내와 함께 돌아온다 (${backend})`, async ({ page }, info) => {
    test.skip(backend === "workers" && info.project.name !== "desktop", "Worker 경로는 데스크톱에서 한 번");
    test.setTimeout(120_000);
    if (backend === "workers") worker ??= await startLocalWorker({ ALLOWED_ORIGINS: "http://127.0.0.1:5173", TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
    const base = backend === "workers" ? worker!.url : server.url;
    const room = await post("/api/rooms", { name: "혼자" }, base);
    await page.addInitScript((value) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("yachtlab.online.seats", value);
        sessionStorage.setItem("seeded", "1");
      }
    }, JSON.stringify({ [room.code]: { ...room, name: "혼자", at: Date.now() } }));
    await page.goto(`?online-server=${encodeURIComponent(base)}#online`);
    const friend = page.getByRole("tab", { name: "친구 대전" });
    await expect(page.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
    if (await friend.count()) await friend.click();
    await expect(page.locator(".online-resume").getByText("대기 중")).toBeVisible();
    // the room is cleaned up on the server while the list is on screen (Worker: the socket upgrade now gets HTTP 404)
    await post(`/api/rooms/${room.code}/seat`, { token: room.token, leave: true }, base);
    await page.locator(".online-resume-item").click();
    await expect(page.getByText(/방이 닫혔어요|방이 이미 정리되었어요|참가 정보가 만료/)).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => page.evaluate(() => localStorage.getItem("yachtlab.online.seats"))).toBe("{}");
  });
}
