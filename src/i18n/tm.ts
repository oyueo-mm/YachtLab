import { display } from "./hook";
import { getLocale } from "./locale";
import { interpolate, tmStore, type Params } from "./store";
// Same ordering guarantee as messages.ts: modules that call tr() at module level run after the catalogue is loaded.
import "./boot";

/**
 * Translation-memory lookup for text that lives in the source as Korean (LANG-EN-1): `tr("원문")`, `tr("{n}점", { n })`.
 * The Korean source is the key. Other languages come from src/i18n/tm/<locale>.json (generated and checked by
 * scripts/i18n/tm.mjs); a language without an entry falls back to English, then to the Korean source.
 */
export function tr(source: string, params?: Params): string {
  const locale = getLocale();
  const text = locale === "ko" ? source : (tmStore[locale]?.[source] ?? tmStore.en?.[source] ?? source);
  return params ? interpolate(text, params) : text;
}

display.tr = (source) => tr(source);
