/**
 * M3i-W30@4 starter pick (D-564, OWNER adopted BAL-HYBRID 2026-11-30): once per member account, one free item of
 * `ECONOMY.starterPick` (common or rare dice / board on sale for coins), chosen by the player. The Worker
 * (worker/src/economy.ts `claimStarter`) is authoritative; the page uses the same rule to list the choices.
 */
import { ECONOMY } from "./config";
import { ITEMS, isDefaultItem, itemById, priceOf, type ItemDef } from "./catalog";

export function starterEligible(itemId: unknown): ItemDef | null {
  const item = itemById(itemId);
  const p = ECONOMY.starterPick;
  if (!item || item.retired || item.season || isDefaultItem(item)) return null;
  if (!p.tiers.includes(item.tier) || !p.categories.includes(item.category)) return null;
  if (priceOf(item, "coins") === null) return null;
  return item;
}
/** Every item a starter pick may choose, cheapest tier first (catalog order inside a tier). */
export const starterChoices = (): ItemDef[] => ITEMS.filter((i) => starterEligible(i.id)).sort((a, b) => p(a) - p(b));
const p = (i: ItemDef) => priceOf(i, "coins") ?? 0;
