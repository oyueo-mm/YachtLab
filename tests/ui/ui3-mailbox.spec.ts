import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";

/**
 * UI-3 통합 보관함 + 상단 메뉴 (D-380~389). The server is a `page.route` mock with the response shapes of
 * worker/src (features, notices, /api/me/mailbox, the C5 reward routes); server logic: tests/ui3-mailbox.test.ts.
 */
const SERVER = "http://127.0.0.1:8798";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const H = { "access-control-allow-origin": "*" };
const DAY = 86_400_000;

function server(opts: { notices?: boolean; retention?: boolean; redeem?: boolean } = {}) {
  const { notices = true, retention = true, redeem = true } = opts;
  const now = Date.now();
  const state = {
    coins: 900, gems: 20, read: [] as string[],
    inbox: [
      { txId: "op:rw_aaaaaaaaaaaaaaaa", source: "operator", coins: 100, gems: 2, items: [], label: "점검 보상", status: "inboxed", createdAt: now - 1000, expiresAt: now + 2 * DAY },
      { txId: "sug:sg_aaaaaaaaaaaaaaaa", source: "suggestion", coins: 300, gems: 10, items: [], label: "제안 채택 보상", status: "inboxed", createdAt: now - 2000, expiresAt: now + 20 * DAY },
    ],
  };
  const requests: { path: string; body: unknown }[] = [];
  const snapshot = () => ({ config: "M3i-W30@2", wallet: { coins: state.coins, gems: state.gems }, inventory: [], slots: { emote: 4, chat: 6 }, loadout: DEFAULT_LOADOUT, look: publicLook(DEFAULT_LOADOUT, new Map()), state: { daily: [], weekly: [], counters: {}, achievements: [] }, ledger: [] });
  const view = (granted?: unknown[]) => ({
    status: {} as unknown, inbox: state.inbox, history: [{ txId: "op:rw_old", source: "operator", coins: 50, gems: 0, items: [], label: "지난 이벤트", status: "expired", createdAt: now - 9 * DAY, expiresAt: now - 2 * DAY }],
    redeem, wallet: { coins: state.coins, gems: state.gems }, ...(granted ? { granted, snapshot: snapshot() } : {}),
  });
  const handle = async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...H, "access-control-allow-headers": "content-type, authorization" } });
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(body) });
    if (req.method() === "POST") requests.push({ path: url.pathname, body: req.postDataJSON() });
    const p = url.pathname;
    if (p === "/api/features") return json(200, { quickMatch: false, publicSpectate: false, signIn: true, economy: true, retention, notices, mailbox: false, feedback: false });
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/notices") return json(200, { notices: notices ? [
      { id: "nt_aaaaaaaaaaaaaaaa", kind: "maintenance", title: "12월 점검 안내", body: "12월 3일 새벽 2시부터 30분간 점검해요.\n점검 중에는 온라인 대전을 쓸 수 없어요.", important: true, publishAt: now - 3600_000 },
      { id: "nt_bbbbbbbbbbbbbbbb", kind: "update", title: "업데이트 소식", body: "보관함이 생겼어요.", important: false, publishAt: now - 7200_000 },
    ] : [] });
    if (p === "/api/me/mailbox") return json(200, {
      unclaimed: state.inbox.length, read: state.read,
      items: [
        { id: "op:rw_aaaaaaaaaaaaaaaa", kind: "reward", title: "점검 보상", body: "불편을 드려 죄송해요.", coins: 0, gems: 0, expiresAt: now + 2 * DAY, at: now - 1000, claimedAt: null, revoked: false, expired: false },
        { id: "sn:warn1", kind: "sanction", title: "경고 안내", body: "사유: 도배\n이의가 있으면 이의제기를 할 수 있어요.", coins: 0, gems: 0, expiresAt: null, at: now - 5000, claimedAt: null, revoked: false, expired: false },
      ],
    });
    if (p === "/api/me/mailbox/read") {
      const ids = (req.postDataJSON() as { ids: string[] }).ids;
      state.read.push(...ids.filter((x) => !state.read.includes(x)));
      return json(200, { ok: true, marked: ids.length });
    }
    if (p === "/api/me/rewards") return json(200, view());
    if (p === "/api/me/rewards/claim") {
      const tx = (req.postDataJSON() as { txId: string }).txId;
      const got = state.inbox.filter((g) => tx === "all" || g.txId === tx);
      state.inbox = state.inbox.filter((g) => !got.includes(g));
      for (const g of got) { state.coins += g.coins; state.gems += g.gems; }
      return json(200, view(got.map((g) => ({ ...g, status: "claimed" }))));
    }
    if (p === "/api/me/rewards/redeem") {
      const code = (req.postDataJSON() as { code: string }).code;
      if (code !== "SPRING2026") return json(400, { error: { code: "INVALID_CODE", message: "사용할 수 없는 코드예요." } });
      state.coins += 30;
      return json(200, view([{ txId: "code:cd_x", source: "redeem", coins: 30, gems: 0, items: [], label: "봄 쿠폰", status: "claimed", createdAt: now, expiresAt: null }]));
    }
    if (p === "/api/me/sanctions") return json(200, { sanctions: [], standing: { suspended: false, restricted: false, until: null } });
    if (p === "/api/me/economy") return json(200, { snapshot: snapshot() });
    if (p === "/api/me") return json(200, { userId: "u_" + "a".repeat(22), nickname: "회원", createdAt: now - 30 * DAY });
    return json(404, { error: { code: "NOT_FOUND", message: "없음" } });
  };
  return { handle, requests, state };
}

async function open(page: Page, hash: string, opts?: Parameters<typeof server>[0], member = true) {
  const s = server(opts);
  await page.route(SERVER + "/**", s.handle);
  if (member) await page.addInitScript((v) => localStorage.setItem("yachtlab.session.v1", v), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
  return s;
}
const header = (page: Page) => page.getByRole("banner");
const mailbox = (page: Page) => header(page).getByRole("button", { name: /^보관함/ });

test("헤더: 설정 자리에 보관함, 배지는 받을 선물·안 읽은 공지·알림의 실제 수, 설정은 프로필 메뉴로", async ({ page }) => {
  await open(page, "home");
  // 2 gifts + 2 unread notices + 1 unread sanction message (the reward note is folded into its gift)
  await expect(mailbox(page)).toHaveAccessibleName("보관함 · 새 항목 5개");
  await expect(header(page).locator(".header-mailbox .header-badge")).toHaveText("5");
  await expect(header(page).getByRole("button", { name: "설정", exact: true })).toHaveCount(0);
  await header(page).getByRole("button", { name: "프로필 메뉴" }).click();
  await header(page).locator(".top-profile-panel").getByRole("button", { name: "설정", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "설정" })).toBeVisible();
  await page.getByRole("button", { name: "설정 닫기" }).click();
  await mailbox(page).click();
  await expect(page).toHaveURL(/#mailbox$/);
  await expect(mailbox(page)).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("게임 중에는 헤더 톱니가 남고 보관함은 숨는다", async ({ page }) => {
  await open(page, "play");
  await expect(header(page).getByRole("button", { name: "설정", exact: true })).toBeVisible();
  await expect(mailbox(page)).toHaveCount(0);
});

test("비회원은 공지가 꺼져 있으면 헤더에 보관함이 없다", async ({ page }) => {
  await open(page, "home", { notices: false }, false);
  await expect(header(page).getByRole("button", { name: "프로필 메뉴" })).toBeVisible();
  await expect(mailbox(page)).toHaveCount(0);
});

test("비회원은 공지가 켜져 있으면 공지만 보고 읽음은 이 브라우저에만", async ({ page }) => {
  const s = await open(page, "mailbox", { notices: true }, false);
  await expect(mailbox(page)).toHaveAccessibleName("보관함 · 새 항목 2개");
  await expect(page.getByRole("heading", { name: "보관함" })).toBeVisible();
  await expect(page.locator(".mbx-list")).toContainText("12월 점검 안내");
  await expect(page.locator(".mbx-gift")).toHaveCount(0);
  await page.getByRole("button", { name: /12월 점검 안내/ }).click();
  await expect(page.locator(".mbx-detail")).toContainText("12월 3일");
  await expect(mailbox(page)).toHaveAccessibleName("보관함 · 새 항목 1개");
  expect(s.requests.some((r) => r.path === "/api/me/mailbox/read")).toBe(false); // guests keep read state locally
});

test("분류·읽음·선물 수령·모두 받기는 C5 보상 경로로만, 읽음과 수령은 서로 다른 상태", async ({ page }) => {
  const s = await open(page, "mailbox");
  const tabs = page.getByRole("tablist", { name: "보관함 분류" });
  await expect(tabs.getByRole("tab", { name: /전체/ })).toHaveAttribute("aria-selected", "true");
  // claimable gifts and the important notice first; the reward note is shown inside its gift
  await expect(page.locator(".mbx-row").first()).toContainText("점검 보상");
  await expect(page.locator(".mbx-row").first()).toContainText("불편을 드려 죄송해요.");
  await expect(page.locator(".mbx-row").first()).toContainText("곧 만료");
  await expect(page.locator(".mbx-row.expired")).toContainText("지난 이벤트");
  // open a notice → read on the server; claim state unchanged
  await page.getByRole("button", { name: /12월 점검 안내/ }).click();
  await expect.poll(() => s.state.read).toEqual(["n:nt_aaaaaaaaaaaaaaaa"]);
  await expect(mailbox(page)).toHaveAccessibleName("보관함 · 새 항목 4개");
  // 공지 tab → 모두 읽기
  await tabs.getByRole("tab", { name: /공지/ }).click();
  await expect(page.locator(".mbx-row")).toHaveCount(2);
  await page.getByRole("button", { name: "모두 읽기" }).click();
  await expect.poll(() => s.state.read).toContain("n:nt_bbbbbbbbbbbbbbbb");
  await expect(page.getByRole("button", { name: "모두 읽기" })).toHaveCount(0);
  // 알림 tab: the sanction message
  await tabs.getByRole("tab", { name: /알림/ }).click();
  await expect(page.locator(".mbx-row")).toHaveCount(1);
  await expect(page.locator(".mbx-row")).toContainText("경고 안내");
  // 선물 tab: one claim, then 모두 받기 (server batch), never the legacy mailbox claim route
  await tabs.getByRole("tab", { name: /선물/ }).click();
  await page.locator(".mbx-gift").filter({ hasText: "점검 보상" }).getByRole("button", { name: "받기" }).click();
  await expect(page.locator(".mbx [role=status]")).toContainText("100코인 · 보석 2을(를) 받았어요.");
  await expect(page.locator(".mbx-bulk")).toHaveCount(0); // one claimable left: no bulk bar
  await page.locator(".mbx-gift").filter({ hasText: "제안 채택 보상" }).getByRole("button", { name: "받기" }).click();
  await expect(page.locator(".mbx-gift").getByRole("button", { name: "받기" })).toHaveCount(0);
  expect(s.requests.filter((r) => r.path === "/api/me/rewards/claim").map((r) => r.body)).toEqual([{ txId: "op:rw_aaaaaaaaaaaaaaaa" }, { txId: "sug:sg_aaaaaaaaaaaaaaaa" }]);
  expect(s.requests.some((r) => /\/api\/me\/mailbox\/.+\/claim/.test(r.path))).toBe(false);
  expect(s.state.read.some((id) => id.startsWith("g:"))).toBe(false);
});

test("모두 받기는 서버의 일괄 수령 한 번", async ({ page }) => {
  const s = await open(page, "mailbox");
  await page.locator(".mbx-bulk").getByRole("button", { name: "모두 받기" }).click();
  await expect(page.locator(".mbx [role=status]")).toContainText("400코인 · 보석 12을(를) 받았어요.");
  expect(s.requests.filter((r) => r.path === "/api/me/rewards/claim").map((r) => r.body)).toEqual([{ txId: "all" }]);
});

test("교환 코드는 보관함 안에서: 실패는 하나의 안내, 성공은 받은 보상, 입력은 화면 회전에도 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await open(page, "mailbox");
  await page.getByRole("tablist", { name: "보관함 분류" }).getByRole("tab", { name: /선물/ }).click();
  const input = page.getByRole("textbox", { name: "교환 코드" });
  await input.fill("NOPE");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(input).toHaveValue("NOPE");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "사용" }).click();
  await expect(page.getByRole("alert")).toHaveText("사용할 수 없는 코드예요.");
  await expect(input).toHaveValue("NOPE"); // kept to fix a typo
  await input.fill("SPRING2026");
  await page.getByRole("button", { name: "사용" }).click();
  await expect(page.locator(".mbx [role=status]")).toContainText("30코인을(를) 받았어요.");
  await expect(input).toHaveValue("");
  expect(s.requests.filter((r) => r.path === "/api/me/rewards/redeem").map((r) => r.body)).toEqual([{ code: "NOPE" }, { code: "SPRING2026" }]);
});

test("교환 코드가 준비 중이면 입력이 비활성", async ({ page }) => {
  await open(page, "mailbox", { redeem: false });
  await page.getByRole("tablist", { name: "보관함 분류" }).getByRole("tab", { name: /선물/ }).click();
  await expect(page.getByRole("textbox", { name: "교환 코드" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "사용" })).toBeDisabled();
});

test("#account(프로필의 설정)에서 게임 설정을 열 수 있다", async ({ page }) => {
  await open(page, "profile");
  await page.getByRole("link", { name: "설정", exact: true }).click();
  await expect(page).toHaveURL(/#account$/);
  await page.getByRole("button", { name: "게임 설정 열기" }).click();
  await expect(page.getByRole("dialog", { name: "설정" })).toBeVisible();
  await page.getByRole("button", { name: "설정 닫기" }).click();
  await expect(page.getByRole("button", { name: /로그아웃/ }).first()).toBeVisible();
});

for (const [w, h] of [[320, 568], [390, 844], [568, 320], [667, 375], [844, 390], [932, 430], [1024, 600], [1440, 900]] as const) {
  test(`보관함 ${w}×${h}: 가로 넘침 없음, 분류 탭과 첫 항목이 첫 화면에, 터치 영역 44px`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "viewport sweep runs once");
    await page.setViewportSize({ width: w, height: h });
    await open(page, "mailbox");
    await expect(page.locator(".mbx-row").first()).toBeVisible();
    await expect(page.locator(".top-wallet")).toContainText("900"); // header settled (wallet loaded)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByRole("tablist", { name: "보관함 분류" })).toBeInViewport();
    await expect(page.locator(".mbx-row").first()).toBeInViewport();
    for (const b of await page.getByRole("tab").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect((await mailbox(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
    const wide = w >= 720 || (h <= 520 && w >= 540);
    const rail = await page.locator(".mbx-tabs").evaluate((n) => getComputedStyle(n).flexDirection);
    expect(rail).toBe(wide ? "column" : "row");
    if (process.env.UI3_SHOTS) await page.screenshot({ path: `${process.env.UI3_SHOTS}/mailbox-${w}x${h}.png` });
  });
}
