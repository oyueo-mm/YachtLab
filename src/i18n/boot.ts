/// <reference types="vite/client" />
import { resolveInitialLocale, setLocale, type Locale } from "./locale";
import { keyStore, tmStore } from "./store";

/**
 * Chooses the UI language and loads its catalogues BEFORE the modules that translate are evaluated (they import this
 * module through messages.ts / tm.ts, and a top-level await holds their evaluation). Korean (the default and the
 * source language) awaits nothing, so Korean players pay no extra request. Other languages fetch their own chunks:
 *   - src/i18n/tm/<locale>.json       translation memory for `tr("원문")`
 *   - src/i18n/tm/<locale>.keys.json  key catalogue for `t("area.key")` (English also ships as TypeScript: ./en)
 * English is always loaded as the fallback of every other language.
 */
let tmFiles: Record<string, () => Promise<string>> = {};
try {
  // Vite expands this call at build time; plain Node loaders (Playwright test files, scripts) have no import.meta.glob.
  tmFiles = import.meta.glob("./tm/*.json", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
} catch {
  tmFiles = {};
}

async function readJson(path: string): Promise<Record<string, string> | null> {
  const load = tmFiles[path];
  return load ? (JSON.parse(await load()) as Record<string, string>) : null;
}

async function loadOne(locale: Locale): Promise<void> {
  const [tm, keys] = await Promise.all([
    readJson(`./tm/${locale}.json`),
    locale === "en" ? import("./en").then((m) => m.default as Record<string, string>) : readJson(`./tm/${locale}.keys.json`),
  ]);
  if (tm) tmStore[locale] = tm;
  if (keys) keyStore[locale] = keys;
}

/** Loads the catalogues of `locale` (and English as fallback). Korean needs none. */
export async function loadLocale(locale: Locale): Promise<void> {
  if (locale === "ko") return;
  await Promise.all([loadOne(locale), locale === "en" ? Promise.resolve() : loadOne("en")]);
}

// Browser globals through a loose view: the server and worker projects compile this file without the DOM lib.
const env = globalThis as unknown as { document?: unknown; location?: { search: string }; navigator?: { languages?: readonly string[]; language?: string; userAgent?: string; webdriver?: boolean } };
/** Crawlers and automated browsers keep the Korean source language, so indexed pages and the test suites do not depend on the machine's language. */
const AUTOMATED = /bot|crawl|spider|slurp|lighthouse|headless|prerender|facebookexternalhit|preview/i;
if (env.location && env.navigator) {
  const nav = env.navigator;
  // Web workers (the AI and physics workers) have no document and no saved choice: they stay in Korean, as they always did.
  const auto = env.document !== undefined && !nav.webdriver && !AUTOMATED.test(nav.userAgent ?? "");
  const initial = resolveInitialLocale(env.location.search, nav.languages?.length ? nav.languages : nav.language ? [nav.language] : [], auto);
  if (initial !== "ko") {
    try {
      await loadLocale(initial);
      setLocale(initial);
    } catch {
      // A catalogue chunk is unreachable: stay in Korean rather than block the app.
    }
  }
}
