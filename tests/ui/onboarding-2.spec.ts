import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";
import { openSettings } from "./helpers";

/**
 * ONBOARDING-2 (D-470~D-474): first-visit welcome + rules lesson on every entry path.
 * REQUIRED regression: a brand-new browser opening a friend's invite URL learns (or skips) and then joins that room.
 */

let server: RunningOnlineServer;
test.beforeEach(async ({ baseURL }) => {
  server = await startOnlineServer({ port: 0, turnTimeoutMs: 120_000, dataDir: null, allowedOrigins: [new URL(baseURL!).origin] });
});
test.afterEach(async () => await server?.close());

const entry = () => `?online-server=${encodeURIComponent(server.url)}`;
const welcome = (page: Page) => page.locator("dialog.onboarding-dialog");

/** The host (a returning visitor: the default storage state) opens a friend room and returns its code. */
async function hostRoom(page: Page) {
  await page.goto(entry() + "#online");
  await page.getByRole("button", { name: "방 만들기", exact: true }).click();
  const lobby = page.getByRole("region", { name: "대기실" });
  const code = (await lobby.getByLabel("초대 코드", { exact: true }).innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  return { code, lobby };
}

/** A fresh browser profile: no storage at all, exactly like a friend opening the invite for the first time. */
async function freshGuest(browser: Browser, baseURL: string | undefined, page: Page) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 900 };
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport, reducedMotion: "reduce", hasTouch: viewport.width < 760, isMobile: viewport.width < 760 });
  return { context, guest: await context.newPage() };
}

/** Walks the whole rules lesson (RULES-TUTORIAL-2): goal → upper → lower → judge → practice → finish. */
async function completeLesson(scope: Locator) {
  const next = scope.getByRole("button", { name: "다음", exact: true });
  await expect(scope.getByRole("heading", { name: "12칸을 채워 총점이 높은 쪽이 이겨요" })).toBeVisible();
  await next.click();
  // upper: a row lights the dice behind it, the bonus pane shows 3 of each = 63
  await expect(scope.getByRole("heading", { name: /상단 6칸/ })).toBeVisible();
  await scope.getByRole("button", { name: /헥사/ }).click();
  await expect(scope.getByRole("status").filter({ hasText: "6×3 = 18" })).toBeVisible();
  await scope.getByRole("tab", { name: "63점 보너스" }).click();
  await expect(scope.getByText(/63점 이상이라 보너스/)).toBeVisible();
  await next.click();
  // lower: every category has a fitting example
  await expect(scope.getByRole("heading", { name: /하단 6칸/ })).toBeVisible();
  for (const name of ["포커", "풀 하우스", "스몰 스트레이트", "라지 스트레이트", "요트"]) await scope.getByRole("tab", { name }).click();
  await expect(scope.getByText("6/6개 확인")).toBeVisible();
  await next.click();
  // judge: several categories can fit; wrong answers are explained
  const judgeGroup = scope.getByRole("group", { name: "족보 선택" });
  for (const name of [/초이스/, /스몰 스트레이트/, /라지 스트레이트/]) await judgeGroup.getByRole("button", { name }).click();
  await scope.getByRole("button", { name: "확인", exact: true }).click();
  await expect(scope.getByText(/모두 맞았어요/)).toBeVisible();
  await scope.getByRole("button", { name: "다음 문제" }).click();
  await scope.getByRole("button", { name: "확인", exact: true }).click();
  await expect(scope.getByText(/아쉬워요/)).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await scope.getByRole("button", { name: "다음 문제" }).click();
    await scope.getByRole("button", { name: "확인", exact: true }).click();
  }
  await scope.getByRole("button", { name: "마치기" }).click();
  await scope.getByRole("button", { name: "다음 단계로" }).click();
  // practice: keep, one roll many cells, a used cell, a zero, the bonus
  await expect(scope.getByRole("heading", { name: /실전 판단/ })).toBeVisible();
  for (const id of [0, 1, 3]) await scope.locator(".rl-die").nth(id).click();
  await scope.getByRole("button", { name: "확인", exact: true }).click();
  await scope.getByRole("button", { name: "다음 상황" }).click();
  await scope.getByRole("button", { name: "다음 상황" }).click();
  const cells = scope.getByRole("list", { name: "점수판" });
  await cells.getByRole("button", { name: /요트/ }).click();
  await expect(scope.getByText(/이미 적은 칸은 다시 쓸 수 없어요/)).toBeVisible();
  await cells.getByRole("button", { name: /포커/ }).click();
  await expect(cells.getByRole("button", { name: /포커/ })).toContainText("30");
  await scope.getByRole("button", { name: "다음 상황" }).click();
  await scope.getByRole("list", { name: "점수판" }).getByRole("button", { name: /요트/ }).click();
  await scope.getByRole("button", { name: "다음 상황" }).click();
  await scope.getByRole("list", { name: "점수판" }).getByRole("button", { name: /펜타/ }).click();
  await expect(scope.getByText(/정답이에요/)).toBeVisible();
  await scope.getByRole("button", { name: "다음 단계로" }).click();
  await expect(scope.getByRole("region", { name: "규칙 정리" })).toBeVisible();
  await scope.locator(".rl-cta button").last().click();
}

test.describe("신규 브라우저 초대 링크 (필수 회귀)", () => {
  test("튜토리얼을 끝까지 마친 뒤 초대받은 방에 참가한다", async ({ page, browser, baseURL }) => {
    test.setTimeout(90_000);
    const { code, lobby } = await hostRoom(page);
    const { context, guest } = await freshGuest(browser, baseURL, page);
    const posts: string[] = [];
    try {
      await guest.goto(`${entry()}&room=${code}#online`);
      const dialog = welcome(guest);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(`초대받은 방 ${code}`)).toBeVisible();
      // Nothing joins behind the welcome: the invite screen is not mounted, the host still waits alone.
      await expect(guest.getByRole("button", { name: "입장하기" })).toHaveCount(0);
      guest.on("request", (request) => {
        if (request.method() !== "GET") posts.push(request.url());
      });
      await dialog.getByRole("button", { name: /처음이에요/ }).click();
      await completeLesson(dialog);
      // The lesson itself sent nothing to the server (no record, stat or reward).
      expect(posts).toEqual([]);
      await expect(dialog).toHaveCount(0);
      await expect(guest).toHaveURL(new RegExp(`room=${code}`));
      await expect(guest.getByText(`초대 코드 ${code}`)).toBeVisible();
      await guest.getByRole("button", { name: "입장하기", exact: true }).click();
      await expect(guest.getByRole("heading", { name: "대기실" })).toBeVisible();
      await expect(guest).toHaveURL(new RegExp(`room=${code}#online-room`));
      // Answered once: a reload in the room never asks again.
      await guest.reload();
      await expect(guest.getByRole("heading", { name: "대기실" })).toBeVisible();
      await expect(welcome(guest)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("중간에 새로고침해도 단계와 방 코드를 지키고, 건너뛰면 같은 방에 참가한다", async ({ page, browser, baseURL }) => {
    test.setTimeout(90_000);
    const { code } = await hostRoom(page);
    const { context, guest } = await freshGuest(browser, baseURL, page);
    try {
      await guest.goto(`${entry()}&room=${code}#online`);
      const dialog = welcome(guest);
      await dialog.getByRole("button", { name: /처음이에요/ }).click();
      await dialog.getByRole("button", { name: "다음", exact: true }).click();
      await expect(dialog.getByRole("heading", { name: /상단 6칸/ })).toBeVisible();
      await guest.reload();
      await expect(guest).toHaveURL(new RegExp(`room=${code}#online$`));
      await expect(welcome(guest).getByRole("heading", { name: /상단 6칸/ })).toBeVisible();
      await welcome(guest).getByRole("button", { name: /건너뛰고 방으로/ }).click();
      await expect(welcome(guest)).toHaveCount(0);
      await guest.getByRole("button", { name: "입장하기", exact: true }).click();
      await expect(guest.getByRole("heading", { name: "대기실" })).toBeVisible();
      await expect(guest).toHaveURL(new RegExp(`room=${code}#online-room`));
    } finally {
      await context.close();
    }
  });

  test("규칙을 아는 사용자는 바로 참가하고, 첫 오프라인 게임에서도 튜토리얼이 다시 뜨지 않는다", async ({ page, browser, baseURL }) => {
    const { code } = await hostRoom(page);
    const { context, guest } = await freshGuest(browser, baseURL, page);
    try {
      await guest.goto(`${entry()}&room=${code}#online`);
      await welcome(guest).getByRole("button", { name: /규칙을 알아요/ }).click();
      await guest.getByRole("button", { name: "입장하기", exact: true }).click();
      await expect(guest.getByRole("heading", { name: "대기실" })).toBeVisible();
      await guest.goto(entry() + "#play-setup");
      await guest.getByRole("button", { name: "게임 시작", exact: true }).click();
      await expect(guest.getByRole("region", { name: "게임 보드" })).toBeVisible();
      await expect(guest.getByRole("region", { name: "튜토리얼" })).toHaveCount(0);
      await expect(welcome(guest)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("튜토리얼 중 방장이 나가도 같은 방의 참가 화면으로 안전하게 돌아온다", async ({ page, browser, baseURL }) => {
    const { code, lobby } = await hostRoom(page);
    const { context, guest } = await freshGuest(browser, baseURL, page);
    try {
      await guest.goto(`${entry()}&room=${code}#online`);
      await welcome(guest).getByRole("button", { name: /처음이에요/ }).click();
      await lobby.getByRole("button", { name: /방 나가기/ }).click();
      await expect(page.getByRole("heading", { name: "대기실" })).toHaveCount(0);
      await welcome(guest).getByRole("button", { name: /건너뛰고 방으로/ }).click();
      // The room state is read only now (not when the link opened), so whatever the server says is current.
      await expect(guest.getByText(`초대 코드 ${code}`)).toBeVisible();
      await expect(guest).toHaveURL(new RegExp(`room=${code}`));
    } finally {
      await context.close();
    }
  });

  test("튜토리얼 중 방이 만료되면 건너뛴 뒤 안내와 다른 방 경로를 보여 준다", async ({ page, browser, baseURL }) => {
    const { context, guest } = await freshGuest(browser, baseURL, page);
    try {
      // A code the server does not know: the same answer as a room that expired while the guest was learning.
      await guest.goto(`${entry()}&room=ZZZZZZ#online`);
      await expect(welcome(guest).getByText("초대받은 방 ZZZZZZ")).toBeVisible();
      await welcome(guest).getByRole("button", { name: /처음이에요/ }).click();
      await welcome(guest).getByRole("button", { name: /건너뛰고 방으로/ }).click();
      await expect(guest.getByRole("alert")).toContainText("방을 찾을 수 없어요");
      await expect(guest.getByRole("button", { name: "입장하기" })).toHaveCount(0);
      await guest.getByRole("button", { name: "다른 방 만들기 · 코드로 입장" }).click();
      await expect(guest.getByRole("button", { name: "방 만들기", exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test.describe("ONBOARDING-2 후속 (D-475·D-476)", () => {
  test("환영 중 홈으로 돌아갔다가 건너뛰어도 초대받은 방 참가 화면으로 돌아온다", async ({ page, browser, baseURL }) => {
    const { code } = await hostRoom(page);
    const { context, guest } = await freshGuest(browser, baseURL, page);
    try {
      await guest.goto(entry() + "#home");
      await expect(welcome(guest)).toBeVisible();
      await guest.goto(`${entry()}&room=${code}#online`);
      await expect(welcome(guest).getByText(`초대받은 방 ${code}`)).toBeVisible();
      await guest.goBack();
      await expect(guest).toHaveURL(/#home$/);
      await expect(guest).not.toHaveURL(/room=/);
      // Still remembered on the home screen (same tab), and the way out leads back to that invite.
      await expect(welcome(guest).getByText(`초대받은 방 ${code}`)).toBeVisible();
      await welcome(guest).getByRole("button", { name: /처음이에요/ }).click();
      await welcome(guest).getByRole("button", { name: /건너뛰고 방으로/ }).click();
      await expect(welcome(guest)).toHaveCount(0);
      await expect(guest).toHaveURL(new RegExp(`room=${code}#online$`));
      await guest.getByRole("button", { name: "입장하기", exact: true }).click();
      await expect(guest.getByRole("heading", { name: "대기실" })).toBeVisible();
      await expect(guest).toHaveURL(new RegExp(`room=${code}#online-room`));
    } finally {
      await context.close();
    }
  });

  test("이전 방문 기록(로그인·참가한 방·경기 기록)이 있는 브라우저는 환영을 띄우지 않는다", async ({ browser, baseURL }) => {
    for (const [key, value, shown] of [
      ["yachtlab.session.v1", JSON.stringify({ id: "acct" }), false],
      ["yachtlab.online.seats", JSON.stringify({ ABCDEF: { code: "ABCDEF" } }), false],
      ["yachtlab.records.v1", JSON.stringify([{ id: 1 }]), false],
      // An empty list is not activity: a new visitor still gets the welcome.
      ["yachtlab.online.seats", "{}", true],
    ] as const) {
      const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, reducedMotion: "reduce" });
      try {
        const guest = await context.newPage();
        await guest.addInitScript(([k, v]) => {
          if (sessionStorage.getItem("seeded")) return;
          sessionStorage.setItem("seeded", "1");
          localStorage.setItem("yachtlab.visited.v1", "new");
          localStorage.setItem(k, v);
        }, [key, value]);
        await guest.goto("#home");
        await expect(guest.locator(".main")).toBeVisible();
        if (shown) await expect(welcome(guest)).toBeVisible();
        else {
          await guest.waitForTimeout(300);
          await expect(welcome(guest)).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    }
  });
});

test.describe("최초 방문 환영과 규칙 다시 보기", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const [path, label] of [["#home", "홈"], ["#play-setup", "AI 대전"], ["#solo", "1인 플레이"], ["#pvp-setup", "오프라인 대전"], ["#online", "온라인"]] as const) {
    test(`${label} 첫 진입에서 경험 여부를 묻고 한 번만 묻는다`, async ({ page }) => {
      await page.goto((path === "#online" ? entry() : "") + path);
      const dialog = welcome(page);
      await expect(dialog.getByText("요트다이스를 해 본 적 있나요?")).toBeVisible();
      const box = (await dialog.boundingBox())!;
      const viewport = page.viewportSize()!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      await dialog.getByRole("button", { name: /규칙을 알아요/ }).click();
      await expect(dialog).toHaveCount(0);
      await page.reload();
      await expect(page.locator(".main")).toBeVisible();
      await expect(welcome(page)).toHaveCount(0);
    });
  }

  test("온라인(빠른 매칭·친구 대전) 화면은 환영 뒤에 열리고, 연습은 기록·경제 요청을 보내지 않는다", async ({ page }) => {
    await page.goto(entry() + "#online");
    const dialog = welcome(page);
    await expect(dialog).toBeVisible();
    await expect(page.locator(".online-entry")).toHaveCount(0);
    const posts: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") posts.push(request.url());
    });
    const before = await page.evaluate(() => Object.keys(localStorage).sort());
    await dialog.getByRole("button", { name: /처음이에요/ }).click();
    await completeLesson(dialog);
    await expect(dialog).toHaveCount(0, { timeout: 8000 });
    expect(posts).toEqual([]);
    const after = await page.evaluate(() => Object.keys(localStorage).sort());
    // Only the answer itself is stored (no game record, offline result queue or wallet entry).
    expect(after.filter((key) => !before.includes(key))).toEqual(["yachtlab.tutorial-outcome.v1"]);
    // The online screen opens only now (the local test server has the friend tab only).
    await expect(page.getByRole("button", { name: "방 만들기", exact: true })).toBeVisible();
  });

  test("관전 링크에서는 환영을 띄우지 않는다", async ({ page }) => {
    await page.goto(entry() + "&watch=ABCDEF&k=x#spectate");
    await expect(page.locator(".page-spectate")).toBeVisible();
    await expect(welcome(page)).toHaveCount(0);
  });

  test("설정과 규칙 페이지에서 튜토리얼을 다시 실행할 수 있다", async ({ page }) => {
    await page.goto("#home");
    await welcome(page).getByRole("button", { name: /규칙을 알아요/ }).click();
    await openSettings(page, "도움말");
    await page.getByRole("button", { name: "규칙 배우기 다시 보기" }).click();
    await expect(page).toHaveURL(/#learn$/);
    const lesson = page.locator(".onboarding-route");
    await expect(lesson.getByRole("heading", { name: "12칸을 채워 총점이 높은 쪽이 이겨요" })).toBeVisible();
    await lesson.getByRole("button", { name: /나가기/ }).click();
    await expect(page).toHaveURL(/#home$/);
    await page.goto("guide/");
    await page.getByRole("link", { name: "규칙 튜토리얼" }).first().click();
    await expect(page).toHaveURL(/#learn$/);
    await completeLesson(page.locator(".onboarding-route"));
    await expect(page).toHaveURL(/#home$/);
  });

  /** Privacy requirements (OWNER 12-22): the usage-statistics question closes the welcome, equal answers, nothing preselected, nothing stored before an answer. */
  test.describe("이용 통계 동의 질문", () => {
    test.beforeEach(async ({ page }) => {
      await page.route(/\/api\/features/, async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), playStats: true } });
      });
    });
    const consent = (page: Page) => page.evaluate(() => localStorage.getItem("yachtlab.statsConsent.v1"));
    async function leaveWelcome(page: Page) {
      await page.goto(entry() + "#home");
      const dialog = welcome(page);
      await dialog.getByRole("button", { name: /처음이에요/ }).click();
      return dialog;
    }
    test("선택 전에는 아무것도 저장되지 않고, 두 답은 같은 모양이며, 나중에를 고르면 미결정으로 남는다", async ({ page }) => {
      const dialog = await leaveWelcome(page);
      await expect(dialog.getByRole("heading", { name: "이용 통계 보내기" })).toBeVisible();
      expect(await consent(page)).toBeNull();
      const accept = dialog.getByRole("button", { name: "14세 이상이며 동의" });
      const decline = dialog.getByRole("button", { name: "동의 안 함" });
      expect(await accept.getAttribute("class")).toBe(await decline.getAttribute("class"));
      const [a, d] = [(await accept.boundingBox())!, (await decline.boundingBox())!];
      expect(Math.abs(a.width - d.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(a.height - d.height)).toBeLessThanOrEqual(1);
      await expect(accept).not.toHaveAttribute("aria-pressed", /.+/);
      await dialog.getByRole("button", { name: "나중에 정할게요" }).click();
      // the lesson goes on with stage 1; leaving it later shows no second question, and the home card stays away this session
      await expect(dialog.getByRole("heading", { name: "이용 통계 보내기" })).toHaveCount(0);
      await dialog.getByRole("button", { name: "건너뛰기", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      expect(await consent(page)).toBeNull();
      await expect(page.getByRole("dialog", { name: "이용 통계 보내기" })).toHaveCount(0);
    });
    test("동의 안 함은 거부로 기록하고 다시 묻지 않는다", async ({ page }) => {
      const dialog = await leaveWelcome(page);
      await dialog.getByRole("button", { name: "동의 안 함" }).click();
      await expect(dialog.getByRole("heading", { name: "이용 통계 보내기" })).toHaveCount(0);
      expect(await consent(page)).toBe("declined");
      await dialog.getByRole("button", { name: "건너뛰기", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole("dialog", { name: "이용 통계 보내기" })).toHaveCount(0);
    });
    test("홈의 질문 카드가 떠 있어도 페이지 끝의 링크까지 올려서 누를 수 있다", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
      await page.setViewportSize({ width: 390, height: 620 });
      await page.goto(entry() + "#home");
      const card = page.getByRole("dialog", { name: "이용 통계 보내기" });
      await expect(card).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      // both answers look alike: neither is pushed on the player
      const looks = await card.locator(".stats-consent-actions button").evaluateAll((list) => list.map((b) => { const c = getComputedStyle(b); return [c.backgroundColor, c.color, c.fontWeight, c.fontSize].join(); }));
      expect(new Set(looks).size).toBe(1);
      const lowest = await page.locator("main.page-home").evaluate((main) => Math.max(...[...main.querySelectorAll("a, button")].filter((e) => !e.closest(".stats-consent")).map((e) => e.getBoundingClientRect().bottom)));
      expect(lowest).toBeLessThanOrEqual((await card.boundingBox())!.y);
      await card.getByRole("button", { name: "동의 안 함" }).click();
      await expect(page.locator("html[data-notice-space]")).toHaveCount(0);
    });
    test("넓은 화면의 질문 카드는 글이 좁은 칸에 몰리지 않는다", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
      for (const size of [{ width: 1440, height: 900 }, { width: 844, height: 390 }]) {
        await page.setViewportSize(size);
        await page.goto("about:blank");
        await page.goto(entry() + "#home");
        const card = page.getByRole("dialog", { name: "이용 통계 보내기" });
        await expect(card).toBeVisible();
        expect((await card.locator("p").boundingBox())!.width).toBeGreaterThan(360);
        expect((await card.boundingBox())!.height).toBeLessThan(160);
      }
    });
    test("규칙을 안다고 답해도 떠나기 전에 한 번 묻는다", async ({ page }) => {
      await page.goto(entry() + "#home");
      const dialog = welcome(page);
      await dialog.getByRole("button", { name: /규칙을 알아요/ }).click();
      await expect(dialog.getByRole("heading", { name: "이용 통계 보내기" })).toBeVisible();
      await dialog.getByRole("button", { name: "14세 이상이며 동의" }).click();
      await expect(dialog).toHaveCount(0);
      expect(await consent(page)).toBe("granted");
    });
  });

  for (const [name, width, height] of [["가로 휴대폰", 844, 390], ["세로 휴대폰", 375, 667], ["작은 휴대폰", 320, 568], ["노트북", 1366, 650]] as const) {
    test(`${name} 화면(${width}×${height})에서 모든 학습 단계가 화면 안에 들어온다`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("#home");
      const dialog = welcome(page);
      await dialog.getByRole("button", { name: /처음이에요/ }).click();
      for (let stage = 1; stage <= 6; stage++) {
        await expect(dialog.locator(".onboarding-steps li[data-state='current']")).toContainText(["게임 목표", "상단 족보", "하단 족보", "족보 판단", "실전 판단", "정리"][stage - 1]);
        const box = (await dialog.boundingBox())!;
        expect(box.y + box.height, `stage ${stage} bottom`).toBeLessThanOrEqual(height + 1);
        expect(box.x, `stage ${stage} left`).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, `stage ${stage} right`).toBeLessThanOrEqual(width + 1);
        const overflow = await dialog.locator(".onboarding-body").evaluate((node) => node.scrollWidth - node.clientWidth);
        expect(overflow, `stage ${stage} horizontal overflow`).toBeLessThanOrEqual(1);
        // nothing inside a card or row may be wider than its own box (clipped content does not move the body's scrollWidth)
        const inner = await dialog.locator(".onboarding-body *").evaluateAll((nodes) => nodes
          .filter((node) => node.scrollWidth - node.clientWidth > 1 && node.clientWidth > 2 && getComputedStyle(node).display !== "inline" && !(node as HTMLElement).closest("svg") && node.tagName !== "svg" && !node.classList.contains("sr-only"))
          .map((node) => `${node.tagName}.${(node as HTMLElement).className}:${node.scrollWidth}>${node.clientWidth}`));
        expect(inner, `stage ${stage} inner overflow`).toEqual([]);
        if (stage < 6) await dialog.getByRole("button", { name: new RegExp(`^${stage + 1}단계`) }).click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
});

/** OWNER: explanation and example on one screen. Each stage's core content and the nav buttons are visible without scrolling. */
test.describe("한 화면 안에서 보이기", () => {
test.use({ storageState: { cookies: [], origins: [] } });
for (const [name, width, height] of [["가로 휴대폰", 844, 390], ["노트북", 1366, 650], ["세로 휴대폰", 375, 667]] as const) {
  test(`${name}(${width}×${height}): 단계별 핵심 내용과 이동 버튼이 스크롤 없이 보인다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("#home");
    const dialog = welcome(page);
    await dialog.getByRole("button", { name: /처음이에요/ }).click();
    const noScroll = async (label: string) => {
      await page.waitForTimeout(150);
      const body = await dialog.locator(".onboarding-body").evaluate((node) => ({ over: node.scrollHeight - node.clientHeight, bottom: node.getBoundingClientRect().bottom }));
      expect(body.over, `${label}: content needs scrolling`).toBeLessThanOrEqual(1);
      const nav = (await dialog.locator(".onboarding-nav").boundingBox())!;
      expect(nav.y + nav.height, `${label}: nav inside viewport`).toBeLessThanOrEqual(height + 1);
    };
    const stage = (n: number) => dialog.getByRole("button", { name: new RegExp(`^${n}단계`) }).click();
    await noScroll("1 목표");
    await stage(2);
    await noScroll("2 상단");
    await dialog.getByRole("tab", { name: "63점 보너스" }).click();
    await noScroll("2 보너스");
    await stage(3);
    for (const category of ["초이스", "포커", "풀 하우스", "스몰 스트레이트", "라지 스트레이트", "요트"]) {
      await dialog.getByRole("tab", { name: category }).click();
      await noScroll(`3 ${category}`);
    }
    await stage(4);
    await noScroll("4 판단");
    await dialog.getByRole("group", { name: "족보 선택" }).getByRole("button", { name: /초이스/ }).click();
    await dialog.getByRole("button", { name: "확인", exact: true }).click();
    await noScroll("4 해설");
    await stage(5);
    await noScroll("5 킵");
    await stage(6);
    await noScroll("6 정리");
  });
}
});

/** #learn is the page route of the same lesson (settings → 규칙 배우기): every stage and every tab fits without inner scrolling, in a long-text language too. */
for (const lang of ["ko", "de", "fr", "ja"]) {
  for (const [width, height] of [[844, 390], [667, 375], [1366, 650]] as const) {
    test(`#learn ${lang} ${width}×${height}: 모든 단계·탭이 스크롤 없이 보인다`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(`?lang=${lang}#learn`);
      const steps = page.locator(".onboarding-steps li button");
      await expect(steps).toHaveCount(6);
      const tooTall: string[] = [];
      for (let stage = 0; stage < 6; stage++) {
        await steps.nth(stage).click();
        const tabs = page.locator(".onboarding-body [role=tab]");
        const count = await tabs.count();
        for (let tab = 0; tab < Math.max(count, 1); tab++) {
          if (count) await tabs.nth(tab).click();
          await page.waitForTimeout(80);
          const over = await page.locator(".onboarding-body").evaluate((node) => node.scrollHeight - node.clientHeight);
          if (over > 1) tooTall.push(`stage ${stage + 1} tab ${tab}: +${over}px`);
          const wide = await page.locator(".onboarding-body").evaluate((node) => node.scrollWidth - node.clientWidth);
          if (wide > 1) tooTall.push(`stage ${stage + 1} tab ${tab}: wider by ${wide}px`);
        }
      }
      expect(tooTall).toEqual([]);
    });
  }
}

test("기존 사용자는 초대 링크와 홈에서 환영을 보지 않는다", async ({ page }) => {
  await page.goto(entry() + "&room=ABCDEF#online");
  await expect(page.getByText("초대 코드 ABCDEF")).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  await page.goto("#home");
  await expect(welcome(page)).toHaveCount(0);
});

test.describe("레슨 디자인 비교(연구실 선택)", () => {
  test("기본은 A안이고, B·C안은 모든 단계가 화면 안에 들어온다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("#learn");
    await expect(page.locator(".onboarding")).toHaveAttribute("data-design", "a");
    await expect(page.locator(".rl-felt")).toHaveCount(0);
    for (const design of ["b", "c"]) {
      await page.evaluate((d) => localStorage.setItem("yachtlab.lesson-design.v1", d), design);
      for (const [w, h] of [[390, 844], [844, 390], [1366, 650]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.goto("#home");
        await page.goto("#learn");
        await expect(page.locator(".onboarding")).toHaveAttribute("data-design", design);
        const steps = page.locator(".onboarding-steps button");
        for (let stage = 0; stage < 6; stage++) {
          await steps.nth(stage).click();
          const tabs = page.locator(".onboarding-body [role=tab]");
          const count = await tabs.count();
          for (let tab = 0; tab < Math.max(count, 1); tab++) {
            if (count) await tabs.nth(tab).click();
            await page.waitForTimeout(60);
            const [v, hz] = await page.locator(".onboarding-body").evaluate((n) => [n.scrollHeight - n.clientHeight, n.scrollWidth - n.clientWidth]);
            expect.soft(hz, `${design} ${w}x${h} stage ${stage + 1} tab ${tab} horizontal`).toBeLessThanOrEqual(1);
            // vertical scroll is allowed on tall-content stages in portrait; landscape and laptop must fit
            if (w > h) expect.soft(v, `${design} ${w}x${h} stage ${stage + 1} tab ${tab} vertical`).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });
});

test.describe("튜토리얼 단계 통계(동의한 기기만)", () => {
  const seed = (consent: "granted" | "declined") => ({
    cookies: [],
    origins: [{ origin: "http://127.0.0.1:5173", localStorage: [
      { name: "yachtlab.statsConsent.v1", value: consent },
      { name: "yachtlab.settings.v1", value: JSON.stringify({ usageStats: consent === "granted" }) },
      { name: "yachtlab.playstats.v1", value: JSON.stringify({ enabled: true, first: null, lastVisit: null, pending: {}, inflight: null, inflightAt: 0, lastFlush: 0 }) },
    ] }],
  });
  const counts = (page: Page) => page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("yachtlab.playstats.v1") ?? "{}") as { pending?: Record<string, Record<string, number>> };
    const all: Record<string, number> = {};
    for (const day of Object.values(raw.pending ?? {})) for (const [k, v] of Object.entries(day)) if (/^(tutorial\.step|feature)\|/.test(k) && /tutorial/.test(k)) all[k] = (all[k] ?? 0) + v;
    return all;
  });

  test("동의한 기기는 단계 1~6과 시작·완료가 한 번씩만 센다", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, storageState: seed("granted") });
    const page = await ctx.newPage();
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false })); // automated browsers are excluded from statistics on purpose
    await page.goto("#learn");
    const steps = page.locator(".onboarding-steps button");
    for (let i = 0; i < 6; i++) { await steps.nth(i).click(); await page.waitForTimeout(60); }
    for (let i = 0; i < 6; i++) { await steps.nth(i).click(); await page.waitForTimeout(30); } // going back and forth must not count again
    const c = await counts(page);
    for (let n = 1; n <= 6; n++) expect(c[`tutorial.step|${n}`], `step ${n}`).toBe(1);
    expect(c["feature|tutorial.start|guest"] ?? c["feature|tutorial.start|member"]).toBe(1);
    expect(c["feature|tutorial.finish|guest"] ?? c["feature|tutorial.finish|member"]).toBeUndefined(); // walking through is not finishing
    await steps.nth(5).click();
    await page.getByRole("button", { name: /나중에 할게요|Maybe later/ }).click();
    const done = await counts(page);
    expect(done["feature|tutorial.finish|guest"] ?? done["feature|tutorial.finish|member"]).toBe(1);
    await ctx.close();
  });

  test("동의하지 않은 기기는 아무것도 세지 않는다", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, storageState: seed("declined") });
    const page = await ctx.newPage();
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
    await page.goto("#learn");
    const steps = page.locator(".onboarding-steps button");
    for (let i = 0; i < 6; i++) { await steps.nth(i).click(); await page.waitForTimeout(60); }
    expect(await counts(page)).toEqual({});
    await ctx.close();
  });
});
