import { returningVisitorState } from "./visitor";
import { devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { nick, withMotion } from "./helpers";

/**
 * DICE-SEL (D-260/D-261): online dice selection answers on the tapping screen at once (no wait for the
 * server), stays consistent under a slow connection (fast toggles, out-of-date echoes, a roll right after
 * a toggle, a reload), and a held 3D die carries no frame of its own (the "orange square") while the
 * keyboard focus ring stays.
 */
let worker: LocalWorker;
const ORIGIN = "http://127.0.0.1:5173";
const contexts: BrowserContext[] = [];
test.beforeAll(async ({}, info) => {
  if (info.project.name === "mobile") return;
  test.setTimeout(120_000);
  worker = await startLocalWorker({ ALLOWED_ORIGINS: ORIGIN, TURN_TIMEOUT_MS: "0", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
});
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await worker?.stop();
});

/** Delays every WebSocket frame by `ms` each way (a slow mobile connection), in the page itself. */
function slowSocket(ms: number) {
  const Orig = window.WebSocket;
  class Slow extends Orig {
    constructor(url: string | URL, p?: string | string[]) {
      super(url, p);
      let user: ((e: MessageEvent) => void) | null = null;
      Object.defineProperty(this, "onmessage", { set: (fn) => (user = fn), get: () => user });
      super.addEventListener("message", (e) => {
        const data = (e as MessageEvent).data;
        setTimeout(() => user?.call(this, new MessageEvent("message", { data })), ms);
      });
    }
    send(d: string) {
      setTimeout(() => {
        if (this.readyState === Orig.OPEN) super.send(d);
      }, ms);
    }
  }
  window.WebSocket = Slow as typeof WebSocket;
}

async function device(browser: Browser, phone: boolean, delayMs = 0): Promise<Page> {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(phone ? devices["Pixel 7"] : { viewport: { width: 1366, height: 900 } }), baseURL: ORIGIN + "/YachtLab/", reducedMotion: "no-preference" });
  contexts.push(ctx);
  const p = await ctx.newPage();
  if (delayMs) await p.addInitScript(slowSocket, delayMs);
  return p;
}

async function quickPair(browser: Browser, delayMs: number) {
  const a = await device(browser, false, delayMs);
  const b = await device(browser, true, delayMs);
  for (const [p, n] of [[a, "선택A"], [b, "선택B"]] as const) {
    await p.goto(`?online-server=${encodeURIComponent(worker.url)}#online`);
    await nick(p, n);
    await p.getByRole("button", { name: "빠른 대전 시작" }).click();
  }
  let me: Page | null = null;
  await expect(async () => {
    for (const p of [a, b]) if (await p.locator(".roll-button:not(.waiting):enabled").count()) me = p;
    expect(me).not.toBeNull();
  }).toPass({ timeout: 30_000 });
  return { me: me! as Page, other: (me === a ? b : a) as Page };
}

const die = (p: Page, id: number) => p.locator(`.game-board .die-button[data-key="${id + 1}"]`);
const pressed = (p: Page) => p.evaluate(() => [...document.querySelectorAll(".game-board .die-button")].filter((d) => d.getAttribute("aria-pressed") === "true").map((d) => Number((d as HTMLElement).dataset.key) - 1).sort());

test("느린 연결(왕복 600ms)에서도 주사위 선택은 서버를 기다리지 않고 바로 바뀌고, 빠른 연속 선택·해제 뒤 오래된 응답이 화면을 되돌리지 않으며, 선택 직후 굴림과 새로고침에도 서버와 같다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(180_000);
  const { me, other } = await quickPair(browser, 300);
  await me.locator(".roll-button").click();
  await expect(die(me, 0)).toBeEnabled({ timeout: 20_000 });

  // 1) one tap: the tapping screen changes well before a 600 ms round trip could answer
  const ms = await me.evaluate(async () => {
    const el = document.querySelector<HTMLButtonElement>('.game-board .die-button[data-key="1"]')!;
    const t0 = performance.now();
    el.click();
    while (el.getAttribute("aria-pressed") !== "true" && performance.now() - t0 < 2000) await new Promise((r) => requestAnimationFrame(r));
    return performance.now() - t0;
  });
  expect(ms).toBeLessThan(250);

  // 2) fast toggles (each echo arrives 600 ms later, after newer taps): the screen never jumps back
  const seen: number[][] = [];
  const watch = setInterval(() => void pressed(me).then((x) => seen.push(x)).catch(() => undefined), 50);
  for (const id of [1, 0, 2, 1, 3]) {
    await die(me, id).click();
    await me.waitForTimeout(70);
  }
  const want = [2, 3];
  await expect.poll(() => pressed(me)).toEqual(want);
  await me.waitForTimeout(1500); // every echo has arrived
  clearInterval(watch);
  expect(await pressed(me)).toEqual(want);
  // after the final state first appeared, no older state came back
  const first = seen.findIndex((x) => x.join() === want.join());
  expect(first).toBeGreaterThanOrEqual(0);
  expect(seen.slice(first).every((x) => x.join() === want.join())).toBe(true);
  // the opponent's screen converges on the same selection and shelf order
  await expect(other.locator("[data-hold-order]")).toHaveAttribute("data-hold-order", "2,3", { timeout: 10_000 });

  // 3) a toggle right before the roll: the roll keeps exactly the dice on screen
  await die(me, 4).click();
  const before = await me.evaluate(() => [...document.querySelectorAll(".game-board .die-button")].map((d) => d.getAttribute("aria-label")));
  await me.locator(".roll-button").click();
  await expect(me.locator(".board-top b")).toHaveText("2", { timeout: 20_000 });
  await expect(die(me, 0)).toBeEnabled({ timeout: 20_000 });
  const after = await me.evaluate(() => [...document.querySelectorAll(".game-board .die-button")].map((d) => d.getAttribute("aria-label")));
  for (const id of [2, 3, 4]) expect(after[id]).toBe(before[id]); // kept dice keep their value and stay held
  expect(await pressed(me)).toEqual([2, 3, 4]);

  // 4) reload mid-turn: the server's selection comes back
  await die(me, 3).click();
  await expect.poll(() => pressed(me)).toEqual([2, 4]);
  await me.waitForTimeout(1200);
  await me.reload();
  await expect(me.locator(".board-top b")).toHaveText("2", { timeout: 20_000 });
  await expect.poll(() => pressed(me), { timeout: 15_000 }).toEqual([2, 4]);
});

test("3D 주사위: 고정한 주사위에 사각 테두리·그림자·들림이 없고(휴대폰·PC), 키보드 포커스 표시는 남는다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "두 화면 크기를 한 테스트에서 직접 만든다");
  for (const phone of [true, false]) {
    const p = await device(browser, phone);
    await withMotion(p, "3d");
    await p.goto("#solo");
    await p.locator(".roll-button").click();
    const d0 = p.locator('.die-hit[data-die-id="0"]');
    await expect(d0).toBeEnabled({ timeout: 15_000 });
    await (phone ? d0.tap() : d0.click());
    await expect(d0).toHaveAttribute("aria-pressed", "true");
    const look = await d0.evaluate((n) => {
      const s = getComputedStyle(n);
      return { border: s.borderTopColor, shadow: s.boxShadow, translate: s.translate, outline: n.matches(":focus-visible") ? s.outlineStyle : "none" };
    });
    expect(look).toEqual({ border: "rgba(0, 0, 0, 0)", shadow: "none", translate: "none", outline: "none" });
    // release: no frame left behind either
    await (phone ? d0.tap() : d0.click());
    await expect(d0).toHaveAttribute("aria-pressed", "false");
    expect(await d0.evaluate((n) => getComputedStyle(n).borderTopColor)).toBe("rgba(0, 0, 0, 0)");
    if (!phone) {
      // keyboard focus keeps its ring
      await d0.focus();
      await p.keyboard.press("Shift+Tab");
      await p.keyboard.press("Tab");
      const ring = await p.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return el?.classList.contains("die-hit") ? getComputedStyle(el).outlineStyle : "solid";
      });
      expect(ring).toBe("solid");
    }
  }
});
