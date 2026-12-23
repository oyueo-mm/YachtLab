/**
 * LANG-1/LANG-EN-1: the active UI locale. "ko" is the source language, "en" is the first translated
 * locale; the other codes are reserved (plan: docs/i18n/LANGUAGE-ROLLOUT.md) so call sites and the
 * language list never change when they ship. A locale is user-selectable only when it is in
 * SELECTABLE_LOCALES (a catalogue that is not translated must not be offered).
 */
export type Locale = "ko" | "en" | "ja" | "zh-Hans" | "zh-Hant" | "es" | "de" | "fr" | "pt";
export const LOCALES: readonly Locale[] = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "de", "fr", "pt"];
export const DEFAULT_LOCALE: Locale = "ko";
/** Locales a player may pick today (a language is added here only when its catalogue passes the release checklist). */
export const SELECTABLE_LOCALES: readonly Locale[] = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "pt", "de", "fr"];
/** First-visit automatic choice from the browser language (OWNER 12-22): every shipped language; an unsupported browser language falls back to English. */
export const AUTO_DETECT_LOCALES: readonly Locale[] = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "pt", "de", "fr"];
/** Language of a first visit whose browser languages are all unsupported. */
export const FALLBACK_LOCALE: Locale = "en";

const BCP47: Record<Locale, string> = { ko: "ko-KR", en: "en-US", ja: "ja-JP", "zh-Hans": "zh-CN", "zh-Hant": "zh-TW", es: "es-ES", de: "de-DE", fr: "fr-FR", pt: "pt-BR" };
/** Each language written in itself (never translated), for the language picker. */
export const LOCALE_NAMES: Record<Locale, string> = { ko: "한국어", en: "English", ja: "日本語", "zh-Hans": "简体中文", "zh-Hant": "繁體中文", es: "Español", de: "Deutsch", fr: "Français", pt: "Português" };
/** The settings language picker is public only once English coverage is release-ready (docs/i18n/LANGUAGE-ROLLOUT.md); until then `?lang=en` previews it. */
export const LANGUAGE_PICKER_PUBLIC = true;
export const LOCALE_STORAGE_KEY = "yachtlab.locale";

let current: Locale = DEFAULT_LOCALE;
let version = 0;
const listeners = new Set<() => void>();

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}
export function getLocale(): Locale {
  return current;
}
/** Bumps on every language change (LANG-LIVE-1): a component tree re-renders on it, lazily built tables rebuild on it. */
export function getLocaleVersion(): number {
  return version;
}
// This module is also compiled without the DOM lib (worker project), so browser globals are reached through a loose view.
type Browser = { document?: { documentElement: { lang: string } }; localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void }; location?: { href: string; replace(u: string): void } };
const browser = (): Browser => globalThis as unknown as Browser;
function syncDocument(): void {
  const doc = browser().document;
  if (doc) doc.documentElement.lang = current;
}
export function setLocale(next: Locale): void {
  if (!isLocale(next) || next === current) return;
  current = next;
  version += 1;
  syncDocument();
  for (const l of listeners) l();
}
export function subscribeLocale(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** BCP 47 tag for `Intl.*` / `toLocale*String` (ko → "ko-KR", the value the app used before LANG-1). */
export function localeTag(locale: Locale = current): string {
  return BCP47[locale];
}

/** Maps one browser language tag ("en-GB", "zh-TW", "pt-PT") to a supported locale, or null. */
export function matchLanguageTag(tag: string): Locale | null {
  const t = tag.toLowerCase();
  if (t.startsWith("zh")) return /hant|-tw|-hk|-mo/.test(t) ? "zh-Hant" : "zh-Hans";
  const base = t.split("-")[0];
  return (LOCALES as readonly string[]).includes(base) ? (base as Locale) : null;
}

/** Picks the first browser language that is both supported and allowed for automatic selection. */
export function detectLocale(languages: readonly string[], allowed: readonly Locale[] = AUTO_DETECT_LOCALES): Locale | null {
  for (const tag of languages) {
    const m = matchLanguageTag(tag);
    if (m && allowed.includes(m)) return m;
  }
  return null;
}

function readStored(): Locale | null {
  try {
    const v = browser().localStorage?.getItem(LOCALE_STORAGE_KEY);
    return isLocale(v) && SELECTABLE_LOCALES.includes(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * The locale to start with: `?lang=` (shared links, nothing stored) → the player's saved choice → the browser language
 * (first visit; `auto` is false for crawlers and automated browsers so indexed pages and tests stay Korean) → Korean.
 * A browser whose languages are all unsupported gets English. The detected language is not stored: only a choice made
 * in the picker is, so a later change of the browser language still applies until the player chooses.
 */
export function resolveInitialLocale(search: string, languages: readonly string[], auto = true): Locale {
  const asked = new URLSearchParams(search).get("lang");
  // `?lang=` previews any locale (nothing is stored); the picker and saved choice stay limited to SELECTABLE_LOCALES.
  if (isLocale(asked)) return asked;
  const stored = readStored();
  if (stored) return stored;
  if (!auto || languages.length === 0) return DEFAULT_LOCALE;
  return detectLocale(languages) ?? FALLBACK_LOCALE;
}

/** Stores the player's explicit choice (it wins over detection from then on). */
export function storeLocaleChoice(next: Locale): void {
  try {
    browser().localStorage?.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // Storage blocked: the choice lasts only until the next visit.
  }
}

/** Removes `?lang=` from the address bar after an explicit choice, without reloading. */
export function dropLangParam(): void {
  const loc = browser().location;
  const hist = (globalThis as unknown as { history?: { replaceState(s: unknown, t: string, u: string): void; state: unknown } }).history;
  if (!loc || !hist) return;
  const url = new URL(loc.href);
  if (!url.searchParams.has("lang")) return;
  url.searchParams.delete("lang");
  hist.replaceState(hist.state, "", url.toString());
}

/** Set by boot.ts: loads the catalogues of a language and applies it without leaving the page. */
export const localeSwitch: { apply: (next: Locale) => Promise<void> } = {
  apply: async (next) => {
    setLocale(next);
  },
};

/**
 * The player's explicit choice (LANG-LIVE-1): stored, then applied at once. The screen, the game in progress and the
 * rest of the app state stay as they are; only the language, the fonts (`<html lang>`) and the formats change.
 */
export async function chooseLocale(next: Locale): Promise<void> {
  if (!SELECTABLE_LOCALES.includes(next) || next === current) return;
  storeLocaleChoice(next);
  dropLangParam();
  await localeSwitch.apply(next);
}
