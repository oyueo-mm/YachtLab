import { sha256 } from "./oidc";
import { DEFAULT_SLOTS } from "../../src/economy/live/catalog";
import type { MatchRecord } from "../../src/identity/records";
import type { RewardInput } from "../../src/economy/live/rewards";
import { EconomyStore, type EconSql, type GuestMergePayload, type MatchEconomyResult } from "./economy";
import { OfflineTickets, submitOffline, type OfflineResult, type OfflineSubmission, type Ticket } from "./offline-play";

/**
 * GUEST-I (NEXT-1 Phase 2-C): a server-managed wallet for ONE guest id, inside the guest's own
 * `GuestLink` SQLite Durable Object (no new class, no new resource). Default OFF (`GUEST_WALLET`).
 *
 * Design: docs/economy/GUEST-WALLET-RESEARCH.md (policy P3, D-191 as revised). The wallet IS a full `EconomyStore`
 * keyed by the guest id, so match rewards, quests, achievements, shop, upgrades, slots, loadout and
 * the ledger invariants are exactly the member ones. What is guest-specific lives here:
 *
 *  - Trust: only `server/server-verified` records of the modes in `GUEST_WALLET_POLICY.kinds`
 *    (online random / friend). Server AI stays member-only (room budget, research §R4).
 *  - Idempotency: `guest_matches(match_id)` + the ledger's own `m:<matchId>` rows.
 *  - Lifecycle: `open` → `merging` (frozen: no earning, no spending) → `merged` (closed for good).
 *    A merge is two steps so a crash between the account write and the guest write is safe:
 *    `beginMerge(userId)` freezes and returns the payload; the account absorbs it under ledger id
 *    `guest:<guestId>` (idempotent); `finishMerge(userId)` moves the balance out with one ledger
 *    row and removes the moved inventory. A retry of either step changes nothing; another account
 *    can never begin a merge of a frozen or merged wallet. `cancelMerge` reopens a frozen wallet when
 *    the account refused it (for example, it already absorbed another guest).
 *  - Retention: `activeAt` is the last earning / spending; `expired()` tells the owner object when the
 *    wallet passed `retentionDays` without activity (deletion runs only when the retention policy is
 *    approved — see the research doc §승인).
 */
export const GUEST_WALLET_POLICY = {
  version: "GW-P3@1",
  kinds: ["random", "friend"] as const,
  /**
   * P3 (after the PR #165 verification, M-1): the one-time welcome stays an ACCOUNT grant. A guest wallet
   * never receives it, so an account that opened its economy before linking cannot hold two welcomes.
   * (P4 — welcome on the guest's first match — measured the same regret in R1; kept as a switch for research.)
   */
  welcomeOnGuest: false as boolean,
  /** Proposed inactivity retention for unlinked guest wallets (needs owner approval before any deletion runs). */
  retentionDays: 180,
  /** Tickets for a wallet created by a ticket request (PR #165 re-verification N-1: unauthenticated keys stay cheap). */
  firstTickets: 3,
  /** A merge left frozen this long (crash, deleted account) is settled by the next match delivery (re-verification L-C). */
  mergeStaleMs: 10 * 60_000,
} as const;

/** A guest id: "g_" + 22 characters of SHA-256("yachtlab-guest:" + device key), base64url (src/identity/local.ts). */
export const GUEST_ID = /^g_[A-Za-z0-9_-]{22}$/;
/** Server-side derivation from the device key (the key never leaves the request). */
export async function guestIdFromKey(key: unknown): Promise<string | null> {
  if (typeof key !== "string" || key.length < 40 || key.length > 64 || !/^[A-Za-z0-9_-]+$/.test(key)) return null;
  return "g_" + (await sha256("yachtlab-guest:" + key)).slice(0, 22); // same derivation as /api/me/import
}
export type GuestWalletState = "open" | "merging" | "merged";
export type GuestWalletInfo = { state: GuestWalletState; userId: string | null; createdAt: number; activeAt: number; mergedAt: number | null };
export type GuestRecordResult = { applied: false; reason: "untrusted" | "mode" | "closed" | "duplicate" } | { applied: true; result: MatchEconomyResult };
export type BeginMerge = { ok: true; payload: GuestMergePayload; state: GuestWalletState } | { ok: false; code: "TAKEN" | "EMPTY" | "LEDGER"; message: string };

export class GuestWalletStore {
  readonly econ: EconomyStore;
  readonly tickets: OfflineTickets;
  constructor(
    private readonly sql: EconSql,
    readonly guestId: string,
  ) {
    this.econ = new EconomyStore(sql);
    this.tickets = new OfflineTickets(sql);
  }

  init() {
    this.econ.init();
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS guest_wallet (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL, user_id TEXT, created_at INTEGER NOT NULL, active_at INTEGER NOT NULL, merged_at INTEGER, merging_at INTEGER)",
    );
    this.sql.exec("CREATE TABLE IF NOT EXISTS guest_matches (match_id TEXT PRIMARY KEY, at INTEGER NOT NULL)");
    this.tickets.init();
  }

  info(): GuestWalletInfo | null {
    const r = this.sql.exec<{ state: GuestWalletState; user_id: string | null; created_at: number; active_at: number; merged_at: number | null }>("SELECT state, user_id, created_at, active_at, merged_at FROM guest_wallet WHERE id = 1").toArray()[0];
    return r ? { state: r.state, userId: r.user_id, createdAt: r.created_at, activeAt: r.active_at, mergedAt: r.merged_at } : null;
  }
  private open(now: number): GuestWalletInfo {
    const w = this.info();
    if (w) return w;
    this.sql.exec("INSERT INTO guest_wallet (id, state, user_id, created_at, active_at, merged_at) VALUES (1, 'open', NULL, ?, ?, NULL)", now, now);
    return this.info()!;
  }
  private touch(now: number) {
    this.sql.exec("UPDATE guest_wallet SET active_at = ? WHERE id = 1", now);
  }
  /** Shop / loadout actions are allowed only while the wallet is open (a frozen or merged wallet is read only). */
  writable(): boolean {
    const w = this.info();
    return !w || w.state === "open";
  }
  /** Call after a successful shop / loadout action (retention clock). */
  used(now: number) {
    if (this.info()?.state === "open") this.touch(now);
  }

  /** A finished match from a room (idempotent by match id). */
  recordMatch(record: MatchRecord, now: number): GuestRecordResult {
    return this.sql.transaction((): GuestRecordResult => {
      if (record.source !== "server" || record.verification !== "server-verified") return { applied: false, reason: "untrusted" };
      const kind = record.kind ?? "friend";
      if (!(GUEST_WALLET_POLICY.kinds as readonly string[]).includes(kind)) return { applied: false, reason: "mode" };
      const existing = this.info();
      if (existing && existing.state !== "open") return { applied: false, reason: "closed" };
      if (this.sql.exec("SELECT 1 FROM guest_matches WHERE match_id = ?", record.recordId).toArray().length) return { applied: false, reason: "duplicate" };
      const w = this.open(now);
      this.sql.exec("INSERT INTO guest_matches (match_id, at) VALUES (?, ?)", record.recordId, now);
      this.touch(now);
      const input: RewardInput = { matchId: record.recordId, kind, outcome: record.outcome, endReason: record.endReason, score: record.score, card: record.card, opponentUserId: record.opponent.userId ?? (record.opponent.guestId ? "guest:" + record.opponent.guestId : undefined), ...(record.opponent.kind === "guest" && !record.field ? { vsGuest: true } : {}), stats: record.stats, ...(record.field ? { field: { players: record.field.players, rank: record.field.rank, mode: record.field.mode, ...(record.field.completed !== undefined ? { completed: record.field.completed, guests: record.field.guests ?? 0 } : {}) } } : { opponentScore: record.opponent.score }), endedAt: record.endedAt };
      const result = this.econ.applyMatch(this.guestId, w.createdAt, input, now, false);
      // the one-time welcome comes with the first countable match (a forfeited first match gets none)
      const countable = result.reason !== "own-forfeit" && result.reason !== "too-short";
      const welcome = GUEST_WALLET_POLICY.welcomeOnGuest && countable ? this.econ.welcome(this.guestId, now, null) : [];
      if (welcome.length) {
        result.receipt.grants.unshift(...welcome.map((g) => ({ kind: g.kind, label: g.label, coins: g.coins, gems: g.gems })));
        result.grants.unshift(...welcome);
        result.receipt.after = this.econ.balance();
        result.wallet = result.receipt.after;
      }
      return { applied: true, result };
    });
  }

  /** OFFLINE-I: tickets for offline play (open wallets only; a closed wallet gets none). A wallet created by this call starts with `FIRST_TICKETS`. */
  offlineTickets(now: number): Ticket[] {
    if (!this.writable()) return [];
    return this.sql.transaction(() => {
      const fresh = !this.info();
      this.open(now);
      return this.tickets.issue(now, undefined, fresh ? GUEST_WALLET_POLICY.firstTickets : undefined);
    });
  }
  /** BUG-SEED (D-310): void tickets the device abandoned (no reward, no ledger change). */
  releaseOffline(ids: unknown, now: number): number {
    if (!this.info()) return 0;
    return this.tickets.release(ids, now);
  }
  /** Whether the wallet row exists (it is created by the first reward or the first ticket request). */
  exists(): boolean {
    return !!this.info();
  }
  /** OFFLINE-I: a verified offline match into this wallet (same ledger, own daily cap). */
  submitOffline(sub: OfflineSubmission, now: number): OfflineResult {
    return this.sql.transaction((): OfflineResult => {
      const w = this.info();
      if (!w || w.state !== "open") return { ok: false, code: "GUEST_LINKED", message: "이 기기의 게스트 재화는 계정으로 옮겨졌어요. 로그인해서 이용해 주세요." };
      const r = submitOffline(this.sql, this.tickets, this.econ, this.guestId, sub, now, false);
      if (r.ok) {
        this.touch(now);
        // the same one-time welcome as an online first match (never twice: ledger id `welcome`)
        if (GUEST_WALLET_POLICY.welcomeOnGuest) {
          const welcome = this.econ.welcome(this.guestId, now, null);
          if (welcome.length) return { ...r, grants: [...welcome, ...r.grants], wallet: this.econ.balance() };
        }
      }
      return r;
    });
  }

  /** Step 1 of a link: freeze for `userId` and hand over the payload (repeatable by the same account). */
  beginMerge(userId: string, now: number): BeginMerge {
    return this.sql.transaction((): BeginMerge => {
      const w = this.info();
      if (!w) return { ok: false, code: "EMPTY", message: "연결할 게스트 재화가 없어요." };
      if (w.state !== "open" && w.userId !== userId) return { ok: false, code: "TAKEN", message: "이 기기의 게스트 재화는 이미 다른 계정에 연결됐어요." };
      const check = this.econ.verify();
      if (!check.ok) return { ok: false, code: "LEDGER", message: "게스트 원장을 확인하지 못했어요. 잠시 후 다시 시도해 주세요." };
      // nothing to move (no coins, gems or items — e.g. tickets only, or only forfeits): not a link, the account keeps its one link (N-2)
      const out = this.econ.exportForMerge();
      if (w.state === "open" && out.coins === 0 && out.gems === 0 && out.items.length === 0 && out.slots.emote <= DEFAULT_SLOTS.emote && out.slots.chat <= DEFAULT_SLOTS.chat) return { ok: false, code: "EMPTY", message: "연결할 게스트 재화가 없어요." };
      if (w.state === "open") this.sql.exec("UPDATE guest_wallet SET state = 'merging', user_id = ?, merging_at = ? WHERE id = 1", userId, now);
      return { ok: true, payload: w.state === "merged" ? { ...this.econ.exportForMerge(), coins: 0, gems: 0, items: [] } : this.econ.exportForMerge(), state: w.state === "merged" ? "merged" : "merging" };
    });
  }
  /** Step 2 (after the account absorbed the payload): balance out, inventory moved, closed. */
  finishMerge(userId: string, now: number): { ok: boolean } {
    return this.sql.transaction(() => {
      const w = this.info();
      if (!w || w.userId !== userId) return { ok: false };
      if (w.state === "merged") return { ok: true };
      this.econ.closeForMerge(this.guestId, userId, now);
      this.sql.exec("UPDATE guest_wallet SET state = 'merged', merged_at = ? WHERE id = 1", now);
      return { ok: true };
    });
  }
  mergingSince(): number | null {
    return this.sql.exec<{ merging_at: number | null }>("SELECT merging_at FROM guest_wallet WHERE id = 1").toArray()[0]?.merging_at ?? null;
  }
  /** The account refused the payload: reopen (only the account that froze it). */
  cancelMerge(userId: string) {
    this.sql.transaction(() => {
      const w = this.info();
      if (w?.state === "merging" && w.userId === userId) this.sql.exec("UPDATE guest_wallet SET state = 'open', user_id = NULL WHERE id = 1");
    });
  }

  /** An unlinked wallet with no activity for the retention window (never a wallet that is being merged). */
  expired(now: number, retentionDays: number = GUEST_WALLET_POLICY.retentionDays): boolean {
    const w = this.info();
    return !!w && w.state !== "merging" && now - w.activeAt > retentionDays * 86_400_000;
  }
}
