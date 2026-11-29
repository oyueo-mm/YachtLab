import { expect, test, type Page } from "@playwright/test";

/**
 * NEXT-2 FEEDBACK — 제안 및 건의 against a MOCKED online server (no Worker, no account, no production data):
 * signed-out private bug report with the opt-in reproduction preview, the member bug form, and the layout at
 * MOBILE-2 landscape sizes (no horizontal overflow, two-column list on short wide screens).
 */
const SERVER = "http://127.0.0.1:8799";
const SESSION = "s1.u_AAAAAAAAAAAAAAAAAAAAAA." + "x".repeat(43);
type Sent = { path: string; body: Record<string, unknown> };

async function mock(page: Page, opts: { signedIn: boolean }) {
  const sent: Sent[] = [];
  if (opts.signedIn) await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), SESSION);
  await page.route(SERVER + "/**", async (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" } });
    const p = url.pathname;
    if (route.request().method() === "POST") sent.push({ path: p, body: JSON.parse(route.request().postData() ?? "{}") });
    if (p === "/api/auth/config") return json(200, { google: true });
    if (p === "/api/features") return json(200, { signIn: true, economy: true, feedback: true });
    if (p === "/api/bug-reports") return json(201, { id: "sg_abcdef0123456789" });
    if (p === "/api/suggestions" && route.request().method() === "POST") return json(201, { id: "sg_1111111111111111" });
    if (p === "/api/suggestions/sg_1111111111111111") return json(200, { suggestion: { id: "sg_1111111111111111", category: "bug", title: "굴리기 버튼", body: "버튼이 안 눌려요 정말로", status: "received", votes: 0, mine: true, author: "나", private: false, createdAt: Date.now(), updatedAt: Date.now(), answer: null, answeredAt: null, repro: { browser: "Chrome 131", page: "#play" } } });
    if (p === "/api/suggestions") return json(200, { total: 6, page: 0, pageSize: 20, items: Array.from({ length: 6 }, (_, i) => ({ id: "sg_aaaaaaaaaaaaaaa" + i, category: i % 2 ? "etc" : "uiux", title: "제안 " + i, body: "내용", status: i === 0 ? "done" : "received", votes: i, author: "테스터", private: false, createdAt: Date.now(), updatedAt: Date.now(), answer: null, answeredAt: null })) });
    if (p === "/api/suggestions/contributors") return json(200, { contributors: [] });
    if (p === "/api/me") return json(200, { profile: { userId: "u_AAAAAAAAAAAAAAAAAAAAAA", provider: "google", nickname: "나", createdAt: Date.UTC(2026, 10, 1) } });
    return json(404, { error: { code: "NOT_FOUND", message: "없는 주소입니다." } });
  });
  return sent;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("signed out: private bug report, reproduction info only after opt-in, exactly what the preview shows", async ({ page }) => {
  const sent = await mock(page, { signedIn: false });
  await page.goto(`./?online-server=${SERVER}#suggestions`);
  await expect(page.getByRole("heading", { name: "제안 및 건의" })).toBeVisible();
  await expect(page.getByRole("button", { name: "제안 쓰기" })).toHaveCount(0);
  await page.getByRole("button", { name: "로그인 없이 버그 제보" }).click();
  await expect(page.getByText("이름·이메일·연락처는 받지 않으니")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /이메일|연락처/ })).toHaveCount(0);
  await page.getByLabel("제목").fill("AI 대전 굴리기 버튼");
  await page.getByLabel("내용").fill("세 번째 굴림에서 버튼이 눌리지 않아요");
  // 1) without the box ticked nothing is attached
  await page.getByRole("button", { name: "제보 보내기" }).click();
  await expect(page.getByRole("heading", { name: "버그 제보가 접수됐어요" })).toBeVisible();
  await expect(page.locator(".sg [role=status]")).toContainText("ABCDEF01");
  expect(sent.at(-1)).toEqual({ path: "/api/bug-reports", body: { title: "AI 대전 굴리기 버튼", body: "세 번째 굴림에서 버튼이 눌리지 않아요" } });
  // 2) with the box ticked: the preview lists the fields and the request carries the same fields
  await page.getByRole("button", { name: "제안 및 건의로 돌아가기" }).click();
  await page.getByRole("button", { name: "로그인 없이 버그 제보" }).click();
  await page.getByLabel("제목").fill("온라인 방 오류");
  await page.getByLabel("내용").fill("방에 들어가면 오류 코드가 보여요");
  await page.getByLabel(/기기·화면 정보를 함께 보낼게요/).check();
  await page.getByLabel("문제가 생긴 화면").selectOption("#online");
  await page.getByLabel("게임 모드").selectOption("online-friend");
  await page.getByLabel("오류 코드(화면에 보였다면)").fill("room_not-found");
  const preview = page.locator(".sg-repro .sg-repro-list");
  await expect(preview).toContainText("ROOM_NOTFOUND");
  await expect(preview).toContainText("온라인 대전");
  await page.getByRole("button", { name: "제보 보내기" }).click();
  await expect(page.getByRole("heading", { name: "버그 제보가 접수됐어요" })).toBeVisible();
  const repro = sent.at(-1)!.body.repro as Record<string, string>;
  expect(repro).toMatchObject({ page: "#online", mode: "online-friend", error: "ROOM_NOTFOUND" });
  expect(repro.screen).toMatch(/^\d+x\d+(@[\d.]+x)?$/);
  expect(Object.keys(repro).every((k) => ["browser", "os", "screen", "build", "page", "mode", "error"].includes(k))).toBe(true);
  expect(JSON.stringify(sent)).not.toContain("online-server"); // never the URL
});

test("member: 기타 category, bug form with reproduction box, author sees what was attached", async ({ page }) => {
  const sent = await mock(page, { signedIn: true });
  await page.goto(`./?online-server=${SERVER}#suggestions`);
  await page.getByRole("button", { name: "제안 쓰기" }).click();
  await expect(page.getByLabel("분류").locator("option", { hasText: "기타 건의" })).toHaveCount(1);
  await expect(page.locator(".sg-repro")).toHaveCount(0);
  await page.getByLabel("분류").selectOption("bug");
  await page.getByLabel("제목").fill("굴리기 버튼");
  await page.getByLabel("내용").fill("버튼이 안 눌려요 정말로");
  await page.getByLabel(/기기·화면 정보를 함께 보낼게요/).check();
  await page.getByLabel("문제가 생긴 화면").selectOption("#play");
  await page.getByRole("button", { name: "등록" }).click();
  await expect(page.getByText("첨부한 재현 정보")).toBeVisible();
  expect(sent.at(-1)!.path).toBe("/api/suggestions");
  expect(sent.at(-1)!.body).toMatchObject({ category: "bug", repro: { page: "#play" } });
});

for (const [w, h] of [[568, 320], [844, 390], [932, 430], [1180, 820], [320, 568]] as const) {
  test(`layout ${w}x${h}: no horizontal overflow, list and forms usable`, async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "viewport set explicitly");
    await page.setViewportSize({ width: w, height: h });
    await mock(page, { signedIn: false });
    await page.goto(`./?online-server=${SERVER}#suggestions`);
    await expect(page.locator(".sg-list li")).toHaveCount(6);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    const cols = await page.locator(".sg-list").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(cols).toBe(w >= 760 && h <= 520 ? 2 : 1);
    await page.getByRole("button", { name: "로그인 없이 버그 제보" }).click();
    await page.getByLabel(/기기·화면 정보를 함께 보낼게요/).check();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "제보 보내기" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: "제보 보내기" })).toBeInViewport();
    if (w >= 720) {
      // two columns: the reproduction box sits beside the fields, not under them
      const fields = await page.locator(".sg-fields").boundingBox();
      const box = await page.locator(".sg-repro").boundingBox();
      expect(box!.x).toBeGreaterThan(fields!.x + fields!.width - 1);
    }
  });
}
