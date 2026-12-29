import { VISIBILITY_FIXED_MESSAGE } from "../../src/i18n/daily";
import { addDays, closesAt, dayPhase, DAILY_EPOCH, DAILY_RULES, daysBetween, isDailyDate, kstDate } from "../../src/daily/calendar";
import { commitmentOf } from "../../src/daily/tape";
import { toHex } from "../../src/daily/sha256";
import { boardName, isVisibility, pageParams, withRanks, type BoardEntry, type RankedEntry, type Visibility } from "../../src/daily/ranking";
import type { BoardKind, DailyPlayStore } from "./daily";
import { grade, questionOf, type DuelBank, type Slot4Bank, type Puzzle, type PuzzleBank, type PuzzleKey, type PuzzleResult } from "../../src/daily/puzzles/types";
import { DAILY_CHALLENGE_REWARDS, DAILY_PUZZLE_REWARDS, DAILY_PUZZLE_RETRY, DAILY_PUZZLE_SLOT4_FROM, mockRetryReceipt, type DailyAdminReport } from "../../src/daily/contract";
import type { AttemptView, DailyError, Mode } from "./daily";
import { dayKeyFor } from "./daily";
import bankJson from "../../src/daily/puzzles/bank.json";
import duelBankJson from "../../src/daily/puzzles/duel-bank.json";
import { retryMessages } from "../../src/i18n/daily";
import slot4BankJson from "../../src/daily/puzzles/slot4-bank.json";
import sealedBankJson from "../../src/daily/puzzles/sealed-bank.json";
import { batchOf, openSealedDay, sealedDatesOf, sealKeys, SEAL_SCHEME, toB64, type SealedBank, type SealKeys } from "../../src/daily/puzzles/sealed";

/**
 * 오늘의 요트 / 오늘의 퍼즐 HTTP API (LIVE-1). Behind the `DAILY` flag ("off" in production until the
 * operator turns it on together with the `DAILY_SECRET` Worker secret).
 *
 *   GET  /api/daily/today                         date (KST), phase, dice commitment, my status
 *   POST /api/daily/start      { date, mode }     official (once) / practice (after the official)
 *   POST /api/daily/play       { date, mode, seq, step }   one step, server-verified
 *   GET  /api/daily/attempt?date=&mode=           reconnect / refresh
 *   GET  /api/daily/history                       my official records, best, streak inputs
 *   GET  /api/daily/ranking?date=&offset=&limit=  everyone (public entries, blocks applied)
 *   GET  /api/daily/ranking/friends?date=         friends + me
 *   GET  /api/daily/reveal?date=                  closed days only: day key (+ my own log when signed in)
 *   GET  /api/daily/puzzles?date=                 questions; keys only once answered or the day is closed
 *   POST /api/daily/puzzles/answer { date, puzzleId, answer }
 *   GET  /api/daily/puzzle-key                    PUBLIC key new puzzle days are sealed to (PUZZLE-SEAL-1)
 *   POST /api/daily/visibility { visibility }     public | friends | private
 *
 * Heavy work is never done here: puzzle keys come precomputed from bank.json, a step is one HMAC and
 * one row write on the member's own object.
 */
export const bank = bankJson as unknown as PuzzleBank;
/** PVP-1: duel puzzles replace some slots of the main schedule from `duelBank.from` on (the main bank is untouched). */
export const duelBank = duelBankJson as unknown as DuelBank;
/** PUZZLE-4: the 4th (second 보통) puzzle per date; inactive until DAILY_PUZZLE_SLOT4_FROM names a date. */
export const slot4Bank = slot4BankJson as unknown as Slot4Bank;
export const slot4Active = (date: string, from: string | null = DAILY_PUZZLE_SLOT4_FROM) => !!from && date >= from;
/**
 * PUZZLE-SEAL-1: days whose puzzles are stored encrypted. `openPuzzleDay` (async) must run before the synchronous lookups
 * below; every entry point (HTTP routes, the account object, admin) does it first. A sealed day replaces that date's plain
 * schedule. A day that cannot be opened is logged and served from the plain banks (or as a re-run), never as an empty card.
 */
let sealedBank = sealedBankJson as unknown as SealedBank;
const openedDays = new Map<string, string[]>();
const openedPuzzles = new Map<string, Puzzle>();
const sealFailed = new Set<string>();
const keyCache = new Map<string, Promise<SealKeys>>();
const keysFor = (secret: string) => {
  let k = keyCache.get(secret);
  if (!k) keyCache.set(secret, (k = sealKeys(secret)));
  return k;
};
export const sealedDates = () => sealedDatesOf(sealedBank);
export async function openPuzzleDay(date: string, secretFor: (date: string) => string): Promise<void> {
  const batch = openedDays.has(date) || sealFailed.has(date) ? undefined : batchOf(sealedBank, date);
  if (!batch) return;
  try {
    // a dated secret rotation keeps the former secret available: use whichever of the two the bank was sealed to
    let keys = await keysFor(secretFor("9999-12-31"));
    if (keys.kid !== batch.kid) keys = await keysFor(secretFor("2000-01-01"));
    const list = (await openSealedDay(sealedBank, date, keys))!;
    for (const p of list) openedPuzzles.set(p.id, p);
    openedDays.set(date, list.map((p) => p.id));
  } catch (e) {
    sealFailed.add(date);
    console.error("DAILY_PUZZLE_UNSEAL_FAILED", date, e instanceof Error ? e.message : "error");
  }
}
/** Tests only: swap the sealed bank (and forget everything opened). */
export function setSealedBankForTest(bank: SealedBank | null) {
  sealedBank = bank ?? (sealedBankJson as unknown as SealedBank);
  openedDays.clear();
  openedPuzzles.clear();
  sealFailed.clear();
}
export function scheduleOf(date: string, from: string | null = DAILY_PUZZLE_SLOT4_FROM): string[] | undefined {
  return openedDays.get(date) ?? plainScheduleOf(date, from);
}
/** The date in the plain banks, whether or not it is sealed. Re-runs use only this, so every isolate names the same puzzles. */
function plainScheduleOf(date: string, from: string | null = DAILY_PUZZLE_SLOT4_FROM): string[] | undefined {
  const base = duelBank.schedule[date] ?? bank.schedule[date];
  const extra = base && slot4Active(date, from) ? slot4Bank.schedule[date] : undefined;
  if (!extra) return base;
  // intro, normal, NORMAL-2, advanced: the extra goes right after the date's 보통 puzzle
  const at = base.findIndex((id) => lookup(id)?.level === "normal");
  return at < 0 ? [...base, extra] : [...base.slice(0, at + 1), extra, ...base.slice(at + 1)];
}
const lookup = (id: string): Puzzle | undefined => openedPuzzles.get(id) ?? duelBank.puzzles[id] ?? bank.puzzles[id] ?? slot4Bank.puzzles[id];

export type DailyUserApi = {
  dailyStart(date: string, mode: Mode): Promise<{ ok: true; attempt: AttemptView; created: boolean } | DailyError>;
  dailyAct(date: string, mode: Mode, seq: unknown, step: unknown): Promise<{ ok: true; attempt: AttemptView; duplicate: boolean; finished: boolean } | DailyError>;
  dailyAttempt(date: string, mode: Mode): Promise<AttemptView | null>;
  dailyHistory(): Promise<unknown>;
  dailyVisibility(v?: Visibility): Promise<Visibility>;
  dailyHidden(): Promise<string[]>;
  dailyFriendIds(): Promise<string[]>;
  dailyPuzzleResults(ids: string[]): Promise<PuzzleResult[]>;
  dailyAnswer(date: string, result: PuzzleResult): Promise<{ result: PuzzleResult; first: boolean; retried?: boolean; reward?: PuzzleReward | null }>;
  /** PUZZLE-AD-RETRY (optional for test fakes). */
  dailyRetryInfo?(date: string, ids: string[]): Promise<{ states: Record<string, "issued" | "claimed" | "used">; opened: number }>;
  dailyRetryStart?(date: string, puzzleId: string, perDay: number): Promise<ReturnType<DailyPlayStore["retryStart"]>>;
  dailyRetryForfeit?(date: string, puzzleId: string): Promise<ReturnType<DailyPlayStore["retryForfeit"]>>;
  dailyRetryClaim?(puzzleId: string, ticket: string, minWatchMs: number): Promise<ReturnType<DailyPlayStore["retryClaim"]>>;
  dailyLog(date: string): Promise<unknown>;
  dailyPracticeLeft(date: string): Promise<number>;
  /** SEC-1 2차 INT-5: the five reads of GET /api/daily/today in one call (optional for test fakes). */
  dailyToday?(date: string, puzzleIds: string[]): Promise<{ official: AttemptView | null; practice: AttemptView | null; practiceLeft: number; puzzleResults: PuzzleResult[]; visibility: Visibility; extra1?: AttemptView | null; extra2?: AttemptView | null }>;
};
/** INT-5: puzzle withdrawals change rarely; one board read per isolate per date per FLAGS_CACHE_MS. */
const FLAGS_CACHE_MS = 30_000;
const flagCache = new Map<string, { at: number; flags: Record<string, boolean> }>();
async function cachedFlags(board: DailyBoardApi, date: string, now: number) {
  const hit = flagCache.get(date);
  if (hit && Math.abs(now - hit.at) < FLAGS_CACHE_MS) return hit.flags;
  const flags = await board.puzzleFlags().catch(() => ({} as Record<string, boolean>));
  if (flagCache.size > 8) flagCache.clear();
  flagCache.set(date, { at: now, flags });
  return flags;
}
/** Admin writes clear this isolate's copy at once (other isolates follow within FLAGS_CACHE_MS). */
export const forgetDailyFlags = (date: string) => void flagCache.delete(date);
/** DAILY-REWARD-1: coins paid for a first-correct puzzle answer (and the all-clear bonus when it completed the set). */
export type PuzzleReward = { coins: number; allClear: number };
export type DailyBoardApi = {
  page(offset: number, limit: number, kind?: BoardKind): Promise<{ total: number; entries: (BoardEntry & { rank: number })[] }>;
  entriesFor(ids: string[], kind?: BoardKind): Promise<(BoardEntry & { rank: number })[]>;
  total(kind?: BoardKind): Promise<number>;
  stats(): Promise<ReturnType<import("./daily").DailyBoardCore["stats"]>>;
  puzzleAnswered(id: string, correct: boolean): Promise<void>;
  puzzleFlags(): Promise<Record<string, boolean>>;
  setPuzzleFlag(id: string, disabled: boolean): Promise<void>;
  setVisibility(userId: string, v: Visibility): Promise<void>;
};
export type DailyDeps = {
  /** Worker secret for a date (dailySecrets: dated rotation). */
  secretFor(date: string): string;
  now(): number;
  /** DAILY-2 (C안): `DAILY_RANKING="on"` — rankings and extra attempts. Off = D-141 behaviour (410 RANKING_REMOVED). */
  ranking?: boolean;
  /** DAILY-NEXT-1: extra attempts and the "best" board (needs `ranking`). Off: only the first-official-result ranking exists. */
  extras?: boolean;
  /** DAILY-REWARD-1: puzzle coins are payable now (approved policy, ECONOMY and RETENTION on). Display only; the account store decides the payout. */
  rewards?: boolean;
  /** PUZZLE-AD-RETRY: `DAILY_PUZZLE_RETRY="mock"` (test ads only). Unset = off; the retry routes answer 404. */
  puzzleRetry?: "mock" | null;
  /** `suspended`: INT-1 — a suspended account may read but never play, answer or change settings (no C5 activity). */
  me(): Promise<{ userId: string; suspended?: boolean } | null>;
  user(id: string): DailyUserApi;
  board(date: string): DailyBoardApi;
  limited(key: string, perMinute: number): boolean;
  clientKey(): Promise<string>;
  reply(status: number, body: unknown, cache?: string): Response;
};

/**
 * PUZZLE-AD-RETRY: while a wrong puzzle can still be retried the answer key is NOT sent (otherwise a retry would just be ad → coins).
 * It opens once the retry is used or given up, when no retry is left today, or when the day closes.
 */
export const retryKeyHidden = (info: { states: Record<string, string>; opened: number } | null, puzzleId: string, correct: boolean) => {
  if (!info || correct) return false;
  const st = info.states[puzzleId];
  if (st === "used") return false;
  return st === "issued" || st === "claimed" || info.opened < DAILY_PUZZLE_RETRY.perDay;
};
const fail = (deps: DailyDeps, status: number, code: string, message: string, extra: Record<string, unknown> = {}) => deps.reply(status, { error: { code, message }, ...extra });
const MODES: readonly Mode[] = ["official", "practice", "extra1", "extra2"];

/* -------------------------------------------------------------------- puzzles -------------------------------------------------------------------- */
/**
 * Puzzle run-out (LIVE-1): the bank is scheduled up to `lastScheduledDate()`. A later date gets a
 * deterministic RE-RUN of an earlier day's three puzzles (date index modulo the schedule length), under
 * new ids `rerun:<date>:<original id>` — answers are separate records, the title says it is a re-run —
 * so the service never shows an empty puzzle card. A fresh bank (`--days` up) replaces re-runs.
 */
const scheduledDates = Object.keys(bank.schedule).sort();
const lastPlainDate = scheduledDates[scheduledDates.length - 1];
export const lastScheduledDate = () => [lastPlainDate, ...sealedDates().slice(-1)].sort().pop()!;
const RERUN = /^rerun:(\d{4}-\d{2}-\d{2}):(.+)$/;
export function rerunSource(date: string): string | null {
  if (scheduleOf(date) || date <= lastPlainDate || date < bank.epoch) return null; // re-runs always come from the plain (long public) days
  return scheduledDates[daysBetween(scheduledDates[0], date) % scheduledDates.length];
}
const rerun = (date: string, p: Puzzle): Puzzle => ({ ...p, id: `rerun:${date}:${p.id}`, title: p.title + " · 다시 보는 퍼즐", source: p.source + " (rerun)" });
export function puzzlesOf(date: string): Puzzle[] {
  const direct = scheduleOf(date);
  if (direct) return direct.map(lookup).filter((p): p is Puzzle => !!p);
  const from = rerunSource(date);
  return from ? plainScheduleOf(from)!.map((id) => rerun(date, lookup(id)!)).filter(Boolean) : [];
}
export function puzzleById(id: string): Puzzle | null {
  const m = RERUN.exec(id);
  if (!m) return lookup(id) ?? null;
  const original = lookup(m[2]);
  return original ? rerun(m[1], original) : null;
}
/** Days of scheduled (non-re-run) puzzles left after `today` (ops warning below 14). */
const slot4Dates = Object.keys(slot4Bank.schedule).sort();
/** Scheduled days left: the main bank, and the 4th-puzzle overlay too once it is active (the shorter one counts). */
export const puzzleRunway = (today: string) => {
  const sealedLast = sealedDates().pop();
  if (sealedLast && sealedLast > lastPlainDate) return Math.max(0, daysBetween(today, sealedLast));
  const last = slot4Active(today) && slot4Dates.length ? [lastPlainDate, slot4Dates[slot4Dates.length - 1]].sort()[0] : lastPlainDate;
  return Math.max(0, daysBetween(today, last));
};
const keyView = (k: PuzzleKey) => ({ best: k.best, values: k.values, unit: k.unit, explanation: k.explanation, ...(k.expected ? { expected: k.expected } : {}), ...(k.duel ? { duel: k.duel } : {}), model: k.model });

/* ---------------------------------------------------------------- ranking cache ---------------------------------------------------------------- */
const pageCache = new Map<string, { at: number; value: { total: number; entries: (BoardEntry & { rank: number })[] } }>();
async function cachedPage(deps: DailyDeps, date: string, kind: BoardKind, offset: number, limit: number) {
  const key = `${kind}:${date}:${offset}:${limit}`;
  const ttl = dayPhase(date, deps.now()) === "closed" ? 300_000 : 15_000;
  const hit = pageCache.get(key);
  if (hit && deps.now() - hit.at < ttl) return hit.value;
  const value = await deps.board(date).page(offset, limit, kind);
  pageCache.set(key, { at: deps.now(), value });
  if (pageCache.size > 500) for (const [k, v] of pageCache) if (deps.now() - v.at > 300_000) pageCache.delete(k);
  return value;
}
const publicEntry = (e: BoardEntry & { rank: number }, me?: string): RankedEntry => ({ rank: e.rank, nickname: e.nickname, score: e.score, ...(me && e.userId === me ? { me: true as const } : {}) });
const kindParam = (deps: DailyDeps, v: unknown): BoardKind => (v === "best" && deps.extras ? "best" : "first");

/*
 * D-141 (owner decision, 2026-11-28): 오늘의 요트 is a NON-competitive daily content. Everyone still gets the same
 * dice, one official attempt per account per day, personal score and history — but there is no ranking: no
 * ranking API, no board entries written, no rank in any answer or share. The DailyBoard keeps participants (daily
 * cap, re-join guard), puzzle statistics and withdrawals, and its old `entries` table is left in place (unused).
 */
const RANKING_REMOVED = "오늘의 요트는 순위 없이 내 기록만 남기는 콘텐츠로 바뀌었어요.";

/* --------------------------------------------------------------------- routes --------------------------------------------------------------------- */
export async function handleDailyRoute(request: Request, url: URL, deps: DailyDeps, readJson: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/daily/")) return null;
  const now = deps.now();
  const today = kstDate(now);
  const method = request.method;
  const dateParam = (v: unknown) => (isDailyDate(v) && v >= DAILY_EPOCH && dayPhase(v, now) !== "future" ? v : null);
  // INT-1: the account-wide suspension (ADMIN-1) also covers daily content — an official completion would
  // otherwise count as a C5 activity day (activity-streak rewards) for a suspended account.
  if (method !== "GET" && (await deps.me())?.suspended) return fail(deps, 403, "SUSPENDED", "이용이 정지된 계정이에요. 알림함에서 사유를 확인할 수 있어요.");

  // PUZZLE-SEAL-1: a public key only; whoever holds it can seal new days but not open any
  if (path === "/api/daily/puzzle-key" && method === "GET") {
    if (deps.limited("daily-pk:" + (await deps.clientKey()), 10)) return fail(deps, 429, "RATE_LIMITED", retryMessages.rate);
    const keys = await keysFor(deps.secretFor("9999-12-31"));
    return deps.reply(200, { scheme: SEAL_SCHEME, kid: keys.kid, publicKey: toB64(keys.publicKey) }, "public, max-age=300");
  }

  if (path === "/api/daily/today" && method === "GET") {
    if (deps.limited("daily-today:" + (await deps.clientKey()), 60)) return fail(deps, 429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    await openPuzzleDay(today, deps.secretFor);
    const key = dayKeyFor(deps.secretFor(today), today);
    const me = await deps.me();
    const flags = await cachedFlags(deps.board(today), today, Date.now());
    const puzzles = puzzlesOf(today).filter((p) => !flags[p.id]).map((p) => ({ id: p.id, level: p.level, kind: p.kind, title: p.title }));
    const base = { now, date: today, rules: DAILY_RULES, phase: dayPhase(today, now), closesAt: closesAt(today), nextDate: addDays(today, 1), commitment: commitmentOf(key), puzzles, epoch: DAILY_EPOCH, ranking: !!deps.ranking, extras: !!deps.ranking && !!deps.extras,
      // DAILY-REWARD-1: shown only while payable (display; the account store decides the payout)
      rewards: { enabled: !!deps.rewards && !puzzlesOf(today).some((p) => p.id.startsWith("rerun:")), ...DAILY_PUZZLE_REWARDS, challenge: DAILY_CHALLENGE_REWARDS } };
    if (!me) return deps.reply(200, { ...base, me: null }, "private, max-age=30");
    const u = deps.user(me.userId);
    if (u.dailyToday) {
      const t = await u.dailyToday(today, puzzles.map((p) => p.id));
      return deps.reply(200, { ...base, me: { official: t.official, practice: t.practice, practiceLeft: t.practiceLeft, puzzleResults: t.puzzleResults, visibility: t.visibility, extra1: t.extra1 ?? null, extra2: t.extra2 ?? null } }, "private, no-store");
    }
    const [official, practice, practiceLeft, results, visibility] = await Promise.all([
      u.dailyAttempt(today, "official"), u.dailyAttempt(today, "practice"), u.dailyPracticeLeft(today), u.dailyPuzzleResults(puzzles.map((p) => p.id)), u.dailyVisibility(),
    ]);
    return deps.reply(200, { ...base, me: { official, practice, practiceLeft, puzzleResults: results, visibility, extra1: null, extra2: null } }, "private, no-store");
  }

  if (path === "/api/daily/reveal" && method === "GET") {
    const date = dateParam(url.searchParams.get("date"));
    if (!date) return fail(deps, 404, "NOT_FOUND", "없는 날짜예요.");
    // SEC-1 2차 DLY-6: one extra minute after the close, so no account object's clock can still accept a step
    if (dayPhase(date, now) !== "closed" || now < closesAt(date) + 60_000) return fail(deps, 403, "NOT_REVEALED", "주사위 키는 그날 도전이 끝난 뒤(한국 시간 자정 + 30분)에 공개돼요.");
    const key = dayKeyFor(deps.secretFor(date), date);
    const me = await deps.me();
    const log = me ? await deps.user(me.userId).dailyLog(date) : null;
    return deps.reply(200, { date, rules: DAILY_RULES, key: toHex(key), commitment: commitmentOf(key), log }, me ? "private, max-age=300" : "public, max-age=86400");
  }

  // D-141: the competitive ranking is gone (both the public and the friends list); old pages get a clear 410
  if ((path === "/api/daily/ranking" || path === "/api/daily/ranking/friends") && method === "GET" && !deps.ranking) return fail(deps, 410, "RANKING_REMOVED", RANKING_REMOVED);

  // DAILY-2 (C안, OWNER 11-29): two boards per day — "first" (first official result) and "best" (best of official + extra attempts)
  if (path === "/api/daily/ranking" && method === "GET") {
    const date = dateParam(url.searchParams.get("date") ?? today);
    if (!date) return fail(deps, 404, "NOT_FOUND", "없는 날짜예요.");
    if (deps.limited("daily-rank:" + (await deps.clientKey()), 60)) return fail(deps, 429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const kind = kindParam(deps, url.searchParams.get("kind"));
    const { offset, limit } = pageParams(url.searchParams.get("offset") ?? 0, url.searchParams.get("limit") ?? 20);
    const me = await deps.me();
    const page = await cachedPage(deps, date, kind, offset, limit);
    const hidden = new Set(me ? await deps.user(me.userId).dailyHidden() : []);
    const entries = page.entries.filter((e) => (e.visibility === "public" || e.userId === me?.userId) && !hidden.has(e.userId)).map((e) => publicEntry(e, me?.userId));
    const mine = me ? (await deps.board(date).entriesFor([me.userId], kind))[0] : undefined;
    if (mine && !entries.some((e) => e.me) && mine.rank >= offset + 1 && (mine.rank <= offset + limit || entries.length < limit)) {
      entries.push(publicEntry(mine, me!.userId));
      entries.sort((x, y) => x.rank - y.rank);
    }
    return deps.reply(200, { date, kind, rules: DAILY_RULES, final: dayPhase(date, now) === "closed", total: Math.max(page.total, mine?.rank ?? 0), offset, limit, entries, me: mine ? publicEntry(mine, me!.userId) : null, hiddenCount: page.entries.length - entries.length },
      me ? "private, no-store" : `public, max-age=${dayPhase(date, now) === "closed" ? 300 : 15}`);
  }


  if (path === "/api/daily/puzzles" && method === "GET") {
    const date = dateParam(url.searchParams.get("date") ?? today);
    if (!date) return fail(deps, 404, "NOT_FOUND", "없는 날짜예요.");
    // SEC-1 2차 INT-5: the per-client limit comes BEFORE any Durable Object call, a date without puzzles never
    // touches its board, and the withdrawals are read from the isolate cache
    if (deps.limited("daily-pz:" + (await deps.clientKey()), 30)) return fail(deps, 429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    await openPuzzleDay(date, deps.secretFor);
    const scheduled = puzzlesOf(date);
    const flags = scheduled.length ? await cachedFlags(deps.board(date), date, Date.now()) : {};
    const list = scheduled.filter((p) => !flags[p.id]);
    const viewer = await deps.me();
    const results = viewer ? await deps.user(viewer.userId).dailyPuzzleResults(list.map((p) => p.id)) : [];
    const closed = dayPhase(date, now) === "closed";
    // PUZZLE-AD-RETRY: what a wrong answer may still do today (only for a signed-in member on an open, non-re-run day)
    const retryOn = !!deps.puzzleRetry && !!viewer && !closed && !list.some((p) => p.id.startsWith("rerun:")) && !!deps.user(viewer.userId).dailyRetryInfo;
    const info = retryOn ? await deps.user(viewer!.userId).dailyRetryInfo!(date, list.map((p) => p.id)).catch(() => null) : null;
    return deps.reply(200, {
      date, closed,
      // DAILY-REWARD-1: amounts are shown only while they can be paid, and never for closed days or re-runs
      rewards: { enabled: !!deps.rewards && !closed && !list.some((p) => p.id.startsWith("rerun:")), ...DAILY_PUZZLE_REWARDS },
      ...(info ? { retry: { mode: deps.puzzleRetry, perDay: DAILY_PUZZLE_RETRY.perDay, left: Math.max(0, DAILY_PUZZLE_RETRY.perDay - info.opened), minWatchMs: DAILY_PUZZLE_RETRY.minWatchMs } } : {}),
      puzzles: list.map((p) => {
        const result = results.find((r) => r.puzzleId === p.id) ?? null;
        return { question: questionOf(p), result, key: closed || (result && !retryKeyHidden(info, p.id, result.correct)) ? keyView(p.key) : null, ...(info && result && (!result.correct || info.states[p.id]) ? { retry: info.states[p.id] ?? "available" } : {}) };
      }),
    }, viewer ? "private, no-store" : closed ? "public, max-age=3600" : "public, max-age=60");
  }

  if (path === "/api/daily/puzzles/answer" && method === "POST") {
    if (deps.limited("daily-ans:" + (await deps.clientKey()), 60)) return fail(deps, 429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const input = await readJson();
    const date = dateParam(input.date);
    if (date) await openPuzzleDay(date, deps.secretFor);
    const p = typeof input.puzzleId === "string" ? puzzleById(input.puzzleId) : null;
    if (!date || !p || !puzzlesOf(date).some((x) => x.id === p.id) || typeof input.answer !== "string") return fail(deps, 400, "INVALID_COMMAND", "요청 형식이 올바르지 않아요.");
    const open = dayPhase(date, now) !== "closed";
    const viewer = open ? await deps.me() : null;
    if (open && !viewer) return fail(deps, 401, "UNAUTHENTICATED", "오늘의 퍼즐 기록은 로그인한 회원만 남길 수 있어요. 지난 퍼즐은 누구나 풀 수 있어요.");
    if ((await deps.board(date).puzzleFlags().catch(() => ({} as Record<string, boolean>)))[p.id]) return fail(deps, 410, "PUZZLE_WITHDRAWN", "운영자가 내린 문제예요.");
    const g = grade(p.key, input.answer);
    if (!g) return fail(deps, 400, "INVALID_ANSWER", "이 문제에서 고를 수 없는 행동이에요.");
    // Only today's puzzles are participation records; a closed day is practice (answer shown, nothing stored).
    if (!open || !viewer) return deps.reply(200, { result: { puzzleId: p.id, answer: input.answer, ...g, at: now }, first: false, recorded: false, key: keyView(p.key) });
    if (deps.limited("daily:" + viewer.userId, 150)) return fail(deps, 429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
    const stored = await deps.user(viewer.userId).dailyAnswer(date, { puzzleId: p.id, answer: input.answer, ...g, at: now });
    if (stored.first) await deps.board(date).puzzleAnswered(p.id, stored.result.correct).catch(() => undefined);
    const u0 = deps.user(viewer.userId);
    const hide = !!deps.puzzleRetry && !stored.result.correct && !!u0.dailyRetryInfo && retryKeyHidden(await u0.dailyRetryInfo(date, [p.id]).catch(() => null), p.id, false);
    return deps.reply(200, { result: stored.result, first: stored.first, ...(stored.retried ? { retried: true } : {}), recorded: true, key: hide ? null : keyView(p.key), reward: stored.reward ?? null });
  }

  // PUZZLE-AD-RETRY: start = open a ticket for one wrong puzzle, claim = the (test) ad was watched; the retry itself is a normal /answer
  if ((path === "/api/daily/puzzles/retry/start" || path === "/api/daily/puzzles/retry/claim" || path === "/api/daily/puzzles/retry/forfeit") && method === "POST") {
    if (!deps.puzzleRetry) return fail(deps, 404, "NOT_FOUND", retryMessages.notFound);
    if (deps.limited("daily-rt:" + (await deps.clientKey()), 30)) return fail(deps, 429, "RATE_LIMITED", retryMessages.rate);
    const input = await readJson();
    const date = dateParam(input.date);
    if (date) await openPuzzleDay(date, deps.secretFor);
    const p = typeof input.puzzleId === "string" ? puzzleById(input.puzzleId) : null;
    if (!date || !p || p.id.startsWith("rerun:") || !puzzlesOf(date).some((x) => x.id === p.id)) return fail(deps, 400, "INVALID_COMMAND", retryMessages.invalid);
    if (dayPhase(date, now) === "closed") return fail(deps, 409, "DAY_CLOSED", retryMessages.closed);
    const viewer = await deps.me();
    if (!viewer) return fail(deps, 401, "UNAUTHENTICATED", retryMessages.login);
    if (viewer.suspended) return fail(deps, 403, "SUSPENDED", retryMessages.suspended);
    const u = deps.user(viewer.userId);
    if (!u.dailyRetryStart || !u.dailyRetryClaim || !u.dailyRetryForfeit || deps.limited("daily:" + viewer.userId, 150)) return fail(deps, 429, "RATE_LIMITED", retryMessages.rate);
    if (path.endsWith("/forfeit")) {
      if (!u.dailyRetryForfeit) return fail(deps, 404, "NOT_FOUND", retryMessages.notFound);
      const f = await u.dailyRetryForfeit(date, p.id);
      if (!f.ok) return fail(deps, 409, f.code, retryMessages.notRetryable);
      return deps.reply(200, { ok: true, key: keyView(p.key) }, "private, no-store");
    }
    if (path.endsWith("/start")) {
      const r = await u.dailyRetryStart(date, p.id, DAILY_PUZZLE_RETRY.perDay);
      if (!r.ok) return fail(deps, r.code === "LIMIT" ? 429 : 409, r.code, r.code === "LIMIT" ? retryMessages.limit : r.code === "ALREADY_USED" ? retryMessages.used : retryMessages.notRetryable);
      return deps.reply(200, { ticket: r.ticket, state: r.state, minWatchMs: DAILY_PUZZLE_RETRY.minWatchMs }, "private, no-store");
    }
    if (typeof input.ticket !== "string" || input.ticket.length > 64) return fail(deps, 400, "INVALID_COMMAND", retryMessages.invalid);
    // the (test) provider's proof of a finished view; a real provider's signed server callback replaces it (not implemented, gated)
    if (input.receipt !== mockRetryReceipt(input.ticket)) return fail(deps, 400, "BAD_RECEIPT", retryMessages.badReceipt);
    const c = await u.dailyRetryClaim(p.id, input.ticket, DAILY_PUZZLE_RETRY.minWatchMs);
    if (!c.ok) return fail(deps, c.code === "NO_TICKET" ? 404 : 409, c.code, c.code === "TOO_EARLY" ? retryMessages.tooEarly : c.code === "ALREADY_USED" ? retryMessages.used : retryMessages.noTicket);
    return deps.reply(200, { ok: true }, "private, no-store");
  }

  // Everything below needs a member.
  const me = await deps.me();
  if (!me) return fail(deps, 401, "UNAUTHENTICATED", "오늘의 요트 공식 기록은 로그인한 회원만 남길 수 있어요.");
  if (deps.limited("daily:" + me.userId, 150)) return fail(deps, 429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
  const u = deps.user(me.userId);



  if (path === "/api/daily/history" && method === "GET") return deps.reply(200, { today, history: await u.dailyHistory() }, "private, no-store");

  if (path === "/api/daily/attempt" && method === "GET") {
    const date = dateParam(url.searchParams.get("date"));
    const mode = url.searchParams.get("mode") as Mode;
    if (!date || !MODES.includes(mode)) return fail(deps, 400, "INVALID_COMMAND", "요청 형식이 올바르지 않아요.");
    return deps.reply(200, { attempt: await u.dailyAttempt(date, mode) }, "private, no-store");
  }

  // D-141: ranking visibility has nothing left to control
  if (path === "/api/daily/ranking/friends" && method === "GET") {
    const date = dateParam(url.searchParams.get("date") ?? today);
    if (!date) return fail(deps, 404, "NOT_FOUND", "없는 날짜예요.");
    const kind = kindParam(deps, url.searchParams.get("kind"));
    const [friends, hidden] = await Promise.all([u.dailyFriendIds(), u.dailyHidden()]);
    const hide = new Set(hidden);
    const ids = [me.userId, ...friends.filter((id) => !hide.has(id)).slice(0, 300)];
    const rows = (await deps.board(date).entriesFor(ids, kind)).filter((e) => e.userId === me.userId || e.visibility !== "private");
    const ranked = withRanks(rows.map((e) => ({ ...e, globalRank: e.rank })));
    return deps.reply(200, { date, kind, final: dayPhase(date, now) === "closed", entries: ranked.map((e) => ({ ...publicEntry(e, me.userId), globalRank: e.globalRank })), friends: friends.length }, "private, no-store");
  }

  if (path === "/api/daily/visibility" && method === "POST") {
    if (!deps.ranking) return fail(deps, 410, "RANKING_REMOVED", RANKING_REMOVED);
    // OWNER-FEEDBACK-1216: new official records are always public; the setting is gone and old records keep their range.
    return fail(deps, 410, "VISIBILITY_FIXED", VISIBILITY_FIXED_MESSAGE);
  }


  if ((path === "/api/daily/start" || path === "/api/daily/play") && method === "POST") {
    const input = await readJson();
    // SEC-1 2차 DLY-3: any valid date reaches the account, which admits a participant only on an OPEN day
    // (future / closed dates keep their DAILY_NOT_OPEN / DAILY_CLOSED answers and create no board object)
    const date = isDailyDate(input.date) ? input.date : null;
    const mode = input.mode as Mode;
    if (!date || !MODES.includes(mode)) return fail(deps, 400, "INVALID_COMMAND", "요청 형식이 올바르지 않아요.");
    const r = path === "/api/daily/start" ? await u.dailyStart(date, mode) : await u.dailyAct(date, mode, input.seq, input.step);
    if (!r.ok) return fail(deps, r.status, r.code, r.message, r.state ? { attempt: r.state } : {});
    return deps.reply(200, r, "private, no-store");
  }

  return fail(deps, 404, "NOT_FOUND", "없는 주소입니다.");
}

/* ---------------------------------------------------------------- admin (06) ---------------------------------------------------------------- */
export async function dailyAdminReport(deps: Pick<DailyDeps, "board" | "now"> & Partial<Pick<DailyDeps, "secretFor">>, date: string): Promise<DailyAdminReport> {
  if (deps.secretFor) await openPuzzleDay(date, deps.secretFor);
  const s = await deps.board(date).stats();
  return {
    date, rules: DAILY_RULES, phase: dayPhase(date, deps.now()),
    official: { started: s.started, completed: s.completed, ranked: s.ranked, completionRate: s.started ? s.completed / s.started : null, scoreBuckets: s.buckets, average: s.average, best: s.best },
    practice: { games: s.practice },
    puzzleBank: { lastScheduledDate: lastScheduledDate(), runwayDays: puzzleRunway(kstDate(deps.now())), rerun: !!rerunSource(date) },
    puzzles: puzzlesOf(date).map((p) => {
      const st = s.puzzles[p.id] ?? { answered: 0, correct: 0 };
      return { id: p.id, level: p.level, kind: p.kind, answered: st.answered, correct: st.correct, correctRate: st.answered ? st.correct / st.answered : null, disabled: !!s.flags[p.id] };
    }),
  };
}

export { boardName };
