import type { DrawPool, DrawReceipt, DrawStatus } from "../economy/live/draw";
import { authHeader, session } from "./account-client";
import { credentialsFor } from "./session-mode";
import { guest } from "./local";
import type { Loadout, PublicLook, Slots } from "../economy/live/catalog";
import type { QuestSlot } from "../economy/live/rewards";
import type { MissionId } from "../economy/onboarding/policy";
import { adoptPriceSheet } from "../economy/live/price-sheet";
import { tr } from "../i18n/tm";
import { ADMIN_FRAMED } from "../lab/lab-frame";

/**
 * Browser side of coins, gems, quests, achievements, inventory and the shop (Phase 5/6).
 * Display only: every number comes from the server; every action is decided by the server.
 * Purchases carry a random request id so a retry after a lost reply is applied once.
 */
export type Snapshot = {
  config: string;
  serverTime?: number;
  /** Catalog revision the server sells (absent on servers before 2026-11-27 = 1). */
  catalogRev?: number;
  /** PRICE-SNAP (D-242): the server's price list (absent on older Workers; read through price-sheet.ts). */
  prices?: unknown;
  wallet: { coins: number; gems: number };
  inventory: { id: string; level: number; via: string; at: number }[];
  slots: Slots;
  loadout: Loadout;
  look: PublicLook;
  state: { day: number; week: number; daily: QuestSlot[]; weekly: QuestSlot[]; dailyAll: boolean; weeklyAll: boolean; rerolls: number; weeklyRerolls?: number; rewarded: number; counters: Record<string, number>; achievements: string[]; streak: number; dmb?: { day: number; count: number; paid: boolean }; month?: number; monthly?: QuestSlot[]; monthlyAll?: boolean };
  ledger: { id: string; at: number; kind: string; coins: number; gems: number; coinsAfter: number; gemsAfter: number; label: string }[];
  /** M3i-W30@4 starter pick used (absent on older Workers: no starter pick offered). */
  starterUsed?: boolean;
};
export class EconomyError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
/**
 * GUEST-I (D-195, GW-P3@1): a signed-out player on a server with the guest wallet uses the same calls; they go to the
 * guest routes with this browser's guest key in the request body (never the URL). The draw stays member-only.
 */
const GUEST_ROUTES: Record<string, string> = {
  "/api/me/economy": "/api/guest/economy",
  "/api/me/shop/buy": "/api/guest/shop/buy",
  "/api/me/shop/upgrade": "/api/guest/shop/upgrade",
  "/api/me/shop/slot": "/api/guest/shop/slot",
  "/api/me/loadout": "/api/guest/loadout",
  "/api/me/quests/reroll": "/api/guest/quests/reroll",
};
const guestServers = new Set<string>();
/** The `account` of economy events and caches for the guest wallet (never a real account id: those start with "s1."). */
export const GUEST_OWNER = "guest";
/** Called with the server's `features.guestWallet` answer. */
export function setGuestWallet(server: string, on: boolean) {
  // LAB-INTEGRATED-1: a lab inside the admin console never opens a guest wallet on the production server.
  if (on && !ADMIN_FRAMED) guestServers.add(server);
  else guestServers.delete(server);
}
/** Signed out, on a server that keeps a guest wallet for this browser. */
export const guestWallet = (server: string | null) => !!server && !session() && guestServers.has(server);
/** Coins, items, quests and achievements can be shown and used (member, or guest wallet). */
export const walletReady = (server: string | null) => !!server && (!!session() || guestServers.has(server));

async function call<T>(server: string, path: string, body?: unknown, init: { keepalive?: boolean } = {}): Promise<T> {
  const account = session() ?? (guestServers.has(server) && GUEST_ROUTES[path] ? GUEST_OWNER : null);
  if (account === GUEST_OWNER) {
    path = GUEST_ROUTES[path];
    body = { ...((body as Record<string, unknown> | undefined) ?? {}), guestKey: guest().key };
  }
  let res: Response;
  try {
    res = await fetch(server + path, {
      method: body === undefined ? "GET" : "POST",
      ...(init.keepalive ? { keepalive: true } : {}),
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...authHeader() },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...(account === GUEST_OWNER ? {} : credentialsFor(server)),
    });
  } catch {
    throw new EconomyError("NETWORK", tr("서버에 연결할 수 없어요."));
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok || !data) throw new EconomyError(data?.error?.code ?? "SERVER", data?.error?.message ?? tr("요청을 처리하지 못했어요."));
  // PRICE-SNAP: show and quote the prices of the server that answered (bundled prices until the first snapshot).
  const snap = (data as { snapshot?: { prices?: unknown } }).snapshot;
  if (snap && typeof snap === "object") adoptPriceSheet(snap.prices);
  if (body !== undefined && account && account === (session() ?? (guestServers.has(server) ? GUEST_OWNER : null)) && "snapshot" in data) {
    window.dispatchEvent(new CustomEvent("yachtlab-economy", { detail: { account, server, snapshot: data.snapshot } }));
  }
  return data;
}
export const economyRequestId = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
/** Same request id for retries of one tap (kept until the server answered). */
async function once<T>(fn: (requestId: string) => Promise<T>): Promise<T> {
  const id = economyRequestId();
  try {
    return await fn(id);
  } catch (e) {
    if (e instanceof EconomyError && e.code === "NETWORK") return fn(id); // one retry with the same id
    throw e;
  }
}

export const signedIn = () => !!session();
export const economy = (server: string) => call<{ snapshot: Snapshot }>(server, "/api/me/economy").then((r) => r.snapshot);
/** QUEST-WALLET (D-273): rows the wallet sheet's "전체 내역" asks for (the server keeps every row; it returns at most this many). */
export const LEDGER_HISTORY = 200;
/**
 * The same snapshot with up to `LEDGER_HISTORY` recent ledger rows (read only). Members: GET with `?ledger=`; guests: the
 * guest snapshot route with `ledger` in the body next to the guest key. A Worker before D-273 ignores it and sends 30 rows.
 */
export const economyHistory = (server: string) =>
  (session() ? call<{ snapshot: Snapshot }>(server, `/api/me/economy?ledger=${LEDGER_HISTORY}`) : call<{ snapshot: Snapshot }>(server, "/api/me/economy", { ledger: LEDGER_HISTORY })).then((r) => r.snapshot);
/**
 * What the player saw when confirming (SEC-08 / SEC-10). The server checks each field it receives in the
 * same transaction as the charge and answers 409 (PRICE_CHANGED, LEVEL_CHANGED, POLICY_CHANGED,
 * ODDS_CHANGED, REQUEST_REUSED) without charging. Workers older than this ignore the fields.
 */
export type Quote = { expectedPrice?: number; expectedLevel?: number; configVersion?: string; oddsVersion?: string };
const quoteBody = (q: Quote = {}) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null));
export const buy = (server: string, itemId: string, currency: "coins" | "gems", quote?: Quote) => once((requestId) => call<{ snapshot: Snapshot }>(server, "/api/me/shop/buy", { itemId, currency, requestId, ...quoteBody(quote) })).then((r) => r.snapshot);
export const upgrade = (server: string, itemId: string, quote?: Quote) => once((requestId) => call<{ snapshot: Snapshot }>(server, "/api/me/shop/upgrade", { itemId, requestId, ...quoteBody(quote) })).then((r) => r.snapshot);
/** M3i-W30@4 starter pick (members only): one free common/rare dice or board, once per account. */
export const claimStarter = (server: string, itemId: string) => call<{ snapshot: Snapshot }>(server, "/api/me/shop/starter", { itemId }).then((r) => r.snapshot);
export const buySlot = (server: string, kind: "emote" | "chat", currency: "coins" | "gems", quote?: Quote) => once((requestId) => call<{ snapshot: Snapshot }>(server, "/api/me/shop/slot", { kind, currency, requestId, ...quoteBody(quote) })).then((r) => r.snapshot);
/** `keepalive` lets a save sent while the tab is closing still reach the server (small body, well under 64 KB). */
export const saveLoadout = (server: string, loadout: Loadout, init: { keepalive?: boolean } = {}) => call<{ snapshot: Snapshot }>(server, "/api/me/loadout", { loadout }, init).then((r) => r.snapshot);
export const rerollQuest = (server: string, index: number | "all", period: "daily" | "weekly", expected: number) =>
  call<{ snapshot: Snapshot }>(server, "/api/me/quests/reroll", { index, period, expected }).then((r) => r.snapshot);
export const drawStatus = (server: string) => call<{ snapshot: Snapshot; draw: DrawStatus }>(server, "/api/me/shop/draw");
export const submitDraw = (server: string, pool: DrawPool, requestId: string, quote?: Quote) =>
  call<{ snapshot: Snapshot; draw: DrawStatus; receipt: DrawReceipt }>(server, "/api/me/shop/draw", { pool, requestId, ...quoteBody(quote) });

/* -------------------------------------------- C5 rewards: attendance, streaks, inbox, codes -------------------------------------------- */

export type RewardGrantView = { txId: string; source: string; coins: number; gems: number; items: string[]; label: string; status: string; createdAt: number; expiresAt: number | null };
export type RewardsStatus = {
  enabled: boolean;
  policy: string;
  serverTime: number;
  day: number;
  week: number;
  attendance: { claimedToday: boolean; claimed: number; cycle: number; total: number; rewards: { coins: number; gems: number }[]; nextResetAt: number };
  activity: { current: number; best: number; activeToday: boolean; broken: boolean; restPerWeek: number; restLeft: number; milestones: { days: number; coins: number; gems: number; title?: string; paid: boolean }[] };
  weeklyStreak: { current: number; best: number; tiers: { streak: number; coins: number; paid: boolean }[]; paidCoins: number; nextResetAt: number };
};
export type RewardsView = { status: RewardsStatus; inbox: RewardGrantView[]; history: RewardGrantView[]; redeem: boolean; wallet: { coins: number; gems: number }; granted?: RewardGrantView[]; snapshot?: Snapshot };
/** Worker without the C5 routes, or RETENTION off: `RETENTION_OFF` (the page shows "준비 중"). */
export const rewards = (server: string) => call<RewardsView>(server, "/api/me/rewards");
export const claimAttendance = (server: string) => call<RewardsView>(server, "/api/me/rewards/attendance", {});
export const claimReward = (server: string, txId: string | "all") => call<RewardsView>(server, "/api/me/rewards/claim", { txId });
export const redeemCode = (server: string, code: string) => call<RewardsView>(server, "/api/me/rewards/redeem", { code });

/* -------------------------------------------- ONBOARDING-1 new-player missions -------------------------------------------- */

export type OnboardingMissionView = { id: MissionId; kind: "server" | "client"; coins: number; gems: number; existing: boolean; route: string; done: boolean };
export type OnboardingView = { enabled: boolean; eligible: boolean; policy: string; expiresAt: number; missions: OnboardingMissionView[]; completion: { coins: number; gems: number; paid: boolean } };
/** `RETENTION_OFF` / `NOT_FOUND` when the Worker has no missions. The checklist is listed while `enabled` is false (no coins are paid then). */
export const onboarding = (server: string) => call<{ onboarding: OnboardingView }>(server, "/api/me/onboarding").then((r) => r.onboarding);
export const reportOnboarding = (server: string, mission: "tutorial" | "preview" | "review") => call<{ onboarding: OnboardingView; snapshot?: Snapshot }>(server, "/api/me/onboarding/report", { mission });

export type ReferralView = {
  enabled: boolean;
  inviteeCoins: number;
  code: string;
  stats: { paidCount: number; paidCoins: number; todayCount: number; nextAmount: number };
  /** My own link as an invitee (null = I was not invited). `pending` = qualified, waiting for the inviter's reward to be confirmed. */
  link: { state: "linked" | "pending" | "paid" | "void"; /** Why a `pending` link waits (REFERRAL-2); absent = nothing known yet. */ wait?: "inviter-eligibility" | "inviter-daily-limit" | "retrying" } | null;
  /** What I still need before my own invites pay (age and rewarded matches). */
  eligibility?: { eligible: boolean; daysLeft: number; matchesLeft: number };
};
/** REFERRAL-1: my invite code and numbers. `RETENTION_OFF` / `NOT_FOUND` when the Worker has no referral. */
export const referral = (server: string) => call<ReferralView & { ok?: boolean }>(server, "/api/me/referral");

/** REFERRAL-1: attach this account to the inviter whose signed invite code it carries (once; the server decides). */
export const claimReferral = (server: string, code: string) => call<{ linked: boolean }>(server, "/api/me/referral/claim", { code });
