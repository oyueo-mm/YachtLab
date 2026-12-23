import { expect, test, type Page, type Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";
import { BEFORE_SEASONS, DURING_CHRISTMAS, fixClock, pickDetail, pickOption } from "./helpers";
import { drawOdds } from "../../src/economy/live/draw";
import { formatChance, oddsView } from "../../src/shell/draw/odds-view";

/**
 * UI-2 (2026-11-28) shop / draw / inventory redesign. The server is a small in-memory mock (same shape as
 * tests/ui/economy.spec.ts); the real economy logic is covered by the worker tests.
 */
const SERVER = "http://127.0.0.1:8799";
const session = (c: string) => "s1.u_" + c.repeat(22) + "." + "b".repeat(43);
type Snap = Record<string, any>;

function account(inventory: { id: string; level: number }[] = [], loadout: Record<string, unknown> = {}, coins = 5000) {
  const full = { ...DEFAULT_LOADOUT, ...loadout };
  const snap: Snap = {
    config: "M3i-W30@1", catalogRev: 2, wallet: { coins, gems: 30 },
    inventory: inventory.map((i, n) => ({ ...i, via: "coins", at: n + 1 })), slots: { emote: 4, chat: 6 },
    loadout: full, look: publicLook(full as typeof DEFAULT_LOADOUT, new Map(inventory.map((i) => [i.id, i.level]))),
    state: { day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 0, dailyAll: false, weeklyAll: false, daily: [], weekly: [], counters: {}, achievements: [] }, ledger: [],
  };
  const requests: Record<string, any>[] = [];
  const handle = async (route: Route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(route.request().url());
    const body = route.request().postDataJSON?.() ?? null;
    if (body) requests.push({ path: url.pathname, ...body });
    if (url.pathname === "/api/me/loadout") snap.loadout = body.loadout;
    if (url.pathname === "/api/me/shop/upgrade") {
      snap.inventory = snap.inventory.map((i: any) => (i.id === body.itemId ? { ...i, level: i.level + 1 } : i));
      snap.wallet = { ...snap.wallet, coins: snap.wallet.coins - 100 };
    }
    if (!["/api/me/economy", "/api/me/loadout", "/api/me/shop/upgrade"].includes(url.pathname))
      return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ error: { code: "NOT_FOUND", message: "-" } }) });
    return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ snapshot: snap }) });
  };
  return { snap, requests, handle };
}
async function open(page: Page, hash: string, acc = account(), who = "a") {
  await page.route(SERVER + "/**", acc.handle);
  await page.addInitScript((s) => { if (!localStorage.getItem("yachtlab.session.v1")) localStorage.setItem("yachtlab.session.v1", s); }, session(who));
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
  return acc;
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("상점 캐러셀: 기존 컬렉션 슬라이드, 화살표·점·키보드 이동, 일시정지, 컬렉션 바로가기 (판매 정책 없음) ①시작·화살표·점", async ({ page }) => {
  await page.goto("#shop");
  const promo = page.getByRole("region", { name: "추천 컬렉션" });
  await expect(promo).toBeVisible();
  const slides = promo.locator('[aria-roledescription="slide"]');
  await expect(slides).toHaveCount(25); // +2 천국·지옥 (CELESTIAL-INFERNAL-3, rev 12); +2 marble·christmas (COLLECTION-6); +1 sea (COLLECTION-5, rev 11); // +2 collections (zen, cafe) +2 (arcade, nautical) +1 (ink), COLLECTION-2; +4 (gold, neon, silver, bronze), COLLECTION-4
  await expect(promo).not.toContainText(/할인|세일|%|묶음/);
  const current = () => promo.locator('.promo-dots [aria-current="true"]').getAttribute("aria-label");
  // SHOP-UX-1: a portrait phone shows "n / N" instead of the dots (25 dots wrapped over three rows); the arrows still move one by one.
  const dotsShown = await promo.locator(".promo-dots").isVisible();
  if (!dotsShown) {
    await expect(promo.locator(".promo-count")).toHaveText("1 / 25");
    await promo.getByRole("button", { name: "다음 슬라이드" }).click();
    await expect(promo.locator(".promo-count")).toHaveText("2 / 25");
    await promo.getByRole("button", { name: "이전 슬라이드" }).click();
    await expect(promo.locator(".promo-count")).toHaveText("1 / 25");
    return;
  }
  expect(await current()).toMatch(/^1번째/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^2번째.*번개/);
  await page.keyboard.press("ArrowRight");
  expect(await current()).toMatch(/^3번째.*초원/);
  await promo.getByRole("button", { name: /^11번째/ }).click();
  expect(await current()).toMatch(/오로라/);
  await promo.getByRole("button", { name: /^13번째/ }).click();
  expect(await current()).toMatch(/디저트 카페/); // COLLECTION-2: 12 = 고요한 정원, 13 = 디저트 카페, 14 = 레트로 아케이드, 15 = 항해 지도, 16 = 수묵화
});

// The carousel flow used to be one 30-click test: its 45 s budget ran out on a busy CI shard because the shop's dice cards draw their 3D stills
// live in the test build (stills exist only in deploy builds). Same assertions, split into independent tests (AGENTS §14: no longer timeouts).
test("상점 캐러셀: 기존 컬렉션 슬라이드, 화살표·점·키보드 이동, 일시정지, 컬렉션 바로가기 (판매 정책 없음) ②15번째부터 끝까지 한 칸씩, 처음으로 돌아옴", async ({ page }) => {
  await page.goto("#shop");
  const promo = page.getByRole("region", { name: "추천 컬렉션" });
  await expect(promo).toBeVisible();
  const slides = promo.locator('[aria-roledescription="slide"]');
  await expect(slides).toHaveCount(25);
  const current = () => promo.locator('.promo-dots [aria-current="true"]').getAttribute("aria-label");
  if (!(await promo.locator(".promo-dots").isVisible())) return; // phone: "n / N" instead of dots, covered by the first test
  await promo.getByRole("button", { name: /^15번째/ }).click();
  expect(await current()).toMatch(/항해 지도/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/수묵화/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^17번째.*바다/); // COLLECTION-5: 17 = 바다, then COLLECTION-4: 18 = 황금, 19 = 네온
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^18번째.*황금/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^19번째.*네온/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^20번째.*실버/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^21번째.*브론즈/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^22번째.*대리석/); // COLLECTION-6
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^23번째.*크리스마스/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^24번째.*천국/); // CELESTIAL-INFERNAL-3
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^25번째.*지옥/);
  await promo.getByRole("button", { name: "다음 슬라이드" }).click();
  expect(await current()).toMatch(/^1번째/); // wraps around
});

test("상점 캐러셀: 기존 컬렉션 슬라이드, 화살표·점·키보드 이동, 일시정지, 컬렉션 바로가기 (판매 정책 없음) ③자동 넘김 일시정지 표시, 컬렉션 바로가기", async ({ page }) => {
  await page.goto("#shop");
  const promo = page.getByRole("region", { name: "추천 컬렉션" });
  await expect(promo).toBeVisible();
  const slides = promo.locator('[aria-roledescription="slide"]');
  await expect(slides).toHaveCount(25);
  const current = () => promo.locator('.promo-dots [aria-current="true"]').getAttribute("aria-label");
  if (!(await promo.locator(".promo-dots").isVisible())) return; // phone: "n / N" instead of dots, covered by the first test
  // reduced motion (test default): auto-advance starts paused and says so
  await expect(promo.getByRole("button", { name: "자동 넘김 켜기" })).toHaveAttribute("aria-pressed", "true");
  await promo.getByRole("button", { name: /^8번째/ }).click(); // 용암 (1 = 에디터 추천)
  await promo.locator('[aria-roledescription="slide"][aria-hidden="false"]').getByRole("button", { name: "컬렉션 보기" }).click();
  await expect(page.locator(".collection-banner")).toContainText("용암 컬렉션");
  await expect(page.getByRole("list", { name: "검색 결과 상품" }).locator(".item-card")).toHaveCount(2); // 용암: 주사위·보드판 (대단해요 이모티콘은 판매 종료)
  await expect(promo).toHaveCount(0); // results view: no carousel
});

test("SHOP-FILTER-2: 등급·정렬은 기본 줄, 나머지는 상세 필터. 적용 수·결과 수·초기화", async ({ page }) => {
  await fixClock(page, BEFORE_SEASONS);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("#shop");
  const toolbar = page.locator(".shop-toolbar");
  await expect(toolbar.getByRole("combobox", { name: "등급", exact: true })).toBeVisible();
  await expect(toolbar.getByRole("combobox", { name: "정렬", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "가격대", exact: true })).toHaveCount(0); // folded away until asked for
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await expect(page.locator(".shop-result-summary")).toHaveCount(0); // category only: the section heading already shows the count
  await pickDetail(page, "가격대", "8,000코인 이상");
  await expect(page.getByRole("button", { name: /^상세 필터/ })).toContainText("1");
  await pickOption(page, "등급", "신화");
  await expect(page.locator(".shop-result-summary")).toContainText("필터 2개 적용");
  const count = await page.locator(".shop-grid-full .item-card").count();
  await expect(page.locator(".shop-result-summary b")).toHaveText(`${count}개`);
  expect(await noOverflow(page)).toBe(true);
  await page.getByRole("button", { name: "필터 초기화" }).click();
  await expect(page.locator(".shop-result-summary")).toHaveCount(0);
});

test("상점: 둘러보기(추천·테마·신상품 레일)와 카테고리 전체 그리드 분리, 검색·가격대·정렬·필터 초기화", async ({ page }) => {
  await fixClock(page, BEFORE_SEASONS); // no season on sale: the lists below are the launch catalog
  await page.goto("#shop");
  for (const name of ["에디터 추천", "테마 컬렉션", "신상품"]) await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "신상품 상품" }).locator(".item-card")).toHaveCount(12); // rev 8 + rev 7 (COLLECTION-2): the 8 new dice and boards, topped up to 12 with the rev 6 Die emotes
  await expect(page.locator(".stage-board")).toHaveCount(0); // no live renderer on the browse page
  await page.getByRole("searchbox", { name: "상품 이름·테마 검색" }).fill("벚꽃");
  const results = page.getByRole("list", { name: "검색 결과 상품" });
  await expect(results.locator('[data-item="dice.sakura"]')).toBeVisible();
  await expect(results.locator('[data-item="board.sakura"]')).toBeVisible();
  await page.getByRole("button", { name: "필터 초기화" }).click();
  await expect(page.getByRole("region", { name: "에디터 추천", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await pickOption(page, "정렬", "가격 낮은순");
  const prices = await page.locator(".shop-grid-full .item-card").evaluateAll((cards) => cards.map((c) => c.getAttribute("data-item")));
  expect(prices[0]).not.toMatch(/royal|gold|hologram/);
  await pickDetail(page, "가격대", "8,000코인 이상");
  const top = page.getByRole("list", { name: "주사위 상품" }).locator(".item-card");
  await expect(top.first()).toBeVisible();
  for (const id of await top.evaluateAll((cards) => cards.map((c) => c.getAttribute("data-item")))) expect(["dice.lava", "dice.galaxy", "dice.thunder", "dice.aurora", "dice.abyss", "dice.christmas", "dice.heaven_wing", "dice.hell_ember"]).toContain(id); // CELESTIAL-INFERNAL-3: + 천상의 날개·심연의 업화; ITEM-1B·ITEM-2: 신화 주사위 (+ COLLECTION-6: 상시 판매 홀리)
  await pickOption(page, "정렬", "신상품순");
  await pickDetail(page, "가격대", "모든 가격대");
  await expect(page.locator(".shop-grid-full .item-card").first()).toHaveAttribute("data-item", /dice\.(thunder|meadow|flower|sakura|abyss|pebble|cookie|pixel_cube|brass_parchment|ink_hanji|neon_cyan|gold_ruby|sea_pearl|heaven_wing|hell_ember)/);
  expect(await noOverflow(page)).toBe(true);
});

test("상점 카테고리 사이드바: 9개 상품군 전체 지원, 방향키 이동, 회원 보유 필터와 상세 보유·장착 상태", async ({ page }) => {
  const acc = account([{ id: "dice.mint", level: 1 }], { dice: "dice.mint" });
  await open(page, "shop", acc);
  const nav = page.getByRole("tablist", { name: "상품군" });
  await expect(nav.getByRole("tab")).toHaveCount(10);
  await nav.getByRole("tab", { name: "둘러보기" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(nav.getByRole("tab", { name: /^주사위/ })).toHaveAttribute("aria-selected", "true");
  for (const label of ["보드판", "이모티콘", "채팅", "말풍선", "프로필", "닉네임 효과", "특수 연출", "칭호"]) {
    await nav.getByRole("tab", { name: new RegExp("^" + label) }).click();
    await expect(page.getByRole("list", { name: label + " 상품" }).locator(".item-card").first()).toBeVisible();
  }
  await nav.getByRole("tab", { name: /^주사위/ }).click();
  await pickDetail(page, "보유 상태", "보유만");
  await expect(page.locator(".shop-grid-full .item-card")).toHaveCount(1);
  await expect(page.locator('[data-item="dice.mint"]')).toContainText("장착 중");
  await page.getByRole("button", { name: "민트 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "민트 상세" });
  await expect(dialog.locator(".item-detail-status")).toContainText("지금 장착 중");
  await expect(dialog.getByRole("button", { name: "소리 듣기" })).toHaveCount(0); // throws sound by themselves
  await expect(page.locator(".stage-board")).toHaveCount(1); // exactly one live stage
  // match moments through the FxPreview-shaped stage: a yacht / large straight land as real faces
  await dialog.getByRole("button", { name: "요트 연출" }).click();
  await expect(dialog.locator(".yacht-flash")).toBeVisible();
  await dialog.getByRole("button", { name: "라지 스트레이트 연출" }).click();
  await expect(dialog.locator(".straight-flash")).toBeVisible();
  await dialog.getByRole("button", { name: /인벤토리에서/ }).click();
  await expect(page).toHaveURL(/#inventory$/);
  await expect(page.getByRole("dialog", { name: "민트 상세" })).toBeVisible(); // opened in the inventory
});

test("인벤토리: 특수 연출 탭 오류 수정, 슬롯 요약에서 상품군 이동, 검색·보기 필터, 목록에서 강화, 컬렉션 진행도", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const acc = account([{ id: "dice.thunder", level: 1 }, { id: "board.storm", level: 1 }, { id: "fx.confetti", level: 1 }], { dice: "dice.thunder", board: "board.storm" }, 30000); // ITEM-1B: 번개 주사위는 신화(강화 12,000)
  await open(page, "inventory", acc);
  const slots = page.getByRole("list", { name: "장착한 아이템" });
  await slots.getByRole("button", { name: /^특수 연출: 기본 연출/ }).click();
  await expect(page.getByRole("tab", { name: /^특수 연출/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("list", { name: "보유 아이템" }).locator(".item-card")).toHaveCount(2);
  await expect(page.locator('[data-item="fx.none"]')).toContainText("기본 연출");
  await page.getByRole("button", { name: "기본 연출 자세히", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "기본 연출 상세" }).getByRole("img", { name: "기본 연출 미리보기" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
  await expect(page.locator(".collection-banner.active")).toContainText("번개 시너지 켜짐");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await pickOption(page, "보기", "장착 안 함");
  await expect(page.getByRole("list", { name: "보유 아이템" }).locator(".item-card")).toHaveCount(1); // the classic die
  await pickOption(page, "보기", "강화 가능");
  await page.getByRole("button", { name: /번개 목록에서 Lv\.2로 강화/ }).click();
  await page.getByRole("dialog", { name: "강화할까요?" }).getByRole("button", { name: "강화", exact: true }).click();
  await expect(page.getByText("번개 Lv.2 강화 완료")).toBeVisible();
  expect(acc.requests.at(-1)).toMatchObject({ path: "/api/me/shop/upgrade", itemId: "dice.thunder" });
  const progress = page.getByRole("region", { name: "컬렉션 진행도" });
  await expect(progress.locator("li").filter({ hasText: "번개" })).toContainText("2/3");
  await progress.getByRole("button", { name: "번개 컬렉션 상점에서 보기" }).click();
  await expect(page).toHaveURL(/#shop$/);
  await expect(page.locator(".collection-banner")).toContainText("번개 컬렉션");
  expect(await noOverflow(page)).toBe(true);
});

test("인벤토리 장착 프리셋: 기기에만 저장, 불러올 때 소유 검증, 계정마다 분리, 저장은 서버 검증", async ({ page }) => {
  const acc = account([{ id: "dice.thunder", level: 1 }, { id: "board.storm", level: 1 }], { dice: "dice.thunder", board: "board.storm" });
  await open(page, "inventory", acc);
  const presets = page.getByRole("region", { name: /장착 프리셋/ });
  await expect(presets).toContainText("이 기기에 저장돼요");
  await presets.getByRole("textbox", { name: "새 프리셋 이름" }).fill("번개 세트");
  await presets.getByRole("button", { name: "프리셋으로 저장" }).click();
  await expect(presets.getByText("번개 세트", { exact: true })).toBeVisible();
  // change the loadout (saved on its own), then load the preset back (equipped and saved again)
  await page.getByRole("list", { name: "장착한 아이템" }).getByRole("button", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "클래식 장착" }).click();
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  expect(acc.snap.loadout.dice).toBe("dice.classic");
  await presets.getByRole("button", { name: "번개 세트 프리셋 불러오기" }).click();
  await expect(presets).toContainText("‘번개 세트’ 프리셋을 불러와 장착했어요");
  await expect.poll(() => acc.snap.loadout.dice).toBe("dice.thunder");
  // the player no longer owns the die: the preset falls back through validateLoadout
  acc.snap.inventory = acc.snap.inventory.filter((i: any) => i.id !== "dice.thunder");
  acc.snap.loadout = { ...DEFAULT_LOADOUT };
  await page.reload();
  await presets.getByRole("button", { name: "번개 세트 프리셋 불러오기" }).click();
  await expect(presets).toContainText("보유하지 않은 아이템");
  await expect(page.locator(".loadout-save")).toContainText("저장됨");
  expect(acc.requests.at(-1)).toMatchObject({ path: "/api/me/loadout", loadout: { dice: "dice.classic", board: "board.storm" } });
  // another account on the same device does not see these presets
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("yachtlab.loadout-presets.v1:")));
  expect(stored).toEqual(["yachtlab.loadout-presets.v1:u_" + "a".repeat(22)]);
  await page.evaluate((s) => localStorage.setItem("yachtlab.session.v1", s), session("c"));
  await page.reload();
  await expect(page.getByRole("region", { name: /장착 프리셋/ })).not.toContainText("번개 세트");
});

test("뽑기: 독립 화면에 비용·횟수·등급별 확률, 결과 공개와 중복 처리 표시 (정책 불변)", async ({ page }) => {
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  let receipt: Record<string, unknown> | undefined;
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    if (route.request().method() === "POST") {
      const { requestId } = route.request().postDataJSON();
      receipt = { requestId, pool: "standard", at, hand: "pair", dice: [3, 3, 5, 1, 6], itemId: "dice.mint", duplicateCoins: 25, cost: 250 };
    }
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, remaining: receipt ? 4 : 5, history: receipt ? [receipt] : [] }, ...(receipt ? { receipt } : {}) } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await expect(page.getByRole("heading", { name: "뽑기", level: 1 })).toBeVisible();
  const intro = page.locator(".draw-intro");
  await expect(intro).toContainText("250코인");
  await expect(page.locator(".draw-left")).toHaveCount(0);
  await expect(intro).toContainText("중복 25~500코인");
  await expect(page.getByRole("list", { name: "등급별 확률" })).toContainText("0.077%"); // mythic = yacht 6/7776
  await page.getByRole("button", { name: "250코인으로 뽑기" }).click();
  const result = page.locator(".draw-result");
  await expect(result).toContainText("민트");
  await expect(result).toContainText("이미 보유 · 25코인 환급");
  await expect(result).toHaveClass(/duplicate/);
  expect(await noOverflow(page)).toBe(true);
});

test("뽑기 풀 정리(GACHA-POOL-2): Worker 승인 대기 중(이전 확률표 보고)에는 이전 풀의 확률을 보여 주고 뽑기를 막지 않는다", async ({ page }) => {
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  const previous = drawOdds("standard", undefined, { includeDiscontinued: true });
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [], odds: { standard: previous.version } } } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  const old = oddsView("standard", true);
  expect(old.tiers.reduce((a, t) => a + t.items.length, 0)).toBeGreaterThan(oddsView("standard", false, at).tiers.reduce((a, t) => a + t.items.length, 0));
  await page.getByRole("button", { name: "확률 상세" }).click();
  const sheet = page.getByRole("dialog", { name: "뽑기 확률 상세" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("tbody tr[data-item]")).toHaveCount(old.tiers.flatMap((t) => t.items).length);
  await expect(sheet).toContainText(previous.version);
  await expect(page.getByText("서버의 뽑기 확률표가 이 화면과 달라요")).toHaveCount(0);
});

test("뽑기 풀 재편(GACHA-POOL-3): 주사위·보드판만 나오고, 이전(GACHA-POOL-2) 확률표를 보고하는 Worker에는 그 표를 보여 주며 뽑기를 막지 않는다", async ({ page }) => {
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  let reported = drawOdds("standard", undefined, { now: at }).version;
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [], odds: { standard: reported } } } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await page.getByRole("button", { name: "확률 상세" }).click();
  let sheet = page.getByRole("dialog", { name: "뽑기 확률 상세" });
  const view = oddsView("standard", false, at);
  const items = view.tiers.flatMap((t) => t.items);
  expect(items.length).toBe(57); // 51 + the holly die and the snowy-pier board (GACHA-POOL-3@2) + the four 천국·지옥 mythic items (GACHA-POOL-3@3)
  expect(items.every((i) => i.category === "dice" || i.category === "board")).toBe(true);
  await expect(sheet.locator("tbody tr[data-item]")).toHaveCount(57);
  await expect(sheet.locator('tr[data-item="board.sea_chart"]')).toHaveCount(1);
  await expect(sheet.locator('tr[data-item="board.heaven"], tr[data-item="dice.hell_ember"]')).toHaveCount(2);
  await expect(sheet).toContainText("주사위와 보드판만 나오고");
  await expect(sheet.locator('tr[data-item="emote.sleepy"]')).toHaveCount(0);
  await expect(sheet.locator('tr[data-item="dice.christmas"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  // a Worker released with GACHA-POOL-3@1 (before the new-product wave) reports its 45-item table: shown and sent as it is, still dice and boards only
  reported = drawOdds("standard", undefined, { now: at, waves: 0 }).version;
  await page.reload();
  await page.getByRole("button", { name: "확률 상세" }).click();
  sheet = page.getByRole("dialog", { name: "뽑기 확률 상세" });
  await expect(sheet.locator("tbody tr[data-item]")).toHaveCount(45);
  await expect(sheet.locator('tr[data-item="board.sea_chart"]')).toHaveCount(0);
  await expect(sheet).toContainText(reported);
  await expect(sheet).toContainText("주사위와 보드판만 나오고");
  await expect(page.getByText("서버의 뽑기 확률표가 이 화면과 달라요")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // a Worker released with GACHA-POOL-2 only still reports that table: shown and sent as it is
  reported = drawOdds("standard", undefined, { now: at, pool2: true }).version;
  await page.reload();
  await page.getByRole("button", { name: "확률 상세" }).click();
  sheet = page.getByRole("dialog", { name: "뽑기 확률 상세" });
  await expect(sheet.locator("tbody tr[data-item]")).toHaveCount(oddsView("standard", "pool2", at).tiers.flatMap((t) => t.items).length);
  await expect(sheet).toContainText(reported);
  await expect(sheet).not.toContainText("주사위와 보드판만 나오고");
  await expect(page.getByText("서버의 뽑기 확률표가 이 화면과 달라요")).toHaveCount(0);
});

test("뽑기 풀 통합(GACHA-POOL-2, D-1064): 크리스마스 상품은 기간과 관계없이 일반 뽑기 하나에 들어 있고, 풀 선택·판매 기간 문구가 없다", async ({ page }) => {
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  let at = Date.parse("2026-12-10T12:00:00+09:00");
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, history: [], odds: { standard: drawOdds("standard", undefined, { now: at }).version } } } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  await expect(page.getByRole("button", { name: "확률 상세" })).toBeVisible();
  // one pool, one screen: no pool picker
  await expect(page.getByLabel("뽑기 종류")).toHaveCount(0);
  await expect(page.getByText(/주사위와 보드판도 .*까지 이 뽑기에 들어 있어요/)).toHaveCount(0); // COLLECTION-6: no end date
  await page.getByRole("button", { name: "확률 상세" }).click();
  const sheet = page.getByRole("dialog", { name: "뽑기 확률 상세" });
  await expect(sheet.locator('tr[data-item="dice.christmas"]')).toHaveCount(1);
  const view = oddsView("standard", false, at);
  await expect(sheet.locator("tbody tr[data-item]")).toHaveCount(view.tiers.flatMap((t) => t.items).length);
  await expect(page.getByText("서버의 뽑기 확률표가 이 화면과 달라요")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // COLLECTION-6: after the old end date the same screen still lists them
  at = Date.parse("2027-01-05T12:00:00+09:00");
  await page.reload();
  await expect(page.getByRole("button", { name: "확률 상세" })).toBeVisible();
  await page.getByRole("button", { name: "확률 상세" }).click();
  await expect(page.getByRole("dialog", { name: "뽑기 확률 상세" }).locator('tr[data-item="dice.christmas"]')).toHaveCount(1);
  expect(await noOverflow(page)).toBe(true);
});

test("뽑기 확률·기록(DRAW-UI): 기본 화면은 등급 그래프만, 족보·판정 순서·상품별 확률은 상세, 기록은 버튼 (표시값 = drawOdds)", async ({ page }) => {
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  const history = [{ requestId: "r-1", pool: "standard", at, hand: "yacht", dice: [6, 6, 6, 6, 6], itemId: "dice.mint", duplicateCoins: 0, cost: 250 },
    { requestId: "r-0", pool: "standard", at: at - 60_000, hand: "pair", dice: [3, 3, 5, 1, 6], itemId: "dice.mint", duplicateCoins: 25, cost: 250 }];
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, remaining: 3, history, odds: { standard: drawOdds("standard", undefined, { now: at }).version } } } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  const view = oddsView("standard", false, at);
  const bars = page.getByRole("list", { name: "등급별 확률" });
  for (const t of view.tiers) await expect(bars.locator(`li[data-tier="${t.tier}"]`)).toContainText(formatChance(t.chance));
  // no combination counts or fractions on the main screen
  await expect(page.locator(".draw-panel")).not.toContainText("족보와 상품별 확률");
  await expect(page.getByText(/\/7,?776/).first()).toBeHidden();
  await expect(page.locator(".draw-history li").first()).toBeHidden();
  expect(await noOverflow(page)).toBe(true);

  await page.getByRole("button", { name: "확률 상세" }).click();
  const sheet = page.getByRole("dialog", { name: "뽑기 확률 상세" });
  await expect(sheet).toBeVisible();
  const items = view.tiers.flatMap((t) => t.items);
  await expect(sheet.locator("tbody tr[data-item]")).toHaveCount(items.length);
  for (const item of items) await expect(sheet.locator(`tr[data-item="${item.id}"] td`).last()).toHaveText(formatChance(item.chance));
  await expect(sheet).toContainText(view.version);
  await sheet.getByRole("tab", { name: "족보·판정 순서" }).click();
  const rows = sheet.locator("tr[data-hand]");
  await expect(rows).toHaveCount(9);
  await expect(rows.first()).toContainText("요트");
  await expect(rows.first()).toContainText("6/7,776");
  await expect(rows.first()).toContainText("0.077%");
  expect(await noOverflow(page)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.getByRole("button", { name: "최근 뽑기 기록" }).click();
  const log = page.getByRole("dialog", { name: "최근 뽑기 기록" });
  await expect(log.locator("li")).toHaveCount(2);
  await expect(log.locator("li").first()).toContainText("민트");
  await expect(log.locator("li").first()).toContainText("새 상품");
  await expect(log.locator("li").first()).toContainText("요트");
  await expect(log.locator("li").nth(1)).toContainText("중복 +25코인");
  expect(await noOverflow(page)).toBe(true);
});

test("반응형: 320~1920px에서 가로 넘침 없이 상점·인벤토리·뽑기를 표시하고, PC는 사이드바·모바일은 칩 줄", async ({ page }) => {
  await open(page, "shop", account([{ id: "dice.mint", level: 1 }]));
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const hash of ["shop", "inventory", "draw"]) {
      await page.goto(`?online-server=${encodeURIComponent(SERVER)}#${hash}`);
      await expect(page.locator(".items-hub")).toBeVisible();
      if (hash !== "draw") await expect(page.getByRole("tablist", { name: "상품군" })).toBeVisible();
      expect(await noOverflow(page), `${hash} @ ${width}px`).toBe(true);
    }
    await page.goto(`?online-server=${encodeURIComponent(SERVER)}#shop`);
    const nav = page.getByRole("tablist", { name: "상품군" });
    const box = (await nav.boundingBox())!;
    if (width > 1000) expect(box.height).toBeGreaterThan(box.width); // vertical sidebar
    else expect(box.width).toBeGreaterThan(box.height); // chip row
  }
});

test("크리스마스 상시 판매(COLLECTION-6): 시즌 전·중·후 어느 날이든 주사위 목록에 dice.christmas가 나온다", async ({ page }) => {
  // DEVOPS-7: only the catalog is checked, so use a phone-sized viewport (the shop draws a 3D preview for every visible item).
  await page.setViewportSize({ width: 390, height: 844 });
  await fixClock(page, DURING_CHRISTMAS);
  await page.goto("#shop");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await expect(page.locator('.shop-grid-full [data-item="dice.christmas"]')).toBeVisible();
  await expect(page.getByText(/기간 한정|판매 예정|남은 기간/)).toHaveCount(0);
  await page.close();
  const before = await page.context().newPage();
  await before.setViewportSize({ width: 390, height: 844 });
  await fixClock(before, "2027-02-01T12:00:00+09:00");
  await before.goto("#shop");
  await before.getByRole("tab", { name: /^주사위/ }).click();
  await expect(before.locator('.shop-grid-full [data-item="dice.christmas"]')).toBeVisible();
  await before.close();
});

test("카드 썸네일: 비동기 정지 이미지 공급자(FX-1 loadDiceThumbnail 자리)는 화면 안 카드만 요청하고, 그 전까지 2D 썸네일을 유지한다", async ({ page }) => {
  // CI shards run this on a loaded runner: the shop mounts ~30 canvases and the real FX-1 provider starts software-GL
  // stills for them at the same time, so the first paint can take far longer than the 10 s default. The assertions are
  // unchanged; only the wait for each stage follows the machine.
  test.setTimeout(120_000);
  const LOADED = { timeout: 45_000 };
  await fixClock(page, BEFORE_SEASONS);
  await page.goto("#shop");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  // 2D first; after INT-1 the real FX-1 still provider (src/shell/shop/fx1-stills.ts) may already have replaced it
  await expect(page.locator('[data-item="dice.mint"] canvas.dice-face-thumb, [data-item="dice.mint"] img.item-thumb-still').first()).toBeVisible(LOADED);
  await page.evaluate(() => {
    (window as any).__stillRequests = [];
    (window as any).__yachtlabPreview.register({
      id: "test-stills", categories: ["dice"],
      thumbnailAsync: async (item: { id: string }, level: number, px: number) => {
        (window as any).__stillRequests.push(`${item.id}@${level}/${px}`);
        const c = document.createElement("canvas"); c.width = c.height = px;
        const g = c.getContext("2d")!; g.fillStyle = "#123456"; g.fillRect(0, 0, px, px);
        return c.toDataURL();
      },
    });
  });
  await page.getByRole("tab", { name: /^보드판/ }).click(); // remount the grid so cards pick the provider up
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await expect(page.locator('[data-item="dice.mint"] img.item-thumb-still')).toBeVisible(LOADED);
  const requested: string[] = await page.evaluate(() => (window as any).__stillRequests);
  expect(requested).toContain("dice.mint@1/152");
  // Count cards, not calls: a card may ask again when the grid re-renders or remounts (dev StrictMode doubles the
  // effect, a tab switch mounts the grid twice), which made the raw call count flaky (60 calls for 30 cards).
  const cards = new Set(requested.map((r) => r.split("@")[0]));
  expect(cards.size).toBeLessThan(34); // only cards near the viewport, not all 34 dice
  await expect(page.locator(".stage-board")).toHaveCount(0); // still no live renderer on the grid
});


test("409 거절(가격·단계 변경): 상세 창 안에 서버 문구를 보이고, 보유·잔액을 바꾸지 않으며, 최신 스냅숏을 다시 불러온다", async ({ page }) => {
  const acc = account([{ id: "dice.thunder", level: 1 }], {}, 30000); // ITEM-1B: 번개 주사위 강화 12,000
  let economyLoads = 0;
  page.on("request", (r) => r.method() === "GET" && r.url().endsWith("/api/me/economy") && economyLoads++);
  await open(page, "shop", acc);
  // registered after the account mock: the most recent route wins
  await page.route(SERVER + "/api/me/shop/**", (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(route.request().url()).pathname;
    const error = path.endsWith("/buy") ? { code: "PRICE_CHANGED", message: "가격이 바뀌었어요. 새 가격을 확인해 주세요." } : { code: "LEVEL_CHANGED", message: "이미 강화된 상품이에요. 보유 단계를 확인해 주세요." };
    return route.fulfill({ status: 409, contentType: "application/json", headers: cors, body: JSON.stringify({ error }) });
  });
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "민트 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "민트 상세" });
  const before = economyLoads;
  await dialog.getByRole("button", { name: /민트 코인 \d+으로 구매/ }).click();
  await page.getByRole("dialog", { name: "구매할까요?" }).getByRole("button", { name: "구매", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("가격이 바뀌었어요. 새 가격을 확인해 주세요.");
  await expect.poll(() => economyLoads).toBeGreaterThan(before);
  await expect(page.getByTestId("coins")).toHaveText("30,000");
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-item="dice.mint"]')).not.toContainText("보유 중");
  // upgrade refused from the inventory list (the same confirm path as the detail)
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#inventory`);
  await page.getByRole("button", { name: /번개 목록에서 Lv\.2로 강화/ }).click();
  await page.getByRole("dialog", { name: "강화할까요?" }).getByRole("button", { name: "강화", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("이미 강화된 상품이에요. 보유 단계를 확인해 주세요.");
  await expect(page.locator('[data-item="dice.thunder"]')).toContainText("Lv.1/3");
});

test("뽑기 연출 (GACHA-UX-3): 대기 → 뽑기 → 등급 공개 → 상품 쇼케이스, 건너뛰기·한 번 더, 요청은 뽑기당 한 번", async ({ page }) => {
  test.setTimeout(120_000); // timed show on a loaded CI runner: stage waits below follow the machine, the asserted order is unchanged
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ diceQuality: "2.5d" })));
  // The common tier's reveal lasts 380 ms, shorter than a loaded runner's polling gap, so the order of phases is recorded in the page.
  await page.addInitScript(() => {
    const w = window as unknown as { __drawPhases: string[] };
    w.__drawPhases = [];
    new MutationObserver((list) => {
      for (const m of list) {
        const el = m.target as HTMLElement;
        if (m.attributeName === "data-phase" && el.classList?.contains("draw-board")) w.__drawPhases.push(el.dataset.phase ?? "");
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-phase"] });
  });
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  const posts: string[] = [];
  let receipt: Record<string, unknown> | undefined;
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    if (route.request().method() === "POST") {
      const { requestId } = route.request().postDataJSON();
      posts.push(requestId);
      receipt = posts.length === 1
        ? { requestId, pool: "standard", at, hand: "full", dice: [2, 2, 6, 6, 6], itemId: "board.ocean", duplicateCoins: 0, cost: 250 }
        : { requestId, pool: "standard", at, hand: "pair", dice: [3, 3, 5, 1, 6], itemId: "dice.mint", duplicateCoins: 25, cost: 250 };
    }
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, remaining: 5 - posts.length, history: receipt ? [receipt] : [] }, ...(receipt ? { receipt } : {}) } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  const board = page.locator(".draw-board");
  await expect(board.locator(".draw-idle")).toBeVisible(); // never an empty dark table: a plinth and a line say where the item appears
  await expect(board.locator(".draw-idle .draw-pedestal")).toBeVisible();
  await expect(board.locator(".draw-idle-hint")).toContainText("공개돼요");
  await page.getByRole("button", { name: "250코인으로 뽑기" }).click();
  // nothing about the result is shown while the request is in flight (no tier colour)
  await expect(board).toHaveAttribute("data-phase", /charge|reveal/);
  // the server's answer is in: the 영웅 moment plays before the showcase (no throw, no hand step)
  await expect(board).toHaveAttribute("data-phase", "reveal", { timeout: 25_000 });
  await expect(board).toHaveAttribute("data-tier", "epic");
  await expect(board.locator(".draw-burst.burst-sigil")).toBeVisible({ timeout: 25_000 });
  const showcase = page.locator(".draw-result.showcase");
  await expect(showcase).toContainText("바다", { timeout: 25_000 });
  await expect(showcase).toContainText("새 상품 획득");
  await expect(showcase.locator(".draw-new-badge")).toBeVisible();
  await expect(showcase.locator(".die-icon.in-hand")).toHaveCount(5);
  // one more (a single draw never asks first), then skip the show
  await showcase.getByRole("button", { name: "250코인으로 한 번 더" }).click();
  await expect(board).toHaveAttribute("data-phase", /charge|reveal/);
  await expect(page.getByRole("dialog")).toBeHidden();
  // (a duplicate common reveal is over in 380 ms: wait for "reveal or already the result", then check the recorded order)
  await expect(board).toHaveAttribute("data-phase", /reveal|result/, { timeout: 25_000 });
  // Skip by pressing the stage while the show still runs (the press does the same skip as the "연출 건너뛰기" button, which detaches
  // when the phase moves on). Past the show there is nothing left to skip.
  if ((await board.getAttribute("data-phase")) === "reveal") await board.click({ position: { x: 24, y: 24 } });
  const phases = await page.evaluate(() => (window as unknown as { __drawPhases: string[] }).__drawPhases);
  expect(phases.slice(-3)).toEqual(["charge", "reveal", "result"]); // the second draw went charge → reveal → result, whether or not the press caught it
  await expect(showcase).toContainText("민트");
  await expect(showcase).toContainText("이미 보유 · 25코인 환급");
  await expect(showcase).toHaveClass(/duplicate/);
  await expect(showcase.locator(".die-icon.in-hand")).toHaveCount(2);
  await showcase.getByRole("button", { name: "확인" }).click();
  await expect(page.locator(".draw-result.compact")).toContainText("3 · 3 · 5 · 1 · 6");
  expect(posts).toHaveLength(2);
  expect(new Set(posts).size).toBe(2);
  expect(await noOverflow(page)).toBe(true);
});

test("뽑기 결과 쇼케이스는 작은 모바일 화면에서도 고정 헤더에 가리지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 640 });
  const acc = account();
  await page.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session("a"));
  const at = Date.parse("2026-12-10T12:00:00+09:00");
  let receipt: Record<string, unknown> | undefined;
  await page.route(SERVER + "/**", async (route) => {
    if (!route.request().url().endsWith("/api/me/shop/draw") || route.request().method() === "OPTIONS") return acc.handle(route);
    if (route.request().method() === "POST") receipt = { requestId: route.request().postDataJSON().requestId, pool: "standard", at, hand: "pair", dice: [3, 3, 5, 1, 6], itemId: "dice.mint", duplicateCoins: 0, cost: 250 };
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { snapshot: acc.snap, draw: { now: at, remaining: 4, history: [] }, ...(receipt ? { receipt } : {}) } });
  });
  await page.goto(`?online-server=${encodeURIComponent(SERVER)}#draw`);
  const go = page.getByRole("button", { name: "250코인으로 뽑기" });
  await go.scrollIntoViewIfNeeded();
  await go.click();
  const art = page.locator(".draw-result.showcase .draw-result-art");
  await expect(art).toBeVisible();
  await expect.poll(async () => {
    const header = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("header")].filter((h) => ["fixed", "sticky"].includes(getComputedStyle(h).position)).map((h) => h.getBoundingClientRect().bottom)));
    return (await art.boundingBox())!.y - header;
  }).toBeGreaterThanOrEqual(0);
});

test("SHOP-FILTER-2: 둘러보기에서 스크롤한 뒤 등급을 골라도 툴바가 화면에서 튀지 않는다", async ({ page }) => {
  await fixClock(page, BEFORE_SEASONS);
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(size);
    await page.goto("about:blank");
    await page.goto("#shop");
    await expect(page.getByRole("region", { name: "에디터 추천", exact: true })).toBeVisible();
    const toolbarTop = () => page.locator(".shop-toolbar").evaluate((e) => Math.round(e.getBoundingClientRect().top));
    await page.evaluate(() => { const t = document.querySelector(".shop-toolbar")!; window.scrollTo(0, t.getBoundingClientRect().top + scrollY - 70); });
    const before = await toolbarTop();
    await pickOption(page, "등급", "신화");
    await expect(page.locator(".shop-result-summary")).toBeVisible();
    const after = await toolbarTop();
    expect(Math.abs(after - before), `${size.width}px 툴바 이동`).toBeLessThanOrEqual(12);
  }
});

test("SHOP-FILTER-3: 상세 필터 드롭다운 목록이 모든 항목을 보이는 높이로 열리고 닫힌다", async ({ page }) => {
  await fixClock(page, BEFORE_SEASONS);
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(size);
    await page.goto("about:blank");
    await page.goto("#shop");
    await page.getByRole("tab", { name: /^주사위/ }).click();
    const toggle = page.getByRole("button", { name: /^상세 필터/ });
    await toggle.click();
    for (const label of ["가격", "가격대", "테마 컬렉션"]) {
      await page.getByRole("combobox", { name: label, exact: true }).click();
      const list = page.getByRole("listbox", { name: label, exact: true });
      await expect(list, `${size.width}px ${label}`).toBeVisible();
      const m = await list.evaluate((e) => ({ h: e.clientHeight, sh: e.scrollHeight, n: e.querySelectorAll("li").length }));
      expect(m.n).toBeGreaterThan(1);
      // never collapsed: at least two rows are visible, and a short list shows entirely
      expect(m.h, `${size.width}px ${label} 목록 높이`).toBeGreaterThanOrEqual(Math.min(m.sh, 100));
      await expect(list.getByRole("option").first()).toBeInViewport();
      // outside click (still inside the panel/sheet, so only the dropdown closes)
      await page.locator(".shop-filter-sheet-head h2, .shop-detail-panel").first().dispatchEvent("pointerdown");
      await expect(list).toHaveCount(0);
    }
  }
});

test("상점: 다른 상품군으로 넘어가면 화면에서 사라진 주사위 카드의 미리보기 렌더는 대기열에서 빠진다", async ({ page }) => {
  // Live dice stills (a build without build-time stills) render one at a time, each a long task. A card that left the screen while it waited
  // must not be rendered: it only delayed the cards that are on screen (a click took seconds on a busy CI shard).
  await page.addInitScript(() => {
    const w = window as unknown as { __webp: number };
    w.__webp = 0;
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (type?: string, quality?: number) {
      if (type === "image/webp") w.__webp++;
      return toDataURL.call(this, type, quality);
    };
  });
  await open(page, "shop", account([{ id: "dice.mint", level: 1 }], { dice: "dice.mint" }));
  const nav = page.getByRole("tablist", { name: "상품군" });
  await nav.getByRole("tab", { name: /^주사위/ }).click();
  await expect(page.getByRole("list", { name: "주사위 상품" }).locator(".item-card").first()).toBeVisible();
  const cards = await page.locator(".shop-grid-full .item-card, .item-card").count();
  await nav.getByRole("tab", { name: /^보드판/ }).click();
  await expect(page.getByRole("list", { name: "보드판 상품" }).locator(".item-card").first()).toBeVisible();
  const count = () => page.evaluate(() => (window as unknown as { __webp: number }).__webp);
  // the queue settles: the same number twice in a row (events, not a fixed wait)
  let last = -1;
  await expect.poll(async () => { const c = await count(); const same = c === last; last = c; return same; }, { timeout: 30_000, intervals: [600] }).toBe(true);
  expect(cards).toBeGreaterThan(12);
  expect(last, `주사위 카드 ${cards}장 중 화면을 떠난 카드까지 렌더하지 않아야 한다`).toBeLessThan(Math.ceil(cards / 2));
});
