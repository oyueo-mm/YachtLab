/**
 * LANG-1 foundation: the active UI locale. Only "ko" is shipped today; "en" and "ja" are reserved so
 * call sites can already go through `localeTag()` / `t()` instead of hard-coding "ko-KR".
 * Design: docs/research/LANG-1.md.
 */
export type Locale = "ko" | "en" | "ja";
export const LOCALES: readonly Locale[] = ["ko", "en", "ja"];
export const DEFAULT_LOCALE: Locale = "ko";

const BCP47: Record<Locale, string> = { ko: "ko-KR", en: "en-US", ja: "ja-JP" };

let current: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}
export function getLocale(): Locale {
  return current;
}
export function setLocale(next: Locale): void {
  if (!isLocale(next) || next === current) return;
  current = next;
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
