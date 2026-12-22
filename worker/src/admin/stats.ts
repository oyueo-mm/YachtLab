/**
 * ADMIN-1 — read-only statistics derived from the counters the service ALREADY keeps (MatchHub daily
 * counters, RoomDirectory usage, AdminHub activity days). Pure functions: no Durable Object walk, no
 * per-account reads. A metric that has never been counted is returned as `null` (shown as "미집계"),
 * never as 0, and each section lists what is not collected at all.
 *
 * Counter names (MatchHub, `hub.count`): see docs/admin/ADMIN-FEEDBACK.md §2.2. Counters added by
 * ADMIN-1 start at its deployment; `firstSeen` tells from which day a counter exists.
 */
export type DayCounters = { day: string } & Record<string, number | string>;
type Sum = Record<string, number>;

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export function sum(days: DayCounters[], test: (k: string) => boolean): Sum {
  const out: Sum = {};
  for (const d of days) for (const [k, v] of Object.entries(d)) if (k !== "day" && test(k)) out[k] = (out[k] ?? 0) + n(v);
  return out;
}
export const has = (days: DayCounters[], prefix: string) => days.some((d) => Object.keys(d).some((k) => k.startsWith(prefix)));
export const firstSeen = (days: DayCounters[], prefix: string) => days.find((d) => Object.keys(d).some((k) => k.startsWith(prefix)))?.day ?? null;
const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 10_000) / 10_000 : null);
const strip = (s: Sum, prefix: string) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k.slice(prefix.length), v]));
const perDay = (days: DayCounters[], keys: string[] | ((k: string) => boolean)) =>
  days.map((d) => ({ day: d.day, value: Object.entries(d).filter(([k]) => k !== "day" && (typeof keys === "function" ? keys(k) : keys.includes(k))).reduce((a, [, v]) => a + n(v), 0) }));

export function matchStats(days: DayCounters[]) {
  const finished = sum(days, (k) => k.startsWith("finished."));
  const byKind: Record<string, { completed: number; forfeit: number; total: number; completionRate: number | null; forfeitRate: number | null; avgDurationSec: number | null }> = {};
  for (const kind of ["random", "friend", "ai"]) {
    const completed = finished[`finished.${kind}.completed`] ?? 0, forfeit = finished[`finished.${kind}.forfeit`] ?? 0;
    const dur = sum(days, (k) => k === `duration.${kind}.totalSec`)[`duration.${kind}.totalSec`] ?? 0;
    byKind[kind] = { completed, forfeit, total: completed + forfeit, completionRate: ratio(completed, completed + forfeit), forfeitRate: ratio(forfeit, completed + forfeit), avgDurationSec: completed ? Math.round(dur / completed) : null };
  }
  const total = Object.values(byKind).reduce((a, k) => a + k.total, 0);
  return {
    total,
    daily: perDay(days, (k) => k.startsWith("finished.")),
    byKind,
    players: has(days, "players.") ? strip(sum(days, (k) => k.startsWith("players.")), "players.") : null,
    playersSince: firstSeen(days, "players."),
    missing: ["경기별 원시 기록(서버는 회원 계정에만 결과 보관, 전체 경기 목록 없음)"],
  };
}

export function matchingStats(days: DayCounters[], now: { waiting?: number; waitMsToday?: { n: number; p50: number | null; p90: number | null } } | null) {
  const s = sum(days, (k) => k.startsWith("queue.") || k.startsWith("match.") || k.startsWith("wait."));
  const joins = s["queue.join"] ?? 0, matched = (s["match.random"] ?? 0) * 2;
  return {
    requests: joins,
    matchedPlayers: matched,
    successRate: ratio(Math.min(matched, joins), joins),
    cancels: s["queue.cancel"] ?? 0,
    cancelRate: ratio(s["queue.cancel"] ?? 0, joins),
    left: s["queue.leave"] ?? 0,
    expired: s["queue.expired"] ?? 0,
    ghosts: s["queue.ghost"] ?? 0,
    failures: s["match.fail"] ?? 0,
    avgWaitMs: s["wait.n"] ? Math.round((s["wait.totalMs"] ?? 0) / s["wait.n"]) : null,
    waitToday: now?.waitMsToday ?? null,
    waitingNow: now?.waiting ?? null,
    daily: days.map((d) => ({ day: d.day, requests: n(d["queue.join"]), matches: n(d["match.random"]) })),
    byHour: has(days, "queue.hour.") ? strip(sum(days, (k) => k.startsWith("queue.hour.")), "queue.hour.") : null,
    byHourSince: firstSeen(days, "queue.hour."),
    missing: ["대기 시간 분위수는 오늘(메모리 표본 500개)만 제공"],
  };
}

export function economyStats(days: DayCounters[]) {
  const s = sum(days, () => true);
  const spendKnown = has(days, "spend.");
  const adminKnown = has(days, "grant.operator") || has(days, "grant.suggestion");
  return {
    // ANALYTICS-1 (D-606): operator payouts are counted under their grant source (operator · suggestion), redeem codes
    // under redeem-code — the old "grant.admin" key was never written, so these showed "집계 전" forever.
    issued: {
      coins: s["econ.coins"] ?? 0, gems: s["econ.gems"] ?? 0, welcomeGrants: s["econ.welcome"] ?? 0,
      adminCoins: adminKnown ? (s["grant.operator.coins"] ?? 0) + (s["grant.suggestion.coins"] ?? 0) : null,
      adminGems: adminKnown ? (s["grant.operator.gems"] ?? 0) + (s["grant.suggestion.gems"] ?? 0) : null,
      redeemCoins: has(days, "grant.redeem-code") ? s["grant.redeem-code.coins"] ?? 0 : null,
      redeemGems: has(days, "grant.redeem-code") ? s["grant.redeem-code.gems"] ?? 0 : null,
      offlineCoins: has(days, "offline.econ.") ? s["offline.econ.coins"] ?? 0 : null,
      // DAILY-REWARD-1: coins paid for daily puzzles / free challenges (source `daily-content`)
      dailyContentCoins: has(days, "grant.daily-content") ? s["grant.daily-content.coins"] ?? 0 : null,
      guestCoins: has(days, "guest.econ.") ? s["guest.econ.coins"] ?? 0 : null,
      guestGems: has(days, "guest.econ.") ? s["guest.econ.gems"] ?? 0 : null,
      // AUDIENCE-1: guest wallets absorbed by an account (a carry-over, not new issuance: it is not part of econ.coins)
      guestMerges: has(days, "guest.merge") ? s["guest.merge"] ?? 0 : null,
    },
    dailyContent: has(days, "daily.puzzle.") || has(days, "daily.challenge.") ? {
      puzzleClears: { intro: s["daily.puzzle.clear.intro"] ?? 0, normal: s["daily.puzzle.clear.normal"] ?? 0, advanced: s["daily.puzzle.clear.advanced"] ?? 0 },
      puzzleMisses: { intro: s["daily.puzzle.miss.intro"] ?? 0, normal: s["daily.puzzle.miss.normal"] ?? 0, advanced: s["daily.puzzle.miss.advanced"] ?? 0 },
      allClears: s["daily.puzzle.allclear"] ?? 0,
      challengeRewards: { official: s["daily.challenge.reward.official"] ?? 0, extra1: s["daily.challenge.reward.extra1"] ?? 0, extra2: s["daily.challenge.reward.extra2"] ?? 0 },
    } : null,
    spent: spendKnown ? { coins: s["spend.coins"] ?? 0, gems: s["spend.gems"] ?? 0 } : null,
    spentSince: firstSeen(days, "spend."),
    daily: days.map((d) => ({ day: d.day, coinsIssued: n(d["econ.coins"]), gemsIssued: n(d["econ.gems"]), coinsSpent: d["spend.coins"] === undefined ? null : n(d["spend.coins"]) })),
    rewardSources: strip(sum(days, (k) => k.startsWith("reward.")), "reward."),
    balanceBuckets: strip(sum(days, (k) => k.startsWith("balance.")), "balance."),
    maxCoinsOneAccountOneDay: Math.max(0, ...days.map((d) => n(d["econ.maxCoinsOneAccount"]))),
    ledgerProblems: has(days, "ledger.problem") ? s["ledger.problem"] ?? 0 : null,
    notes: [
      "발행·소비는 서버 카운터 합계 · 원장 대조를 실행하면 계정 원장 기준 값과 차이를 함께 보여 줌",
      "게스트 지갑 발행은 회원 발행과 따로 집계(게스트 → 계정 연결은 이동이라 발행 아님)",
      "보유 잔액 분포는 그날 처음 보상을 받은 회원의 잔액 구간(하루 1회) 표본이며 전체 회원 분포가 아님",
      "원장 이상은 관리자가 회원 상세를 열 때 그 계정의 원장 재합산 결과로 집계",
    ],
  };
}

export function itemStats(days: DayCounters[]) {
  const s = sum(days, () => true);
  return {
    purchasesByTier: strip(sum(days, (k) => k.startsWith("buy.")), "buy."),
    purchasesByItem: has(days, "item.") ? strip(sum(days, (k) => k.startsWith("item.")), "item.") : null,
    upgrades: s["upgrade"] ?? 0,
    upgradeLevels: has(days, "upgrade.level.") ? strip(sum(days, (k) => k.startsWith("upgrade.level.")), "upgrade.level.") : null,
    slots: strip(sum(days, (k) => k.startsWith("slot.")), "slot."),
    draws: s["shop.draw"] ?? 0,
    drawDuplicates: has(days, "draw.duplicate") ? s["draw.duplicate"] ?? 0 : null,
    drawHands: has(days, "draw.hand.") ? strip(sum(days, (k) => k.startsWith("draw.hand.")), "draw.hand.") : null,
    since: firstSeen(days, "item."),
    missing: ["장착률(장착 상태는 각 계정에만 있음)", "컬렉션 보유·완성 현황(계정별 인벤토리 순회가 필요해 미집계)"],
  };
}

export function questStats(days: DayCounters[], dauTotal: number | null) {
  const s = sum(days, () => true);
  return {
    questsDone: s["quest.done"] ?? 0,
    dailyAllDone: s["quest.allDaily"] ?? 0,
    rerolls: s["quest.reroll"] ?? 0,
    achievements: s["achievement.unlock"] ?? 0,
    byQuest: has(days, "quest.id.") ? strip(sum(days, (k) => k.startsWith("quest.id.")), "quest.id.") : null,
    byAchievement: has(days, "achievement.id.") ? strip(sum(days, (k) => k.startsWith("achievement.id.")), "achievement.id.") : null,
    rewardedMembersDays: s["dau.members"] ?? 0,
    dailyAllRate: dauTotal ? ratio(s["quest.allDaily"] ?? 0, dauTotal) : null,
    daily: days.map((d) => ({ day: d.day, done: n(d["quest.done"]), allDaily: n(d["quest.allDaily"]) })),
    since: firstSeen(days, "quest.id."),
    missing: ["퀘스트별 참여(배정) 수 — 완료 수만 집계", "업적별 달성률의 분모(전체 회원 중 달성 비율)는 회원 색인 수로 근사"],
  };
}

export function systemStats(days: DayCounters[]) {
  const s = sum(days, (k) => k.startsWith("worker.") || k.startsWith("account.cleanup."));
  return {
    errors: has(days, "worker.error") ? s["worker.error"] ?? 0 : null,
    errorsSince: firstSeen(days, "worker.error"),
    daily: has(days, "worker.error") ? perDay(days, ["worker.error"]) : null,
    cleanup: strip(sum(days, (k) => k.startsWith("account.cleanup.")), "account.cleanup."),
    missing: ["전체 요청량·CPU·지연(Cloudflare 대시보드의 Workers 분석에서 확인)"],
  };
}

/* ------------------------------------------------------------ ANALYTICS-1 (D-605–D-607) ------------------------------------------------------------ */

/** How a match ended, per kind (counter `end.<kind>.<reason>`, from ANALYTICS-1 on; null before). */
export function endStats(days: DayCounters[]) {
  if (!has(days, "end.")) return null;
  const s = strip(sum(days, (k) => k.startsWith("end.")), "end.");
  const byKind: Record<string, Record<string, number>> = {};
  for (const [k, v] of Object.entries(s)) {
    const [kind, reason] = k.split(".");
    (byKind[kind] ??= {})[reason] = v;
  }
  const playersByKind: Record<string, Record<string, number>> = {};
  for (const [k, v] of Object.entries(strip(sum(days, (k) => /^players\.[a-z]+\./.test(k)), "players."))) {
    const [kind, n] = k.split(".");
    (playersByKind[kind] ??= {})[n] = v;
  }
  return { since: firstSeen(days, "end."), byKind, playersByKind };
}

/** What the day rows of a range are based on (exact KST hours, the partial first day, or old UTC day rows). */
export function quality(days: DayCounters[], rangeDays: number) {
  const basis = (b: string) => days.filter((d) => d.basis === b).length;
  const exact = basis("kst"), partial = basis("kst-partial"), utc = basis("utc");
  return {
    exactDays: exact, partialDays: partial, utcDays: utc,
    // days of the range with no row at all: before any counter (집계 전) or an old UTC day without events
    unknownDays: Math.max(0, rangeDays - exact - partial - utc),
    basis: exact + partial === 0 ? (utc ? "utc" : "none") : utc || partial ? "mixed" : "kst",
  };
}

/** A few totals of a range, for the previous-period comparison. */
export function summary(days: DayCounters[]) {
  const s = sum(days, () => true);
  const pick = (prefix: string) => Object.entries(s).filter(([k]) => k.startsWith(prefix)).reduce((a, [, v]) => a + v, 0);
  return {
    days: days.length,
    matches: pick("finished."),
    completed: Object.entries(s).filter(([k]) => /^finished\.[a-z]+\.completed$/.test(k)).reduce((a, [, v]) => a + v, 0),
    queue: s["queue.join"] ?? 0,
    coinsIssued: s["econ.coins"] ?? 0,
    gemsIssued: s["econ.gems"] ?? 0,
    coinsSpent: has(days, "spend.") ? s["spend.coins"] ?? 0 : null,
    gemsSpent: has(days, "spend.") ? s["spend.gems"] ?? 0 : null,
    quests: s["quest.done"] ?? 0,
    achievements: s["achievement.unlock"] ?? 0,
    purchases: pick("buy."),
    draws: s["shop.draw"] ?? 0,
    upgrades: s["upgrade"] ?? 0,
  };
}

type LedgerRow = { day: string; kind: string; n: number; ci: number; co: number; gi: number; go: number };
export type LedgerReport = { finishedAt: number; startedAt: number; total: number; accounts: number; absent: number; failed: number; firstDay: string | null; rows: LedgerRow[] } | null;

/**
 * Totals from the last ledger reconciliation (the accounts' own ledgers, D-607). Exact for the accounts in the index
 * at scan time and for days up to the scan; deleted accounts and accounts never indexed are not in it.
 */
export function ledgerStats(r: LedgerReport) {
  if (!r) return null;
  const byKind: Record<string, { n: number; coinsIn: number; coinsOut: number; gemsIn: number; gemsOut: number }> = {};
  const byDay = new Map<string, { day: string; coinsIn: number; coinsOut: number; gemsIn: number; gemsOut: number }>();
  for (const x of r.rows) {
    const k = (byKind[x.kind] ??= { n: 0, coinsIn: 0, coinsOut: 0, gemsIn: 0, gemsOut: 0 });
    k.n += x.n; k.coinsIn += x.ci; k.coinsOut += x.co; k.gemsIn += x.gi; k.gemsOut += x.go;
    const d = byDay.get(x.day) ?? { day: x.day, coinsIn: 0, coinsOut: 0, gemsIn: 0, gemsOut: 0 };
    d.coinsIn += x.ci; d.coinsOut += x.co; d.gemsIn += x.gi; d.gemsOut += x.go;
    byDay.set(x.day, d);
  }
  const kinds = Object.values(byKind);
  const t = (f: (k: (typeof kinds)[number]) => number) => kinds.reduce((a, k) => a + f(k), 0);
  return {
    finishedAt: r.finishedAt, startedAt: r.startedAt, indexed: r.total, accounts: r.accounts, absent: r.absent, failed: r.failed, firstDay: r.firstDay,
    totals: { coinsIn: t((k) => k.coinsIn), coinsOut: t((k) => k.coinsOut), gemsIn: t((k) => k.gemsIn), gemsOut: t((k) => k.gemsOut) },
    byKind,
    daily: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
    notes: [
      "계정 원장(지급·차감 기록 전체) 재합산 · 마지막 대조 시점까지만 반영",
      "대조 시점에 회원 색인에 있던 계정만 포함(탈퇴 계정·색인 전 미활동 계정 제외)",
      "게스트 지갑 발행은 포함하지 않음(계정으로 옮긴 금액은 '게스트 연결'로 포함)",
    ],
  };
}

type PayoutDay = { day: string; n: number; coins: number; gems: number };
/** Operator payouts from the admin records (D-606): mailbox deliveries made and redeem codes used, per KST day. */
export function payoutStats(r: { since: string | null; sent: PayoutDay[]; redeemed: PayoutDay[]; pendingDeliveries: number } | null, days: DayCounters[]) {
  if (!r) return null;
  const tot = (l: PayoutDay[]) => l.reduce((a, x) => ({ n: a.n + x.n, coins: a.coins + x.coins, gems: a.gems + x.gems }), { n: 0, coins: 0, gems: 0 });
  const s = sum(days, (k) => k.startsWith("grant.admin") || k.startsWith("grant.redeem") || k.startsWith("grant.code"));
  return {
    since: r.since,
    sent: tot(r.sent), redeemed: tot(r.redeemed), pendingDeliveries: r.pendingDeliveries,
    claimed: has(days, "grant.admin") ? { n: s["grant.admin"] ?? 0, coins: s["grant.admin.coins"] ?? 0, gems: s["grant.admin.gems"] ?? 0 } : null,
    daily: { sent: r.sent, redeemed: r.redeemed },
  };
}
