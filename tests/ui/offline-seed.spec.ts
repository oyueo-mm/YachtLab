import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";
import { categories, createGame, transition } from "../../src/engine";

/**
 * BUG-SEED (NEXT-2 §2.1, D-310): a game left in the middle (restart, rematch, reload) used to hand its
 * offline ticket to the next game, which then rolled exactly the same dice. With a mocked server that has
 * offline rewards on, every new game must start on a different ticket, the displayed dice must be the
 * claimed ticket's seed (so the check is on the seed, not on a lucky first roll), abandoned tickets are
 * released to the server, and two tabs never share a ticket.
 */
const SERVER = "http://127.0.0.1:8799";
const CLAIMS = "yachtlab.offline.claims.v1";

type Server = { open: { id: string; seed: number; issuedAt: number; expiresAt: number }[]; released: string[]; next: number; submitted: string[] };
async function mockServer(context: BrowserContext): Promise<Server> {
  const s: Server = { open: [], released: [], next: 0, submitted: [] };
  const top = () => {
    while (s.open.length < 10) {
      s.next++;
      s.open.push({ id: "t_" + String(s.next).padStart(20, "s"), seed: 7919 * s.next + 13, issuedAt: Date.now(), expiresAt: Date.now() + 7 * 86_400_000 });
    }
  };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  await context.route(SERVER + "/**", (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    if (path === "/api/features") return json(route, { quickMatch: false, publicSpectate: false, signIn: false, guestWallet: true, offlineRewards: true });
    if (path === "/api/play/tickets") {
      top();
      return json(route, { tickets: s.open });
    }
    if (path === "/api/play/release") {
      const ids = (req.postDataJSON() as { ticketIds: string[] }).ticketIds;
      const before = s.open.length;
      s.released.push(...ids);
      s.open = s.open.filter((t) => !ids.includes(t.id));
      return json(route, { released: before - s.open.length });
    }
    if (path === "/api/play/submit") {
      s.submitted.push((req.postDataJSON() as { ticketId: string }).ticketId);
      return json(route, { reason: "ok", grants: [{ coins: 3 }] });
    }
    return json(route, { error: { code: "NOT_FOUND", message: "-" } }, 404);
  });
  await context.addInitScript(() => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true })));
  return s;
}
const seedOf = (s: Server, id: string) => {
  const t = s.open.find((x) => x.id === id) ?? { seed: 7919 * Number(id.replace(/^t_s*/, "")) + 13 };
  return t.seed;
};
/** The one ticket this page's game holds (claims of every tab live in the same storage). */
async function claims(page: Page): Promise<Record<string, { tab: string; started: boolean }>> {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), CLAIMS);
}
async function shownDice(page: Page): Promise<number[]> {
  const labels = await page.locator(".die-button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  const values: number[] = [];
  for (const l of labels) {
    const m = /^주사위 (\d), (\d)/.exec(l);
    if (m) values[Number(m[1]) - 1] = Number(m[2]);
  }
  return values;
}
/** The AI game's first roll for `seed` (human in seat 0), from the same engine the screen uses. */
const firstRoll = (seed: number) => transition(createGame(seed, true), { type: "roll" }).dice.map((d) => d.value);

/** The app fetches tickets in the background; a game started before that plays on a local seed (unrewarded). */
async function withTickets(page: Page) {
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await expect.poll(() => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("yachtlab.offline.tickets.v1") ?? "{}")).flat().length), { timeout: 15_000 }).toBeGreaterThan(0);
}
async function openAi(page: Page) {
  await withTickets(page);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#play`);
  await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 15_000 });
  await expect.poll(async () => Object.keys(await claims(page)).length, { timeout: 10_000 }).toBeGreaterThan(0);
}
async function rollAndCheck(page: Page, s: Server): Promise<string> {
  const mine = Object.entries(await claims(page));
  expect(mine).toHaveLength(1);
  const [id] = mine[0];
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(page.getByRole("button", { name: "다시 굴리기" })).toBeVisible();
  expect(await shownDice(page)).toEqual(firstRoll(seedOf(s, id)));
  await expect.poll(async () => (await claims(page))[id]?.started).toBe(true);
  return id;
}

test("사람 vs AI: 재대결 때마다 새 티켓(새 시드)으로 시작하고, 그만둔 티켓은 서버에 해제된다", async ({ page, context }, info) => {
  test.skip(info.project.name === "mobile", "the ticket lifecycle does not depend on the layout");
  const s = await mockServer(context);
  await openAi(page);
  const used: string[] = [];
  used.push(await rollAndCheck(page, s));
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "재대결", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "새 경기를 시작할까요?" });
    await expect(dialog).toContainText("오프라인 보상 티켓은 사용한 것으로 처리돼요");
    await dialog.getByRole("button", { name: "재대결" }).click();
    await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled();
    const id = await rollAndCheck(page, s);
    expect(used).not.toContain(id);
    used.push(id);
  }
  // RESUME-1: a reload in the middle of a game goes on with the same game, dice and ticket (nothing is given up)
  const current = used.at(-1)!;
  const shown = await shownDice(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "다시 굴리기" })).toBeVisible({ timeout: 15_000 });
  expect(await shownDice(page)).toEqual(shown);
  await expect.poll(async () => Object.keys(await claims(page))).toEqual([current]);
  // every abandoned ticket reaches the server (sent with the next refill / flush)
  const abandoned = used.slice(0, -1);
  await expect.poll(() => abandoned.every((id) => s.released.includes(id)), { timeout: 15_000 }).toBe(true);
  expect(s.released).not.toContain(current);
});

test("첫 굴림 전 재시작은 같은 티켓을 쓰고(아무 주사위도 보지 않음), 1인 플레이·사람 vs 사람도 그만둔 티켓을 다시 쓰지 않는다", async ({ page, context }, info) => {
  test.skip(info.project.name === "mobile", "the ticket lifecycle does not depend on the layout");
  const s = await mockServer(context);
  await openAi(page);
  const before = Object.keys(await claims(page));
  // leave to home before rolling: the ticket goes back and the next game takes it
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#home`);
  await expect.poll(async () => Object.keys(await claims(page)).length).toBe(0);
  await openAi(page);
  expect(Object.keys(await claims(page))).toEqual(before);
  const aiTicket = await rollAndCheck(page, s);

  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#solo`);
  const leave = page.getByRole("dialog", { name: "게임을 나갈까요?" });
  await expect(leave).toContainText("하던 경기는 저장돼요");
  await leave.getByRole("button", { name: "나가기" }).click();
  await expect(page.locator(".roll-button")).toBeEnabled({ timeout: 15_000 });
  // RESUME-1: the saved AI game keeps its ticket claimed; the solo game takes another
  await expect.poll(async () => Object.keys(await claims(page)).length).toBe(2);
  const solo = Object.keys(await claims(page)).filter((id) => id !== aiTicket);
  expect(solo).toHaveLength(1);
  await page.locator(".roll-button").click();
  await expect.poll(async () => (await claims(page))[solo[0]]?.started).toBe(true);
  await page.getByRole("button", { name: "다시 시작" }).click();
  await page.getByRole("dialog", { name: "처음부터 다시 할까요?" }).getByRole("button", { name: "다시 시작" }).click();
  await expect.poll(async () => Object.keys(await claims(page))).not.toContain(solo[0]);
  const others = async () => Object.keys(await claims(page)).filter((id) => id !== aiTicket);
  expect(await others()).toHaveLength(1);
  expect(await others()).not.toContain(solo[0]);
  const soloNext = (await others())[0];
  // 사람 vs 사람 (local): roll, rematch in the middle → another ticket
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#pvp`);
  await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 15_000 });
  // The solo game was never rolled: its ticket went back to the pool (no release), and the dead page's claim is gone, so
  // this game is the only holder. Which free ticket it takes depends on when the screen's code arrives (the first one,
  // soloNext, if the old claim is already gone; the next one if the new page looks at the pool first), so the ticket's id
  // is not asserted.
  await expect.poll(async () => (await others()).length).toBe(1);
  expect(s.released).not.toContain(soloNext);
  const local = await others();
  expect(local).toHaveLength(1);
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect.poll(async () => (await claims(page))[local[0]]?.started).toBe(true);
  await page.getByRole("button", { name: "재대결", exact: true }).click();
  await page.getByRole("dialog", { name: "새 경기를 시작할까요?" }).getByRole("button", { name: "재대결" }).click();
  await expect.poll(async () => Object.keys(await claims(page))).not.toContain(local[0]);
  expect([solo[0], local[0]]).not.toContain((await others())[0]);
  await expect.poll(() => [solo[0], local[0]].every((id) => s.released.includes(id)), { timeout: 15_000 }).toBe(true);
  expect(s.released).not.toContain(aiTicket);
  // the unrolled solo ticket was never released, unless this game took it and then rolled (local[0])
  if (soloNext !== local[0]) expect(s.released).not.toContain(soloNext);
});

test("탭 두 개에서 동시에 시작한 경기는 서로 다른 티켓을 쓴다", async ({ page, context }, info) => {
  test.skip(info.project.name === "mobile", "the ticket lifecycle does not depend on the layout");
  const s = await mockServer(context);
  await openAi(page);
  const second = await context.newPage();
  await openAi(second);
  const all = await claims(page);
  expect(Object.keys(all)).toHaveLength(2);
  expect(new Set(Object.values(all).map((c) => c.tab)).size).toBe(2);
  const ids = Object.keys(all);
  expect(new Set(ids.map((id) => seedOf(s, id))).size).toBe(2);
});

test("이어한 경기는 같은 티켓으로 한 번만 보상을 보내고, 끝난 뒤 새로고침하면 새 경기다", async ({ page, context }, info) => {
  test.skip(info.project.name === "mobile", "the ticket lifecycle does not depend on the layout");
  const s = await mockServer(context);
  await withTickets(page);
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#pvp`);
  await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 15_000 });
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(page.getByRole("button", { name: "다시 굴리기" })).toBeVisible();
  const [ticket] = Object.keys(await claims(page));
  // move the saved game to its last turn: 23 turns written down, the last one still open
  await page.evaluate((list) => {
    const saved = JSON.parse(localStorage.getItem("yachtlab.resume.v1.pvp")!);
    saved.data.actions = list;
    localStorage.setItem("yachtlab.resume.v1.pvp", JSON.stringify(saved));
  }, categories.flatMap((category) => [0, 1].flatMap(() => [{ type: "roll" }, { type: "score", category }])).slice(0, -1));
  await page.reload();
  await expect(page.getByRole("button", { name: "다시 굴리기" })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => s.submitted, { timeout: 15_000 }).toEqual([ticket]);
  const records = () => page.evaluate(() => JSON.parse(localStorage.getItem("yachtlab.local-records.v1") ?? "[]").length as number);
  expect(await records()).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.resume.v1.pvp"))).toBeNull();
  await page.reload();
  await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 15_000 });
  expect(s.submitted).toEqual([ticket]);
  expect(await records()).toBe(1);
  expect(Object.keys(await claims(page))).not.toContain(ticket);
});
