import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * LAB-INTEGRATED-1 (OWNER 12-22 §10): the game site framed by ANOTHER origin (the admin console) opens the labs and offline
 * practice only; an online or shop screen falls back to the lab with a short note. A same-origin top-level page is unchanged.
 * The parent page is a mocked cross-origin document; no server is reached.
 */
test("framed by another origin: labs and offline practice open, online and shop fall back to the lab", async ({ page, baseURL }) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  const child = new URL("?lab=1#tutorial-lab", baseURL).href;
  // A real loopback page on another port and host name = another origin (a mocked route parent is blocked by private-network rules).
  const parent = createServer((_, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(`<!doctype html><title>console</title><iframe id="f" src="${child}" style="width:1000px;height:700px"></iframe>`); });
  await new Promise<void>((ok) => parent.listen(0, "127.0.0.1", ok));
  try {
  await page.goto(`http://localhost:${(parent.address() as AddressInfo).port}/`);
  const f = page.frameLocator("#f");
  await expect(f.getByRole("heading", { name: "튜토리얼 테스트" })).toBeVisible();
  const frame = page.frames().find((x) => x.url().startsWith(new URL(baseURL!).origin))!;
  for (const blocked of ["online", "shop", "rewards", "friends"]) {
    await frame.evaluate((h) => { location.hash = h; }, blocked);
    await expect.poll(() => frame.evaluate(() => location.hash)).toBe("#tutorial-lab");
  }
  await expect(f.getByText("관리자 연구실 안에서는 열 수 없는 화면이에요.")).toBeVisible();
  await frame.evaluate(() => { location.hash = "learn"; });
  await expect.poll(() => frame.evaluate(() => location.hash)).toBe("#learn");
  } finally {
    parent.close();
  }
});

test("not framed: the same screens open as before", async ({ page }) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("#shop");
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#shop");
});

/**
 * DESIGN-REVIEW-1: the comparison pages of the design lab. Each side is the real screen with its own storage and no server, and
 * the same address does nothing on a page whose labs are closed (unit test: parseDesign).
 */
test("design comparison: both sides open, isolated from this browser's data and from the network", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1:5173/") && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await page.goto("?labitem=design#cosmetics-lab");
  await page.evaluate(() => localStorage.setItem("yachtlab.probe", "mine"));
  await page.getByRole("button", { name: "비교 화면 열기" }).click();
  // a phone shows one design at its true size and changes it with the buttons; a wide screen shows them side by side
  const phone = page.viewportSize()!.width <= 760;
  const show = async (name: string) => { if (phone) await page.getByRole("button", { name, exact: true }).click(); };
  await show("A 운영");
  await expect(page.frameLocator('iframe[title="홈 A 운영"]').locator(".lobby-e")).toBeVisible();
  // the dropped redesign stays for reference and opens only when asked for
  await expect(page.locator('iframe[title="홈 C안 (참고)"]')).toHaveCount(0);
  await page.getByRole("button", { name: "C안 (참고)", exact: true }).click();
  await expect(page.frameLocator('iframe[title="홈 C안 (참고)"]').locator(".home-c")).toBeVisible();
  await show("최종 B안");
  const next = page.frameLocator('iframe[title="홈 최종 B안"]');
  await expect(next.locator(".home-next")).toBeVisible();
  const frame = page.frames().find((f) => f.url().includes("design=home"))!;
  expect(await frame.evaluate(async () => {
    let socket = "opened";
    try { new WebSocket("ws://127.0.0.1:9"); } catch { socket = "refused"; }
    const other = await fetch("https://example.com/api/match", { method: "POST" });
    return { probe: localStorage.getItem("yachtlab.probe"), socket, status: other.status };
  })).toEqual({ probe: null, socket: "refused", status: 404 });
  await next.getByRole("button", { name: "AI 대전" }).click();
  await expect.poll(() => frame.evaluate(() => location.hash)).toBe("#play-setup");
  // Nothing of the comparison leaks into the page around it.
  expect(await page.evaluate(() => [document.documentElement.dataset.design ?? null, localStorage.getItem("yachtlab.probe"), localStorage.getItem("yachtlab.session.v1")])).toEqual([null, "mine", null]);
  expect(outside).toEqual([]);
});

for (const [name, width, height] of [["phone", 390, 844], ["landscape", 844, 390]] as const) {
  test(`a board theme names its recommended candidate and every choice can be pressed: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("?labitem=design#cosmetics-lab");
    await page.getByRole("button", { name: "비교 화면 열기" }).click();
    const bar = page.locator(".dc-bar");
    await bar.getByLabel("비교할 화면").selectOption("theme:volcano");
    await expect(bar.locator(".dc-advice")).toContainText("추천 후보 B1");
    await bar.getByRole("button", { name: "후보 B1 · 추천" }).click();
    await expect(page.locator('iframe[title="화산 후보 B1 · 추천"]')).toBeVisible();
    await bar.getByRole("button", { name: "비교 닫기" }).click();
    await expect(page.locator(".design-compare")).toHaveCount(0);
  });
}

for (const [name, width, height] of [["phone", 390, 844], ["small phone", 320, 568], ["landscape", 844, 390], ["pc", 1366, 768]] as const) {
  test(`design candidates fit the screen: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const [design, query, hash, ready] of [["home", "", "home", ".hn-mode"], ["result", "&scene=comeback", "home", ".a3-main-actions .primary"], ["shop", "", "shop", ".item-card"], ["pages", "", "records", ".record-stats"], ["table", "", "play", ".roll-button"], ["room", "&scene=room", "home", ".online-start"], ["room", "", "online", ".online-start"], ["review", "&scene=review", "home", ".review-player"]] as const) {
      await page.goto(`?design=${design}&online-server=http%3A%2F%2F127.0.0.1%3A9${query}#${hash}`);
      await expect(page.locator(ready).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), design).toBeLessThanOrEqual(0);
      // the waiting room places its parts on a grid by name: no part may lie on another (the start button floats over the page on an upright phone)
      if (design === "room" && query) expect(await page.evaluate(() => {
        const boxes = [...document.querySelectorAll(".online-room-code, .online-players, .lobby-settings, .lobby-intent, .online-start, .online-leave")]
          .filter((e) => getComputedStyle(e).position !== "sticky").map((e) => [e.className, e.getBoundingClientRect()] as const);
        return boxes.flatMap(([a, x], i) => boxes.slice(i + 1).filter(([, y]) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1).map(([b]) => `${a} / ${b}`));
      })).toEqual([]);
    }
  });
}

for (const [name, width, height] of [["phone", 390, 844], ["small phone", 320, 568], ["landscape", 844, 390], ["pc", 1366, 768]] as const) {
  test(`the redesign fits the screen and its main act can be pressed: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const [design, query, hash, act] of [["c-home", "", "home", ".hc-mode"], ["c-table", "", "play", ".roll-button"], ["c-shop", "", "shop", ".sp-buy button"], ["c-inventory", "", "inventory", ".lk-rack button"], ["c-room", "&scene=room", "home", ".rm-start"], ["c-room", "", "online", ".online-start"], ["c-pages", "", "records", ".lg-mast button"], ["c-pages", "", "quests", ".quest-tabs button"], ["c-pages", "", "friends", ".friend-code"], ["c-pages", "", "play-setup", ".setup-start"], ["c-pages", "", "draw", ".draw-go"]] as const) {
      await page.goto(`?design=${design}&online-server=http%3A%2F%2F127.0.0.1%3A9${query}#${hash}`);
      const button = page.locator(act).first();
      await expect(button).toBeVisible();
      await button.click({ trial: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${design} ${hash}`).toBeLessThanOrEqual(0);
    }
  });
}

for (const [name, width, height] of [["phone", 390, 844], ["small phone", 320, 568], ["landscape", 844, 390], ["pc", 1366, 768]] as const) {
  test(`every notice lies inside the screen and can be answered, in all three designs: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const design of ["current", "home,table,notices", "c-home,c-table,c-notices"]) {
      await page.goto(`?design=${design}&online-server=http%3A%2F%2F127.0.0.1%3A9&scene=notices#home`);
      const picker = page.getByRole("navigation", { name: "보여 줄 알림" });
      for (const [notice, root, act] of [["새 버전", ".update-notice", "새로고침"], ["상대 찾음", ".ui1-match-popup, .mm-match-bar", "지금 입장"], ["친구 초대", ".invite-toast", "수락"], ["경기 보상", ".match-rewards", "보상 알림 닫기"], ["공지", ".ui1-notice", "공지 닫기"], ["통계 동의", ".stats-consent", "보내기"]] as const) {
        await picker.getByRole("button", { name: notice, exact: true }).click();
        const shown = page.locator(root).first();
        await expect(shown).toBeVisible();
        await shown.getByRole("button", { name: act, exact: true }).click({ trial: true });
        const box = (await shown.boundingBox())!;
        expect([box.x >= -0.5, box.y >= -0.5, box.x + box.width <= width + 0.5, box.y + box.height <= height + 0.5], `${design} ${notice} ${JSON.stringify(box)}`).toEqual([true, true, true, true]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), design).toBeLessThanOrEqual(0);
    }
  });
}

const FINAL = "home,table,result,shop,pages,room,review,notices,settings,tutorial", OFFLINE = "&online-server=http%3A%2F%2F127.0.0.1%3A9";

for (const [name, width, height] of [["phone", 390, 844], ["landscape", 844, 390], ["laptop", 1366, 650]] as const) {
  test(`final B: every way to play is in the first view of the home and no notice lies on a control: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`?design=${FINAL}${OFFLINE}&scene=notices#home`);
    const picker = page.getByRole("navigation", { name: "보여 줄 알림" });
    await page.addStyleTag({ content: ".notice-picker { opacity: 0; pointer-events: none; }" });
    await expect(page.locator(".hn-mode")).toHaveCount(4);
    for (const [notice, root] of [["새 버전", ".update-notice"], ["빠른 대전", ".mm-match-bar"], ["친구 초대", ".invite-toast"], ["경기 보상", ".match-rewards"], ["통계 동의", ".stats-consent"], ["짧은 알림", ".ui-toast"]] as const) {
      await picker.getByRole("button", { name: notice, exact: true }).dispatchEvent("click");
      await expect(page.locator(root)).toBeVisible();
      const top = (await page.locator(root).boundingBox())!.y;
      for (const act of [page.locator(".lobby-quick-button"), ...(await page.locator(".hn-mode").all())]) {
        const box = (await act.boundingBox())!;
        expect(box.y + box.height, notice).toBeLessThanOrEqual(top);
      }
    }
    // during a game the short ones are read in the header band, off the table and off the header's own buttons
    for (const [notice, root] of [["상대 연결 끊김", ".online-banner"], ["0점 기록", ".a3-zero-toast"]] as const) {
      await picker.getByRole("button", { name: notice, exact: true }).dispatchEvent("click");
      const box = (await page.locator(root).boundingBox())!;
      const header = (await page.locator(".shell-top").boundingBox())!;
      expect(box.y + box.height, notice).toBeLessThanOrEqual(header.y + header.height + 3);
      for (const act of await page.locator(".shell-top button:visible").all()) {
        const b = (await act.boundingBox())!;
        expect(Math.min(b.x + b.width, box.x + box.width) - Math.max(b.x, box.x), `${notice} ${await act.getAttribute("aria-label")}`).toBeLessThanOrEqual(0);
      }
    }
  });
}

test("final B: the lead graph of a result reads any round, for two players and for teams", async ({ page }) => {
  for (const [scene, last] of [["comeback", "+33"], ["team", "+163"]] as const) {
    await page.goto(`?design=${FINAL}${OFFLINE}&scene=${scene}#home`);
    const chart = page.locator(".lead-chart");
    await expect(chart.locator("output")).toHaveText(`12라운드 ${last}`);
    const plot = chart.locator(".lead-plot"), box = (await plot.boundingBox())!;
    await plot.dispatchEvent("pointerdown", { clientX: box.x + 1, clientY: box.y + 5 });
    await expect(chart.locator("output")).toContainText("1라운드");
  }
  await page.goto(`?design=${FINAL}${OFFLINE}&scene=solo#home`);
  await expect(page.locator(".a3-score").first()).toBeVisible();
  await expect(page.locator(".lead-chart")).toHaveCount(0);
});

test("final B: with three or four players everybody has a line that ends at their own name and gap", async ({ page }) => {
  for (const [scene, end] of [["three", { Marina: "1위", Captain: "-31", Skipper: "-113" }], ["four", { Harbor: "1위", Captain: "-19", Marina: "-50", Skipper: "-132" }]] as const) {
    await page.goto(`?design=${FINAL}${OFFLINE}&scene=${scene}#home`);
    const chart = page.locator(".lead-chart"), names = chart.locator(".gap-names span");
    await expect(names).toHaveText(Object.entries(end).map(([name, gap]) => name + gap));
    await expect(chart.locator("polyline")).toHaveCount(Object.keys(end).length);
    const boxes = await names.evaluateAll((all) => all.map((n) => { const b = n.getBoundingClientRect(); return [b.top, b.bottom]; }));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `${scene}: names ${i - 1} and ${i}`).toBeGreaterThanOrEqual(boxes[i - 1][1] - 1);
    expect(new Set(await names.evaluateAll((all) => all.map((n) => getComputedStyle(n, "::before").backgroundColor))).size).toBe(boxes.length);
    const plot = chart.locator(".lead-plot"), box = (await plot.boundingBox())!;
    await plot.dispatchEvent("pointerdown", { clientX: box.x + 1, clientY: box.y + 5 });
    await expect(chart.locator("output")).toHaveText("1라운드");
  }
  // A bigger room: this player, though last, and the three best of the others.
  await page.goto(`?design=${FINAL}${OFFLINE}&scene=six#home`);
  await expect(page.locator(".gap-names em")).toHaveText(["Harbor", "Pilot", "Marina", "Captain"]);
  await expect(page.locator(".gaps polyline")).toHaveCount(4);
});

test("final B: a phone shows every shop category at once, each one a finger wide", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`?design=${FINAL}${OFFLINE}#shop`);
    const tabs = page.locator(".shop-side .cat-nav [role=tab]");
    await expect(tabs).toHaveCount(10);
    for (const b of await tabs.evaluateAll((all) => all.map((n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, w: r.width, h: r.height, cut: n.scrollWidth > n.clientWidth + 1 }; }))) {
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(width);
      expect(Math.min(b.w, b.h)).toBeGreaterThanOrEqual(44);
      expect(b.cut).toBe(false);
    }
    const pill = (await page.locator(".items-head .hub-tabs").boundingBox())!, last = (await page.locator(".items-head .hub-tabs button").last().boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual(pill.x + pill.width);
  }
});

test("final B: choosing a language in the settings changes the page in place", async ({ page }) => {
  await page.goto(`?design=${FINAL}${OFFLINE}&scene=settings#home`);
  await page.locator(".st-tab").nth(3).click();
  await page.evaluate(() => { (window as { stays?: boolean }).stays = true; });
  await page.getByRole("radio", { name: "English" }).click();
  await expect(page.locator(".st-tab").first()).toHaveText("Sound");
  await expect(page.locator(".hn-mode").first()).toContainText("Friend match");
  expect(await page.evaluate(() => (window as { stays?: boolean }).stays)).toBe(true);
});

test("the redesigned review: moving along the match shows the move under the finger", async ({ page }) => {
  await page.goto("?design=c-review&online-server=http%3A%2F%2F127.0.0.1%3A9&scene=review#home");
  const tide = page.getByRole("slider", { name: "경기 흐름" });
  await expect(tide).toBeVisible({ timeout: 40_000 });
  await tide.fill("20");
  await expect(page.locator(".rc-rounds [aria-pressed=true]")).toHaveCount(1);
  await page.locator(".rc-rounds button").nth(11).click();
  await expect(page.locator(".rc-rounds [aria-pressed=true]")).toHaveText("12");
  await expect(page.locator(".rc-dice svg")).toHaveCount(5);
});

test("reduced motion: a speech bubble sample in the shop stays visible, and the account area draws no focus box", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("?design=current&online-server=http%3A%2F%2F127.0.0.1%3A9#shop");
  const bubble = page.locator('.item-card[data-cat="bubble"] .feed-msg').first();
  await expect(bubble).toBeAttached();
  expect(await bubble.evaluate((e) => [getComputedStyle(e).animationName, getComputedStyle(e).opacity])).toEqual(["none", "1"]);
  await page.goto("?design=current&online-server=http%3A%2F%2F127.0.0.1%3A9#account");
  const account = page.locator("#profile-account-settings");
  await expect(account).toBeVisible();
  await account.focus();
  expect(await account.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("none");
});

for (const [name, width, height] of [["small phone", 320, 568], ["phone", 390, 844], ["phone on its side", 844, 390], ["PC", 1366, 768]] as const) for (const design of ["home,settings", "c-home,c-settings"]) test(`settings show one group at a time and fit: ${design}, ${name}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto(`?design=${design}&online-server=${encodeURIComponent("http://127.0.0.1:9")}&scene=settings#home`);
  const dialog = page.getByRole("dialog", { name: "설정" });
  const tabs = dialog.locator(".st-tab");
  await expect(tabs).toHaveCount(6);
  for (let i = 0; i < 6; i++) {
    await tabs.nth(i).click();
    await expect(dialog.locator(".st-panel")).toHaveCount(1);
    const out = await dialog.evaluate((d) => [...d.querySelectorAll("button, input, strong")].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.width < 1; }).length);
    expect(out).toBe(0);
  }
  await tabs.nth(0).click();
  await dialog.getByRole("switch", { name: "배경 음악" }).click();
  await expect(dialog.getByRole("slider", { name: "배경 음악" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
