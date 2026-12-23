import type { Algorithm } from "./ai";
import { gameDifficulties } from "./GameDifficulty";
import { tr } from "./i18n/tm";
import { live } from "./i18n/live";


/**
 * 1-G: one display name for an AI opponent on every general user screen (game, result, review, records).
 * Internal algorithm names (Win DP v4-D, DP Expert, Greedy …) stay in the lab and in the analysis details only.
 *
 * The tier is the public difficulty the algorithm is offered at (src/GameDifficulty.tsx). Algorithms only reachable
 * from research settings or old records use the tier the lab picker shows them under (src/AlgorithmDropdown.tsx),
 * so nothing here changes which AI plays at which level.
 */
export const aiTiers = live(() => ([tr("매우 쉬움"), tr("쉬움"), tr("보통"), tr("어려움"), tr("매우 어려움")] as const));
export type AiTier = (typeof aiTiers)[number];

const labTiers: Record<Algorithm, AiTier> = live(() => ({
  Random: tr("매우 쉬움"), PPO: tr("쉬움"), MCTS: tr("보통"), Greedy: tr("보통"), Expectimax: tr("어려움"), "Distilled Policy": tr("어려움"),
  "Distilled PPO": tr("어려움"), "DP Expert": tr("매우 어려움"), "Win DP": tr("매우 어려움"), "Win DP v2": tr("매우 어려움"), "Win DP v4-D": tr("매우 어려움"),
}));

const isTier = (value: string): value is AiTier => (aiTiers as readonly string[]).includes(value);

/** Tier for an algorithm id or an already stored tier name; undefined for research models without a tier. */
export function aiTier(value: string | undefined | null): AiTier | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (isTier(trimmed)) return trimmed;
  return gameDifficulties.find(({ algorithm }) => algorithm === trimmed)?.name ?? labTiers[trimmed as Algorithm];
}

/** "AI · 보통" for a known tier or algorithm, otherwise just "AI" (never the internal model name). */
export function aiDisplayName(value: string | undefined | null) {
  const tier = aiTier(value);
  return tier ? `AI · ${tier}` : "AI";
}

/**
 * Name shown for a seat that is known to be an AI. Accepts the formats stored so far: an algorithm id (device
 * replays), "AI · <tier|algorithm>" (device records) and the server AI's older "AI (보통)" label.
 */
export function aiSeatName(stored: string | undefined | null, algorithm?: string | null) {
  const name = (stored ?? "").trim();
  const labelled = /^AI\s*(?:·\s*(.+)|\((.+)\))$/u.exec(name);
  return aiDisplayName(algorithm ?? labelled?.[1] ?? labelled?.[2] ?? name);
}

/** The server AI's seat label before 1-G (worker/src/index.ts). Exact match only: other names are never rewritten. */
export const legacyServerAiName = tr("AI (보통)");
