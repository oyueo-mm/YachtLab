/**
 * Draw screen choices and the quote of the next run (GACHA-UX-3). Pure and unit-tested.
 * Nothing here touches the economy: price, odds and refunds come from the same sources as before; this only decides
 * what the one main button says, whether it can run, and which method (throw by hand / quick) was last chosen.
 */
import { t, type MessageKey } from "../../i18n";

import { localeTag } from "../../i18n/locale";
export type DrawMethod = "throw" | "quick";
/** Counts offered by the count switch: one draw, or ten ordinary draws in a row. */
export type DrawCount = 1 | 10;

/** Last chosen method (kept on this device; the count always starts at 1). */
export const METHOD_KEY = "yachtlab.draw.method.v1";
export const DEFAULT_METHOD: DrawMethod = "throw";

export function readMethod(storage: Pick<Storage, "getItem"> | null = safeLocal()): DrawMethod {
  try {
    const value = storage?.getItem(METHOD_KEY);
    return value === "quick" || value === "throw" ? value : DEFAULT_METHOD;
  } catch { return DEFAULT_METHOD; }
}
export function saveMethod(method: DrawMethod, storage: Pick<Storage, "setItem"> | null = safeLocal()) {
  try { storage?.setItem(METHOD_KEY, method); } catch { /* the choice just is not remembered */ }
}
function safeLocal(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

/** The method actually used: a hand throw needs the 3D table and motion, otherwise the quick draw runs. */
export const effectiveMethod = (method: DrawMethod, canThrow: boolean): DrawMethod => (canThrow ? method : "quick");

export type BlockReason =
  | "loading" | "busy" | "pending" | "season" | "odds" | "limit" | "count10-legacy" | "coins";

export type Quote = {
  count: DrawCount;
  /** Coins this run costs (count × the price the screen quotes). */
  total: number;
  coins: number;
  /** Wallet after this run, before any duplicate refund (a refund is only known after the draw). */
  after: number;
  /** Coins missing (0 when affordable). */
  shortfall: number;
  /** Why the run cannot start now (null: it can). */
  blocked: BlockReason | null;
};

export function drawQuote(input: {
  count: DrawCount; unit: number; coins: number | null; ready: boolean; busy: boolean; pending: boolean;
  seasonOpen: boolean; oddsMismatch: boolean; legacyLeft: number | null;
}): Quote {
  const { count, unit } = input;
  const total = unit * count;
  const coins = input.coins ?? 0;
  const shortfall = Math.max(0, total - coins);
  let blocked: BlockReason | null = null;
  if (!input.ready || input.coins === null) blocked = "loading";
  else if (input.busy) blocked = "busy";
  else if (input.pending) blocked = "pending";
  else if (!input.seasonOpen) blocked = "season";
  else if (input.oddsMismatch) blocked = "odds";
  else if (input.legacyLeft !== null && input.legacyLeft <= 0) blocked = "limit";
  else if (input.legacyLeft !== null && count === 10) blocked = "count10-legacy";
  else if (shortfall > 0) blocked = "coins";
  return { count, total, coins, after: coins - total, shortfall, blocked };
}

/** One line telling why the main button is off (null when it is on, or when the reason is already visible elsewhere). */
export function blockedText(quote: Quote, season: string | null): string | null {
  switch (quote.blocked) {
    case null:
    case "busy":
    case "pending":
      return null;
    case "loading": return t("draw.blocked.loading");
    case "season": return t("draw.blocked.season", { name: season ?? t("draw.blocked.seasonName") });
    case "odds": return t("draw.blocked.odds");
    case "limit": return t("draw.blocked.limit");
    case "count10-legacy": return t("draw.blocked.legacy10");
    case "coins": return t("draw.blocked.coins", { n: quote.shortfall.toLocaleString(localeTag()) });
  }
}

/** Text of the main button for the current moment. */
export function goLabel(method: DrawMethod, count: DrawCount, total: number): string {
  const coins = total.toLocaleString(localeTag());
  return t(`draw.go.${method}${count === 10 ? "10" : ""}` as MessageKey, { coins });
}
