import { describe, expect, it, vi } from "vitest";

// After the start-up pass, shared data (item names, achievements, AI levels ...) must not show Korean
// to players of another language. A few long research-only descriptions are allowed to stay.
describe("localize-data leaves no Korean in game data", () => {
  for (const lang of ["en", "ja", "zh-Hans", "es", "pt", "de", "fr"] as const) {
    it(lang, async () => {
      vi.resetModules();
      const boot = await import("../src/i18n/boot");
      const { setLocale } = await import("../src/i18n");
      await boot.loadLocale(lang);
      setLocale(lang);
      const { localizeData, leftoverData } = await import("../src/i18n/localize-data");
      localizeData();
      const left = leftoverData().filter((s) => !s.includes("상대 모델을 'Other'"));
      expect(left).toEqual([]);
    }, 60000);
  }
});

describe("default nickname", () => {
  for (const lang of ["en", "ja", "zh-Hans", "zh-Hant", "es", "pt", "de", "fr"] as const) {
    it(`${lang} default nickname passes the nickname policy`, async () => {
      vi.resetModules();
      const boot = await import("../src/i18n/boot");
      await boot.loadLocale(lang);
      const { validateNickname } = await import("../src/identity/nickname");
      const { defaultNickname } = await import("../src/online/client");
      for (let i = 0; i < 20; i++) expect(validateNickname(defaultNickname()).ok).toBe(true);
    }, 60000);
  }
});
