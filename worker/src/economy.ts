import { DRAW_COST, duplicateCoins as duplicateRefund, HANDS, drawAvailable, drawHand, drawItems, drawOdds, separateSeasonPools, type DrawPool, type DrawReceipt, type DrawStatus } from "../../src/economy/live/draw";
import { seasonActive } from "../../src/economy/live/seasons";
import { starterEligible } from "../../src/economy/live/starter";
import type { MatchReceipt } from "../../src/economy/live/receipt";
import type { MatchRecord } from "../../src/identity/records";
import { ACHIEVEMENTS, ECONOMY, SLOTS, economyDay } from "../../src/economy/live/config";
import { CATALOG_REV, DEFAULT_LOADOUT, DEFAULT_SLOTS, isDefaultItem, itemById, priceOf, publicLook, sanitizeLoadout, slotPrice, upgradeCost, validateLoadout, type Loadout, type PublicLook, type Slots } from "../../src/economy/live/catalog";
import { OFFLINE } from "../../src/economy/live/offline";
import { buildPriceSheet, type PriceSheet } from "../../src/economy/live/price-sheet";
import { a2MatchFacts, applyDailyEvent, applyMatch, applyOffline, foldA2, loadEconState, startA2, type DailyEvent, type OfflineInput, replaceQuests, unlockAchievements, type EconState, type Grant, type RewardInput } from "../../src/economy/live/rewards";

/**
 * Coins, gems, inventory and progress of ONE account (Phase 5/6) — runs inside the account's own
 * SQLite Durable Object (`UserStore`), next to `AccountStore`. Runtime-free (any SQLite with `exec`),
 * tested in Node with node:sqlite.
 *
 * Ledger invariants (docs/economy/LIVE-ECONOMY.md §원장):
 *  - Balances are integers ≥ 0, changed only here, only by the server.
 *  - Every change is one ledger row with a unique `event_id` (PRIMARY KEY): a match reward is
 *    `m:<matchId>`, a quest `q:<period>:<key>:<id>`, an achievement `a:<id>`, a purchase
 *    `buy:<requestId>`… A retried or replayed request finds its row and changes nothing.
 *  - Balance update + ledger rows + inventory/state changes of one action run in ONE transaction
 *    (`Sql.transaction`): all of it is stored, or none of it.
 *  - `verify()` re-adds the ledger and compares it with the balance.
 *  - Each ledger row records `funding` ("play" for everything earned by playing; "paid" is reserved
 *    for future cash purchases, none exist) and the config version it was granted under.
 * The per-account object is single-threaded, so two concurrent purchases are applied one after the
 * other: the second sees the first's balance.
 */
export interface EconSql {
  exec<T = Record<string, unknown>>(query: string, ...params: unknown[]): { toArray(): T[] };
  /** Run `fn` atomically (Durable Objects: `storage.transactionSync`). */
  transaction<T>(fn: () => T): T;
}

export type Wallet = { coins: number; gems: number };
export type LedgerRow = { id: string; at: number; kind: string; coins: number; gems: number; coinsAfter: number; gemsAfter: number; label: string };
export type InventoryEntry = { id: string; level: number; via: string; at: number };
export type EconomySnapshot = {
  config: string;
  catalogRev?: number;
  /** PRICE-SNAP (D-242): the prices this Worker charges, so the page shows and quotes them (absent before). */
  prices?: PriceSheet;
  serverTime: number;
  wallet: Wallet;
  inventory: InventoryEntry[];
  slots: Slots;
  loadout: Loadout;
  look: PublicLook;
  state: Pick<EconState, "day" | "week" | "daily" | "weekly" | "dailyAll" | "weeklyAll" | "rerolls" | "weeklyRerolls" | "rewarded" | "counters" | "achievements" | "streak" | "dmb" | "month" | "monthly" | "monthlyAll">;
  ledger: LedgerRow[];
  /** M3i-W30@4 starter pick (D-564): whether this wallet already used it (absent on older Workers). Members only. */
  starterUsed?: boolean;
};
/** GUEST-I: what a guest wallet hands to the account it links to (see worker/src/guest-wallet.ts). */
export type GuestMergePayload = { coins: number; gems: number; welcomed: boolean; slots: Slots; items: { id: string; level: number; via: string }[]; state: string | null; loadout: string | null };
export type MatchEconomyResult = { applied: boolean; grants: Grant[]; firstToday: boolean; reason: string; wallet?: Wallet; receipt: MatchReceipt };
/** Uniform Web Crypto output, including bounds that do not divide 2^32. */
function randomBelow(bound: number) {
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % bound);
  do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
  return sample[0] % bound;
}

type Fail = { ok: false; code: string; message: string };

/** Same-day offline count, first-win mask and daily match bonus of two states (the larger progress wins). */
function mergeToday(mine: EconState, theirs: EconState): Partial<EconState> {
  const out: Partial<EconState> = {};
  const day = mine.day;
  const o = [mine.offline, theirs.offline].filter((x) => x?.day === day).map((x) => x!.count);
  if (o.length) out.offline = { day, count: Math.max(...o) };
  const wins = (s: EconState) => (s.offline?.day === day ? s.offlineDayWins ?? 0 : 0);
  if (o.length) out.offlineDayWins = wins(mine) | wins(theirs);
  const d = [mine.dmb, theirs.dmb].filter((x) => x?.day === day);
  if (d.length) out.dmb = { day, count: Math.max(...d.map((x) => x!.count)), paid: d.some((x) => x!.paid) };
  return out;
}

/**
 * What the player saw when they confirmed (SEC-08 / SEC-10 / stale requests). Every field is optional so
 * older pages keep working; a page that sends a field gets it checked inside the same transaction as
 * the charge. A mismatch charges nothing and answers 409 so the page reloads and asks again.
 *  - expectedPrice: the coins/gems price (or upgrade cost, slot price, draw cost) shown
 *  - expectedLevel: upgrades — the level the item had when the player tapped (prevents a second tab or
 *    a late retry from upgrading twice)
 *  - configVersion: the economy version (`snapshot.config`) the page last read from this server
 *  - oddsVersion: draws — the version of the odds table shown (`drawOdds(pool).version`)
 */
export type Quote = { expectedPrice?: number; expectedLevel?: number; configVersion?: string; oddsVersion?: string };
/** 409 codes: nothing was charged, the page should reload the snapshot and ask again. */
export const STALE_CODES: ReadonlySet<string> = new Set(["PRICE_CHANGED", "LEVEL_CHANGED", "POLICY_CHANGED", "ODDS_CHANGED", "REQUEST_REUSED"]);
function staleQuote(q: Quote, actual: { price: number; level?: number; odds?: string }): Fail | null {
  if (q.configVersion !== undefined && q.configVersion !== ECONOMY.version) return { ok: false, code: "POLICY_CHANGED", message: "상점 정보가 바뀌었어요. 새 가격을 확인하고 다시 시도해 주세요." };
  if (q.expectedLevel !== undefined && actual.level !== undefined && q.expectedLevel !== actual.level) return { ok: false, code: "LEVEL_CHANGED", message: "이미 강화 단계가 바뀌었어요. 현재 단계를 확인해 주세요." };
  if (q.expectedPrice !== undefined && q.expectedPrice !== actual.price) return { ok: false, code: "PRICE_CHANGED", message: "가격이 바뀌었어요. 새 가격을 확인하고 다시 시도해 주세요." };
  if (q.oddsVersion !== undefined && actual.odds !== undefined && q.oddsVersion !== actual.odds) return { ok: false, code: "ODDS_CHANGED", message: "뽑기 확률 정보가 바뀌었어요. 새로 고친 확률을 확인해 주세요." };
  return null;
}
/** ACHIEVE-2 backfill: stored records read per call (Workers Free CPU per request). */
export const A2_BACKFILL_BATCH = 300;
const REUSED: Fail = { ok: false, code: "REQUEST_REUSED", message: "이미 다른 요청에 쓴 요청 번호예요. 다시 시도해 주세요." };

export class EconomyStore {
  constructor(private readonly sql: EconSql) {}

  init() {
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS econ (id INTEGER PRIMARY KEY CHECK (id = 1), coins INTEGER NOT NULL CHECK (coins >= 0), gems INTEGER NOT NULL CHECK (gems >= 0), welcomed INTEGER NOT NULL, slots TEXT NOT NULL, loadout TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS ledger (event_id TEXT PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, coins INTEGER NOT NULL, gems INTEGER NOT NULL, coins_after INTEGER NOT NULL, gems_after INTEGER NOT NULL, funding TEXT NOT NULL, label TEXT NOT NULL, config TEXT NOT NULL)",
    );
    this.sql.exec("CREATE TABLE IF NOT EXISTS draws (request_id TEXT PRIMARY KEY, day INTEGER NOT NULL, receipt TEXT NOT NULL)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS draws_by_day ON draws (day)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS inventory (item_id TEXT PRIMARY KEY, level INTEGER NOT NULL, via TEXT NOT NULL, at INTEGER NOT NULL)");
    // What each purchase / upgrade / slot request id was used for (additive, rollback-safe). Requests
    // stored before this table existed have no row and keep the old "duplicate" answer.
    this.sql.exec("CREATE TABLE IF NOT EXISTS econ_requests (event_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, at INTEGER NOT NULL)");
  }

  /** "new" | "duplicate" (same request replayed) | "reused" (the id was used for something else). */
  private replay(eventId: string, fingerprint: string): "new" | "duplicate" | "reused" {
    if (!this.sql.exec("SELECT 1 FROM ledger WHERE event_id = ?", eventId).toArray().length) return "new";
    const row = this.sql.exec<{ fingerprint: string }>("SELECT fingerprint FROM econ_requests WHERE event_id = ?", eventId).toArray()[0];
    return row && row.fingerprint !== fingerprint ? "reused" : "duplicate";
  }
  private remember(eventId: string, fingerprint: string, now: number) {
    this.sql.exec("INSERT OR REPLACE INTO econ_requests (event_id, fingerprint, at) VALUES (?, ?, ?)", eventId, fingerprint, now);
  }

  private row() {
    return this.sql.exec<{ coins: number; gems: number; welcomed: number; slots: string; loadout: string; data: string }>("SELECT coins, gems, welcomed, slots, loadout, data FROM econ WHERE id = 1").toArray()[0] ?? null;
  }

  /** Create the economy row on first use (no grant here). */
  private ensure(userId: string, now: number) {
    if (this.row()) return;
    this.sql.exec(
      "INSERT INTO econ (id, coins, gems, welcomed, slots, loadout, data, updated_at) VALUES (1, 0, 0, 0, ?, ?, ?, ?)",
      JSON.stringify(DEFAULT_SLOTS),
      JSON.stringify(DEFAULT_LOADOUT),
      JSON.stringify(loadEconState(null, userId, now)),
      now,
    );
  }

  owned(): Map<string, number> {
    return new Map(this.sql.exec<{ item_id: string; level: number }>("SELECT item_id, level FROM inventory").toArray().map((r) => [r.item_id, r.level]));
  }
  private slots(raw: string): Slots {
    try {
      const s = JSON.parse(raw) as Slots;
      const ok = (n: unknown, k: "emote" | "chat") => Number.isInteger(n) && (n as number) >= SLOTS[k].base && (n as number) <= SLOTS[k].max;
      return { emote: ok(s.emote, "emote") ? s.emote : DEFAULT_SLOTS.emote, chat: ok(s.chat, "chat") ? s.chat : DEFAULT_SLOTS.chat };
    } catch {
      return { ...DEFAULT_SLOTS };
    }
  }
  private loadout(raw: string, owned: Map<string, number>, slots: Slots): Loadout {
    try {
      return sanitizeLoadout(JSON.parse(raw), owned, slots);
    } catch {
      return { ...DEFAULT_LOADOUT };
    }
  }

  /**
   * Append ledger rows and move the balance (inside a transaction). Rows whose id exists are skipped.
   * Returns the grants actually applied.
   */
  private post(entries: { id: string; kind: string; coins: number; gems: number; label: string; config?: string }[], now: number): { applied: typeof entries; wallet: Wallet } {
    const r = this.row()!;
    let coins = r.coins;
    let gems = r.gems;
    const applied: typeof entries = [];
    for (const e of entries) {
      if (!Number.isInteger(e.coins) || !Number.isInteger(e.gems)) throw Error("non-integer amount");
      if (this.sql.exec("SELECT 1 FROM ledger WHERE event_id = ?", e.id).toArray().length) continue;
      coins += e.coins;
      gems += e.gems;
      if (coins < 0 || gems < 0) throw Error("negative balance");
      this.sql.exec(
        "INSERT INTO ledger (event_id, at, kind, coins, gems, coins_after, gems_after, funding, label, config) VALUES (?, ?, ?, ?, ?, ?, ?, 'play', ?, ?)",
        e.id,
        now,
        e.kind,
        e.coins,
        e.gems,
        coins,
        gems,
        e.label.slice(0, 80),
        e.config ?? ECONOMY.version,
      );
      applied.push(e);
    }
    if (applied.length) this.sql.exec("UPDATE econ SET coins = ?, gems = ?, updated_at = ? WHERE id = 1", coins, gems, now);
    return { applied, wallet: { coins, gems } };
  }

  /**
   * C5: the ONE ledger writer for non-match rewards (`RewardGrants`: attendance, activity streak, weekly
   * streak, inbox claims, redeem codes, operator / suggestion rewards, daily content). Same `post` as
   * every other balance change, so `verify()` and the running totals hold. Must run inside the caller's
   * transaction. Returns null when the ledger already has `entry.id` (nothing is changed).
   * Items: achievement-only items are stored with `via = achievement` (like achievement titles, they do
   * not count toward the ownership achievements); others with `via = grant:<kind>`. Owned items are skipped.
   */
  grantCredit(userId: string, entry: { id: string; kind: string; coins: number; gems: number; label: string; config: string }, items: readonly string[], now: number): { wallet: Wallet; skipped: string[] } | null {
    this.ensure(userId, now);
    if (this.sql.exec("SELECT 1 FROM ledger WHERE event_id = ?", entry.id).toArray().length) return null;
    const wallet = entry.coins || entry.gems ? this.post([entry], now).wallet : this.balance();
    const skipped: string[] = [];
    const owned = this.owned();
    for (const id of items) {
      const item = itemById(id);
      if (!item) throw Error("unknown grant item");
      if (owned.has(id)) skipped.push(id);
      else this.sql.exec("INSERT INTO inventory (item_id, level, via, at) VALUES (?, 1, ?, ?)", id, item.acquisition === "achievement" ? "achievement" : `grant:${entry.kind}`, now);
    }
    if (items.length > skipped.length) this.itemsAchievements(userId, now);
    return { wallet, skipped };
  }
  /** Whether the ledger has a row (read only). */
  hasLedger(eventId: string) {
    return this.sql.exec("SELECT 1 FROM ledger WHERE event_id = ?", eventId).toArray().length > 0;
  }
  /** Current balance (no row is created). (INT-1: the single balance read; ADMIN-1's former `wallet()` duplicate is removed.) */
  balance(): Wallet {
    const r = this.row();
    return { coins: r?.coins ?? 0, gems: r?.gems ?? 0 };
  }
  /** Whether the account used the economy (the welcome path created its row). */
  hasEconomy() {
    return this.row() !== null;
  }

  /**
   * ANALYTICS-1 (D-607): this account's ledger folded by KST day and row kind — counts and signed sums only (no ids,
   * labels or balances), read only. The ledger is never pruned, so this is the exact issuance / spending history.
   */
  ledgerSummary(): { d: number; kind: string; n: number; ci: number; co: number; gi: number; go: number }[] {
    if (this.row() === null) return [];
    return this.sql.exec<{ d: number; kind: string; n: number; ci: number; co: number; gi: number; go: number }>(
      "SELECT (at + 32400000) / 86400000 AS d, kind, count(*) AS n, " +
      "sum(CASE WHEN coins > 0 THEN coins ELSE 0 END) AS ci, sum(CASE WHEN coins < 0 THEN -coins ELSE 0 END) AS co, " +
      "sum(CASE WHEN gems > 0 THEN gems ELSE 0 END) AS gi, sum(CASE WHEN gems < 0 THEN -gems ELSE 0 END) AS go " +
      "FROM ledger GROUP BY d, kind",
    ).toArray().map((r) => ({ d: Number(r.d), kind: String(r.kind).slice(0, 40), n: Number(r.n), ci: Number(r.ci), co: Number(r.co), gi: Number(r.gi), go: Number(r.go) }));
  }

  /** Items granted by achievements (never purchasable). */
  private grantItems(grants: Grant[], now: number) {
    for (const g of grants) if (g.item && itemById(g.item)) this.sql.exec("INSERT OR IGNORE INTO inventory (item_id, level, via, at) VALUES (?, 1, 'achievement', ?)", g.item, now);
  }

  private saveState(state: EconState, now: number) {
    this.sql.exec("UPDATE econ SET data = ?, updated_at = ? WHERE id = 1", JSON.stringify(state), now);
  }

  /**
   * New-member grant, once per account (ledger id `welcome`). An account re-created within the
   * cooldown after a deletion (`rejoinBlockedUntil`) gets none.
   */
  welcome(userId: string, now: number, rejoinBlockedUntil: number | null): Grant[] {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      if (this.row()!.welcomed) return [];
      this.sql.exec("UPDATE econ SET welcomed = 1 WHERE id = 1");
      if (rejoinBlockedUntil !== null && now < rejoinBlockedUntil) return [];
      const g: Grant = { key: "welcome", kind: "welcome", coins: ECONOMY.newUser.coins, gems: ECONOMY.newUser.gems, label: "신규 회원 보상" };
      return this.post([{ id: g.key, kind: g.kind, coins: g.coins, gems: g.gems, label: g.label }], now).applied.length ? [g] : [];
    });
  }

  /** A finished server-verified match (the caller already stored the record and skipped duplicates). */
  /** `member` (default true): false for a guest wallet (no @4 rest / first-match bonus: those are member extras, D-564). */
  applyMatch(userId: string, createdAt: number, input: RewardInput, now: number, member = true): MatchEconomyResult {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const r = this.row()!;
      const before = loadEconState(r.data, userId, input.endedAt);
      const firstToday = before.lastPlayDay !== economyDay(input.endedAt);
      const result = applyMatch(before, input, { userId, createdAt, member });
      this.saveState(result.state, now);
      const posted = this.post(
        result.grants.filter((g) => g.coins || g.gems).map((g) => ({ id: g.key, kind: g.kind, coins: g.coins, gems: g.gems, label: g.label })),
        now,
      );
      this.grantItems(result.grants, now);
      const questChanges = (period: "daily" | "weekly" | "monthly") => (result.state[period] ?? []).flatMap((slot) => {
        const previous = (before[period] ?? []).find((quest) => quest.id === slot.id)?.progress ?? 0;
        return slot.progress > previous ? [{ ...slot, previous }] : [];
      });
      const have = new Set(before.achievements);
      const achievements = ACHIEVEMENTS.flatMap((a) => {
        if (a.hidden || have.has(a.id) || result.state.achievements.includes(a.id)) return [];
        const previous = Math.min(a.count, before.counters[a.key] ?? 0);
        const progress = Math.min(a.count, result.state.counters[a.key] ?? 0);
        return progress > previous ? [{ id: a.id, label: a.label, previous, progress, count: a.count }] : [];
      });
      const limit = (["friend-cap", "same-opponent-cap", "guest-opponent-cap", "self-play"] as const).find((x) => x === result.reason);
      const receipt: MatchReceipt = {
        ...(limit ? { limit } : {}),
        before: { coins: r.coins, gems: r.gems },
        after: posted.wallet,
        quests: [...questChanges("daily"), ...questChanges("weekly"), ...questChanges("monthly")],
        ...(achievements.length ? { achievements } : {}),
        grants: [
          ...posted.applied.map(({ kind, label, coins, gems }) => ({ kind, label, coins, gems })),
          ...result.grants.filter((grant) => grant.kind === "achievement" && !grant.coins && !grant.gems)
            .map(({ kind, label, coins, gems }) => ({ kind, label, coins, gems })),
        ],
      };
      return { applied: true, receipt, grants: result.grants, firstToday: firstToday && result.countable, reason: result.reason, wallet: posted.wallet };
    });
  }

  /** OFFLINE-I: a verified offline match (the caller already consumed its ticket in the same transaction). */
  applyOffline(userId: string, input: OfflineInput, now: number, member = true): { grants: Grant[]; wallet: Wallet; reason: string } {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      // One offline ticket changes this wallet once, also when two copies race in from different
      // objects (linked-guest path: check → RPC → use). Over-cap games post no ledger row, so the
      // ticket id is remembered in econ_requests as well.
      const key = `o:${input.matchId}`;
      if (this.sql.exec("SELECT 1 FROM ledger WHERE event_id = ?", key).toArray().length || this.sql.exec("SELECT 1 FROM econ_requests WHERE event_id = ?", key).toArray().length)
        return { grants: [], wallet: this.balance(), reason: "duplicate" };
      this.remember(key, "offline", now);
      const r = this.row()!;
      const result = applyOffline(loadEconState(r.data, userId, input.endedAt), input, { userId, member });
      this.saveState(result.state, now);
      const posted = this.post(result.grants.filter((g) => g.coins || g.gems).map((g) => ({ id: g.key, kind: g.kind, coins: g.coins, gems: g.gems, label: g.label, config: OFFLINE.version })), now);
      this.grantItems(result.grants, now);
      return { grants: result.grants, wallet: posted.wallet, reason: result.reason };
    });
  }

  /**
   * QUEST-ACHIEVE-EXPAND-1: a finished Today's Yacht official challenge (`dq:<date>`) or a correct Today's Puzzle answer
   * (`pz:<date>:<puzzleId>`) counts once for the weekly / monthly quests and the new achievements. The event key is
   * remembered in econ_requests, so a retry or a replay changes nothing.
   */
  applyDailyEvent(userId: string, key: string, event: DailyEvent, now: number): { grants: Grant[]; duplicate: boolean } {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      if (this.sql.exec("SELECT 1 FROM econ_requests WHERE event_id = ?", key).toArray().length) return { grants: [], duplicate: true };
      this.remember(key, "daily-event", now);
      const result = applyDailyEvent(loadEconState(this.row()!.data, userId, event.endedAt), event, { userId });
      this.saveState(result.state, now);
      this.post(result.grants.filter((g) => g.coins || g.gems).map((g) => ({ id: g.key, kind: g.kind, coins: g.coins, gems: g.gems, label: g.label })), now);
      this.grantItems(result.grants, now);
      return { grants: result.grants, duplicate: false };
    });
  }

  rerollQuest(userId: string, index: number | "all", now: number, period: "daily" | "weekly" = "daily", expected?: number): { ok: true; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const state = loadEconState(this.row()!.data, userId, now);
      const r = replaceQuests(state, userId, period, expected ?? (period === "daily" ? state.day : state.week), index);
      if (!r.ok) return { ok: false, code: "QUEST", message: r.message } as Fail;
      this.saveState(r.state, now);
      return { ok: true, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /**
   * Ownership counters (absolute, recounted from the inventory and the draw log) and the achievements they unlock.
   * ACHIEVE-2 (D-420): tiers, categories, upgrade levels and draws are exact server state, so they need no backfill.
   * Achievement-only items do not count (via = achievement), as before.
   */
  private economyCounters(): Record<string, number> {
    const rows = this.sql.exec<{ item_id: string; level: number }>("SELECT item_id, level FROM inventory WHERE via != 'achievement'").toArray();
    const c: Record<string, number> = { items: rows.length, tierEpic: 0, tierLegendary: 0, tierMythic: 0, catDice: 0, catBoard: 0, catEmote: 0, lv2: 0, lv3: 0 };
    const cats = new Set<string>();
    for (const r of rows) {
      const it = itemById(r.item_id);
      if (!it) continue;
      if (it.tier === "epic") c.tierEpic++;
      else if (it.tier === "legendary") c.tierLegendary++;
      else if (it.tier === "mythic") c.tierMythic++;
      if (it.category === "dice") c.catDice++;
      else if (it.category === "board") c.catBoard++;
      else if (it.category === "emote") c.catEmote++;
      if (it.tier !== "basic") cats.add(it.category);
      if (r.level >= 2) c.lv2++;
      if (r.level >= 3) c.lv3++;
    }
    c.catAll = cats.size;
    c.draws = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM draws").toArray()[0]?.n ?? 0;
    return c;
  }
  private itemsAchievements(userId: string, now: number) {
    const state = loadEconState(this.row()!.data, userId, now);
    const next = unlockAchievements({ ...state, counters: { ...state.counters, ...this.economyCounters() } });
    this.saveState(next.state, now);
    this.post(next.grants.filter((g) => g.coins || g.gems).map((g) => ({ id: g.key, kind: g.kind, coins: g.coins, gems: g.gems, label: g.label })), now);
    this.grantItems(next.grants, now);
  }

  /**
   * ACHIEVE-2 one-time backfill (D-420, D-421), one batch per call, in its own transaction. Counts only server evidence:
   * stored `server-verified` server records that ended before the counters started (`a2.from`), at most
   * `achievementMatches` a KST day like live settlement; weekly-quest completions and verified offline completions from
   * ledger rows posted before `from` (offline: rewarded rows only, a lower bound). Then recounts ownership and unlocks.
   * Grants use the usual `a:<id>` ledger ids, so a repeated batch or a merge never pays twice. Returns whether it is done.
   */
  a2Backfill(userId: string, now: number, batch = A2_BACKFILL_BATCH): boolean {
    return this.sql.transaction(() => {
      const r = this.row();
      if (!r) return true;
      let state = startA2(loadEconState(r.data, userId, now), now);
      const a2 = state.a2!;
      if (a2.done) return true;
      let counters = { ...state.counters };
      let seen = state.a2opp;
      let cursor = a2.cursor;
      if (!cursor) {
        const weekly = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM ledger WHERE event_id LIKE 'qb:weekly:%' AND at < ?", a2.from).toArray()[0]?.n ?? 0;
        counters.weeklyAll = (counters.weeklyAll ?? 0) + weekly;
        for (const row of this.sql.exec<{ label: string; n: number }>("SELECT label, count(*) AS n FROM ledger WHERE event_id LIKE 'o:%' AND kind = 'match' AND at < ? GROUP BY label", a2.from).toArray()) {
          const key = row.label.startsWith("1인") ? "offSolo" : row.label.startsWith("로컬") ? "offLocal" : row.label.startsWith("오프라인 AI") ? "offAi" : null;
          if (key) counters[key] = (counters[key] ?? 0) + row.n;
        }
        cursor = { at: -1, id: "", day: -1, n: 0 };
      }
      let rows: { record_id: string; ended_at: number; data: string }[] = [];
      try {
        rows = this.sql.exec<{ record_id: string; ended_at: number; data: string }>(
          "SELECT record_id, ended_at, data FROM matches WHERE verification = 'server-verified' AND source = 'server' AND ended_at < ? AND (ended_at > ? OR (ended_at = ? AND record_id > ?)) ORDER BY ended_at, record_id LIMIT ?",
          a2.from, cursor.at, cursor.at, cursor.id, batch,
        ).toArray();
      } catch {
        rows = []; // no records table (guest wallets): nothing to backfill
      }
      for (const row of rows) {
        cursor = { ...cursor, at: row.ended_at, id: row.record_id };
        const day = economyDay(row.ended_at);
        if (day !== cursor.day) cursor = { ...cursor, day, n: 0 };
        if (cursor.n >= ECONOMY.daily.achievementMatches) continue;
        let rec: MatchRecord;
        try {
          rec = JSON.parse(row.data) as MatchRecord;
        } catch {
          continue;
        }
        const filledCats = Object.values(rec.card ?? {}).filter((v) => v !== undefined).length;
        const countable = rec.endReason === "completed" || (rec.outcome === "win" && filledCats >= ECONOMY.forfeitCompletionMinCategories);
        if (!countable || !rec.kind) continue;
        cursor = { ...cursor, n: cursor.n + 1 };
        const folded = foldA2(counters, seen, a2MatchFacts({
          kind: rec.kind, outcome: rec.outcome, endReason: rec.endReason, score: rec.score, card: rec.card, stats: rec.stats,
          opponentUserId: rec.opponent?.userId, ...(rec.field ? { field: { players: rec.field.players, rank: rec.field.rank, ...(rec.field.mode ? { mode: rec.field.mode } : {}) }, ...(rec.field.co ? { co: rec.field.co } : {}) } : { opponentScore: rec.opponent?.score }),
        }));
        counters = folded.counters;
        seen = folded.seen;
      }
      const done = rows.length < batch;
      state = { ...state, counters: { ...counters, ...this.economyCounters() }, ...(seen ? { a2opp: seen } : {}), a2: done ? { from: a2.from, done: true } : { from: a2.from, done: false, cursor } };
      const next = unlockAchievements(state);
      this.saveState(next.state, now);
      this.post(next.grants.filter((g) => g.coins || g.gems).map((g) => ({ id: g.key, kind: g.kind, coins: g.coins, gems: g.gems, label: g.label })), now);
      this.grantItems(next.grants, now);
      return done;
    });
  }


  /** Buy an item. Idempotent by `requestId`; atomic (balance, inventory, ledger, achievements). */
  buy(userId: string, itemId: unknown, currency: unknown, requestId: string, now: number, quote: Quote = {}): { ok: true; duplicate: boolean; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const key = `buy:${requestId}`;
      const fingerprint = `buy|${String(itemId)}|${String(currency)}`;
      const seen = this.replay(key, fingerprint);
      if (seen === "reused") return REUSED;
      if (seen === "duplicate") return { ok: true, duplicate: true, snapshot: this.snapshot(userId, now) } as const;
      const item = itemById(itemId);
      // D-880: an off-sale item (`discontinued`) refuses only a NEW purchase; owners keep use, level and upgrades.
      if (!item || item.retired || item.discontinued || (item.season && !seasonActive(item.season, now))) return { ok: false, code: "ITEM", message: "판매하지 않는 아이템이에요." } as Fail;
      if (item.acquisition === "achievement") return { ok: false, code: "NOT_FOR_SALE", message: "업적으로만 얻을 수 있는 아이템이에요." } as Fail;
      if (isDefaultItem(item)) return { ok: false, code: "OWNED", message: "기본으로 가진 아이템이에요." } as Fail;
      if (currency !== "coins" && currency !== "gems") return { ok: false, code: "CURRENCY", message: "결제 수단을 골라 주세요." } as Fail;
      const price = priceOf(item, currency);
      if (price === null) return { ok: false, code: "CURRENCY", message: currency === "coins" ? "코인으로 살 수 없는 아이템이에요." : "보석으로 살 수 없는 아이템이에요." } as Fail;
      if (this.owned().has(item.id)) return { ok: false, code: "OWNED", message: "이미 가진 아이템이에요." } as Fail;
      const stale = staleQuote(quote, { price });
      if (stale) return stale;
      const r = this.row()!;
      if ((currency === "coins" ? r.coins : r.gems) < price) return { ok: false, code: "INSUFFICIENT", message: currency === "coins" ? "코인이 부족해요." : "보석이 부족해요." } as Fail;
      this.remember(key, fingerprint, now);
      this.post([{ id: key, kind: "purchase", coins: currency === "coins" ? -price : 0, gems: currency === "gems" ? -price : 0, label: `구매 · ${item.name}` }], now);
      this.sql.exec("INSERT INTO inventory (item_id, level, via, at) VALUES (?, 1, ?, ?)", item.id, currency, now);
      this.itemsAchievements(userId, now);
      return { ok: true, duplicate: false, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /**
   * M3i-W30@4 starter pick (D-564): one free item of `ECONOMY.starterPick` per member account, chosen by the player.
   * Ledger row `starter` (0 coins, 0 gems) marks it used, so it is once per account however often it is asked;
   * the item is stored with `via = starter`. The caller (member account object) never calls it for a guest wallet.
   */
  claimStarter(userId: string, itemId: unknown, now: number): { ok: true; duplicate: boolean; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      if (this.sql.exec("SELECT 1 FROM ledger WHERE event_id = 'starter'").toArray().length) {
        // a retried request (lost reply) for the item already picked answers like the first one
        const picked = this.sql.exec<{ item_id: string }>("SELECT item_id FROM inventory WHERE via = 'starter' LIMIT 1").toArray()[0]?.item_id;
        if (picked && picked === itemById(itemId)?.id) return { ok: true, duplicate: true, snapshot: this.snapshot(userId, now) } as const;
        return { ok: false, code: "STARTER_USED", message: "시작 상품은 이미 골랐어요." } as Fail;
      }
      const item = starterEligible(itemId);
      if (!item) return { ok: false, code: "ITEM", message: "시작 상품으로 고를 수 없는 아이템이에요." } as Fail;
      if (this.owned().has(item.id)) return { ok: false, code: "OWNED", message: "이미 가진 아이템이에요. 다른 상품을 골라 주세요." } as Fail;
      this.post([{ id: "starter", kind: "starter", coins: 0, gems: 0, label: `시작 상품 · ${item.name}` }], now);
      this.sql.exec("INSERT INTO inventory (item_id, level, via, at) VALUES (?, 1, 'starter', ?)", item.id, now);
      this.itemsAchievements(userId, now);
      return { ok: true, duplicate: false, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  drawStatus(now: number): DrawStatus {
    return {
      now,
      // GACHA-POOL-2: one standard pool (merged seasons' items join it while on sale); only separate seasons report their own table
      odds: { standard: drawOdds("standard", undefined, { now }).version, ...Object.fromEntries(separateSeasonPools().filter((p) => drawAvailable(p, now)).map((p) => [p, drawOdds(p).version])) },
      history: this.sql.exec<{ receipt: string }>("SELECT receipt FROM draws ORDER BY rowid DESC LIMIT 30").toArray()
        .map(({ receipt }) => JSON.parse(receipt) as DrawReceipt),
    };
  }

  /** The receipt, inventory, debit, duplicate compensation and related rewards commit together. */
  draw(userId: string, pool: DrawPool, requestId: string, now: number, quote: Quote = {}) {
    return this.sql.transaction(() => {
      const previous = this.sql.exec<{ receipt: string }>("SELECT receipt FROM draws WHERE request_id = ?", requestId).toArray()[0];
      if (previous) {
        const receipt = JSON.parse(previous.receipt) as DrawReceipt;
        if (receipt.pool !== pool) return { ok: false, code: "DRAW_REQUEST", message: "이미 사용한 뽑기 요청이에요." } as Fail;
        return { ok: true, duplicate: true, receipt, draw: this.drawStatus(now), snapshot: this.snapshot(userId, now) } as const;
      }
      if (!drawAvailable(pool, now)) return { ok: false, code: "DRAW_CLOSED", message: "시즌 뽑기 기간이 아니에요. 시즌 상품은 일반 뽑기에서 뽑아요." } as Fail;
      const stale = staleQuote(quote, { price: DRAW_COST, odds: drawOdds(pool, undefined, { now }).version });
      if (stale) return stale;
      this.ensure(userId, now);
      if (this.row()!.coins < DRAW_COST) return { ok: false, code: "INSUFFICIENT", message: "코인이 부족해요." } as Fail;
      const dice = Array.from({ length: 5 }, () => 1 + randomBelow(6));
      const hand = drawHand(dice);
      const items = drawItems(pool, HANDS[hand].tier, { now });
      if (!items.length) throw Error("Empty draw pool");
      const item = items[randomBelow(items.length)];
      const duplicateCoins = this.owned().has(item.id) ? duplicateRefund(HANDS[hand].tier) : 0;
      const receipt: DrawReceipt = { requestId, at: now, pool, dice, hand, itemId: item.id, cost: DRAW_COST, duplicateCoins };
      this.post([{ id: `draw:${requestId}`, kind: "draw", coins: -DRAW_COST, gems: 0, label: `뽑기 · ${item.name}` },
        ...(duplicateCoins ? [{ id: `draw-duplicate:${requestId}`, kind: "draw-duplicate", coins: duplicateCoins, gems: 0, label: `뽑기 중복 · ${item.name}` }] : []),
      ], now);
      if (!duplicateCoins) {
        this.sql.exec("INSERT INTO inventory (item_id, level, via, at) VALUES (?, 1, 'draw', ?)", item.id, now);
        this.itemsAchievements(userId, now);
      }
      this.sql.exec("INSERT INTO draws (request_id, day, receipt) VALUES (?, ?, ?)", requestId, economyDay(now), JSON.stringify(receipt));
      return { ok: true, duplicate: false, receipt, draw: this.drawStatus(now), snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /** Upgrade an owned item by one level (coins only, no failure, no downgrade). Idempotent by `requestId`. */
  upgrade(userId: string, itemId: unknown, requestId: string, now: number, quote: Quote = {}): { ok: true; duplicate: boolean; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const key = `up:${requestId}`;
      const fingerprint = `up|${String(itemId)}`;
      const seen = this.replay(key, fingerprint);
      if (seen === "reused") return REUSED;
      if (seen === "duplicate") return { ok: true, duplicate: true, snapshot: this.snapshot(userId, now) } as const;
      const item = itemById(itemId);
      const level = item ? this.owned().get(item.id) : undefined;
      if (!item || level === undefined) return { ok: false, code: "NOT_OWNED", message: "가진 아이템만 강화할 수 있어요." } as Fail;
      const cost = upgradeCost(item, level);
      if (cost === null) return { ok: false, code: "MAX_LEVEL", message: item.maxLevel <= 1 ? "강화할 수 없는 아이템이에요." : "이미 최대 단계예요." } as Fail;
      const stale = staleQuote(quote, { price: cost, level });
      if (stale) return stale;
      if (this.row()!.coins < cost) return { ok: false, code: "INSUFFICIENT", message: "코인이 부족해요." } as Fail;
      this.remember(key, fingerprint, now);
      this.post([{ id: key, kind: "upgrade", coins: -cost, gems: 0, label: `강화 · ${item.name} Lv.${level + 1}` }], now);
      this.sql.exec("UPDATE inventory SET level = ? WHERE item_id = ?", level + 1, item.id);
      this.itemsAchievements(userId, now); // ACHIEVE-2: Lv.2 / Lv.3 counts
      return { ok: true, duplicate: false, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /** Buy one more permanent equip slot (emote or chat), coins or gems. Idempotent by `requestId`. */
  buySlot(userId: string, kind: unknown, currency: unknown, requestId: string, now: number, quote: Quote = {}): { ok: true; duplicate: boolean; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const key = `slot:${requestId}`;
      const fingerprint = `slot|${String(kind)}|${String(currency)}`;
      const seen = this.replay(key, fingerprint);
      if (seen === "reused") return REUSED;
      if (seen === "duplicate") return { ok: true, duplicate: true, snapshot: this.snapshot(userId, now) } as const;
      if (kind !== "emote" && kind !== "chat") return { ok: false, code: "SLOT", message: "슬롯 종류가 올바르지 않아요." } as Fail;
      if (currency !== "coins" && currency !== "gems") return { ok: false, code: "CURRENCY", message: "결제 수단을 골라 주세요." } as Fail;
      const r = this.row()!;
      const slots = this.slots(r.slots);
      const price = slotPrice(kind, slots[kind], currency);
      if (price === null) return { ok: false, code: "MAX_SLOTS", message: "슬롯을 더 늘릴 수 없어요." } as Fail;
      const stale = staleQuote(quote, { price });
      if (stale) return stale;
      if ((currency === "coins" ? r.coins : r.gems) < price) return { ok: false, code: "INSUFFICIENT", message: currency === "coins" ? "코인이 부족해요." : "보석이 부족해요." } as Fail;
      this.remember(key, fingerprint, now);
      this.post([{ id: key, kind: "slot", coins: currency === "coins" ? -price : 0, gems: currency === "gems" ? -price : 0, label: `${kind === "emote" ? "이모티콘" : "채팅"} 슬롯 ${slots[kind] + 1}칸` }], now);
      this.sql.exec("UPDATE econ SET slots = ? WHERE id = 1", JSON.stringify({ ...slots, [kind]: slots[kind] + 1 }));
      return { ok: true, duplicate: false, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /** Equip: validated against inventory, unlocked levels and slots (the client's copy is never trusted). */
  setLoadout(userId: string, raw: unknown, now: number): { ok: true; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const r = this.row()!;
      const checked = validateLoadout(raw, this.owned(), this.slots(r.slots));
      if (!checked.ok) return { ok: false, code: "LOADOUT", message: checked.message } as Fail;
      this.sql.exec("UPDATE econ SET loadout = ?, updated_at = ? WHERE id = 1", JSON.stringify(checked.loadout), now);
      return { ok: true, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /** What other players see (read when a seat is taken; no write). */
  look(): PublicLook | null {
    const r = this.row();
    if (!r) return null;
    const owned = this.owned();
    return publicLook(this.loadout(r.loadout, owned, this.slots(r.slots)), owned);
  }

  snapshot(userId: string, now: number, ledgerLimit = 30): EconomySnapshot {
    this.ensureReadOnly();
    const r = this.row();
    const owned = this.owned();
    const slots = r ? this.slots(r.slots) : { ...DEFAULT_SLOTS };
    const loadout = r ? this.loadout(r.loadout, owned, slots) : { ...DEFAULT_LOADOUT };
    const state = loadEconState(r?.data, userId, now);
    return {
      config: ECONOMY.version,
      serverTime: now,
      catalogRev: CATALOG_REV,
      prices: buildPriceSheet(),
      wallet: { coins: r?.coins ?? 0, gems: r?.gems ?? 0 },
      inventory: this.sql.exec<{ item_id: string; level: number; via: string; at: number }>("SELECT item_id, level, via, at FROM inventory ORDER BY at").toArray().map((x) => ({ id: x.item_id, level: x.level, via: x.via, at: x.at })),
      slots,
      loadout,
      look: publicLook(loadout, owned),
      state: { day: state.day, week: state.week, daily: state.daily, weekly: state.weekly, dailyAll: state.dailyAll, weeklyAll: state.weeklyAll, rerolls: state.rerolls, weeklyRerolls: state.weeklyRerolls ?? 0, rewarded: state.rewarded, counters: state.counters, achievements: state.achievements, streak: state.streak, ...(state.dmb ? { dmb: state.dmb } : {}), month: state.month, monthly: state.monthly ?? [], monthlyAll: state.monthlyAll ?? false },
      starterUsed: this.sql.exec("SELECT 1 FROM ledger WHERE event_id = 'starter'").toArray().length > 0,
      ledger: this.sql
        .exec<{ event_id: string; at: number; kind: string; coins: number; gems: number; coins_after: number; gems_after: number; label: string }>(
          "SELECT event_id, at, kind, coins, gems, coins_after, gems_after, label FROM ledger ORDER BY rowid DESC LIMIT ?",
          Math.max(1, Math.min(200, ledgerLimit)),
        )
        .toArray()
        .map((x) => ({ id: x.event_id, at: x.at, kind: x.kind, coins: x.coins, gems: x.gems, coinsAfter: x.coins_after, gemsAfter: x.gems_after, label: x.label })),
    };
  }
  private ensureReadOnly() {
    /* snapshot never creates rows: an account that never used the economy reads as all zeros */
  }

  /* ------------------------------------------------ GUEST-I: guest wallet → account ------------------------------------------------ */

  /** Guest side, read only: balance, inventory, slots and progress to hand over. */
  exportForMerge(): GuestMergePayload {
    const r = this.row();
    const items = this.sql.exec<{ item_id: string; level: number; via: string }>("SELECT item_id, level, via FROM inventory ORDER BY at").toArray().map((x) => ({ id: x.item_id, level: x.level, via: x.via }));
    return { coins: r?.coins ?? 0, gems: r?.gems ?? 0, welcomed: !!r?.welcomed, slots: r ? this.slots(r.slots) : { ...DEFAULT_SLOTS }, items, state: r?.data ?? null, loadout: r?.loadout ?? null };
  }
  /** Guest side, after the account absorbed the payload: one ledger row moves the balance out; moved items leave. */
  closeForMerge(guestId: string, userId: string, now: number) {
    this.sql.transaction(() => {
      this.ensure(guestId, now);
      const r = this.row()!;
      if (r.coins || r.gems) this.post([{ id: `merge-out:${userId}`, kind: "guest-merge-out", coins: -r.coins, gems: -r.gems, label: "계정으로 옮김" }], now);
      this.sql.exec("DELETE FROM inventory");
      this.sql.exec("UPDATE econ SET slots = ?, loadout = ?, updated_at = ? WHERE id = 1", JSON.stringify(DEFAULT_SLOTS), JSON.stringify(DEFAULT_LOADOUT), now);
    });
  }
  /** Whether this account already absorbed a guest wallet (and which one). */
  absorbedGuest(): string | null {
    const row = this.sql.exec<{ event_id: string }>("SELECT event_id FROM ledger WHERE kind = 'guest-merge' LIMIT 1").toArray()[0];
    if (row) return row.event_id.slice("guest:".length);
    const marker = this.sql.exec<{ event_id: string }>("SELECT event_id FROM econ_requests WHERE event_id LIKE 'guest:%' LIMIT 1").toArray()[0];
    return marker ? marker.event_id.slice("guest:".length) : null;
  }
  /**
   * Account side: take ONE guest wallet for life (ledger id `guest:<guestId>`, idempotent).
   *  - coins / gems are added as they are (never reduced);
   *  - items: union; an item owned on both sides keeps the higher level, and the lower copy's purchase
   *    and upgrade coins (or its gem price) come back as a refund in the same ledger row;
   *  - slots: the larger count; progress: unlocked achievements are united and counters take the
   *    maximum (nothing is paid twice), today's reward counters take the maximum (the daily caps
   *    are not reset by a link);
   *  - the welcome is not paid again when the guest already received it.
   */
  absorbGuest(userId: string, guestId: string, p: GuestMergePayload, now: number): { ok: true; duplicate: boolean; refund: Wallet; snapshot: EconomySnapshot } | Fail {
    return this.sql.transaction(() => {
      this.ensure(userId, now);
      const key = `guest:${guestId}`;
      if (this.sql.exec("SELECT 1 FROM ledger WHERE event_id = ?", key).toArray().length || this.sql.exec("SELECT 1 FROM econ_requests WHERE event_id = ?", key).toArray().length)
        return { ok: true, duplicate: true, refund: { coins: 0, gems: 0 }, snapshot: this.snapshot(userId, now) } as const;
      const other = this.absorbedGuest();
      if (other && other !== guestId) return { ok: false, code: "GUEST_ALREADY_MERGED", message: "이 계정에는 이미 다른 기기의 게스트 재화가 연결되어 있어요." } as Fail;
      if (!Number.isInteger(p.coins) || !Number.isInteger(p.gems) || p.coins < 0 || p.gems < 0) throw Error("invalid guest payload");
      const owned = this.owned();
      const refund = { coins: 0, gems: 0 };
      const value = (id: string, level: number, via: string) => {
        const item = itemById(id);
        if (!item) return { coins: 0, gems: 0 };
        let coins = 0;
        for (let l = 1; l < level; l++) coins += upgradeCost(item, l) ?? 0;
        if (via === "coins") coins += priceOf(item, "coins") ?? 0;
        return { coins, gems: via === "gems" ? priceOf(item, "gems") ?? 0 : 0 };
      };
      for (const it of p.items) {
        const item = itemById(it.id);
        if (!item || !Number.isInteger(it.level) || it.level < 1) continue;
        const mine = owned.get(it.id);
        if (mine === undefined) {
          this.sql.exec("INSERT INTO inventory (item_id, level, via, at) VALUES (?, ?, ?, ?)", it.id, it.level, it.via, now);
          continue;
        }
        const lowerVia = it.level > mine ? this.sql.exec<{ via: string }>("SELECT via FROM inventory WHERE item_id = ?", it.id).toArray()[0]?.via ?? "" : it.via;
        const v = value(it.id, Math.min(mine, it.level), lowerVia);
        refund.coins += v.coins;
        refund.gems += v.gems;
        if (it.level > mine) this.sql.exec("UPDATE inventory SET level = ?, via = ? WHERE item_id = ?", it.level, it.via, it.id);
      }
      const r = this.row()!;
      const mySlots = this.slots(r.slots);
      const slots = { emote: Math.max(mySlots.emote, p.slots.emote), chat: Math.max(mySlots.chat, p.slots.chat) };
      const mine = loadEconState(r.data, userId, now);
      const theirs = p.state ? loadEconState(p.state, guestId, now) : null;
      const merged = theirs
        ? {
            ...mine,
            achievements: [...new Set([...mine.achievements, ...theirs.achievements])],
            counters: Object.fromEntries([...new Set([...Object.keys(mine.counters), ...Object.keys(theirs.counters)])].map((k) => [k, Math.max(mine.counters[k] ?? 0, theirs.counters[k] ?? 0)])),
            yachtFaceMask: mine.yachtFaceMask | theirs.yachtFaceMask,
            ...(theirs.day === mine.day ? { rewarded: Math.max(mine.rewarded, theirs.rewarded), friend: Math.max(mine.friend, theirs.friend), achMatches: Math.max(mine.achMatches, theirs.achMatches) } : {}),
            // BAL one-time and daily rewards are not paid twice through a link (PR #217 verification L-1)
            offlineEverWins: (mine.offlineEverWins ?? 0) | (theirs.offlineEverWins ?? 0),
            ...mergeToday(mine, theirs),
          }
        : mine;
      this.sql.exec("UPDATE econ SET slots = ?, data = ?, welcomed = ?, updated_at = ? WHERE id = 1", JSON.stringify(slots), JSON.stringify(merged), r.welcomed || p.welcomed ? 1 : 0, now);
      const coins = p.coins + refund.coins, gems = p.gems + refund.gems;
      if (coins || gems) this.post([{ id: key, kind: "guest-merge", coins, gems, label: "게스트 재화 연결" }], now);
      // an empty wallet still marks the account as linked to this guest (one guest per account)
      this.remember(key, "guest-merge", now);
      this.itemsAchievements(userId, now);
      return { ok: true, duplicate: false, refund, snapshot: this.snapshot(userId, now) } as const;
    });
  }

  /** Ledger ↔ balance consistency (sum of all rows equals the stored balance; running totals chain). */
  verify(): { ok: boolean; wallet: Wallet; ledger: Wallet; rows: number; problems: string[] } {
    const r = this.row();
    const sum = this.sql.exec<{ c: number | null; g: number | null; n: number }>("SELECT sum(coins) AS c, sum(gems) AS g, count(*) AS n FROM ledger").toArray()[0];
    const rows = this.sql.exec<{ coins: number; gems: number; coins_after: number; gems_after: number; event_id: string }>("SELECT event_id, coins, gems, coins_after, gems_after FROM ledger ORDER BY rowid").toArray();
    const problems: string[] = [];
    let c = 0,
      g = 0;
    for (const x of rows) {
      c += x.coins;
      g += x.gems;
      if (c !== x.coins_after || g !== x.gems_after) problems.push(`running total mismatch at ${x.event_id}`);
      if (c < 0 || g < 0) problems.push(`negative running balance at ${x.event_id}`);
    }
    const wallet = { coins: r?.coins ?? 0, gems: r?.gems ?? 0 };
    const ledger = { coins: sum?.c ?? 0, gems: sum?.g ?? 0 };
    if (wallet.coins !== ledger.coins || wallet.gems !== ledger.gems) problems.push("balance differs from ledger sum");
    return { ok: problems.length === 0, wallet, ledger, rows: sum?.n ?? 0, problems };
  }

  /** Daily coin issuance of this account today (abuse signal for operations metrics). */
  earnedToday(now: number): Wallet {
    const start = (economyDay(now) * 86_400_000) - 9 * 3600_000;
    const s = this.sql.exec<{ c: number | null; g: number | null }>("SELECT sum(coins) AS c, sum(gems) AS g FROM ledger WHERE at >= ? AND coins >= 0 AND gems >= 0", start).toArray()[0];
    return { coins: s?.c ?? 0, gems: s?.g ?? 0 };
  }
}
