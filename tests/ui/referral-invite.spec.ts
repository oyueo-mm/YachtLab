import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * REFERRAL-1 invite on the friends screen (D-1505): the new-player invite sits in the friends tab next to the friend code, with copy / share
 * buttons instead of a long URL, the conditions folded under a summary, and it is hidden while the Worker has referral off.
 * The server is a `page.route` mock (server logic: tests/referral-worker.test.ts).
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const H = { "access-control-allow-origin": "*" };
const json = (status: number, body: unknown) => ({ status, headers: { ...H, "content-type": "application/json" }, body: JSON.stringify(body) });

async function open(page: Page, referral: "on" | "off", extra: Record<string, unknown> = {}) {
  const hits: string[] = [];
  await page.route(SERVER + "/**", async (route: Route) => {
    const url = new URL(route.request().url());
    hits.push(url.pathname);
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...H, "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/api/me/friends") return route.fulfill(json(200, { me: { code: "YL12345678", nickname: "앨리스" }, friends: [], incoming: [], outgoing: [], blocked: [], presence: "v2" }));
    if (url.pathname === "/api/me/referral") {
      if (referral === "off") return route.fulfill(json(404, { error: { code: "REFERRAL_OFF", message: "off" } }));
      return route.fulfill(json(200, { ok: true, enabled: true, inviteeCoins: 500, code: "r1.u_" + "a".repeat(22) + "." + "b".repeat(22), stats: { paidCount: 2, paidCoins: 1000, todayCount: 1, nextAmount: 500 }, link: { state: "pending" }, ...extra }));
    }
    if (url.pathname === "/api/me/inbox") return route.fulfill(json(200, { requests: 0, invites: [] }));
    return route.fulfill(json(404, { error: { code: "NOT_FOUND", message: "없음" } }));
  });
  await page.addInitScript((v) => localStorage.setItem("yachtlab.session.v1", v), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#friends`);
  return hits;
}

test("친구 화면에 새 친구 초대: 복사·공유 버튼과 접힌 조건·남은 횟수, 긴 주소 입력칸은 없다", async ({ page }) => {
  await open(page, "on");
  const box = page.getByTestId("referral-invite");
  await expect(box.getByRole("heading", { name: "새 친구 초대" })).toBeVisible();
  // both sides' coins are on the card itself; and the conditions open from the info button
  const gains = box.getByRole("listitem");
  await expect(gains).toHaveText([/나\s*500코인/, /초대한 친구\s*500코인/]);
  await expect(box).toContainText("앞으로 최대 6,000코인");
  await expect(box.getByText("친구가 이 링크로 가입해 3분 이상·60점 이상 온라인 경기를 마치면 받아요.")).toBeHidden();
  await expect(box).toContainText("초대한 친구에게 보상이 확정되면 500코인이 지급돼요.");
  await expect(box.getByRole("button", { name: /링크 복사/ })).toBeVisible();
  await expect(box.getByRole("button", { name: /공유/ })).toBeVisible();
  await expect(box.locator("input")).toHaveCount(0);
  await expect(box.getByText("오늘 2명 · 전체 28명 더 보상을 받을 수 있어요.")).toBeHidden();
  const info = box.getByRole("button", { name: "받는 조건 · 남은 횟수" });
  await info.click();
  await expect(info).toHaveAttribute("aria-expanded", "true");
  await expect(box.getByText("친구가 이 링크로 가입해 3분 이상·60점 이상 온라인 경기를 마치면 받아요.")).toBeVisible();
  await expect(box.getByText("오늘 2명 · 전체 28명 더 보상을 받을 수 있어요.")).toBeVisible();
  await expect(box).toContainText("친구 코드와는 달라요");
  // the friend code of the friends screen stays its own thing
  await expect(page.locator(".friend-code strong")).toHaveText("YL12345678");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("보상이 꺼진 Worker에서는 새 친구 초대가 보이지 않는다", async ({ page }) => {
  await open(page, "off");
  await expect(page.locator(".friend-code strong")).toHaveText("YL12345678");
  await expect(page.getByTestId("referral-invite")).toHaveCount(0);
});

test("받을 보상이 없으면(하루 한도) 금액을 내세우지 않는다", async ({ page }) => {
  await open(page, "on", { stats: { paidCount: 5, paidCoins: 2500, todayCount: 3, nextAmount: 0 }, link: null });
  const box = page.getByTestId("referral-invite");
  await expect(box).toContainText("오늘은 보상 마감");
  await expect(box.getByText("하루 3명까지 보상이 나가요. 내일 초대하면 보상을 받아요.")).toBeVisible();
  await expect(box.getByRole("listitem")).toHaveCount(0);
});

test("초대자 자격이 모자라면 남은 조건을 펼쳐 보여 준다", async ({ page }) => {
  await open(page, "on", { eligibility: { eligible: false, daysLeft: 2, matchesLeft: 1 }, link: { state: "pending", wait: "inviter-eligibility" } });
  const box = page.getByTestId("referral-invite");
  await expect(box).toContainText("보상 자격 준비 중");
  await expect(box).toContainText("남은 조건: 2일 · 정상 경기 1회");
  await expect(box).toContainText("초대한 친구의 보상 자격이 갖춰지면 500코인이 지급돼요.");
});

test("약관 안내를 누르면 친구 창이 닫히고 초대 보상 조항이 있는 이용약관이 열린다", async ({ page }) => {
  await open(page, "on");
  await page.goto(page.url().replace("#friends", "#records"));
  await page.locator(".header-friends").first().click();
  const panel = page.locator(".ui1-friends-panel");
  await panel.getByRole("button", { name: "초대 보상은 이용약관을 따라요" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/#terms$/);
  await expect(page.getByText("부정한 방법으로 초대 보상을 받아서는 안 됩니다.")).toBeVisible();
});

test("320px 폭의 긴 언어(프랑스어)에서도 초대 카드가 화면을 넘지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem("yachtlab.locale", "fr"));
  await open(page, "on");
  const box = page.getByTestId("referral-invite");
  await expect(box.locator(".referral-invite-terms")).toBeVisible();
  expect(await box.evaluate((b) => [...b.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > b.getBoundingClientRect().right).length)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
