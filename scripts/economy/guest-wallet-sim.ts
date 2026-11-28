/**
 * GUEST-R (NEXT-1 Phase 2-B, 2026-11-29) — guest wallet vs. carry-over policies.
 *
 *   npx tsx scripts/economy/guest-wallet-sim.ts [usersPerCohort=300] [--quick]
 *
 * Compares the live policy (G0: guests earn nothing), the earlier carry-over candidate (G20) and
 * server-managed guest wallet variants on: "regret" (coins a user would have had by signing in on
 * day 0 minus what they have), time to first purchase, issuance (incl. coins stranded in wallets that
 * never link), abuse per identity, and Workers Free usage / storage. Same simulator as the
 * ECONOMY-RESEARCH follow-up (integer M3, assumptions only — no real user data).
 * Output: docs/economy/results/guest-wallet.json (report: docs/economy/GUEST-WALLET-RESEARCH.md).
 */
import { writeFileSync } from "node:fs";
import { ACHIEVEMENTS, eventProbability, achievementGems, type EventKey } from "../../src/economy/content";
import { integerM3, type EconomyModel, type GuestWalletPolicy } from "../../src/economy/models";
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

// ---------------- policies ----------------
const PVP: GuestWalletPolicy["modes"] = ["online_random", "online_friend"];
const wallet = (p: Partial<GuestWalletPolicy>): GuestWalletPolicy => ({ modes: PVP, dailyQuests: true, weeklyQuests: true, achievements: true, shop: true, welcomeOnGuest: false, balanceCap: Infinity, lifetimeCap: Infinity, retentionDays: 180, ...p });
const POLICIES: { id: string; label: string; model: EconomyModel }[] = [
  { id: "P0", label: "현행 G0 — 게스트 미지급", model: BASE },
  { id: "P1", label: "G20 — 로그인 시 최근 서버 검증 20경기 소급", model: { ...BASE, guestCarryoverDays: 1e9, guestCarryoverMatchCap: 20 } },
  { id: "P2", label: "게스트 지갑 · 경기 코인만(퀘스트·업적·상점 없음)", model: { ...BASE, guestWallet: wallet({ dailyQuests: false, weeklyQuests: false, achievements: false, shop: false }) } },
  { id: "P3", label: "게스트 지갑 · 회원과 동일 적립 + 상점, 가입 보상은 로그인 시", model: { ...BASE, guestWallet: wallet({}) } },
  { id: "P4", label: "P3 + 가입 보상을 게스트 첫 보상 경기에 지급(로그인 시 재지급 없음)", model: { ...BASE, guestWallet: wallet({ welcomeOnGuest: true }) } },
  { id: "P5", label: "P4 + 게스트 잔액 상한 3,000코인", model: { ...BASE, guestWallet: wallet({ welcomeOnGuest: true, balanceCap: 3000 }) } },
  { id: "P6", label: "P4 + 서버 AI 대전을 게스트에게 개방", model: { ...BASE, guestWallet: wallet({ welcomeOnGuest: true, modes: [...PVP, "server_ai"] }) } },
];
const OUT: Record<string, unknown> = { seed: SEED, usersPerCohort: N, horizonDays: HORIZON, base: BASE.id, prices: PRICES, policies: POLICIES.map((p) => ({ id: p.id, label: p.label, guestWallet: p.model.guestWallet ?? null, carryCap: p.model.guestCarryoverMatchCap ?? 0 })) };

// ---------------- R1: regret and first purchase by sign-in day ----------------
// "regret" = coins earned by day H when signing in on day 0, minus coins earned by day H when signing in on day L.
{
  const persona: Persona = { ...regular, id: "regular_f2p", loggedInShare: 1, payer: null };
  const light: Persona = { ...personaById("light"), id: "light_f2p", loggedInShare: 1, payer: null };
  const rows: unknown[] = [];
  for (const pol of POLICIES) {
    const row: Record<string, unknown> = { id: pol.id };
    for (const [pname, P] of [["regular", persona], ["light", light]] as const) {
      const ref = simulateCohort(ctx(pol.model, { forceF2P: true, loginDay: 0 }), P, N, 60, SEED);
      const refCoins = summary(ref.map(free)).median, refGems = summary(ref.map(freeG)).median;
      for (const L of [7, 30]) {
        const us = simulateCohort(ctx(pol.model, { forceF2P: true, loginDay: L }), P, N, 60, SEED);
        const c = summary(us.map(free)).median, g = summary(us.map(freeG)).median;
        row[`${pname}_L${L}`] = {
          coins60: c, gems60: g, regretCoins: refCoins - c, regretPct: (refCoins - c) / Math.max(1, refCoins), regretGems: refGems - g,
          guestCoins: summary(us.map((u) => u.guestCoins)).median,
          firstPurchaseDay: summary(us.map((u) => (u.firstPurchaseDay < 0 ? 61 : u.firstPurchaseDay + 1))).median,
          boughtBeforeLogin: us.filter((u) => u.firstPurchaseDay >= 0 && u.firstPurchaseDay < L).length / us.length,
        };
      }
    }
    rows.push(row);
  }
  OUT.R1 = rows;
  log("R1");
}

// ---------------- R2: never-linking guests (stranded issuance) and population issuance ----------------
{
  const normal = PERSONAS.filter((p) => p.abuse === "none");
  const rows: unknown[] = [];
  const days = QUICK ? 120 : 240;
  for (const pol of POLICIES) {
    const pop = simulatePopulation(ctx(pol.model, { forceF2P: true }), normal, QUICK ? 10 : 30, days, SEED);
    const tail = (a: Float64Array) => a.slice(days - 60).reduce((x, y) => x + y, 0) / 60;
    const guestsOnly = pop.users.filter((u) => !u.loggedIn);
    const linked = pop.users.filter((u) => u.loggedIn);
    const gw = pol.model.guestWallet;
    // live guest wallets at the end: unlinked wallets with a reward that are not past the retention window
    const wallets = guestsOnly.filter((u) => u.guestRewardedMatches > 0 || u.guestCoins > 0);
    const alive = gw ? wallets.filter((u) => (u.arrivalDay ?? 0) + u.lifetime + gw.retentionDays >= days).length : 0;
    rows.push({
      id: pol.id,
      coinsIssuedPerDay: tail(pop.series.coinsIssued), gemsIssuedPerDay: tail(pop.series.gemsIssued), coinsSpentPerDay: tail(pop.series.coinsSpent),
      dau: tail(pop.series.dau), coinsPerDau: tail(pop.series.coinsIssued) / Math.max(1, tail(pop.series.dau)),
      strandedCoinsShare: guestsOnly.reduce((a, u) => a + u.guestCoins, 0) / Math.max(1, pop.users.reduce((a, u) => a + free(u), 0)),
      guestWallets: wallets.length, guestWalletsAliveAtEnd: alive, guestBuyers: guestsOnly.filter((u) => u.firstPurchaseDay >= 0).length / Math.max(1, guestsOnly.length),
      linkedUsersFirstPurchaseDay: summary(linked.map((u) => (u.firstPurchaseDay < 0 ? days + 1 : u.firstPurchaseDay + 1))).median,
      allUsersFirstPurchaseDay: summary(pop.users.map((u) => (u.firstPurchaseDay < 0 ? days + 1 : u.firstPurchaseDay + 1))).median,
      guestShareOfUsers: guestsOnly.length / pop.users.length,
      guestCappedCoins: pop.users.reduce((a, u) => a + u.guestCapped, 0),
    });
  }
  OUT.R2 = rows;
  log("R2");
}

// ---------------- R3: abuse per identity (30 days) ----------------
// Guest ids are free to create, but wallets cannot trade or gift and an account absorbs at most ONE guest
// wallet for life (GuestLink first claim + one merge per account), so a farmer extracts at most one wallet
// into one account — the same value as one more Google account. The question is the size of one wallet.
{
  const bot = (base: string, modes: Persona["modeMix"]): Persona => ({ ...personaById(base), id: `guest_${base}`, loggedInShare: 0, payer: null, modeMix: modes, questChaser: false });
  const randomBot = bot("abuse_random_bot", { online_random: 1 });
  const aiBot = bot("abuser", { server_ai: 1 });
  const heavyMember: Persona = { ...personaById("heavy"), payer: null, loggedInShare: 1 };
  const rows: unknown[] = [];
  for (const pol of POLICIES) {
    const hv = simulateCohort(ctx(pol.model, { spending: false, forceF2P: true, forceLoggedIn: true }), heavyMember, 60, 30, SEED);
    const heavy = summary(hv.map(free)).median;
    const rb = simulateCohort(ctx(pol.model, { spending: false, forceF2P: true }), randomBot, 20, 30, SEED);
    const ab = simulateCohort(ctx(pol.model, { spending: false, forceF2P: true }), aiBot, 20, 30, SEED);
    rows.push({ id: pol.id, heavyMember30d: heavy, randomBotWallet30d: summary(rb.map((u) => u.guestCoins)).median, aiBotWallet30d: summary(ab.map((u) => u.guestCoins)).median, randomBotPerHeavy: summary(rb.map((u) => u.guestCoins)).median / Math.max(1, heavy) });
  }
  OUT.R3 = rows;
  log("R3");
}

// ---------------- R4: Workers Free usage of guest wallets ----------------
// Estimates (not measured): a rewarded guest player-match adds 1 GuestLink RPC and ≈ 4 row writes (record key,
// wallet, ledger, quest progress); a purchase ≈ 3 writes; a stored wallet ≈ 6 KB (ledger capped). The room itself
// is already paid for by today's guest matches (guests already play online), so only the economy delta is new.
{
  const W = { writesPerRewarded: 4, writesPerPurchase: 3, kbPerWallet: 6, rpcPerRewarded: 1 };
  const normal = PERSONAS.filter((p) => p.abuse === "none");
  const days = QUICK ? 120 : 240;
  const rows: unknown[] = [];
  for (const pol of POLICIES.filter((p) => p.model.guestWallet)) {
    const pop = simulatePopulation(ctx(pol.model, { forceF2P: true }), normal, QUICK ? 10 : 30, days, SEED);
    const guests = pop.users.filter((u) => !u.loggedIn || u.guestRewardedMatches > 0);
    const rewardedGuestPerDay = guests.reduce((a, u) => a + u.guestRewardedMatches, 0) / days;
    const aiShare = pol.model.guestWallet!.modes.includes("server_ai") ? guests.reduce((a, u) => a + (u.loggedIn ? 0 : u.matchesByMode.server_ai), 0) / days : 0;
    const per1000Dau = 1000 / Math.max(1, pop.series.dau.slice(days - 60).reduce((x, y) => x + y, 0) / 60);
    rows.push({
      id: pol.id, assumptions: W,
      guestRewardedPlayerMatchesPerDay_per1000DAU: rewardedGuestPerDay * per1000Dau,
      extraRowWritesPerDay_per1000DAU: rewardedGuestPerDay * W.writesPerRewarded * per1000Dau,
      extraRowWritesShareOfFree: (rewardedGuestPerDay * W.writesPerRewarded * per1000Dau) / (FREE_LIMITS.rowWritesPerDay * 0.7),
      newServerAiMatchesPerDay_per1000DAU: aiShare * per1000Dau,
      walletsStoredAtEnd_per1000DAU: pop.users.filter((u) => u.guestRewardedMatches > 0 && (u.arrivalDay ?? 0) + u.lifetime + pol.model.guestWallet!.retentionDays >= days).length * per1000Dau,
    });
  }
  OUT.R4 = rows;
  log("R4");
}

writeFileSync("docs/economy/results/guest-wallet.json", JSON.stringify(round(OUT), null, 1) + "\n");
log("wrote docs/economy/results/guest-wallet.json");
