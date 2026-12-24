/**
 * Claw-machine presentation of a draw (GACHA-CRANE-3). Pure helpers, no economy: the receipts come from the server exactly as before
 * (same request ids, price, odds, refund); this only turns them into what the machine stage shows.
 */
import { itemById } from "../../../economy/live/catalog";
import { DRAW_TIERS, type DrawReceipt, type DrawTier } from "../../../economy/live/draw";
import type { TenResult } from "../../../lab/crane/tenstage";
import { handTier } from "../draw-show";

/** Emergency switch: the earlier reveal (throw, 3D table, card flips) stays in the code and comes back with `?draw=classic` or this key. */
export const CLASSIC_KEY = "yachtlab.draw.classic";
export function classicDraw(search = typeof location === "undefined" ? "" : location.search, storage: Pick<Storage, "getItem"> | null = safeLocal()): boolean {
  try { if (new URLSearchParams(search).get("draw") === "classic") return true; } catch { /* no query */ }
  try { return storage?.getItem(CLASSIC_KEY) === "1"; } catch { return false; }
}

/**
 * CRANE-NEXT-LOOK (D-1198): the machine, the capsule's opening and a won board's own scene in the new artwork (src/lab/graphics). To go back to the look
 * before it for everyone, set this to false; one device goes back with `?draw=current` or the key below. Play, odds, price and results are the same in both.
 */
export const NEXT_LOOK = true;
export const LOOK_KEY = "yachtlab.draw.look";
/** How long the draw screen waits for the new look's files (2 MB) before the machine opens in the look before it. */
export const LOOK_WAIT_MS = 6000;
export function nextLook(search = typeof location === "undefined" ? "" : location.search, storage: Pick<Storage, "getItem"> | null = safeLocal(), on: boolean = NEXT_LOOK): boolean {
  if (!on) return false;
  try { if (new URLSearchParams(search).get("draw") === "current") return false; } catch { /* no query */ }
  try { return storage?.getItem(LOOK_KEY) !== "current"; } catch { return true; }
}
/** The look, or null when it cannot be had (a failed or slow download): the machine then opens in the look before it. A late download still serves the next visit. */
export function lookOrNull<T>(load: () => Promise<T>, ms = LOOK_WAIT_MS): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms); const done = (v: T | null) => { clearTimeout(timer); resolve(v); };
    try { load().then(done, (e) => { console.warn("[crane-shop] new look not loaded", e); done(null); }); } catch { done(null); }
  });
}
function safeLocal(): Storage | null { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } }

/** One receipt as the machine shows it, or null when the machine cannot (an item that is not a die or a board: the earlier reveal handles those). */
export function craneResult(receipt: DrawReceipt, index = 0): TenResult | null {
  const item = itemById(receipt.itemId);
  if (!item || (item.category !== "dice" && item.category !== "board")) return null;
  const tier: DrawTier = handTier(receipt.hand);
  // The capsule colour depends only on the position, never on what is inside: a closed capsule must not give the rarity away.
  return { item, tier, rank: DRAW_TIERS.indexOf(tier), dup: receipt.duplicateCoins > 0, refund: receipt.duplicateCoins, colorIndex: (index * 3 + 1) % 8 };
}
export function craneResults(receipts: readonly DrawReceipt[]): TenResult[] | null {
  const out: TenResult[] = [];
  for (let i = 0; i < receipts.length; i++) { const r = craneResult(receipts[i], i); if (!r) return null; out.push(r); }
  return out.length ? out : null;
}

/**
 * The colour a capsule keeps from the machine to its opening (GACHA-CRANE-4). The capsule the claw delivered is the one that opens, so its colour wins;
 * only when no capsule was delivered (the machine was skipped) the position-based colour is used. Never a function of the rarity inside.
 */
export const capsuleColor = (delivered: number | null | undefined, fallback: number): number => (Number.isInteger(delivered) && (delivered as number) >= 0 ? (delivered as number) : fallback);
/** Ten tray capsules: the delivered one takes the first place (a fixed, rarity-blind position); the others keep their position colours, none of the colours depends on what is inside. */
export function trayResults(results: TenResult[], delivered: number | null | undefined): TenResult[] {
  return results.map((r, i) => (i === 0 ? { ...r, colorIndex: capsuleColor(delivered, r.colorIndex) } : r));
}
