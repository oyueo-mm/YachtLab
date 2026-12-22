import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";

// A new tr("…") phrase or t() key without a translation fails here, so a language that is open to players never
// shows Korean for text added later. Fill gaps with `node scripts/i18n/tm.mjs missing <lang> --out f` (docs/i18n/TM-WORKFLOW.md).
const LANGS = ["en", "ja", "zh-Hans", "zh-Hant", "es", "pt", "de", "fr"];
describe("translation memory is complete for every selectable language", () => {
  for (const lang of LANGS) {
    it(lang, () => {
      for (const keys of [false, true]) {
        const args = ["scripts/i18n/tm.mjs", "check", lang, ...(keys ? ["--keys"] : []), "--complete"];
        expect(() => execFileSync("node", args, { stdio: "pipe" }), `${lang}${keys ? " keys" : ""}`).not.toThrow();
      }
    }, 120000);
  }
});
