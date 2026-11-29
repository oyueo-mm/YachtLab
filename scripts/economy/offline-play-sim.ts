/**
 * OFFLINE-R (NEXT-1 owner item 5, 2026-11-29) — verified offline play rewards on top of the guest wallet (GW-P3, revised from P4 after the PR #165 verification M-1).
 *
 *   npx tsx scripts/economy/offline-play-sim.ts [usersPerCohort=300] [--quick]
 *
 * Offline matches (local AI, local multi) earn only when the server issued the match ticket (dice seed)
 * and replayed the submitted transcript; they have their own daily cap and never touch the online
 * counters. Compares amounts, caps and quest credit on issuance, first purchase, online incentive,
 * forged-transcript abuse and Workers Free cost. Assumptions only (no real user data).
 * Output: docs/economy/results/offline-play.json (report: docs/economy/OFFLINE-PLAY-REWARDS.md).
 */
import { writeFileSync } from "node:fs";
import { ACHIEVEMENTS, eventProbability, achievementGems, type EventKey } from "../../src/economy/content";
import { integerM3, type EconomyModel, type GuestWalletPolicy, type OfflinePolicy } from "../../src/economy/models";
import { PERSONAS, personaById, type Persona } from "../../src/economy/personas";
import { DEFAULT_CATALOG, DEFAULT_CURRENCY_MIX, buildCatalog, derivePrices, deriveSlots, type PriceTable } from "../../src/economy/pricing";
import { DEFAULT_WIN_RATE, SOURCES, simulateCohort, simulatePopulation, type SimContext, type UserResult } from "../../src/economy/simulate";
import { FREE_LIMITS } from "../../src/economy/cloudflare";
import { summary } from "../../src/economy/rng";

const QUICK = process.argv.includes("--quick");
const N = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? (QUICK ? 60 : 300));
const SEED = 20261129;
const t0 = performance.now();
const log = (...a: unknown[]) => console.log(`[${((performance.now() - t0) / 1000).toFixed(0)}s]`, ...a);
const r3 = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(3)) : x);
const round = (o: unknown): unknown => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? r3(v) : v)));
const ACH_GEMS = Object.fromEntries(ACHIEVEMENTS.map((a) => {
  const p = a.key === "match" || a.key === "win" ? (a.key === "win" ? 0.5 : 1) : null;
  let E: number;
  if (a.key === "streak") E = 2 ** (a.count + 1) - 2;
  else if (a.key === "activeDays") E = a.count * 6;
  else if (a.key === "dailyQuests") E = (a.count * 7.5) / 0.6;
  else if (a.key === "yachtFaces") E = 90;
  else E = a.count / (p ?? Math.max(1e-30, eventProbability("intermediate", a.key as EventKey)));
  return [a.id, achievementGems(E)];
}));
const BASE = integerM3(0.3); // live: 완료 10 · 승리 +3 · 무승부 +2 (M3i-W30)
const HORIZON = 400;
const dummy: PriceTable = { coin: [1, 1, 1, 1, 1], gem: [1, 1, 1, 1, 1], currencyMix: DEFAULT_CURRENCY_MIX };
const ctxFor = (model: EconomyModel, prices: PriceTable, extra: Partial<SimContext> = {}): SimContext => ({
  model, catalog: buildCatalog(DEFAULT_CATALOG, prices, HORIZON + 1, SEED), upgrade: { curve: "exponential", baseFraction: 0.5, maxLevel: 3, param: 3, steps: [0.5, 1] },
  slots: deriveSlots(150, 4.5), gemValueInCoins: 30, winRate: DEFAULT_WIN_RATE, achievementGems: ACH_GEMS, spending: true, ...extra,
});
const free = (u: UserResult) => SOURCES.reduce((a, s) => a + (s === "purchase" ? 0 : u.coinsBySource[s]), 0);
const freeG = (u: UserResult) => SOURCES.reduce((a, s) => a + (s === "purchase" ? 0 : u.gemsBySource[s]), 0);
const regular = personaById("regular");
// live prices (LIVE-ECONOMY §5): 300 · 1,000 · 3,000 · 10,000 · 25,000 coins / 40 · 120 · 300 · 600 · 1,200 gems
const PRICES: PriceTable = { coin: [300, 1000, 3000, 10000, 25000], gem: [40, 120, 300, 600, 1200], currencyMix: DEFAULT_CURRENCY_MIX };
void dummy; void derivePrices;
const ctx = (m: EconomyModel, extra: Partial<SimContext> = {}) => ctxFor(m, PRICES, extra);

const PVP: GuestWalletPolicy["modes"] = ["online_random", "online_friend"];
const GW: GuestWalletPolicy = { modes: PVP, dailyQuests: true, weeklyQuests: true, achievements: true, shop: true, welcomeOnGuest: false, balanceCap: Infinity, lifetimeCap: Infinity, retentionDays: 180 };
const P3: EconomyModel = { ...BASE, guestWallet: GW };
const off = (o: Partial<OfflinePolicy>): OfflinePolicy => ({ local_ai: { complete: 4, win: 1 }, local_pvp: { complete: 3, win: 0 }, dailyCap: 10, countsForMatchQuests: false, countsForWinQuests: false, ...o });
const POLICIES: { id: string; label: string; model: EconomyModel }[] = [
  { id: "O0", label: "GW-P3만 — 오프라인 미지급", model: P3 },
  { id: "O1", label: "OWNER 시작점: AI 완료 4·승리 +1, 다인 3, 하루 10경기", model: { ...P3, offline: off({}) } },
  { id: "O2", label: "O1 + 경기 수 퀘스트·업적 인정(승리 퀘스트 제외)", model: { ...P3, offline: off({ countsForMatchQuests: true }) } },
  { id: "O3", label: "O1, 하루 20경기", model: { ...P3, offline: off({ dailyCap: 20 }) } },
  { id: "O4", label: "상향: AI 6·승리 +2, 다인 5, 하루 10경기", model: { ...P3, offline: off({ local_ai: { complete: 6, win: 2 }, local_pvp: { complete: 5, win: 0 } }) } },
  { id: "O5", label: "하향: AI 3, 다인 2, 승리 보너스 없음, 하루 10경기", model: { ...P3, offline: off({ local_ai: { complete: 3, win: 0 }, local_pvp: { complete: 2, win: 0 } }) } },
  { id: "O6", label: "O2 + 승리 퀘스트도 인정", model: { ...P3, offline: off({ countsForMatchQuests: true, countsForWinQuests: true }) } },
];
const OUT: Record<string, unknown> = { seed: SEED, usersPerCohort: N, base: "GW-P3 (M3i-W30)", policies: POLICIES.map((p) => ({ id: p.id, label: p.label, offline: p.model.offline ?? null })) };

const offlineGuest: Persona = { ...regular, id: "offline_regular", loggedInShare: 0, payer: null, questChaser: false, modeMix: { local_ai: 0.75, local_pvp: 0.1, online_random: 0.15 } };
const offlineOnly: Persona = { ...offlineGuest, id: "offline_only", modeMix: { local_ai: 0.85, local_pvp: 0.15 } };
const onlineGuest: Persona = { ...offlineGuest, id: "online_regular", modeMix: { online_random: 0.75, online_friend: 0.1, local_ai: 0.15 } };
const lightOffline: Persona = { ...personaById("light"), id: "offline_light", loggedInShare: 0, payer: null, modeMix: { local_ai: 0.85, local_pvp: 0.15 } };

// ---------------- R1: offline-heavy users, first purchase, online incentive ----------------
{
  const rows: unknown[] = [];
  for (const pol of POLICIES) {
    const row: Record<string, unknown> = { id: pol.id };
    for (const P of [offlineOnly, offlineGuest, lightOffline, onlineGuest]) {
      const us = simulateCohort(ctx(pol.model, { forceF2P: true }), P, N, 60, SEED);
      row[P.id] = {
        coins60: summary(us.map(free)).median, coinsPerActiveDay: summary(us.map((u) => free(u) / Math.max(1, u.activeDays))).median,
        offlineShare: summary(us.map((u) => u.coinsBySource.offline / Math.max(1, free(u)))).median,
        firstPurchaseDay: summary(us.map((u) => (u.firstPurchaseDay < 0 ? 61 : u.firstPurchaseDay + 1))).median,
        bought60: us.filter((u) => u.firstPurchaseDay >= 0).length / us.length,
      };
    }
    // online incentive: same activity, online-heavy vs offline-only coins (×)
    const r = row as Record<string, { coins60: number }>;
    row.onlineOverOffline = r.online_regular.coins60 / Math.max(1, r.offline_only.coins60);
    rows.push(row);
  }
  OUT.R1 = rows;
  log("R1");
}

// ---------------- R2: population issuance (default persona mixes: ~10% local play) ----------------
{
  const normal = PERSONAS.filter((p) => p.abuse === "none");
  const days = QUICK ? 120 : 240;
  const rows: unknown[] = [];
  let base = 0, baseG = 0;
  for (const pol of POLICIES) {
    const pop = simulatePopulation(ctx(pol.model, { forceF2P: true }), normal, QUICK ? 10 : 30, days, SEED);
    const tail = (a: Float64Array) => a.slice(days - 60).reduce((x, y) => x + y, 0) / 60;
    const coins = tail(pop.series.coinsIssued), gems = tail(pop.series.gemsIssued);
    if (pol.id === "O0") { base = coins; baseG = gems; }
    const offlineCoins = pop.users.reduce((a, u) => a + u.coinsBySource.offline, 0);
    const offMatches = pop.users.reduce((a, u) => a + u.matchesByMode.local_ai + u.matchesByMode.local_pvp, 0) / days;
    const dau = tail(pop.series.dau);
    rows.push({ id: pol.id, coinsIssuedPerDay: coins, vsO0: coins / Math.max(1, base) - 1, gemsVsO0: gems / Math.max(1, baseG) - 1, offlineShareOfCoins: offlineCoins / Math.max(1, pop.users.reduce((a, u) => a + free(u), 0)), offlineMatchesPerDay_per1000DAU: (offMatches * 1000) / Math.max(1, dau) });
  }
  OUT.R2 = rows;
  log("R2");
}

// ---------------- R3: forged / scripted transcripts (30 days, one wallet) ----------------
// A script can play valid transcripts for every issued ticket instantly: only the daily cap and the
// ticket budget bind. Win bonus vs AI is not provable (the AI side of the transcript is the client's).
{
  const forger: Persona = { ...personaById("abuse_forge_local"), id: "guest_forger", loggedInShare: 0, payer: null, questChaser: false };
  const heavy: Persona = { ...personaById("heavy"), payer: null, loggedInShare: 1 };
  const rows: unknown[] = [];
  for (const pol of POLICIES) {
    const f = simulateCohort(ctx(pol.model, { spending: false, forceF2P: true }), forger, 20, 30, SEED);
    const h = simulateCohort(ctx(pol.model, { spending: false, forceF2P: true, forceLoggedIn: true }), heavy, 60, 30, SEED);
    const fc = summary(f.map(free)).median, hc = summary(h.map(free)).median;
    rows.push({ id: pol.id, forger30d: fc, heavyMember30d: hc, forgerPerHeavy: fc / Math.max(1, hc) });
  }
  OUT.R3 = rows;
  log("R3");
}

// ---------------- R4: Workers Free cost of the ticket + replay path (estimates) ----------------
{
  const W = { ticketsPerIssueCall: 10, rowsPerTicket: 1, rowsPerSubmit: 4, requestsPerSubmit: 1, cpuMsPerReplay: 1 };
  const r2 = OUT.R2 as { id: string; offlineMatchesPerDay_per1000DAU: number }[];
  OUT.R4 = r2.filter((r) => r.id !== "O0").map((r) => {
    const m = r.offlineMatchesPerDay_per1000DAU;
    // rewarded offline matches are capped per user; this upper bound treats every offline match as submitted
    const writes = m * (W.rowsPerTicket + W.rowsPerSubmit), requests = m * (W.requestsPerSubmit + 1 / W.ticketsPerIssueCall);
    return { id: r.id, assumptions: W, offlineMatchesPerDay_per1000DAU: m, rowWritesPerDay: writes, rowWritesShareOfFree: writes / (FREE_LIMITS.rowWritesPerDay * 0.7), workerRequestsPerDay: requests, requestShareOfFree: requests / (FREE_LIMITS.workerRequestsPerDay * 0.7) };
  });
  log("R4");
}

writeFileSync("docs/economy/results/offline-play.json", JSON.stringify(round(OUT), null, 1) + "\n");
log("wrote docs/economy/results/offline-play.json");
