/**
 * PRICE-SNAP (D-242): the server's own price list, sent with every economy snapshot, so the shop shows and
 * quotes what the Worker will actually charge even while Pages and the Worker run different releases
 * (Pages deploys on merge; a Worker release that touches prices waits for a manual approval).
 *
 * - The Worker builds the sheet from the same catalog code it charges with (`buildPriceSheet`), once per
 *   isolate. Nothing about prices changes: the sheet is a read-only copy of `priceOf`, `upgradeCost`,
 *   `SLOTS` and the draw cost.
 * - The page adopts the sheet of the last snapshot it received (`adoptPriceSheet`) and reads prices through
 *   `shopPrice` / `shopUpgradeCost` / `shopSlotPrice` / `shopDrawCost`. Before any snapshot (signed-out
 *   browsing) or from a Worker that sends no sheet (older releases), the bundled catalog is used, as before.
 * - The Worker still checks the quote (expected price, level, config version) in the charge transaction, so a
 *   price the player did not confirm is never charged: a stale sheet only turns into a 409 and a reload.
 */
import { CATALOG_REV, ITEMS, priceOf, slotPrice, upgradeCost, type ItemDef } from "./catalog";
import { ECONOMY, SLOTS } from "./config";
import { DRAW_COST, drawOdds, type DrawPool } from "./draw";
import { SEASONS } from "./seasons";

export type PriceSheet = {
  /** Sheet format. */
  v: 1;
  /** Economy version the prices belong to (= snapshot.config). */
  config: string;
  catalogRev: number;
  /** Per item: coins price, gems price, upgrade costs Lv.1→2, Lv.2→3 (absent = not sold that way). */
  items: Record<string, { c?: number; g?: number; u?: (number | null)[] }>;
  slots: { emote: { base: number; max: number }; chat: { base: number; max: number }; prices: { coins: number; gems: number }[] };
  /** Coins per draw and the version of each pool's odds table (the draw is refused if the page's table differs). */
  draw: { cost: number; odds?: Partial<Record<DrawPool, string>> };
};

let built: PriceSheet | null = null;
/** The price list this build charges with (memoized: prices are constants of a release). */
export function buildPriceSheet(): PriceSheet {
  if (built) return built;
  const items: PriceSheet["items"] = {};
  for (const item of ITEMS) {
    const c = priceOf(item, "coins");
    const g = priceOf(item, "gems");
    const u = item.maxLevel > 1 ? Array.from({ length: item.maxLevel - 1 }, (_, i) => upgradeCost(item, i + 1)) : [];
    const entry: PriceSheet["items"][string] = {};
    if (c !== null) entry.c = c;
    if (g !== null) entry.g = g;
    if (u.some((x) => x !== null)) entry.u = u;
    if (Object.keys(entry).length) items[item.id] = entry;
  }
  built = {
    v: 1,
    config: ECONOMY.version,
    catalogRev: CATALOG_REV,
    items,
    slots: { emote: { ...SLOTS.emote }, chat: { ...SLOTS.chat }, prices: SLOTS.prices.map((p) => ({ coins: p.coins, gems: p.gems })) },
    draw: { cost: DRAW_COST, odds: Object.fromEntries((["standard", ...Object.keys(SEASONS)] as DrawPool[]).map((p) => [p, drawOdds(p).version])) },
  };
  return built;
}

const positive = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0;
/** A sheet as received from a server, or null when it is missing or malformed (then the bundle is used). */
export function parsePriceSheet(raw: unknown): PriceSheet | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<PriceSheet>;
  if (s.v !== 1 || typeof s.config !== "string" || !s.items || typeof s.items !== "object" || !s.slots || !s.draw || !positive(s.draw.cost)) return null;
  if (!Array.isArray(s.slots.prices) || !s.slots.emote || !s.slots.chat) return null;
  return s as PriceSheet;
}

/* ------------------------------------------------------------ page side ------------------------------------------------------------ */

let server: PriceSheet | null = null;
/**
 * Called with every snapshot the page receives. A snapshot without a sheet (older Worker) puts the page back
 * on the bundled prices, which is what that Worker charges.
 */
export function adoptPriceSheet(raw: unknown) {
  server = parsePriceSheet(raw);
}
/** The adopted server sheet (tests and diagnostics). */
export const serverPriceSheet = () => server;

/** Price shown and quoted for an item, or null when the server does not sell it for that currency. */
export function shopPrice(item: ItemDef, currency: "coins" | "gems"): number | null {
  if (!server) return priceOf(item, currency);
  const entry = server.items[item.id];
  const p = currency === "coins" ? entry?.c : entry?.g;
  return positive(p) ? p : null;
}
/** Coins to go from `level` to `level + 1` on the server, or null. */
export function shopUpgradeCost(item: ItemDef, level: number): number | null {
  if (!server) return upgradeCost(item, level);
  const p = server.items[item.id]?.u?.[level - 1];
  return positive(p) ? p : null;
}
/** Price of the next slot of a kind when `owned` slots are held, or null. */
export function shopSlotPrice(kind: "emote" | "chat", owned: number, currency: "coins" | "gems"): number | null {
  if (!server) return slotPrice(kind, owned, currency);
  const range = server.slots[kind];
  const n = owned - range.base;
  if (n < 0 || owned >= range.max) return null;
  const p = server.slots.prices[n]?.[currency];
  return positive(p) ? p : null;
}
/** Slot range (base, max) of a kind on the server. */
export const shopSlotRange = (kind: "emote" | "chat") => server?.slots[kind] ?? SLOTS[kind];
/** Coins per draw on the server. */
export const shopDrawCost = () => server?.draw.cost ?? DRAW_COST;
