import { applyStep, newDailyState, viewOf, type DailyState, type DailyStep, type DailyView } from "./game";
import { DAILY_RULES } from "./calendar";
import { hmacSha256, utf8 } from "./sha256";
import type { DayKey } from "./tape";
import { SITE_URL } from "../site";
import { t } from "../i18n";

/**
 * 도전장 (GROWTH-FIRST X06b, D-1551): twelve rounds on dice that every player of the same challenge number meets, played
 * entirely in this browser. The dice follow the daily tape rule (the face is addressed by round, roll and die slot, so no
 * strategy changes what the next roll shows), but the key comes from a PUBLIC salt and the number in the link — nothing is
 * secret and nothing is recorded: no ranking, reward, quest, achievement or statistic, and no server request. That is what lets a
 * friend open the link and play at once without signing in. The score in the link is only a target shown to the next player.
 */
const SALT = "yachtlab/challenge/public-salt/v1/not-a-secret";
const ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const CHALLENGE_ID_LENGTH = 8;
const ID_PATTERN = /^[a-z2-9]{6,12}$/;
const MAX_TARGET = 999;
/** The only host whose site build carries the `/c/<number>/<score>/` redirect. */
const OFFICIAL_HOST = "yachtdicelab.app";

export type ChallengeLink = { id: string; target: number | null };

/** A fresh challenge number: 8 characters from a 31-letter alphabet without look-alikes (uniform: 248 = 8 × 31). */
export function newChallengeId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let out = "";
  while (out.length < CHALLENGE_ID_LENGTH) {
    for (const byte of random(16)) {
      if (byte < 248) out += ID_ALPHABET[byte % ID_ALPHABET.length];
      if (out.length === CHALLENGE_ID_LENGTH) break;
    }
  }
  return out;
}

export const challengeKey = (id: string): DayKey => hmacSha256(utf8(SALT), utf8(`challenge/${DAILY_RULES}/${id}`));

/** The shown label of a challenge game ("도전 #abcd" — the same text everywhere it appears). */
export const challengeLabel = (id: string) => `#${id.slice(0, 4)}`;

/** `?ch=<number>&t=<friend's score>`; anything else (wrong shape, out-of-range score) is ignored. */
export function parseChallenge(search: string): ChallengeLink | null {
  const q = new URLSearchParams(search);
  const id = (q.get("ch") ?? "").toLowerCase();
  if (!ID_PATTERN.test(id)) return null;
  const raw = q.get("t");
  const n = raw !== null && /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  return { id, target: Number.isInteger(n) && n >= 0 && n <= MAX_TARGET ? n : null };
}

/** The link a player sends after a finished challenge: the same dice and the score to beat. No name, no account. */
export function challengeUrl(id: string, score: number, base: string = SITE_URL): string {
  const target = Math.max(0, Math.min(MAX_TARGET, Math.round(score)));
  // On the official site the link is a plain path (`/c/<number>/<score>/`) that the site redirects to the query form below
  // (site/_redirects): a path is countable at the edge where a query is not, so a re-entry can be counted without any statistic
  // of ours. Other hosts (the old Pages address, a local build) have no such redirect and keep the query form.
  const origin = new URL(base);
  if (origin.hostname === OFFICIAL_HOST) return `${origin.origin}/c/${id}/${target}/`;
  const url = new URL(base);
  url.searchParams.set("ch", id);
  url.searchParams.set("t", String(target));
  url.searchParams.set("utm_source", "share");
  url.searchParams.set("utm_medium", "referral");
  url.searchParams.set("utm_campaign", "c006");
  url.searchParams.set("utm_content", "k013");
  url.hash = "#daily";
  return url.toString();
}

export type ChallengeOutcome = "win" | "lose" | "draw" | "none";
export function challengeOutcome(score: number, target: number | null): ChallengeOutcome {
  if (target === null) return "none";
  return score > target ? "win" : score < target ? "lose" : "draw";
}

/** Message text that goes with the link (plain, so it fits a chat bubble). */
export function challengeShareText(score: number, target: number | null, url: string): string {
  const outcome = challengeOutcome(score, target);
  const params = { score, target: target ?? 0 };
  const head = t(outcome === "win" ? "daily.challenge.shareWin" : outcome === "draw" ? "daily.challenge.shareDraw" : outcome === "lose" ? "daily.challenge.shareLose" : "daily.challenge.shareOpen", params);
  return `${head}\n${url}`;
}

export type ChallengeDriver = { id: string; view(): DailyView; step(step: DailyStep): DailyView };
export function challengeDriver(id: string): ChallengeDriver {
  const key = challengeKey(id);
  let state: DailyState = newDailyState(challengeLabel(id), key);
  return {
    id,
    view: () => viewOf(state),
    step(step) {
      state = applyStep(state, step, key);
      return viewOf(state);
    },
  };
}
