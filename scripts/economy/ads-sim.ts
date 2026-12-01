/**
 * ADS-1 (MONETIZATION-1, D-700~D-709) — rewarded-ad coin issuance study. Research only: nothing here grants or
 * changes a live value, and `src/monetization/config.ts` candidates are proposals (`approved: false`).
 *
 *   npx tsx scripts/economy/ads-sim.ts [--out docs/economy/results/ads.json]
 *
 * Method: take the BAL-HYBRID (M3i-W30@4) yearly coin earnings per persona from docs/economy/results/econ3.json
 * (evaluation seeds) and add the coins an ad policy would hand out on the persona's active days. No behaviour
 * response is modelled (no retention claim), only the issuance shift. Assumptions, not live data:
 *  - ad coins are earned only on days the person is active (persona pActive × 365, same as econ3-sim);
 *  - the share of offered views that are actually watched (watch rate) is 25 % for a typical user, 100 % for a
 *    "maximiser" who always takes every view;
 *  - guests never earn ad coins (members only), so the guest persona adds 0;
 *  - eCPM values are scenario inputs for revenue-per-1,000-active-days and are NOT measured or sourced.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { AD_POLICY_CANDIDATES } from "../../src/monetization/config";
import { DRAW_COST } from "../../src/economy/live/draw";

const arg = (n: string, d: string) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg("out", "docs/economy/results/ads.json");
const econ3 = JSON.parse(readFileSync("docs/economy/results/econ3.json", "utf8"));
type P = { id: string; label: string; weight: number };
const personas = econ3.personas as P[];
/** Active days per year, from the pActive of each persona in scripts/economy/econ3-sim.ts (365 × p; weekly ones 52 or 104 weeks × p). */
const ACTIVE_DAYS: Record<string, number> = { trial: 1, m5: 219, m10: 256, m15: 256, m20: 274, m30: 274, m45: 292, m60: 310, m120: 329, m240: 347, w1: 47, w2: 88, weekend: 94, friendN: 219, offN: 274, guest: 0 };
const WATCH_RATES = { typical: 0.25, maximiser: 1 } as const;
const ECPM_KRW = [2000, 5000, 10000]; // per 1,000 completed views; scenario inputs, unverified

const base = (id: string) => econ3.earn.eval[id]["BAL-HYBRID"].coinsAtDays["365"].mean as number;
const weighted = personas.filter((p) => p.weight > 0 && ACTIVE_DAYS[p.id] !== undefined);
const totW = weighted.reduce((s, p) => s + p.weight, 0);
const r1 = (x: number) => Math.round(x * 10) / 10;

const out: Record<string, unknown> = { generatedBy: "scripts/economy/ads-sim.ts", baseline: "BAL-HYBRID M3i-W30@4, econ3.json evaluation seeds", assumptions: { activeDays: ACTIVE_DAYS, watchRates: WATCH_RATES, ecpmKrw: ECPM_KRW, note: "scenario inputs, not live data" }, policies: {} };
for (const [id, pol] of Object.entries(AD_POLICY_CANDIDATES)) {
  const perPersona: Record<string, unknown> = {};
  const popDelta: Record<string, number> = {};
  for (const [wr, rate] of Object.entries(WATCH_RATES)) {
    let num = 0, den = 0;
    for (const p of weighted) {
      const b = base(p.id);
      const views = ACTIVE_DAYS[p.id] * pol.dailyViews * rate;
      const coins = views * pol.coinsPerView;
      num += (p.weight / totW) * coins;
      den += (p.weight / totW) * b;
      (perPersona[p.id] ??= {}) as Record<string, unknown>;
      (perPersona[p.id] as Record<string, unknown>)[wr] = { viewsYear: Math.round(views), adCoinsYear: Math.round(coins), baselineCoinsYear: Math.round(b), sharePct: r1((coins / b) * 100) };
    }
    popDelta[wr] = r1((num / den) * 100);
  }
  const maxDay = pol.coinsPerView * pol.dailyViews;
  const farmerYear = maxDay * 365;
  const m20 = base("m20");
  out.policies = {
    ...(out.policies as object),
    [id]: {
      policy: pol,
      maxCoinsPerDay: maxDay,
      drawsPerDayAtMax: r1(maxDay / DRAW_COST),
      populationIssuanceShiftPct: popDelta,
      farmer365: { coinsYear: farmerYear, vsM20BaselinePct: r1((farmerYear / m20) * 100), drawsYear: r1(farmerYear / DRAW_COST) },
      multiAccount10: { coinsDayAllAccounts: maxDay * 10, note: "ad coins need a signed-in member each; the ECON-ABUSE-1 gates (one Google account per member, match-based rewards) are unchanged and not a defence here: this is capped per account only" },
      revenuePer1000ActiveDaysKrw: Object.fromEntries(ECPM_KRW.map((e) => [e, r1(pol.dailyViews * WATCH_RATES.typical * e)])),
      perPersona,
    },
  };
}
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${OUT}`);
for (const [id, v] of Object.entries(out.policies as Record<string, any>)) console.log(id, "max/day", v.maxCoinsPerDay, "pop shift %", JSON.stringify(v.populationIssuanceShiftPct), "farmer vs m20 %", v.farmer365.vsM20BaselinePct, "m5 typical %", v.perPersona.m5.typical.sharePct, "m60 typical %", v.perPersona.m60.typical.sharePct);
