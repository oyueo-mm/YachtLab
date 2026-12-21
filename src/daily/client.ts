import { authHeader, session } from "../identity/account-client";
import { credentialsFor } from "../identity/session-mode";
import type { DailyStep, DailyView } from "./game";
import type { RankedEntry, Visibility } from "./ranking";
import { mockRetryReceipt } from "./contract";
import type { ActionKey, PuzzleKey, PuzzleQuestion, PuzzleResult } from "./puzzles/types";
import { tr } from "../i18n/tm";

/** Client of /api/daily (LIVE-1). Errors keep the server's current attempt so the page can resync. */
export type Mode = "official" | "practice" | "extra1" | "extra2";
export type BoardKind = "first" | "best";
export type AttemptView = { mode: Mode; status: "playing" | "finished" | "expired"; ranked: boolean; startedAt: number; finishedAt: number | null; state: DailyView };
export type Today = {
  /** Server time (ms) when answered: the page uses it instead of the device clock. */
  now: number;
  date: string; rules: string; phase: string; closesAt: number; nextDate: string; commitment: string; epoch: string;
  puzzles: { id: string; level: string; kind: string; title: string }[];
  /** DAILY-2 (C안): rankings and two extra attempts are on. */
  ranking?: boolean;
  /** DAILY-NEXT-1: extra attempts + "best" board are on (separate from `ranking`). */
  extras?: boolean;
  /** DAILY-REWARD-1: coin amounts, shown only when `enabled` (payable now; not for re-run puzzles). */
  rewards?: PuzzleRewards;
  me: null | { official: AttemptView | null; practice: AttemptView | null; extra1?: AttemptView | null; extra2?: AttemptView | null; practiceLeft: number; puzzleResults: PuzzleResult[]; visibility: Visibility };
};
export type History = {
  today: string;
  history: { records: { date: string; status: string; score: number | null; ranked: boolean; finishedAt: number | null; card: Record<string, number> | null }[]; best: { date: string; score: number } | null; played: number; completed: number; average: number | null; puzzles: { answered: number; correct: number; days: string[] }; visibility: Visibility };
};
export type PuzzleRewards = { enabled: boolean; intro: number; normal: number; advanced: number; allClear: number; challenge?: { official: number; extra1: number; extra2: number } };
/** Coins the server paid for THIS answer (null: none, a repeat, or rewards off). */
export type PuzzleReward = { coins: number; allClear: number };
/** PUZZLE-AD-RETRY: per puzzle, after a wrong answer ("available" = no ticket yet, "claimed" = the ad was watched, one answer left, "used" = spent). */
export type PuzzleRetryState = "available" | "issued" | "claimed" | "used";
export type PuzzleRetryInfo = { mode: "mock"; perDay: number; left: number; minWatchMs: number };
export type PuzzleItem = { question: PuzzleQuestion; result: PuzzleResult | null; key: (Omit<PuzzleKey, "best"> & { best: ActionKey[] }) | null; retry?: PuzzleRetryState };

export class DailyError extends Error {
  constructor(readonly code: string, message: string, readonly status: number, readonly attempt?: AttemptView) {
    super(message);
  }
}

async function call<T>(server: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(server + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...authHeader() },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...credentialsFor(server),
    });
  } catch {
    throw new DailyError("NETWORK", tr("서버에 연결할 수 없어요. 연결되면 같은 상태에서 이어서 할 수 있어요."), 0);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string }; attempt?: AttemptView }) | null;
  if (!res.ok || !data) throw new DailyError(data?.error?.code ?? "SERVER", data?.error?.message ?? tr("요청을 처리하지 못했어요."), res.status, data?.attempt);
  return data;
}

export const signedIn = () => !!session();
export const today = (server: string) => call<Today>(server, "/api/daily/today");
export const start = (server: string, date: string, mode: Mode) => call<{ attempt: AttemptView; created: boolean }>(server, "/api/daily/start", { date, mode });
export const play = (server: string, date: string, mode: Mode, seq: number, step: DailyStep) => call<{ attempt: AttemptView; duplicate: boolean; finished: boolean }>(server, "/api/daily/play", { date, mode, seq, step });
export const attempt = (server: string, date: string, mode: Mode) => call<{ attempt: AttemptView | null }>(server, `/api/daily/attempt?date=${date}&mode=${mode}`);
export const history = (server: string) => call<History>(server, "/api/daily/history");
export const reveal = (server: string, date: string) => call<{ date: string; key: string; commitment: string; log: DailyStep[] | null }>(server, `/api/daily/reveal?date=${date}`);
export const puzzles = (server: string, date: string) => call<{ date: string; closed: boolean; rewards?: PuzzleRewards; retry?: PuzzleRetryInfo; puzzles: PuzzleItem[] }>(server, `/api/daily/puzzles?date=${date}`);
export const answer = (server: string, date: string, puzzleId: string, answer: ActionKey) =>
  call<{ result: PuzzleResult; first: boolean; retried?: boolean; recorded: boolean; key: PuzzleItem["key"]; reward?: PuzzleReward | null }>(server, "/api/daily/puzzles/answer", { date, puzzleId, answer });
export const retryStart = (server: string, date: string, puzzleId: string) => call<{ ticket: string; state: "issued" | "claimed"; minWatchMs: number }>(server, "/api/daily/puzzles/retry/start", { date, puzzleId });
export const retryClaim = (server: string, date: string, puzzleId: string, ticket: string) => call<{ ok: true }>(server, "/api/daily/puzzles/retry/claim", { date, puzzleId, ticket, receipt: mockRetryReceipt(ticket) });

export type RankingPage = { date: string; kind: BoardKind; final: boolean; total: number; offset: number; limit: number; entries: RankedEntry[]; me: RankedEntry | null; hiddenCount: number };
export type FriendsRanking = { date: string; kind: BoardKind; final: boolean; entries: (RankedEntry & { globalRank: number })[]; friends: number };
export const ranking = (server: string, date: string, kind: BoardKind, offset = 0, limit = 20) => call<RankingPage>(server, `/api/daily/ranking?date=${date}&kind=${kind}&offset=${offset}&limit=${limit}`);
export const friendsRanking = (server: string, date: string, kind: BoardKind) => call<FriendsRanking>(server, `/api/daily/ranking/friends?date=${date}&kind=${kind}`);
export const setVisibility = (server: string, visibility: Visibility) => call<{ visibility: Visibility }>(server, "/api/daily/visibility", { visibility });
