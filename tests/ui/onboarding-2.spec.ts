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

/** Plays the whole hands-on lesson (TUTORIAL-ACTION-1): goal → practice turn → scoreboard tour → pick the category ×5 → recap. */
async function completeLesson(scope: Locator) {
  // RULES-TUTORIAL-1: the goal page comes first, then the hands-on practice
  await expect(scope.getByRole("region", { name: "게임 목표" })).toBeVisible();
  await scope.getByRole("button", { name: "직접 해 볼게요" }).click();
  const practice = scope.getByRole("region", { name: "조작 연습" });
  await expect(scope.getByTestId("spotlight")).toBeVisible();
  const dice = practice.locator(".die-button");
  const roll = practice.locator(".roll-button");
  await roll.click();
  await dice.nth(0).click();
  await dice.nth(1).click();
  await dice.nth(1).click();
  await expect(dice.nth(1)).toHaveAttribute("aria-pressed", "false");
  await dice.nth(1).click();
  await roll.click();
  await practice.locator('[data-die-id="2"] .die-button').click();
  await roll.click();
  await practice.getByRole("button", { name: /헥사.*24점 기록/ }).click();
  await expect(practice.getByText("헥사 24점 기록 완료")).toBeVisible();
  // the finished practice moves on by itself to the scoreboard tour: tap each lit part of the real sheet
  await expect(scope.getByRole("region", { name: "점수판 알아보기" })).toBeVisible({ timeout: 8000 });
  for (const selector of ['tr[data-category="sixes"]', ".bonus-row", ".score-lower", ".total-row"]) {
    await scope.locator(`.scoreboard ${selector}`).first().click({ position: { x: 6, y: 6 } });
  }
  const options = scope.getByRole("group", { name: "기록할 칸" });
  await expect(options).toBeVisible({ timeout: 8000 });
  // Trial: a wrong pick explains, the right one waits for "다음 문제" so the reason can be read.
  const next = scope.getByRole("button", { name: /다음 문제|정리 보기/ });
  await options.getByRole("button", { name: /스몰 스트레이트/ }).click();
  await expect(scope.getByText(/아쉬워요/)).toBeVisible();
  await options.getByRole("button", { name: /라지 스트레이트/ }).click();
  await expect(scope.getByText(/정답이에요/)).toBeVisible();
  await next.click();
  await expect(scope.getByText("어느 칸에 기록할까요? (2/5)")).toBeVisible();
  await options.getByRole("button", { name: /풀 하우스/ }).click();
  await next.click();
  await expect(scope.getByText("어느 칸에 기록할까요? (3/5)")).toBeVisible();
  // a filled category cannot be used again
  await options.getByRole("button", { name: /요트/ }).click();
  await expect(scope.getByText(/이미 적은 칸은 다시 쓸 수 없어요/)).toBeVisible();
  await options.getByRole("button", { name: /포커/ }).click();
  await expect(options.getByRole("button", { name: /포커/ })).toContainText("30점");
  await next.click();
  await options.getByRole("button", { name: /요트/ }).click();
  await next.click();
  await expect(scope.getByText("어느 칸에 기록할까요? (5/5)")).toBeVisible();
  await options.getByRole("button", { name: /펜타/ }).click();
  await next.click();
  await expect(scope.getByRole("region", { name: "규칙 정리" })).toBeVisible();
  await scope.getByRole("button", { name: "게임 시작하기" }).click();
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
      await dialog.getByRole("button", { name: "직접 해 볼게요" }).click();
      await expect(dialog.getByRole("region", { name: "조작 연습" })).toBeVisible();
      await guest.reload();
      await expect(guest).toHaveURL(new RegExp(`room=${code}#online$`));
      await expect(welcome(guest).getByRole("region", { name: "조작 연습" })).toBeVisible();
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
    await openSettings(page);
    await page.getByRole("button", { name: "규칙 배우기 다시 보기" }).click();
    await expect(page).toHaveURL(/#learn$/);
    const lesson = page.locator(".onboarding-route");
    await lesson.getByRole("button", { name: "직접 해 볼게요" }).click();
    await expect(lesson.getByRole("region", { name: "조작 연습" })).toBeVisible();
    await lesson.getByRole("button", { name: /나가기/ }).click();
    await expect(page).toHaveURL(/#home$/);
    await page.goto("guide/");
    await page.getByRole("link", { name: "규칙 튜토리얼" }).first().click();
    await expect(page).toHaveURL(/#learn$/);
    await completeLesson(page.locator(".onboarding-route"));
    await expect(page).toHaveURL(/#home$/);
  });

  test("가로 휴대폰 화면에서도 환영과 연습 단계가 화면 안에 들어온다", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("#home");
    const dialog = welcome(page);
    await dialog.getByRole("button", { name: /처음이에요/ }).click();
    await dialog.getByRole("button", { name: "직접 해 볼게요" }).click();
    const practice = dialog.getByRole("region", { name: "조작 연습" });
    await expect(practice).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(391);
    await practice.locator(".roll-button").scrollIntoViewIfNeeded();
    await practice.locator(".roll-button").click();
    await expect(practice.locator(".die-button").nth(0)).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test("기존 사용자는 초대 링크와 홈에서 환영을 보지 않는다", async ({ page }) => {
  await page.goto(entry() + "&room=ABCDEF#online");
  await expect(page.getByText("초대 코드 ABCDEF")).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  await page.goto("#home");
  await expect(welcome(page)).toHaveCount(0);
});
