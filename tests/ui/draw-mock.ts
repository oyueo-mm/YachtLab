import type { Page, Route } from "@playwright/test";
import { DEFAULT_LOADOUT, publicLook } from "../../src/economy/live/catalog";

/**
 * A small in-memory shop server for the draw (뽑기) screen tests (GACHA-UX-3): it answers the economy snapshot and
 * `/api/me/shop/draw` with receipts the test chose (`plan`), so every screen state can be reproduced without the Worker.
 */
export const SERVER = "http://127.0.0.1:8799";
export const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);

export type Plan = { hand?: string; dice?: number[]; itemId?: string; duplicate?: boolean };
type Snap = Record<string, any>;

const NOW = Date.parse("2026-12-10T12:00:00+09:00");
const FRESH_DICE: Record<string, number[]> = {
  none: [1, 3, 4, 6, 2], pair: [2, 2, 4, 1, 6], triple: [3, 3, 3, 1, 5], two: [2, 2, 5, 5, 1], small: [1, 2, 3, 4, 6], large: [1, 2, 3, 4, 5],
  full: [4, 4, 4, 6, 6], four: [5, 5, 5, 5, 2], yacht: [6, 6, 6, 6, 6],
};

export function drawAccount(coins = 1500) {
  const snap: Snap = {
    config: "M3i-W30@1",
    wallet: { coins, gems: 30 },
    inventory: [] as { id: string; level: number; via: string; at: number }[],
    slots: { emote: 4, chat: 6 },
    loadout: { ...DEFAULT_LOADOUT },
    look: publicLook(DEFAULT_LOADOUT, new Map()),
    state: { day: 1, week: 1, rerolls: 0, rewarded: 0, streak: 1, dailyAll: false, weeklyAll: false, daily: [], weekly: [], counters: { match: 0, win: 0, yacht: 0, best: 0 }, achievements: [] },
    ledger: [],
  };
  return snap;
}

/** Routes the server of one test. `plans` are consumed in order (the last one repeats). */
export async function drawServer(page: Page, snap: Snap, plans: Plan[] = [{}], opts: { delayMs?: number; failAfter?: number; loadoutFails?: boolean } = {}) {
  const submitted: string[] = [];
  const loadouts: Record<string, unknown>[] = [];
  const receipts = new Map<string, Record<string, unknown>>();
  let n = 0;
  await page.addInitScript((value) => localStorage.setItem("yachtlab.session.v1", value), SESSION);
  await page.route(SERVER + "/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/api/me/economy" || url.pathname === "/api/me/logout") return route.fulfill({ status: 200, headers: cors, json: { snapshot: snap } });
    if (url.pathname === "/api/me/shop/draw") {
      const status = { now: NOW, history: [...receipts.values()] };
      if (route.request().method() !== "POST") return route.fulfill({ status: 200, headers: cors, json: { snapshot: snap, draw: status } });
      const { requestId } = route.request().postDataJSON();
      submitted.push(requestId);
      if (opts.delayMs) await new Promise((resolve) => setTimeout(resolve, opts.delayMs));
      if (opts.failAfter !== undefined && receipts.size >= opts.failAfter && !receipts.has(requestId)) return route.fulfill({ status: 500, headers: cors, json: { error: { code: "SERVER", message: "서버가 바쁩니다." } } });
      if (!receipts.has(requestId)) {
        const plan = plans[Math.min(n++, plans.length - 1)] ?? {};
        const hand = plan.hand ?? "pair";
        const duplicate = plan.duplicate ?? false;
        const duplicateCoins = duplicate ? 25 : 0;
        receipts.set(requestId, { requestId, pool: "standard", at: NOW + n, hand, dice: plan.dice ?? FRESH_DICE[hand] ?? FRESH_DICE.pair, itemId: plan.itemId ?? "dice.mint", duplicateCoins, cost: 250 });
        snap.wallet.coins += -250 + duplicateCoins;
        const won = String(plan.itemId ?? "dice.mint"); if (!snap.inventory.some((e: { id: string }) => e.id === won)) snap.inventory.push({ id: won, level: 1, via: "draw", at: NOW + n });
      }
      return route.fulfill({ status: 200, headers: cors, json: { snapshot: snap, draw: { now: NOW, history: [...receipts.values()] }, receipt: receipts.get(requestId) } });
    }
    if (url.pathname === "/api/me/loadout" && route.request().method() === "POST") {
      const { loadout } = route.request().postDataJSON(); loadouts.push(loadout);
      if (opts.loadoutFails) return route.fulfill({ status: 500, headers: cors, json: { error: { code: "SERVER", message: "서버가 저장하지 못했어요." } } });
      snap.loadout = { ...snap.loadout, ...loadout };
      return route.fulfill({ status: 200, headers: cors, json: { snapshot: snap } });
    }
    return route.fulfill({ status: 404, headers: cors, json: { error: { code: "NOT_FOUND", message: "없음" } } });
  });
  return { submitted, receipts, loadouts };
}

/** Grab the dice pile and let go with a pointer sweep (px per step, steps ~16 ms apart). */
export async function throwByHand(page: Page, dx: number, dy: number, steps = 8) {
  const layer = page.locator(".dice-hand-layer");
  await layer.waitFor({ state: "visible" });
  const box = (await layer.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height * 0.6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps); await page.waitForTimeout(16); }
  await page.mouse.up();
}
