import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../../server/online/server";
import { nick, startAI, startLocal } from "../helpers";
import { returningVisitorState } from "../visitor";

/**
 * VISUAL-QA-1: the screens the layout checks look at, reachable with the real front end (and for online, the real room
 * server of tests/ui/online-tray-phone.spec.ts). Each scenario exposes the same three table states so the same rules and the
 * same turn-shift check run on every mode:
 *
 *   myIdle    my turn, nothing rolled yet
 *   myRolled  my turn after the first roll (quick score picks shown)
 *   opponent  the other side is playing
 */

export type Viewport = { name: string; w: number; h: number; mobile: boolean };

/**
 * The viewport matrix (README of docs/operations/UI-QUALITY-POLICY.md §4). `tier` decides where it runs: `core` = every
 * full CI run (a handful of sizes), `matrix` = the separate full-matrix stage.
 */
export const VIEWPORTS: (Viewport & { tier: "core" | "matrix"; note: string })[] = [
  { name: "phone-320x568", w: 320, h: 568, mobile: true, tier: "core", note: "narrowest and shortest (iPhone SE 1st gen)" },
  { name: "phone-360x640", w: 360, h: 640, mobile: true, tier: "matrix", note: "short Android" },
  { name: "s21-360x800", w: 360, h: 800, mobile: true, tier: "core", note: "Galaxy S21 CSS viewport (1080×2400 at 3×)" },
  { name: "s21-360x690", w: 360, h: 690, mobile: true, tier: "matrix", note: "Galaxy S21 with the browser's address and tool bars shown" },
  { name: "s21-340x740", w: 340, h: 740, mobile: true, tier: "matrix", note: "S21 with the system 'screen zoom' / display size raised" },
  { name: "phone-375x667", w: 375, h: 667, mobile: true, tier: "matrix", note: "iPhone SE 2/3" },
  { name: "phone-390x844", w: 390, h: 844, mobile: true, tier: "core", note: "iPhone 12–15" },
  { name: "phone-412x915", w: 412, h: 915, mobile: true, tier: "matrix", note: "Pixel 7 / S21 Ultra" },
  { name: "phone-430x932", w: 430, h: 932, mobile: true, tier: "matrix", note: "largest common phone" },
  { name: "phone-360x860", w: 360, h: 860, mobile: true, tier: "matrix", note: "long 20:9 screen" },
  { name: "land-568x320", w: 568, h: 320, mobile: true, tier: "matrix", note: "landscape, shortest" },
  { name: "land-740x360", w: 740, h: 360, mobile: true, tier: "matrix", note: "S21 landscape (CSS)" },
  { name: "land-844x390", w: 844, h: 390, mobile: true, tier: "core", note: "iPhone landscape" },
  { name: "tablet-768x1024", w: 768, h: 1024, mobile: true, tier: "matrix", note: "tablet portrait" },
  { name: "tablet-1024x768", w: 1024, h: 768, mobile: true, tier: "matrix", note: "tablet landscape" },
  { name: "desktop-1440x900", w: 1440, h: 900, mobile: false, tier: "core", note: "common PC" },
  { name: "desktop-1280x720", w: 1280, h: 720, mobile: false, tier: "matrix", note: "small laptop" },
];

export type Mode = "solo-ai" | "local-2" | "local-4" | "online-1v1" | "online-3p" | "online-4p" | "spectate";
export const MODES: { mode: Mode; label: string; online: boolean }[] = [
  { mode: "solo-ai", label: "오프라인 AI 대전", online: false },
  { mode: "local-2", label: "오프라인 로컬 2인", online: false },
  { mode: "local-4", label: "오프라인 로컬 4인", online: false },
  { mode: "online-1v1", label: "온라인 1:1", online: true },
  { mode: "online-3p", label: "온라인 3인(순차)", online: true },
  { mode: "online-4p", label: "온라인 4인(순차)", online: true },
  { mode: "spectate", label: "관전", online: true },
];

export type Scenario = {
  page: Page;
  mode: Mode;
  myIdle(): Promise<void>;
  myRolled(): Promise<void>;
  opponent(): Promise<void>;
  close(): Promise<void>;
};

const BASE = "http://127.0.0.1:5173/YachtLab/";

async function newContext(browser: Browser, vp: Viewport, opts: { motion?: boolean } = {}): Promise<BrowserContext> {
  return browser.newContext({
    storageState: returningVisitorState(),
    viewport: { width: vp.w, height: vp.h },
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    deviceScaleFactor: vp.mobile ? 2 : 1,
    baseURL: BASE,
    // The layout is judged as a player sees it: with the 3D dice table (reduced motion swaps the table for 2.5D dice).
    reducedMotion: opts.motion === false ? "reduce" : "no-preference",
  });
}

/** Thrown when, after a roll, the screen offers no control to record a score at all (a player could not play on). */
export class ScoreUnreachable extends Error {
  constructor() { super("no visible control to record a score after the roll"); }
}

/** Is there something to tap to record a score: a score cell or the score-sheet button? */
export async function scoreReachable(p: Page) {
  return p.evaluate(() => {
    const shown = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
    return [...document.querySelectorAll(".score-option, .mobile-score-button")].some(shown);
  });
}

/** Roll once, then wait until a score can be recorded: a score cell or the phone's score-sheet button. */
async function rollOnly(p: Page) {
  const roll = p.locator(".game-board .roll-button");
  await expect(roll).toBeEnabled({ timeout: 20_000 });
  await roll.click();
  // Best effort: on a short landscape screen the online 3–4 player table keeps both the score button and the score table hidden
  // (`.online-multi-scores` is display:none there), so there is nothing to wait for. That is measured as it is, not a harness error.
  await expect(async () => {
    expect((await p.locator(".score-option").first().isVisible()) || (await p.locator(".mobile-score-button").first().isVisible())).toBe(true);
  }).toPass({ timeout: 6_000 }).catch(() => undefined);
  await p.waitForTimeout(450);
}

/** Record one score after a roll: tap a score cell, or open the phone's score sheet (BOARD-SPACE-3: no quick-pick row) and tap its first cell. */
async function recordScore(p: Page) {
  const roll = p.locator(".game-board .roll-button");
  if (!(await scoreReachable(p))) throw new ScoreUnreachable();
  let clicked = false;
  await expect(async () => {
    // a click that already scored hands the turn over at once (local play): nothing is left to record, so the retry ends
    if (clicked && (await p.locator(".score-option").count()) === 0) return;
    if (await p.locator(".score-option:visible").count()) await p.locator(".score-option:visible").first().click({ timeout: 4000 });
    else {
      // wait until the buttons are shown and enabled instead of a fixed 1 s click budget (slow shards flaked here)
      const open = p.getByRole("button", { name: "점수판 열기" });
      await open.waitFor({ state: "visible", timeout: 4000 });
      await open.click({ timeout: 4000 });
      const cell = p.locator(".mobile-quick-score .mobile-quick-score-button").first();
      await cell.waitFor({ state: "visible", timeout: 4000 });
      await cell.click({ timeout: 4000 });
    }
    clicked = true;
    await expect(roll).toBeDisabled({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}

/** One whole turn: roll once and record. */
export async function playTurn(p: Page) {
  await rollOnly(p);
  await recordScore(p);
}

/** Names at the 12-grapheme limit (NICKNAME_MAX_GRAPHEMES): the layout must hold them (wide Hangul, wide Latin). */
export const LONG_NAMES = ["가나다라마바사아자차카타", "WWWWWWWWWWWW", "하늘땅바다구름바람햇살별", "MMMMMMMMMMMM"];

export async function openScenario(browser: Browser, mode: Mode, vp: Viewport, opts: { motion?: boolean; longNames?: boolean } = {}): Promise<Scenario> {
  const long = opts.longNames ?? false;
  const closers: (() => Promise<unknown>)[] = [];
  const ctx = await newContext(browser, vp, opts);
  closers.push(() => ctx.close());
  const page = await ctx.newPage();

  if (mode === "solo-ai") {
    await startAI(page, { first: "내가 먼저", ...(long ? { name: LONG_NAMES[0] } : {}) });
    const roll = page.locator(".game-board .roll-button");
    return {
      page, mode,
      myIdle: async () => { await expect(roll).toBeEnabled({ timeout: 30_000 }); },
      myRolled: async () => { await expect(roll).toBeEnabled({ timeout: 30_000 }); await rollOnly(page); },
      opponent: async () => {
        // record the suggested pick; the AI's turn follows
        if (!(await scoreReachable(page))) await rollOnly(page);
        await recordScore(page);
      },
      close: async () => { for (const c of closers.reverse()) await c().catch(() => undefined); },
    };
  }

  if (mode === "local-2" || mode === "local-4") {
    await startLocal(page, { count: mode === "local-2" ? 2 : 4, ...(long ? { names: LONG_NAMES.slice(0, mode === "local-2" ? 2 : 4) } : {}) });
    const roll = page.locator(".game-board .roll-button");
    return {
      page, mode,
      myIdle: async () => { await expect(roll).toBeEnabled({ timeout: 15_000 }); },
      myRolled: async () => { await expect(roll).toBeEnabled({ timeout: 15_000 }); await rollOnly(page); },
      // local play has no "other side": the next player's turn is the state a hand-over shows
      opponent: async () => { await playTurn(page); await expect(roll).toBeEnabled({ timeout: 15_000 }); },
      close: async () => { for (const c of closers.reverse()) await c().catch(() => undefined); },
    };
  }

  // --- online: a real room server (as tests/ui/online-tray-phone.spec.ts), the other seats are desktop browsers
  const server: RunningOnlineServer = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yl-vqa-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: 300_000, perMinute: { create: 500, join: 500 } });
  closers.push(() => server.close());
  const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
  const seats = mode === "online-1v1" ? 2 : mode === "online-3p" ? 3 : mode === "online-4p" ? 4 : 2;
  const makeOther = async () => {
    const c = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: BASE, reducedMotion: "reduce" });
    closers.push(() => c.close());
    return c.newPage();
  };
  const host = await makeOther();
  await host.goto(entry());
  const friend = host.getByRole("tab", { name: "친구 대전" });
  if (await friend.count()) await friend.click();
  await nick(host, long ? LONG_NAMES[0] : "민수");
  if (seats > 2) await host.getByLabel("최대 인원").selectOption(String(seats));
  await host.getByRole("button", { name: "방 만들기" }).click();
  await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
  const code = (await host.getByLabel("초대 코드").textContent())!.trim();
  const others: Page[] = [];
  const names = long ? LONG_NAMES.slice(1) : ["지민", "서준", "하은"];

  if (mode === "spectate") {
    const guest = await makeOther();
    await guest.goto(entry(code));
    await nick(guest, names[0]);
    await guest.getByRole("button", { name: "입장하기" }).click();
    await expect(host.getByRole("list", { name: "참가자" })).toContainText(names[0]);
    // the host opens the match to a spectator link (SPECTATE-2), then starts
    await host.getByRole("button", { name: "관전 설정" }).click();
    await host.getByLabel("관전 범위").selectOption("invite");
    const link = await host.getByLabel("관전 링크").inputValue();
    await host.keyboard.press("Escape");
    await host.locator("h1").click();
    await host.getByRole("button", { name: "게임 시작" }).click();
    await page.goto(link);
    await expect(page.getByText(/관전 중/)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".game-board")).toBeVisible();
    // read-only: nothing to roll; the table states are the same screen, so every state is one measurement
    const same = async () => { await page.waitForTimeout(100); };
    return { page, mode, myIdle: same, myRolled: same, opponent: same, close: async () => { for (const c of closers.reverse()) await c().catch(() => undefined); } };
  }

  for (let i = 0; i < seats - 1; i++) {
    const g = i === 0 ? page : await makeOther();
    await g.goto(entry(code));
    await nick(g, names[i]);
    await g.getByRole("button", { name: "입장하기" }).click();
    if (seats > 2) await g.getByRole("button", { name: "준비 완료" }).click();
    others.push(g);
  }
  await expect(host.getByRole("list", { name: "참가자" })).toContainText(names[seats - 2]);
  await host.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.locator(".online-turn-line .turn-timer, .game-board .roll-button").first()).toBeVisible({ timeout: 20_000 });
  const roll = page.locator(".game-board .roll-button");
  // every seat but mine plays one turn (turn order: host first, then the guests in the order they joined)
  const playOthersUntilMine = async () => {
    const order = [host, ...others];
    for (let guard = 0; guard < 8 && !(await roll.isEnabled().catch(() => false)); guard++) {
      for (const p of order) if (p !== page && (await p.locator(".game-board .roll-button").isEnabled().catch(() => false))) await playTurn(p);
      await page.waitForTimeout(150);
    }
    await expect(roll).toBeEnabled({ timeout: 20_000 });
  };
  return {
    page, mode,
    // my first state after the start is the opponent's turn (the host starts); `myIdle` waits for mine
    myIdle: async () => { if (!(await roll.isEnabled().catch(() => false))) await playOthersUntilMine(); },
    myRolled: async () => { if (!(await roll.isEnabled().catch(() => false))) await playOthersUntilMine(); await rollOnly(page); },
    opponent: async () => {
      if (await roll.isEnabled().catch(() => false)) {
        if (!(await scoreReachable(page))) await rollOnly(page);
        await recordScore(page);
      }
      await expect(roll).toBeDisabled({ timeout: 10_000 });
    },
    close: async () => { for (const c of closers.reverse()) await c().catch(() => undefined); },
  };
}
