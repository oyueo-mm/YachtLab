import { useEffect, useState } from "react";
import { serverFeatures, type Features } from "../online/client";
import { isRoute, type Route } from "../routes";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * UI-1 entry registry for features owned by other tracks (2026-11-28). An entry is shown only when
 *   1. its route exists in this build (the owning PR is merged), and
 *   2. the server reports its feature flag as `true` in /api/features (flag off or old Worker → hidden), and
 *   3. sign-in is present when the feature is members-only.
 * So nothing appears for a feature whose flag is off, and merging a track's PR does not by itself expose it.
 * Placement rules (docs/context/UI-1-GAME-UX-2026-11-28.md §11): the header gains nothing new; the side menu
 * lists entries in their group; the home page shows at most one small "오늘" row under the two mode cards.
 */
export type EntryId = "daily" | "rewards" | "mailbox" | "suggestions";
export type FeatureFlag = "daily" | "retention" | "mailbox" | "feedback";
export type Entry = { id: EntryId; title: string; group: "게임" | "활동" | "소식"; flag: FeatureFlag; member: boolean; home?: string };

export const ENTRIES: readonly Entry[] = live(() => ([
  // LIVE-1 #142 — features.daily (DAILY flag + secret + sign-in on the Worker)
  { id: "daily", title: tr("오늘의 요트"), group: "게임", flag: "daily", member: false, home: tr("오늘의 요트 · 퍼즐") },
  // C5 #140 — attendance, activity streak, weekly streak, reward inbox, codes. Needs features.retention (requested).
  { id: "rewards", title: tr("출석·보상"), group: "활동", flag: "retention", member: true, home: tr("출석·보상") },
  // UI-3 (D-380): the 보관함 (#mailbox) is a header button now (mailboxAvailable below), not a side-menu entry.
  // FEEDBACK-1 #141 — 제안 및 건의 (NEXT-2 §8.5). Needs features.feedback. Not members-only: signed-out
  // visitors read the board and can send a private bug report (D-356).
  { id: "suggestions", title: tr("제안 및 건의"), group: "소식", flag: "feedback", member: false },
]));

type FlagSource = Partial<Record<FeatureFlag, unknown>>;
export function visibleEntries(features: FlagSource | null, signedIn: boolean, has: (id: string) => boolean = isRoute): Entry[] {
  if (!features) return [];
  return ENTRIES.filter((e) => has(e.id) && features[e.flag] === true && (!e.member || signedIn));
}

/** /api/features once per server (cached by serverFeatures); null while loading or without a server. */
export function useServerFeatures(server: string | null) {
  const [features, setFeatures] = useState<(Features & FlagSource) | null>(null);
  useEffect(() => {
    if (!server) return setFeatures(null);
    let live = true;
    void serverFeatures(server).then((f) => live && setFeatures(f as Features & FlagSource));
    return () => { live = false; };
  }, [server]);
  return features;
}

/**
 * INT-1 SOC-1 kill switch: the social v2 UI (direct challenge, sent invites, presence setting, showcase pins
 * on the server) shows only when the server reports `socialV2: true`. Missing key (older Worker) = off.
 */
export const socialV2On = (features: { socialV2?: unknown } | null | undefined) => features?.socialV2 === true;
export const useSocialV2 = (server: string | null) => socialV2On(useServerFeatures(server));

/**
 * UI-3 (D-380): the header 보관함 shows when it has something to hold — notices for everyone (features.notices);
 * for members also gifts and codes (features.retention, the C5 reward inbox) or operator messages (features.mailbox).
 */
export function mailboxAvailable(features: (FlagSource & { notices?: unknown }) | null, signedIn: boolean): boolean {
  if (!features) return false;
  return features.notices === true || (signedIn && (features.retention === true || features.mailbox === true));
}

export const asRoute = (id: EntryId) => id as string as Route;
