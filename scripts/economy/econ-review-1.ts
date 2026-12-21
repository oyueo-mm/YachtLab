/**
 * ECON-REVIEW-1 — 재화 공급·콘텐츠 페이스 종합 재검토의 정적 계산 (research only; nothing here grants, charges or changes a live value).
 *
 *   npx tsx scripts/economy/econ-review-1.ts [--sim /path/econ3-live.json] [--out docs/economy/results/econ-review-1.json]
 *
 * 1) 라이브 카탈로그의 판매가·강화비 총량(등급·카테고리별), 슬롯, 뽑기 기대값을 `src/economy/live/*`에서 직접 읽는다.
 * 2) 하루 이론 최대 획득량(고정 보상 합)과 신규·친구 추천 보상(500코인)이 가격표에서 차지하는 비중을 계산한다.
 * 3) `--sim`(econ3-sim.ts --allow-live 결과)이 있으면 유형별 일·주 획득량·콘텐츠 도달일·보유 잔액을 표로 뽑는다.
 * 시뮬레이션 가정(유형별 활동·경기 시간·구매 순서)은 운영 데이터가 아니다. docs/economy/ECON-REVIEW-1.md §9.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { ECONOMY, SLOTS, TIER_PRICES, UPGRADE_COINS } from "../../src/economy/live/config";
import { ITEMS, isOnSale, priceOf, upgradeCost } from "../../src/economy/live/catalog";
import { DRAW_COST, DRAW_TIERS, drawOdds, duplicateCoins, type DrawTier } from "../../src/economy/live/draw";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : d;
};
const OUT = arg("out", "docs/economy/results/econ-review-1.json");
const SIM = arg("sim", "");

/* ------------------------------------------------------------------ 1. catalog ------------------------------------------------------------------ */
type Row = { items: number; coinBuyable: number; coinsList: number; gemsList: number; upgradable: number; upgradeCoins: number; total: number };
const blank = (): Row => ({ items: 0, coinBuyable: 0, coinsList: 0, gemsList: 0, upgradable: 0, upgradeCoins: 0, total: 0 });
const byTier: Record<string, Row> = {};
const byCategory: Record<string, Row> = {};
const byTierCategory: Record<string, Row> = {};
for (const item of ITEMS) {
  if (!isOnSale(item) || item.tier === "basic" || item.tier === "special") continue;
  const coins = priceOf(item, "coins");
  const gems = priceOf(item, "gems");
  if (coins === null && gems === null) continue;
  const up = (upgradeCost(item, 1) ?? 0) + (upgradeCost(item, 2) ?? 0);
  for (const [map, key] of [[byTier, item.tier], [byCategory, item.category], [byTierCategory, `${item.tier}/${item.category}`]] as const) {
    const r = (map[key] ??= blank());
    r.items++;
    if (coins !== null) { r.coinBuyable++; r.coinsList += coins; }
    if (gems !== null) r.gemsList += gems;
    if (up > 0) { r.upgradable++; r.upgradeCoins += up; }
    r.total = r.coinsList + r.upgradeCoins;
  }
}
const sum = (m: Record<string, Row>): Row => Object.values(m).reduce((a, r) => ({ items: a.items + r.items, coinBuyable: a.coinBuyable + r.coinBuyable, coinsList: a.coinsList + r.coinsList, gemsList: a.gemsList + r.gemsList, upgradable: a.upgradable + r.upgradable, upgradeCoins: a.upgradeCoins + r.upgradeCoins, total: a.total + r.total }), blank());
const catalogTotal = sum(byTier);

/** 슬롯: 이모티콘·채팅 합쳐 추가 칸 최대 8칸(1~4번째 가격 ×2종류). */
const slotCoins = SLOTS.prices.reduce((a, p) => a + p.coins, 0) * 2;

/* ------------------------------------------------------------------ 2. draw ------------------------------------------------------------------ */
const odds = drawOdds("standard");
const tierOdds = Object.fromEntries(odds.tiers.map((t) => [t.tier, t.combos / odds.combinations])) as Record<DrawTier, number>;
const poolSize = Object.fromEntries(odds.tiers.map((t) => [t.tier, t.items.length]));
/** Average coin list price of the items of a tier in the pool (category multipliers included). */
const listValue = Object.fromEntries(odds.tiers.map((t) => {
  const prices = t.items.map((id) => ITEMS.find((i) => i.id === id)).map((i) => (i ? priceOf(i, "coins") : null)).filter((p): p is number => p !== null);
  return [t.tier, prices.length ? prices.reduce((x, y) => x + y, 0) / prices.length : 0];
})) as Record<DrawTier, number>;
const evList = DRAW_TIERS.reduce((a, t) => a + tierOdds[t] * listValue[t], 0);
const refundEv = (ownedFraction: number) => DRAW_TIERS.reduce((a, t) => a + tierOdds[t] * ownedFraction * duplicateCoins(t), 0);
const draw = {
  cost: DRAW_COST,
  tierOdds,
  poolSize,
  avgListPrice: Object.fromEntries(DRAW_TIERS.map((t) => [t, Math.round(listValue[t])])),
  evListPerDraw: Math.round(evList),
  listValuePerCoin: +(evList / DRAW_COST).toFixed(2),
  netCostPerDrawByOwnedFraction: Object.fromEntries([0, 0.25, 0.5, 0.75].map((f) => [f, Math.round(DRAW_COST - refundEv(f))])),
};

/** 가장 싼 상품부터 사는 수집가가 `coins`로 몇 종을 갖는가(구매만, 강화·뽑기 제외). 가격은 카테고리 배율 포함 라이브 판매가. */
const coinPrices = ITEMS.filter((i) => isOnSale(i) && i.tier !== "basic" && i.tier !== "special").map((i) => priceOf(i, "coins")).filter((p): p is number => p !== null).sort((a, b) => a - b);
const collectorCount = (coins: number) => { let n = 0, left = coins; for (const p of coinPrices) { if (left < p) break; left -= p; n++; } return n; };
const categorySets = Object.fromEntries(Object.entries(byCategory).map(([k, r]) => [k, { items: r.items, coinsList: r.coinsList, upgradeCoins: r.upgradeCoins }]));
const starter = (() => {
  const welcome = ECONOMY.newUser.coins, first3 = ECONOMY.firstMatches.reduce((a, b) => a + b, 0);
  const rows = { welcome, first3, onboarding: 260, referralInvitee: 500 };
  const total = Object.values(rows).reduce((a, b) => a + b, 0);
  return { ...rows, total, draws: +(total / DRAW_COST).toFixed(1), withoutReferral: total - 500, items: { withReferral: collectorCount(total), withoutReferral: collectorCount(total - 500) }, gems: ECONOMY.newUser.gems + 10 };
})();

/* ------------------------------------------------------------------ 3. fixed reward ceilings ------------------------------------------------------------------ */
const q = ECONOMY.quests;
const dailyQuest = q.dailyCoins.reduce((a, b) => a + b, 0) + ECONOMY.quests.dailyAllBonus.coins;
const dmb = ECONOMY.dailyMatchBonus.online.reduce((a, b) => a + b, 0) + ECONOMY.dailyMatchBonus.completion.online;
const weeklyQuest = q.weeklyCoins.reduce((a, b) => a + b, 0) + q.weeklyAllBonus.coins;
const weeklyGems = q.weeklyGems.reduce((a, b) => a + b, 0) + q.weeklyAllBonus.gems;
const monthlyQuest = q.monthlyCoins.reduce((a, b) => a + b, 0) + q.monthlyAllBonus.coins;
const ceilings = {
  dailyQuestAllCoins: dailyQuest,
  dailyQuestGems: q.dailyAllBonus.gems,
  dailyMatchBonusOnlineCoins: dmb,
  weeklyQuestAllCoins: weeklyQuest,
  weeklyQuestAllGems: weeklyGems,
  monthlyQuestAllCoins: monthlyQuest,
  welcome: ECONOMY.newUser,
  firstMatches: ECONOMY.firstMatches,
  onboardingMission: { coins: 260, gems: 10, note: "ONBOARDING-1(#764) 입력값, 구현은 해당 스레드" },
  referral: { coinsEach: 500, note: "OWNER 12-21 결정: 초대한 사람·초대받은 사람 각각 500코인. 구현·한도는 성장 스레드" },
};
const priceRatios = Object.fromEntries((Object.keys(TIER_PRICES) as (keyof typeof TIER_PRICES)[]).filter((t) => t !== "basic").map((t) => [t, {
  coins: TIER_PRICES[t].coins,
  referral500PctOfPrice: +((500 / TIER_PRICES[t].coins) * 100).toFixed(1),
  upgradeLv2: UPGRADE_COINS[t as keyof typeof UPGRADE_COINS]?.[0],
  upgradeLv3: UPGRADE_COINS[t as keyof typeof UPGRADE_COINS]?.[1],
}]));
const referralVsDraw = { drawsFor500: +(500 / DRAW_COST).toFixed(1) };

/* ------------------------------------------------------------------ 4. simulation extract ------------------------------------------------------------------ */
type Q = { n?: number; p10?: number; p25?: number; p50?: number; p75?: number; p90?: number; unreached?: number };
let sim: Record<string, unknown> | null = null;
if (SIM && existsSync(SIM)) {
  const e = JSON.parse(readFileSync(SIM, "utf8"));
  const personas = (e.personas as { id: string; label: string; weight: number }[]);
  const set = e.earn.eval ?? e.earn.dev;
  const spend = e.spend.eval ?? e.spend.dev;
  const live = (id: string) => spend[id]?.["PKG:LIVE@4|ladder"];
  const liveDraw = (id: string) => spend[id]?.["PKG:LIVE@4|drawer"];
  const rows = personas.map((p) => {
    const earn = set[p.id]?.BAL;
    const at = (d: number) => earn?.coinsAtDays?.[String(d)]?.mean ?? null;
    const gat = (d: number) => earn?.gemsAtDays?.[String(d)]?.mean ?? null;
    const l = live(p.id);
    const dr = liveDraw(p.id);
    const days = (g: string) => (l?.days?.[g] as Q | undefined)?.p50 ?? null;
    const un = (g: string) => (l?.days?.[g] as Q | undefined)?.unreached ?? null;
    return {
      id: p.id, label: p.label, weight: p.weight,
      perHour: earn?.perHour?.mean ?? null,
      collector: Object.fromEntries([7, 28, 90, 365].map((d) => [d, at(d) === null ? null : collectorCount(at(d)!)])),
      collectorWithOnboardingAndReferral: Object.fromEntries([7, 28, 90, 365].map((d) => [d, at(d) === null ? null : collectorCount(at(d)! + 760)])),
      coinsDay: { 1: at(1), 7: at(7), 28: at(28), 90: at(90), 365: at(365) },
      gemsDay: { 7: gat(7), 28: gat(28), 90: gat(90), 365: gat(365) },
      minutesYearMean: earn?.minutesYear ? earn.minutesYear.mean ?? null : null,
      reach: Object.fromEntries(["firstAny", "rare", "epic", "upgLv2", "upgLv3", "legendary", "mythic", "themeForest", "themeSakura", "saveEpic", "saveLegendary", "saveMythic"].map((g) => [g, { day: days(g), unreached: un(g), minutes: l?.playMinutesP50?.[g] ?? null }])),
      balance: l?.balance ?? null, gemBalance: l?.gemBalance ?? null, owned: l?.owned ?? null,
      drawer: dr ? { draws: dr.draws ?? null, dups: dr.dups ?? null, spent: dr.spent ?? null, balance: dr.balance ?? null, owned: dr.owned ?? null, days: Object.fromEntries(["rare", "epic", "legendary", "mythic"].map((g) => [g, (dr.days?.[g] as Q | undefined)?.p50 ?? null])) } : null,
    };
  });
  sim = { source: "scripts/economy/econ3-sim.ts --allow-live --users 40 --seeds eval (평가 시드 6401~6403)", rows };
}

const out = { generatedBy: "scripts/economy/econ-review-1.ts", economy: ECONOMY.version, catalog: { total: catalogTotal, byTier, byCategory, byTierCategory, slotCoins }, draw, ceilings, priceRatios, referralVsDraw, categorySets, starter, sim };
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${OUT}`);
console.log(JSON.stringify({ catalogTotal, draw, ceilings }, null, 1));
