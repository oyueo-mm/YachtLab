import { returningVisitorState } from "./visitor";
import { expect, test, type BrowserContext, type FrameLocator, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * TEST-LAB-1: the 온라인 테스트 연구실 against the LOCAL lab Worker (wrangler dev with worker/wrangler.lab.toml — the same
 * isolated Worker that is deployed, nothing external). One browser page plays several seats of a real online match through the console:
 * every seat is the real app page in an iframe with its own storage and WebSocket.
 */
const KEY = "lab-test-key-0123456789-abcdefgh";
let worker: LocalWorker;
let context: BrowserContext | null = null;
test.beforeAll(async ({}, testInfo) => {
  if (testInfo.project.name === "mobile") return;
  test.setTimeout(120_000);
  worker = await startLocalWorker({ LAB_KEY: KEY, ALLOWED_ORIGINS: "http://127.0.0.1:5173", MAX_ROOMS: "6", DAILY_ROOM_LIMIT: "60", CREATE_PER_MINUTE: "100", JOIN_PER_MINUTE: "500" }, { config: "worker/wrangler.lab.toml" });
});
test.afterEach(async () => {
  await context?.close().catch(() => undefined);
  context = null;
});
test.afterAll(async () => {
  await worker?.stop();
});

const consoleUrl = () => `?online-server=${encodeURIComponent(worker.url)}#test-lab`;
async function openConsole(browser: import("@playwright/test").Browser, viewport = { width: 1280, height: 900 }, mobile = false) {
  context = await browser.newContext({ storageState: returningVisitorState(), viewport, isMobile: mobile, hasTouch: mobile, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(consoleUrl());
  await page.getByLabel("연구실 키").fill(KEY);
  await page.getByRole("button", { name: "연결", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "참가자 수" })).toBeVisible();
  return page;
}
const seat = (page: Page, n: number): FrameLocator => page.frameLocator(`iframe[title="참가자 ${n} 화면"]`);
const pick = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^P${n}`) }).click();

/** My turn in this round: roll once, then record the first quick pick (or the first open category). */
async function playRound(f: FrameLocator) {
  const roll = f.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 20_000 });
  await roll.click();
  await expect(f.locator(".board-top b")).toHaveText("1");
  await expect(async () => {
    const quick = f.getByRole("group", { name: "추천 점수 바로 기록" }).getByRole("button").first();
    if (await quick.isVisible()) await quick.click();
    else if (await f.locator(".multi-scores .score-option").first().isVisible()) await f.locator(".multi-scores .score-option").first().click();
    else {
      await f.getByRole("button", { name: "점수판 열기" }).click();
      await f.locator(".mobile-quick-score .mobile-quick-score-button").first().click();
    }
    await expect(f.locator(".board-top b")).toHaveText("0", { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

test("연구실 키가 없거나 틀리면 막히고, 맞으면 설정 화면이 열린다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  context = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(consoleUrl());
  await page.getByLabel("연구실 키").fill("wrong-key-wrong-key-wrong-key-0000");
  await page.getByRole("button", { name: "연결", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("키가 맞지 않아요");
  await page.getByLabel("연구실 키").fill(KEY);
  await page.getByRole("button", { name: "연결", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "참가자 수" })).toBeVisible();
});

test("소켓도 연구실 키가 있어야 열린다(관전 포함): 키 없음·틀림은 401, 맞는 키는 방 확인 단계(없는 방 404)까지 간다", async ({ request }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  const headers = { origin: "http://127.0.0.1:5173", upgrade: "websocket", connection: "Upgrade", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };
  const status = async (query: string) => (await request.get(`${worker.url}/ws/ABC234${query}`, { headers, failOnStatusCode: false })).status();
  expect(await status("")).toBe(401);
  expect(await status("?lk=wrong-key-wrong-key-wrong-key-0000")).toBe(401);
  expect(await status(`?lk=${encodeURIComponent(KEY)}`)).toBe(404);
});

test("3인 동시 진행: 한 사람이 세 자리를 전환하며 실제 서버 대전을 끝까지 하고, 두 자리는 자동 진행으로 돌린다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(240_000);
  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "3명" }).click();
  await page.getByRole("radio", { name: "동시" }).click();
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  // every seat is a separate real page; the host's lobby is the real 대기실
  await expect(seat(page, 1).getByRole("heading", { name: "대기실" })).toBeVisible({ timeout: 20_000 });
  await expect(seat(page, 1).getByText("참가자 3 / 3명")).toBeVisible();
  await pick(page, 2);
  await seat(page, 2).getByRole("button", { name: "준비 완료" }).click();
  await pick(page, 3);
  await seat(page, 3).getByRole("button", { name: "준비 완료" }).click();
  await pick(page, 1);
  await seat(page, 1).getByRole("button", { name: /게임 시작/ }).click();
  for (const n of [1, 2, 3]) {
    await pick(page, n);
    await expect(seat(page, n).locator(".game-board .multi-seat")).toHaveCount(3);
  }
  // seats 2 and 3 play themselves (their own WebSocket clients); the host plays by hand
  await pick(page, 1);
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByRole("button", { name: "나머지 모두 자동" }).click();
  await page.getByRole("button", { name: "연구실 도구" }).click();
  for (let round = 1; round <= 12; round++) {
    await playRound(seat(page, 1)).catch(async (e) => {
      console.log(JSON.stringify(await page.evaluate(() => (window as unknown as { __ylLabTrail: () => unknown[] }).__ylLabTrail().slice(-40)), null, 1));
      throw e;
    });
  }
  await expect(seat(page, 1).getByRole("list", { name: "최종 순위" })).toBeVisible({ timeout: 30_000 });
  await pick(page, 3);
  await expect(seat(page, 3).getByRole("list", { name: "최종 순위" })).toBeVisible();
});

/** Every request any frame makes: only the dev site and the lab server may be contacted. */
function watchRequests(page: Page) {
  const seen: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "about:") return;
    seen.push(u.origin);
  });
  return () => [...new Set(seen)];
}

test("참가자 화면은 실제 사용자의 저장소와 분리되고, 연구실 서버 밖으로 요청하지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  const page = await openConsole(browser);
  const origins = watchRequests(page);
  const realKeysBefore = await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith("yl.tl.")).sort());
  const realDbsBefore = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => !n?.startsWith("tl-")).sort());
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  for (const n of [1, 2, 3]) {
    await pick(page, n);
    await expect(seat(page, n).getByRole("heading", { name: "대기실" })).toBeVisible({ timeout: 20_000 });
  }
  // the lab seats' data lives under their own prefix; the real keys / databases are exactly what they were
  const after = await page.evaluate(async () => ({
    keys: Object.keys(localStorage).sort(),
    dbs: (await indexedDB.databases()).map((d) => d.name).filter((n) => !n?.startsWith("tl-")).sort(),
  }));
  expect(after.keys.filter((k) => !k.startsWith("yl.tl."))).toEqual(realKeysBefore);
  expect(after.dbs).toEqual(realDbsBefore);
  expect(after.keys.filter((k) => /^yl\.tl\.[a-z0-9]+\.1\.yachtlab\.online\.seats$/.test(k))).toHaveLength(1);
  // nothing but the dev site and the lab server was contacted (no production server, no analytics, no fonts CDN)
  const allowed = new Set(["http://127.0.0.1:5173", new URL(worker.url).origin]);
  expect(origins().filter((o) => !allowed.has(o))).toEqual([]);
  // "연구실 정리" removes the lab seats' browser data and the server rooms
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByRole("button", { name: "연구실 정리" }).click();
  await expect(page.getByRole("radiogroup", { name: "참가자 수" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("yl.tl.") && !k.includes("console")))).toEqual([]);
  await expect.poll(async () => (await (await page.request.get(`${worker.url}/api/lab/rooms`, { headers: { "x-lab-key": KEY, origin: "http://127.0.0.1:5173" } })).json()).rooms).toEqual([]);
});

test("방 만들기·입장 과정을 직접 해보기: 방장 화면에서 방을 만들고 다른 화면에서 코드로 입장한다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "2명" }).click();
  await page.getByLabel(/방 만들기·입장 과정을 직접/).check();
  await page.getByRole("button", { name: "참가자 화면 열기" }).click();
  const host = seat(page, 1);
  // the lab server offers friend rooms only: no quick-match tabs, the create / join cards are the first screen
  await host.getByRole("button", { name: "방 만들기" }).click();
  await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible({ timeout: 15_000 });
  const code = (await host.getByLabel("초대 코드").textContent())!.trim();
  await pick(page, 2);
  const guest = seat(page, 2);
  await guest.getByPlaceholder("ABC234").fill(code);
  await guest.getByRole("button", { name: "입장하기" }).click();
  await expect(guest.getByText("방장이 게임을 시작하면 바로 시작돼요.")).toBeVisible({ timeout: 15_000 });
  await pick(page, 1);
  await host.getByRole("button", { name: "게임 시작" }).click();
  await expect(host.locator(".turn-indicator")).toContainText("차례");
});

test("관전자 추가: 방장이 관전을 허용하고 관전자 화면이 열려 순위·진행을 보여 준다(조작 불가)", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "3명" }).click();
  await page.getByRole("radio", { name: "동시" }).click();
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  await expect(seat(page, 1).getByRole("heading", { name: "대기실" })).toBeVisible({ timeout: 20_000 });
  for (const n of [2, 3]) {
    await pick(page, n);
    await seat(page, n).getByRole("button", { name: "준비 완료" }).click();
  }
  await pick(page, 1);
  await seat(page, 1).getByRole("button", { name: /게임 시작/ }).click();
  await expect(seat(page, 1).locator(".game-board .multi-seat")).toHaveCount(3);
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByRole("button", { name: "관전자 추가" }).click();
  await expect(page.getByRole("button", { name: /^P5/ })).toBeVisible({ timeout: 10_000 });
  const watcher = seat(page, 5);
  await expect(watcher.locator(".game-board .multi-seat")).toHaveCount(3, { timeout: 20_000 });
  await expect(watcher.locator(".roll-button")).toHaveCount(0);
  await expect(watcher.getByRole("status", { name: "이번 라운드 진행" })).toContainText("0/3명 기록");
});

test("폰 화면(412×915): 설정·전환 막대가 화면 안에 들어오고, 참가자 화면이 전체 폭을 쓰며, 도구줄을 숨기면 실제 폰 뷰포트와 같다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  const page = await openConsole(browser, { width: 412, height: 915 }, true);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole("radio", { name: "2명" }).click();
  await page.getByRole("radio", { name: "순차" }).click();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  await expect(seat(page, 1).getByRole("button", { name: "게임 시작" })).toBeVisible({ timeout: 20_000 });
  await seat(page, 1).getByRole("button", { name: "게임 시작" }).click();
  await expect(seat(page, 1).locator(".roll-button")).toBeVisible();
  const box = async () => page.locator('iframe[title="참가자 1 화면"]').evaluate((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; });
  const framed = await box();
  expect(framed.w).toBe(412);
  expect(framed.top).toBeLessThanOrEqual(60);
  // chips are touch targets
  const chip = await page.getByRole("button", { name: /^P1/ }).boundingBox();
  expect(chip!.height).toBeGreaterThanOrEqual(44);
  expect(await overflow()).toBeLessThanOrEqual(0);
  // 도구줄 숨기고 전체 화면: the seat page's viewport is the whole phone screen
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByLabel("도구줄 숨기고 전체 화면").check();
  await expect.poll(box).toMatchObject({ w: 412, h: 915, top: 0 });
  // the way back stays reachable (floating tools) and the seat can be switched
  await expect(page.getByRole("group", { name: "연구실 도구" })).toBeVisible();
  await page.getByRole("button", { name: /^P2/ }).click();
  await expect(page.locator('iframe[title="참가자 2 화면"]')).toBeVisible();
});

test("진단 복사: 재현 절차·빌드·화면 크기·공개 게임 상태를 담고, 좌석 토큰과 연구실 키는 담지 않는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "2명" }).click();
  await page.getByRole("radio", { name: "순차" }).click();
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  await expect(seat(page, 1).getByRole("button", { name: "게임 시작" })).toBeVisible({ timeout: 20_000 });
  await seat(page, 1).getByRole("button", { name: "게임 시작" }).click();
  await pick(page, 2);
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByRole("button", { name: "진단 복사" }).click();
  const text = await page.getByLabel("진단 정보").inputValue();
  const report = JSON.parse(text);
  expect(report.lab).toMatchObject({ mode: "turns" });
  expect(report.lab.seats).toHaveLength(2);
  expect(report.build).toBeTruthy();
  expect(report.environment.width).toBe(1280);
  expect(report.seats[0].game).toMatchObject({ status: "playing" });
  expect(report.steps.join("\n")).toMatch(/연구실 시작.*2명/);
  expect(report.steps.join("\n")).toMatch(/P2 화면으로 전환/);
  const secrets = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /online\.seats$/.test(k)).map(([, v]) => JSON.parse(v as string)).flatMap((o) => Object.values(o) as { token: string }[]).map((s) => s.token));
  expect(secrets.length).toBe(2);
  for (const token of secrets) expect(text).not.toContain(token);
  expect(text).not.toContain(KEY);
});

test("네트워크 결함: 연결 끊기는 재접속하고, 차단은 요청·연결을 막고 풀면 복구하며, 지연은 요청을 늦춘다(진단에 기록)", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "2명" }).click();
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  await expect(seat(page, 1).getByRole("button", { name: "게임 시작" })).toBeVisible({ timeout: 20_000 });
  const frame = page.frames().find((f) => f.parentFrame() && /tl=[a-z0-9]+\.1/.test(f.url()))!;
  const stats = () => frame.evaluate(() => { const c = window.__ylLabFaultControl!; return { open: c.sockets(), created: c.created() }; });
  await expect.poll(async () => (await stats()).open).toBe(1);
  const before = (await stats()).created;
  await page.getByRole("button", { name: "연구실 도구" }).click();

  // drop: the socket closes and the app opens a new one
  await page.getByRole("button", { name: "연결 끊기" }).click();
  await expect.poll(async () => (await stats()).created, { timeout: 15_000 }).toBeGreaterThan(before);
  await expect.poll(async () => (await stats()).open, { timeout: 15_000 }).toBe(1);

  // block: requests to the lab server fail, new sockets are refused; unblocking recovers the connection
  const ping = (url: string) => frame.evaluate(async (u) => { try { return (await fetch(u + "/healthz")).status; } catch { return "network"; } }, url);
  await page.getByLabel("차단(오프라인)").check();
  expect(await ping(worker.url)).toBe("network");
  await page.getByRole("button", { name: "연결 끊기" }).click();
  await page.waitForTimeout(1500);
  expect((await stats()).open).toBe(0);
  await page.getByLabel("차단(오프라인)").uncheck();
  expect(await ping(worker.url)).toBe(200);
  await expect.poll(async () => (await stats()).open, { timeout: 20_000 }).toBe(1);

  // latency: a request to the lab server takes at least the set delay
  await page.getByLabel("지연").selectOption("800");
  const took = await frame.evaluate(async (u) => { const t = performance.now(); await fetch(u + "/healthz"); return performance.now() - t; }, worker.url);
  expect(took).toBeGreaterThanOrEqual(780);
  await page.getByLabel("지연").selectOption("0");

  // background: the page really sees itself hidden, and back
  await page.getByRole("button", { name: "백그라운드로 보내기" }).click();
  expect(await frame.evaluate(() => document.hidden)).toBe(true);
  await page.getByRole("button", { name: "화면으로 돌아오기" }).click();
  expect(await frame.evaluate(() => document.hidden)).toBe(false);

  await page.getByRole("button", { name: "진단 복사" }).click();
  const report = JSON.parse(await page.getByLabel("진단 정보").inputValue());
  const steps = report.steps.join("\n");
  expect(steps).toMatch(/P1 연결 끊기/);
  expect(steps).toMatch(/P1 네트워크: 차단\(오프라인\)/);
  expect(steps).toMatch(/P1 네트워크: 지연 800ms/);
  expect(steps).toMatch(/P1 백그라운드로 보냄/);
  expect(report.network).toEqual([{ slot: 1, latencyMs: 0, jitterMs: 0, blocked: false, duplicate: false }]);
});

test("주사위 지정: 지정한 눈이 순서대로 나오고, 서버는 키 없는 요청과 잘못된 눈을 거절한다", async ({ browser, request }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(90_000);
  // server side: key required, faces validated, unknown room 404
  const post = (body: unknown, key?: string) => request.post(`${worker.url}/api/lab/dice`, { data: body, headers: key ? { "x-lab-key": key } : {}, failOnStatusCode: false });
  expect((await post({ code: "ABC234", faces: [6] })).status()).toBe(401);
  expect((await post({ code: "ABC234", faces: [7] }, KEY)).status()).toBe(400);
  expect((await post({ code: "ABC234", faces: Array(61).fill(1) }, KEY)).status()).toBe(400);
  expect((await post({ code: "ABC234", faces: [6] }, KEY)).status()).toBe(404);

  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "2명" }).click();
  await page.getByRole("radio", { name: "순차" }).click();
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  await expect(seat(page, 1).getByRole("button", { name: "게임 시작" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByLabel("주사위 모양").selectOption({ label: "야추 (6 × 5)" });
  await expect(page.getByRole("status").filter({ hasText: "다음 주사위 5개" })).toBeVisible();
  await seat(page, 1).getByRole("button", { name: "게임 시작" }).click();
  const roll = seat(page, 1).locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 20_000 });
  await roll.click();
  await expect(seat(page, 1).locator(".board-top b")).toHaveText("1");
  await page.getByRole("button", { name: "진단 복사" }).click();
  const report = JSON.parse(await page.getByLabel("진단 정보").inputValue());
  expect(report.seats[0].game.turn.dice).toEqual([6, 6, 6, 6, 6]);
  expect(report.steps.join("\n")).toMatch(/주사위 지정: 야추.*\[66666\]/);
  // custom input: bad text is refused on the console, good text is queued
  await page.getByLabel("주사위 눈 직접 입력").fill("1 2 9");
  await page.getByRole("button", { name: "적용", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "1~6만" })).toBeVisible();
  await page.getByLabel("주사위 눈 직접 입력").fill("1 2 3 4 5");
  await page.getByRole("button", { name: "적용", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "다음 주사위 5개" })).toBeVisible();
});
