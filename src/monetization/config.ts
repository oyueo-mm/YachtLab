/**
 * MONETIZATION-1 test-environment configuration (ADS-1 · PAYMENT-1 · PASS-1 research, D-705~D-709).
 *
 * Nothing here is live. Every flag defaults to "off" and an unknown value also means "off" (fail closed). The
 * only non-off mode is "mock": a self-contained fake ad provider and fake payment provider used by tests and
 * local demos. No ad SDK, payment gateway, account or cost exists behind "mock".
 *
 * All amounts below are PROPOSALS for the OWNER (docs/monetization/MONETIZATION-1.md §3). They are not
 * approved reward values: changing a live reward amount needs the OWNER's approval and a policy-approvals
 * record. This file is not read by the live economy (`src/economy/live/config.ts`).
 */

export type MonetizationMode = "off" | "mock";

export type MonetizationFlags = {
  /** Rewarded ads. "off" = every ad route answers 404-like ADS_OFF. */
  ads: MonetizationMode;
  /** Cosmetic purchases. "off" = every order route answers PAY_OFF. */
  pay: MonetizationMode;
};

/** True for http(s) URLs whose host is a loopback address (local development and tests only). */
export function isLoopbackUrl(url: string | undefined): boolean {
  try {
    const host = new URL(url ?? "").hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * Reads `ADS_MODE` / `PAY_MODE`. Anything but the exact string "mock" is "off" (so "live" is not accepted yet).
 * "mock" also needs a loopback `APP_URL`: the mock provider's proofs are guessable, so a deployed Worker
 * (APP_URL = the public site) stays off even if a variable is set by mistake (same rule as the fake sign-in provider).
 */
export function monetizationFlags(env: { ADS_MODE?: string; PAY_MODE?: string; APP_URL?: string }): MonetizationFlags {
  const local = isLoopbackUrl(env.APP_URL);
  return { ads: local && env.ADS_MODE === "mock" ? "mock" : "off", pay: local && env.PAY_MODE === "mock" ? "mock" : "off" };
}

/* ----------------------------------------------------------------------------------------------- ads */

export type AdPlacement = "shop_free_coins" | "result_bonus";

export type AdPolicy = {
  /** Proposal id; the OWNER approves one of the candidates in docs/monetization/MONETIZATION-1.md. */
  id: string;
  /** Always false in this file: values are research proposals, never approved live amounts. */
  approved: false;
  coinsPerView: number;
  /** Completed views per economy day (00:00 KST) per account, all placements together. */
  dailyViews: number;
  /** Minimum time between two completed views of one account. */
  cooldownMs: number;
  /** A view completed sooner than this after it started is rejected (a real provider reports the watched time). */
  minWatchMs: number;
  /** A started view that is not completed within this time is abandoned (no reward). */
  sessionTtlMs: number;
  /** Where the offer may appear. Never during a match, never as a forced interstitial. */
  placements: readonly AdPlacement[];
};

/**
 * Candidate set measured by `scripts/economy/ads-sim.ts` (results in docs/economy/results/ads.json).
 * AD-LITE is the recommendation: it adds a few percent of the issuance of the typical player and cannot
 * replace playing as an income source.
 */
export const AD_POLICY_CANDIDATES: Record<string, AdPolicy> = {
  "AD-LITE": { id: "AD-LITE", approved: false, coinsPerView: 5, dailyViews: 3, cooldownMs: 5 * 60_000, minWatchMs: 15_000, sessionTtlMs: 10 * 60_000, placements: ["shop_free_coins", "result_bonus"] },
  "AD-MID": { id: "AD-MID", approved: false, coinsPerView: 10, dailyViews: 3, cooldownMs: 5 * 60_000, minWatchMs: 15_000, sessionTtlMs: 10 * 60_000, placements: ["shop_free_coins", "result_bonus"] },
  "AD-HEAVY": { id: "AD-HEAVY", approved: false, coinsPerView: 20, dailyViews: 5, cooldownMs: 3 * 60_000, minWatchMs: 15_000, sessionTtlMs: 10 * 60_000, placements: ["shop_free_coins", "result_bonus"] },
};
export const RECOMMENDED_AD_POLICY = "AD-LITE";

/* ------------------------------------------------------------------------------------------- orders */

/**
 * A cosmetic product. Money buys ONLY a named cosmetic item: never coins, gems, draw tickets, boosters or
 * anything that changes a match (D-681, no P2W). `grants` has no currency fields on purpose.
 */
export type Sku = {
  id: string;
  /** Items granted. They must not be in the coin draw pool (see `drawPoolConflicts`). */
  items: readonly string[];
  /** KRW, tax included. Test products use fixed mock prices; real prices are an OWNER decision. */
  priceKrw: number;
  mock: boolean;
};

/** Mock products for tests and local demos. Ids start with `mock.` and are not in the live catalog. */
export const MOCK_SKUS: readonly Sku[] = [
  { id: "mock.sku.dice.aurora", items: ["mock.dice.aurora"], priceKrw: 1100, mock: true },
  { id: "mock.sku.bundle.night", items: ["mock.dice.night", "mock.frame.night"], priceKrw: 2200, mock: true },
];

/** Returns the item ids of `skus` that the coin draw could also hand out (a paid item must stay out of the pool). */
export function drawPoolConflicts(skus: readonly Sku[], catalog: readonly { id: string; acquisition: string; tier: string; retired?: boolean; drawExcluded?: true }[]): string[] {
  const out: string[] = [];
  for (const sku of skus) {
    for (const id of sku.items) {
      const def = catalog.find((item) => item.id === id);
      if (def && !def.retired && !def.drawExcluded && (def.acquisition === "either" || def.acquisition === "coins")) out.push(id);
    }
  }
  return out;
}

/** Structural checks for a product list: unique ids, positive integer price, at least one item, no currency fields. */
export function validateSkus(skus: readonly Sku[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const sku of skus) {
    if (seen.has(sku.id)) problems.push(`duplicate sku ${sku.id}`);
    seen.add(sku.id);
    if (!Number.isInteger(sku.priceKrw) || sku.priceKrw <= 0) problems.push(`${sku.id}: priceKrw must be a positive integer`);
    if (!sku.items.length) problems.push(`${sku.id}: no items`);
    for (const key of Object.keys(sku)) if (/coin|gem|ticket|boost/i.test(key)) problems.push(`${sku.id}: forbidden field ${key}`);
  }
  return problems;
}
