import { expect, test, devices, type Browser, type Page } from "@playwright/test";
import { returningVisitorState } from "../ui/visitor";
import { nick } from "../ui/helpers";

/**
 * DICE-SEL (D-260): measures online dice selection on the public site against the deployed Worker, with
 * the real 3D table (motion on). For each tap it reports, in ms from the pointer press:
 *   own    — the tapped die shows its new state on the tapping screen (aria-pressed / held class)
 *   move   — the 3D die starts sliding (its hit target's transform changes)
 *   echo   — the server's `hold` echo for that tap arrives (network + Durable Object)
 *   remote — the other screen shows the change
 * plus long main-thread tasks and whether any die is left with a visible focus ring after taps.
 * Figures are GitHub-hosted headless Chromium (SwiftShader), not a real phone.
 */
// The origin of the site under test (LIVE_SITE_URL, like playwright.live.config.ts): the returning-visitor storage must be seeded
// for the SAME origin the page runs on, or the first-visit tours cover the online screen (the old github.io address now moves
// players to the official domain, so a fixed github.io origin left the page without it).
const ORIGIN = process.env.DICE_SEL_ORIGIN ?? new URL(process.env.LIVE_SITE_URL || "https://yachtdicelab.app/").origin;
/** Local dry run only: a loopback Worker (`?online-server=`) instead of the deployed one. */
const SERVER = process.env.DICE_SEL_SERVER ? `?online-server=${encodeURIComponent(process.env.DICE_SEL_SERVER)}` : "";

function instrument() {
  const w = window as unknown as { __sel: { log: { t: number; s: string }[] } };
  w.__sel = { log: [] };
  const now = () => performance.timeOrigin + performance.now();
  const log = (s: string) => w.__sel.log.push({ t: now(), s });
  const Orig = window.WebSocket;
  class Probe extends Orig {
    constructor(url: string | URL, p?: string | string[]) {
      super(url, p);
      this.addEventListener("message", (e) => {
        try {
          const m = JSON.parse((e as MessageEvent).data as string);
          if (m.t === "hold") log(`echo ${m.n} ${m.keep.join(",")}`);
          else if (m.t === "view") log(`view ${m.view.version}`);
        } catch {
          /* not JSON */
        }
      });
    }
    send(d: string) {
      try {
        const m = JSON.parse(d);
        if (m.t === "hold") log(`send ${m.n}`);
      } catch {
        /* */
      }
      super.send(d);
    }
  }
  window.WebSocket = Probe as typeof WebSocket;
  document.addEventListener("pointerdown", (e) => {
    const t = (e.target as HTMLElement).closest?.(".die-button");
    if (t) log(`down ${t.getAttribute("data-key")}`);
  }, true);
  const last = new Map<string, string>();
  const tick = () => {
    for (const el of document.querySelectorAll<HTMLElement>(".game-board .die-button")) {
      const id = el.dataset.key ?? "?";
      const pressed = el.getAttribute("aria-pressed") ?? "";
      if (last.get(id) !== undefined && last.get(id) !== pressed) log(`pressed ${id} ${pressed}`);
      last.set(id, pressed);
      const tf = el.style.transform;
      if (last.has("tf" + id) && last.get("tf" + id) !== tf) log(`move ${id}`);
      last.set("tf" + id, tf);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => log(`long ${Math.round(e.duration)}`))).observe({ type: "longtask" });
  } catch {
    /* unsupported */
  }
}

async function device(browser: Browser, kind: "desktop" | "phone") {
  const ctx = await browser.newContext({ storageState: returningVisitorState(ORIGIN), ...(kind === "phone" ? devices["Pixel 7"] : { viewport: { width: 1280, height: 900 } }), reducedMotion: "no-preference" });
  const p = await ctx.newPage();
  await p.addInitScript(instrument);
  return p;
}

test("공개 사이트: 온라인 주사위 선택 반응 시간(내 화면·3D·서버 응답·상대 화면)을 잰다", async ({ browser }) => {
  const a = await device(browser, "desktop");
  const b = await device(browser, "phone");
  await a.goto(SERVER + "#online");
  await nick(a, "측정A");
  const friend = a.getByRole("tab", { name: "친구 대전" });
  await expect(a.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
  if (await friend.count()) await friend.click();
  await a.getByRole("button", { name: "방 만들기" }).click();
  const link = await a.getByLabel("초대 링크").inputValue();
  await b.goto(link);
  await nick(b, "측정B");
  await b.getByRole("button", { name: "입장하기" }).click();
  await expect(a.getByRole("list", { name: "참가자" })).toContainText("측정B");
  await a.getByRole("button", { name: "게임 시작" }).click();

  const rows: string[] = [];
  for (let turn = 0; turn < 2; turn++) {
    let page: Page | null = null;
    await expect(async () => {
      for (const p of [a, b]) if (await p.locator(".roll-button:not(.waiting):enabled").count()) page = p;
      expect(page).not.toBeNull();
    }).toPass({ timeout: 30_000 });
    const me = page!;
    const other = me === a ? b : a;
    const phone = me === b;
    await me.locator(".roll-button").click();
    const die = (id: number) => me.locator(`.game-board .die-button[data-key="${id + 1}"]`);
    await expect(die(0)).toBeEnabled({ timeout: 20_000 });
    await me.waitForTimeout(600);
    for (const p of [a, b]) await p.evaluate(() => ((window as unknown as { __sel: { log: unknown[] } }).__sel.log = []));
    const taps: number[] = [0, 1, 0, 2, 3, 2, 4, 1];
    for (const [i, id] of taps.entries()) {
      await (phone ? die(id).tap() : die(id).click());
      await me.waitForTimeout(i < 4 ? 900 : 120);
    }
    await me.waitForTimeout(2000);
    type L = { t: number; s: string }[];
    const mine: L = await me.evaluate(() => (window as unknown as { __sel: { log: L } }).__sel.log);
    const theirs: L = await other.evaluate(() => (window as unknown as { __sel: { log: L } }).__sel.log);
    const downs = mine.filter((x) => x.s.startsWith("down "));
    const sends = mine.filter((x) => x.s.startsWith("send "));
    for (const [i, d] of downs.entries()) {
      const id = d.s.split(" ")[1];
      const nextDown = downs[i + 1]?.t ?? Infinity;
      const own = mine.find((x) => x.t >= d.t && x.t < nextDown && x.s.startsWith(`pressed ${id} `));
      const move = mine.find((x) => x.t >= d.t && x.t < nextDown && x.s === `move ${id}`);
      const n = sends[i]?.s.split(" ")[1];
      const echo = mine.find((x) => x.s.startsWith(`echo ${n} `));
      const remote = theirs.find((x) => x.t >= d.t && x.s.startsWith(`pressed ${id} `));
      const longs = mine.filter((x) => x.t >= d.t && x.t < Math.min(nextDown, d.t + 1000) && x.s.startsWith("long ")).map((x) => x.s.slice(5));
      const ms = (x?: { t: number }) => (x ? String(Math.round(x.t - d.t)) : "-");
      rows.push(`${phone ? "phone" : "desktop"}\ttap ${i + 1}${i >= 4 ? " (fast)" : ""}\tdie ${id}\town ${ms(own)}\tmove ${ms(move)}\techo ${ms(echo)}\tremote ${ms(remote)}\tlong [${longs.join(",")}]`);
    }
    const ring = await me.evaluate(() => [...document.querySelectorAll(".game-board .die-button")].filter((el) => el.matches(":focus-visible")).length);
    rows.push(`${phone ? "phone" : "desktop"}\tfocus-visible dice after taps: ${ring}`);
    await me.screenshot({ path: test.info().outputPath(`after-taps-${phone ? "phone" : "desktop"}.png`) });
    // leave the turn: score the first open option
    const mobile = (me.viewportSize()?.width ?? 1024) <= 760;
    // MOBILE-3 (D-506): the default "sheet" layout keeps the score sheet on screen; only the "dice" layout hides it behind this button.
    if (mobile && (await me.getByRole("button", { name: "점수판 열기" }).count()) > 0) {
      await me.getByRole("button", { name: "점수판 열기" }).click();
      await me.getByRole("dialog", { name: "점수판" }).locator(".score-option").first().click();
    } else await me.locator(".score-option").first().click();
    await expect(me.locator(".roll-button.waiting")).toBeVisible({ timeout: 20_000 });
  }
  console.log("DICE-SEL live measurement (ms from pointer press)\n" + rows.join("\n"));
  await test.info().attach("dice-select-latency.txt", { body: rows.join("\n"), contentType: "text/plain" });
});
