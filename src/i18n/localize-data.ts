import * as m0 from "../daily/calendar";
import * as m1 from "../daily/game";
import * as m2 from "../daily/puzzles/generate";
import * as m3 from "../daily/puzzles/types";
import * as m4 from "../daily/tape";
import * as m5 from "../economy/live/achievements-v2";
import * as m6 from "../economy/live/catalog";
import * as m7 from "../economy/live/config";
import * as m8 from "../economy/live/content-items";
import * as m9 from "../economy/live/draw";
import * as m10 from "../economy/live/rewards";
import * as m11 from "../economy/live/seasons";
import * as m12 from "../economy/retention/policy";
import * as m13 from "../economy/simulate";
import * as m14 from "../emote-fx";
import * as m15 from "../engagement/repro";
import * as m16 from "../fx-texts";
import * as m17 from "./collection2-ko";
import * as m18 from "./collection3-ko";
import * as m19 from "./collection4-ko";
import * as m20 from "./collection5-ko";
import * as m21 from "./collection6-ko";
import * as m22 from "./collection7-ko";
import * as m24 from "../model-catalog";
import * as m25 from "../online/dice-source";
import * as m26 from "../online/protocol";
import * as m27 from "../online/room";
import * as m28 from "../online/server-engine";
import * as m29 from "../play/match-goals";
import * as m30 from "../research-v6/analysis6";
import * as m31 from "../review/online-source";
import * as m32 from "../review/summary/breakdown";
import * as m33 from "../shell/entries";
import * as m34 from "../social/catalog";
import { tr } from "./tm";
import { getLocale } from "./locale";
import { ko as koMessages, t } from "./messages";
import type { MessageKey } from "./messages";

/**
 * Shared-with-server data (item names, achievements, AI levels, ...) holds Korean text and cannot call tr(): the Worker
 * bundles the same files. For every other language the client translates those strings once at start-up, in place,
 * through the translation memory (scripts/i18n/data-files.json lists the files; tm.mjs adds their literals as sources).
 * Korean never runs this, so the Korean experience and its bundle are unchanged.
 */
const MODULES: Record<string, unknown>[] = [m0, m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12, m13, m14, m15, m16, m17, m18, m19, m20, m21, m22, m24, m25, m26, m27, m28, m29, m30, m31, m32, m33, m34];
const HANGUL = /[가-힣]/;

/** Data modules that ran before the language was set hold the Korean text of t() keys (item names built from catalogues). */
const byKoreanText = new Map<string, MessageKey>();
for (const [key, text] of Object.entries(koMessages)) if (typeof text === "string" && !byKoreanText.has(text)) byKoreanText.set(text, key as MessageKey);
function localized(v: string): string {
  const viaTm = tr(v);
  if (viaTm !== v) return viaTm;
  const key = byKoreanText.get(v);
  return key ? t(key) : v;
}

/** Korean source of every string localizeData() replaced, so a later language change starts from the source again. */
const originals: { target: Record<string, unknown>; key: string; text: string }[] = [];

function walk(value: unknown, seen: WeakSet<object>): void {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return;
  seen.add(value);
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || d.get || d.set) continue;
    const v = d.value;
    if (typeof v === "string") {
      if (!HANGUL.test(v) || !d.writable) continue;
      const next = localized(v);
      if (next !== v) {
        originals.push({ target: value as Record<string, unknown>, key, text: v });
        (value as Record<string, unknown>)[key] = next;
      }
    } else walk(v, seen);
  }
}

export function localizeData(): void {
  const seen = new WeakSet<object>();
  for (const m of MODULES) for (const key of Object.keys(m)) walk(m[key], seen);
}

/** Language change in a running app: back to the Korean source, then translate again for the current language. */
export function relocalizeData(): void {
  for (const o of originals) o.target[o.key] = o.text;
  originals.length = 0;
  if (getLocale() !== "ko") localizeData();
}

/** Hangul strings still left in the data after localizeData(), for the language QA check. */
export function leftoverData(): string[] {
  const out = new Set<string>();
  const seen = new WeakSet<object>();
  const scan = (value: unknown): void => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    const proto = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return;
    seen.add(value);
    for (const key of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || d.get || d.set) continue;
      if (typeof d.value === "string") { if (HANGUL.test(d.value)) out.add(d.value); } else scan(d.value);
    }
  };
  for (const m of MODULES) for (const key of Object.keys(m)) scan(m[key]);
  return [...out];
}
