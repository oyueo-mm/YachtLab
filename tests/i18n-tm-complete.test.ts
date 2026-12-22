import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

// Consent and privacy text must never be missing in a language that players can pick: that text carries legal meaning.
// Every other untranslated phrase only gets listed (it falls back to English, then Korean) so that urgent PRs are not
// blocked; the i18n thread fills those in batches with `node scripts/i18n/tm.mjs missing <lang> --out f` (docs/i18n/TM-WORKFLOW.md).
const LANGS = ["en", "ja", "zh-Hans", "zh-Hant", "es", "pt", "de", "fr"];
const MUST_TRANSLATE = /^(stats\.consent\.|ads\.consent\.|shell\.privacy)/;

function missing(lang: string, keys: boolean): { key: string }[] {
  const out = `/tmp/tm-missing-${lang}${keys ? "-keys" : ""}.json`;
  try {
    execFileSync("node", ["scripts/i18n/tm.mjs", "missing", lang, ...(keys ? ["--keys"] : []), "--out", out], { stdio: "pipe" });
    return JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(out, { force: true });
  }
}

describe("translation memory: consent text complete, other gaps listed", () => {
  for (const lang of LANGS) {
    it(lang, () => {
      const keyGaps = missing(lang, true).map((r) => r.key);
      expect(keyGaps.filter((k) => MUST_TRANSLATE.test(k)), `${lang}: consent/privacy keys without translation`).toEqual([]);
      const gaps = keyGaps.length + missing(lang, false).length;
      if (gaps) console.warn(`[i18n] ${lang}: ${gaps} phrase(s) not translated yet (fallback to English/Korean); fill with tm.mjs missing ${lang}`);
    }, 120000);
  }
});
