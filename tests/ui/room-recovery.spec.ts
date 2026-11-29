import { expect, test, type Browser, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import { returningVisitorState } from "./visitor";

/**
 * NEXT-2 ADDENDUM-3 — BUG-REMATCH and ROOM-RECOVERY against the local Node server (nothing external is contacted).
 * Browser emulation only (Playwright contexts), not real devices.
 */
let server: RunningOnlineServer;
test.beforeAll(async () => {
  server = await startOnlineServer({ port: 0, dataDir: null, allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: null });
});
test.afterAll(async () => {
  await server?.close();
});

type Seat = { code: string; playerId: string; token: string };
const post = async (path: string, body: unknown) => {
  const res = await fetch(server.url + path, { method: "POST", headers: { "content-type": "application/json", origin: "http://127.0.0.1:5173" }, body: JSON.stringify(body) });
  return (await res.json()) as Seat & { status?: string; seat?: string };
};
const summary = async (code: string) => (await (await fetch(`${server.url}/api/rooms/${code}`)).json()) as { status: string; players: string[] };
const home = () => `?online-server=${encodeURIComponent(server.url)}#home`;
const room = (code: string) => `?online-server=${encodeURIComponent(server.url)}&room=${code}#online-room`;

/** A browser (own storage) that already holds `seat`. */
async function holder(browser: Browser, seat: Seat, name: string) {
  const context = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  await context.addInitScript(([value, nick]) => {
    if (!localStorage.getItem("yachtlab.online.seats")) localStorage.setItem("yachtlab.online.seats", value);
    localStorage.setItem("yachtlab.online.name", nick);
  }, [JSON.stringify({ [seat.code]: { ...seat, name, at: Date.now() } }), name] as const);
  return context;
}

/** 민수(A) and 지민(B) in one room; the first match ends at once (B resigns). */
async function finishedRoom(browser: Browser) {
  const a = await post("/api/rooms", { name: "민수" });
  const b = await post(`/api/rooms/${a.code}/join`, { name: "지민" });
  const ca = await holder(browser, a, "민수");
  const cb = await holder(browser, b, "지민");
  const pa = await ca.newPage();
  const pb = await cb.newPage();
  await pa.goto(room(a.code));
  await pb.goto(room(a.code));
  await pa.getByRole("button", { name: "게임 시작" }).click();
  await expect(pb.locator(".roll-button")).toContainText("민수 님의 차례");
  await pb.getByRole("button", { name: "기권", exact: true }).click();
  await pb.getByRole("dialog").getByRole("button", { name: "기권", exact: true }).click();
  await expect.poll(async () => (await summary(a.code)).status).toBe("finished");
  return { a, b, ca, cb, pa, pb, code: a.code };
}
/** The result dialog (opens by itself when the match ends; reopened from its button otherwise). */
const openResult = async (p: Page) => {
  const dialog = p.locator("dialog.a3-result-dialog[open]");
  await expect(dialog.or(p.locator(".a3-result-reopen")).first()).toBeVisible();
  if (!(await dialog.count())) await p.locator(".a3-result-reopen").click();
  await expect(dialog).toBeVisible();
};

test("대기실 좌석이 있는 브라우저로 홈 주소에 들어오면 버튼 없이 그 대기실로 돌아간다", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "컨텍스트를 직접 만든다");
  const a = await post("/api/rooms", { name: "민수" });
  const context = await holder(browser, a, "민수");
  const page = await context.newPage();
  await page.goto(home());
  await expect(page.getByRole("heading", { name: "대기실" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("room")).toBe(a.code);
  // nothing new was made: still one seat in the same room
  expect((await summary(a.code)).players).toEqual(["민수"]);
  await context.close();
});

test("BUG-REMATCH: 재대결을 요청한 뒤 창을 닫으면 상대가 수락해도 경기가 시작되지 않고, 다시 들어오면 새 경기로 자동 복귀한다", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "컨텍스트를 직접 만든다");
  test.setTimeout(90_000);
  const { ca, cb, pa, pb, code } = await finishedRoom(browser);
  await openResult(pa);
  await pa.getByRole("button", { name: "한 번 더 플레이", exact: true }).click();
  await expect(pa.getByText("지민 님의 응답을 기다리는 중…")).toBeVisible();
  await pa.close(); // closed tab: a disconnect, not a leave
  await openResult(pb);
  await expect(pb.getByText(/민수 님이 재대결을 요청했어요\..*연결이 끊겨/)).toBeVisible();
  await pb.getByRole("button", { name: "수락" }).click();
  await expect(pb.getByText("민수 님의 연결이 끊겼어요. 다시 들어오면 재대결이 바로 시작돼요.")).toBeVisible();
  // the server did not put the absent seat into a new match
  await pb.waitForTimeout(500);
  expect((await summary(code)).status).toBe("finished");
  // A opens the home address again: back into the room, and the rematch starts now
  const again = await ca.newPage();
  await again.goto(home());
  await expect(again.locator(".roll-button")).toContainText("지민 님의 차례");
  await expect(pb.locator(".turn-indicator")).toContainText("나의 차례");
  expect((await summary(code)).status).toBe("playing");
  await Promise.all([ca.close(), cb.close()]);
});

test("BUG-REMATCH: 재대결 요청 뒤 '나가기'는 서버가 확인한 뒤 끝나고, 상대 화면에 즉시 반영되며 수락할 수 없다", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "컨텍스트를 직접 만든다");
  test.setTimeout(90_000);
  const { a, ca, cb, pa, pb, code } = await finishedRoom(browser);
  await openResult(pa);
  await pa.getByRole("button", { name: "한 번 더 플레이", exact: true }).click();
  await openResult(pb);
  await expect(pb.getByText("민수 님이 재대결을 요청했어요.")).toBeVisible();
  await pa.locator("dialog.a3-result-dialog[open]").getByRole("button", { name: "나가기" }).click();
  await expect(pa).toHaveURL(/#home/);
  await expect(pb.getByText("상대가 방을 나갔어요.")).toBeVisible();
  await expect(pb.getByRole("button", { name: "수락" })).toHaveCount(0);
  expect(await pa.evaluate(() => localStorage.getItem("yachtlab.online.seats"))).toBe("{}");
  expect((await post(`/api/rooms/${code}/seat`, { token: a.token })).seat).toBe("gone");
  // home again: nothing to go back to
  await pa.reload();
  await expect(pa).toHaveURL(/#home/);
  await Promise.all([ca.close(), cb.close()]);
});

test("BUG-REMATCH: 재대결 요청 뒤 다른 화면으로 이동하면 요청이 취소되고 그 방은 저절로 다시 열리지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "컨텍스트를 직접 만든다");
  test.setTimeout(90_000);
  const { ca, cb, pa, pb, code } = await finishedRoom(browser);
  await openResult(pa);
  await pa.getByRole("button", { name: "한 번 더 플레이", exact: true }).click();
  await openResult(pb);
  await expect(pb.getByText("민수 님이 재대결을 요청했어요.")).toBeVisible();
  await pa.evaluate(() => {
    location.hash = "#records";
  });
  await expect(pb.getByText("민수 님이 재대결을 요청했어요.")).toHaveCount(0);
  await expect(pb.getByRole("button", { name: "한 번 더 플레이", exact: true })).toBeVisible();
  // the seat is kept (results can be opened from the list) but is parked: home does not reopen it
  await pa.goto(home());
  await pa.waitForTimeout(1500);
  await expect(pa).toHaveURL(/#home/);
  expect((await summary(code)).status).toBe("finished");
  await Promise.all([ca.close(), cb.close()]);
});
