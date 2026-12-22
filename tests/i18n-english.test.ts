import { afterEach, describe, expect, it } from "vitest";
import { detectLocale, getLocale, ko, loadLocale, matchLanguageTag, registerMessages, resolveInitialLocale, setLocale, t } from "../src/i18n";
import en from "../src/i18n/en";

afterEach(() => {
  setLocale("ko");
  registerMessages("en", {});
});

const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("English catalogue (LANG-EN-1)", () => {
  it("covers every Korean key and has no stray keys", () => {
    const missing = Object.keys(ko).filter((k) => !(k in en));
    const extra = Object.keys(en).filter((k) => !(k in ko));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });
  it("keeps the same {params} as Korean and contains no Hangul", () => {
    const bad: string[] = [];
    for (const [k, v] of Object.entries(en)) {
      const source = (ko as Record<string, string>)[k];
      if (params(v ?? "") !== params(source)) bad.push(k);
      if (/[가-힣]/.test(v ?? "")) bad.push(k + " (hangul)");
    }
    expect(bad).toEqual([]);
  });
  it("loads lazily and switches t()", async () => {
    expect(t("nav.shop")).toBe("상점");
    await loadLocale("en");
    setLocale("en");
    expect(getLocale()).toBe("en");
    expect(t("nav.shop")).toBe("Shop");
    expect(t("daily.home.next", { time: "3h" })).toBe("Next challenge in 3h");
  });
});

describe("locale selection", () => {
  it("maps browser tags to supported locales", () => {
    expect(matchLanguageTag("en-GB")).toBe("en");
    expect(matchLanguageTag("zh-TW")).toBe("zh-Hant");
    expect(matchLanguageTag("zh-CN")).toBe("zh-Hans");
    expect(matchLanguageTag("pt-PT")).toBe("pt");
    expect(matchLanguageTag("sv")).toBeNull();
  });
  it("detects the first supported browser language; an allow-list narrows it", () => {
    expect(detectLocale(["en-US"])).toBe("en");
    expect(detectLocale(["it", "de-AT", "en"])).toBe("de");
    expect(detectLocale(["it"])).toBeNull();
    expect(detectLocale(["fr", "en-US"], ["en"])).toBe("en");
  });
  it("first visit: browser language, English when unsupported, Korean for crawlers and automation", () => {
    expect(resolveInitialLocale("", ["ja-JP", "en"])).toBe("ja");
    expect(resolveInitialLocale("", ["it-IT"])).toBe("en");
    expect(resolveInitialLocale("", ["ko-KR"])).toBe("ko");
    expect(resolveInitialLocale("", ["ja-JP"], false)).toBe("ko");
    expect(resolveInitialLocale("", [])).toBe("ko");
  });
  it("?lang= previews any known locale, unknown tags are ignored", () => {
    expect(resolveInitialLocale("?lang=en", ["ko"])).toBe("en");
    expect(resolveInitialLocale("?lang=ja", ["ko"])).toBe("ja");
    expect(resolveInitialLocale("?lang=xx", ["ko"])).toBe("ko");
    expect(resolveInitialLocale("?lang=ja", ["en-US"])).toBe("ja");
  });
});
