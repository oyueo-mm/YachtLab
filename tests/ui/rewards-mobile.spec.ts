import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * MOBILE-REWARD (D-255~257): the #rewards page on phones (portrait 320–430px, low landscape), tablet and PC.
 * Same mocked server shapes as tests/ui/rewards.spec.ts; this file checks layout only — no amounts change.
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const H = { "access-control-allow-origin": "*" };
const REWARDS = [[10, 0], [10, 0], [15, 0], [15, 0], [20, 0], [20, 0], [60, 3]].map(([coins, gems]) => ({ coins, gems }));
const MILESTONES = [[3, 30, 0], [7, 60, 2], [14, 100, 3], [30, 200, 5, "title.streak30"], [100, 400, 10, "title.streak100"], [180, 500, 15], [365, 1000, 30, "title.streak365"]] as const;
const grant = (i: number, label: string, coins: number, gems: number, status = "inboxed", expiresAt: number | null = null) =>
  ({ txId: `tx${i}`, source: "suggestion", coins, gems, items: [], label, status, createdAt: i, expiresAt });

function server(inbox: boolean) {
  const state = { claimedToday: false, claimed: 2, inbox: inbox ? [grant(1, "제안 채택 보상", 300, 10), grant(2, "점검 보상 (아주 긴 이름이 붙은 보상이라도 줄이 바뀌어야 해요)", 100, 0, "inboxed", Date.now() + 7 * 86_400_000), grant(3, "주간 연승 5연승 보상", 15, 0)] : [] };
  let gets = 0;
  const view = (granted?: unknown[]) => ({
    status: {
      enabled: true, policy: "C5-CORE@1", serverTime: Date.now(), day: 1, week: 1,
      attendance: { claimedToday: state.claimedToday, claimed: state.claimed, cycle: 1, total: 9, rewards: REWARDS, nextResetAt: Date.now() + 3600_000 },
      activity: { current: 5, best: 9, activeToday: true, broken: false, restPerWeek: 1, restLeft: 1, milestones: MILESTONES.map(([days, coins, gems, title]) => ({ days, coins, gems, ...(title ? { title } : {}), paid: days <= 3 })) },
      weeklyStreak: { current: 4, best: 4, paidCoins: 15, nextResetAt: Date.now() + 86_400_000, tiers: [{ streak: 3, coins: 15, paid: true }, { streak: 5, coins: 30, paid: false }, { streak: 8, coins: 50, paid: false }] },
    },
    inbox: state.inbox, history: [grant(4, "출석 2일차", 10, 0, "granted"), grant(5, "연속 활동 3일", 30, 0, "claimed")], redeem: true, wallet: { coins: 900, gems: 20 },
    ...(granted ? { granted } : {}),
  });
  const handle = async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...H, "access-control-allow-headers": "content-type, authorization" } });
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(body) });
    if (url.pathname === "/api/me/rewards") { gets++; return json(200, view()); }
    if (url.pathname === "/api/me/rewards/attendance") {
      const r = REWARDS[state.claimed];
      state.claimed++;
      state.claimedToday = true;
      return json(200, view([{ ...grant(9, "출석 3일차", r.coins, r.gems, "granted") }]));
    }
    return json(404, { error: { code: "NOT_FOUND", message: "없음" } });
  };
  return { handle, gets: () => gets };
}
async function open(page: Page, { inbox = true } = {}) {
  const s = server(inbox);
  await page.route(SERVER + "/**", s.handle);
  await page.addInitScript((v) => localStorage.setItem("yachtlab.session.v1", v), SESSION);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#rewards`);
  await expect(page.getByRole("list", { name: "출석 보상" })).toBeVisible();
  return s;
}
/** No sideways scroll, nothing inside the page sticking out past the screen edge, and 44px touch targets. */
async function layout(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector(".rewards-page")!;
    const out = [...root.querySelectorAll("*")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 0.5 || r.left < -0.5);
    }).map((e) => e.className || e.tagName);
    const small = [...root.querySelectorAll("button, input, summary")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height < 44;
    }).map((e) => (e.textContent || e.getAttribute("placeholder") || "").trim());
    return { scroll: document.documentElement.scrollWidth - innerWidth, out, small };
  });
}

const SIZES: [string, number, number][] = [
  ["320 세로", 320, 568], ["375 세로", 375, 667], ["390 세로", 390, 844], ["430 세로", 430, 932],
  ["낮은 가로 568", 568, 320], ["가로 667", 667, 375], ["가로 844", 844, 390], ["태블릿", 820, 1180], ["PC", 1440, 900],
];
for (const [name, width, height] of SIZES) {
  test(`${name}: 가로 넘침·잘림 없음, 터치 영역 44px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    for (const d of await page.locator(".rewards-page details").all()) await d.evaluate((e) => ((e as HTMLDetailsElement).open = true));
    const m = await layout(page);
    expect(m.scroll).toBeLessThanOrEqual(0);
    expect(m.out).toEqual([]);
    expect(m.small).toEqual([]);
  });
}

test("받을 수 있는 것이 먼저: 출석 버튼은 첫 화면, 보상함은 출석 바로 아래, 긴 규칙과 먼 이정표는 접힘", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByRole("button", { name: /오늘 출석 받기/ })).toBeInViewport();
  const order = await page.locator(".rw-grid > section h2").allTextContents();
  expect(order[0]).toMatch(/^출석/);
  expect(order[1]).toMatch(/보상함/);
  await expect(page.getByText("받을 수 있어요")).toBeVisible();
  // only the next two milestones on screen, the rest and the rules folded
  await expect(page.getByRole("list", { name: "연속 활동 이정표" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("list", { name: "전체 연속 활동 이정표" })).toBeHidden();
  await expect(page.getByText(/끝까지 마친 서버 경기/)).toBeHidden();
  await page.locator(".rw-act .rw-rules summary").click();
  await expect(page.getByText(/끝까지 마친 서버 경기/)).toBeVisible();
});

test("보상함이 비면 아래로 내려가고 출석을 받은 뒤 결과 안내가 화면에 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, { inbox: false });
  const order = await page.locator(".rw-grid > section h2").allTextContents();
  expect(order.findIndex((t) => t.includes("보상함"))).toBeGreaterThan(1);
  await page.getByRole("button", { name: /오늘 출석 받기 · 15코인/ }).click();
  await page.mouse.wheel(0, 600);
  await expect(page.getByRole("status").filter({ hasText: "15코인을(를) 받았어요." })).toBeInViewport();
  await expect(page.getByText("오늘 완료")).toBeAttached();
});

test("화면을 돌려도 다시 불러오지 않고 입력과 펼침 상태가 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await open(page);
  const before = s.gets();
  await page.getByRole("textbox", { name: "교환 코드" }).fill("SPRING");
  await page.getByText(/전체 이정표 7개/).click();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".rw-grid")).toHaveCSS("grid-template-columns", /px .*px/);
  await expect(page.getByRole("textbox", { name: "교환 코드" })).toHaveValue("SPRING");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("textbox", { name: "교환 코드" })).toHaveValue("SPRING");
  await expect(page.getByRole("list", { name: "전체 연속 활동 이정표" })).toBeVisible();
  expect(s.gets()).toBe(before);
});
