/**
 * ONBOARDING-1 first-week total of a new member (proposal ONB-1). Closed-form, no randomness: the fixed rewards of the
 * live economy plus the proposed missions, per persona, against the 250-coin draw. Persona coin rates are the measured
 * recurring rates of docs/economy/results (long-run coins per day, applied from day 1 without the new-user boost, so the
 * first-week recurring figure is a conservative lower bound).
 *   npx tsx scripts/economy/onboarding-1-sim.ts
 */
import { writeFileSync } from "node:fs";
import { ECONOMY } from "../../src/economy/live/config";
import { ATTENDANCE } from "../../src/economy/retention/policy";
import { DRAW_COST } from "../../src/economy/live/draw";
import { MISSIONS, maxPayout } from "../../src/economy/onboarding/policy";

const att = ATTENDANCE["ATT-150"].rewards;
const attendance = (days: number) => att.slice(0, Math.min(days, 7)).reduce((a, r) => ({ coins: a.coins + r.coins, gems: a.gems + r.gems }), { coins: 0, gems: 0 });
/** persona: [recurring coins per active day (measured), active days in the first week, share of the 9 missions finished in the window] */
const PERSONAS: Record<string, { perDay: number; days: number; missions: number; label: string }> = {
  occasional: { perDay: 9.4, days: 2, missions: 0.3, label: "가끔(주 2일)" },
  light: { perDay: 37.9, days: 3, missions: 0.55, label: "가벼운(주 3일)" },
  regular: { perDay: 155.4, days: 6, missions: 0.9, label: "보통(주 6일)" },
  heavy: { perDay: 255.8, days: 7, missions: 1, label: "많이(매일)" },
};
const fixed = { welcome: ECONOMY.newUser.coins, welcomeGems: ECONOMY.newUser.gems, first3: ECONOMY.firstMatches.reduce((a, b) => a + b, 0) };
const max = maxPayout();
const rows = Object.entries(PERSONAS).map(([id, p]) => {
  const a = attendance(p.days);
  const recurring = Math.round(p.perDay * p.days);
  // missions are paid in proportion to the share finished; the completion bonus only when all are done
  const perMission = MISSIONS.reduce((s, m) => s + m.coins, 0);
  const mission = Math.round(perMission * p.missions) + (p.missions >= 1 ? 150 : 0);
  const gems = fixed.welcomeGems + a.gems + (p.missions >= 1 ? 10 : 0);
  const before = fixed.welcome + fixed.first3 + a.coins + recurring;
  const after = before + mission;
  return { persona: id, label: p.label, before, mission, after, liftPct: Math.round((mission / before) * 1000) / 10, gems, drawsBefore: +(before / DRAW_COST).toFixed(1), drawsAfter: +(after / DRAW_COST).toFixed(1) };
});
const out = { version: "ONB-1", maxPayout: max, fixed, drawCost: DRAW_COST, rows };
writeFileSync(new URL("../../docs/economy/results/onboarding-1.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.table(rows);
console.log("max per account:", max);
