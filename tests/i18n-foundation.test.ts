import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { DEFAULT_LOCALE, errorText, getLocale, localeTag, registerMessages, setLocale, t } from "../src/i18n";

afterEach(() => {
  setLocale("ko");
  registerMessages("en", {});
});

describe("i18n foundation (LANG-1)", () => {
  it("defaults to Korean with the ko-KR tag the app used before", () => {
    expect(DEFAULT_LOCALE).toBe("ko");
    expect(getLocale()).toBe("ko");
    expect(localeTag()).toBe("ko-KR");
    expect(new Date(Date.UTC(2026, 11, 1)).toLocaleDateString(localeTag(), { timeZone: "UTC" })).toBe(
      new Date(Date.UTC(2026, 11, 1)).toLocaleDateString("ko-KR", { timeZone: "UTC" }),
    );
  });
  it("interpolates params and falls back to Korean for missing keys", () => {
    expect(t("common.balance.coins", { n: 12 })).toBe("코인 12");
    registerMessages("en", { "common.balance.coins": "{n} coins" });
    setLocale("en");
    expect(t("common.balance.coins", { n: 3 })).toBe("3 coins");
    expect(t("err.TRY_LATER")).toBe("잠시 후 다시 시도해 주세요.");
    expect(localeTag()).toBe("en-US");
  });
  it("errorText prefers the catalogue entry, then the server message, then the code", () => {
    expect(errorText({ code: "ALREADY_CLAIMED", message: "x" })).toBe("오늘 출석 보상은 이미 받았어요.");
    expect(errorText({ code: "UNKNOWN_CODE", message: "서버 문구" })).toBe("서버 문구");
    expect(errorText({ code: "UNKNOWN_CODE" })).toBe("UNKNOWN_CODE");
  });
  it("blocks new hard-coded Hangul beyond the frozen baseline", () => {
    expect(() => execFileSync("node", ["scripts/i18n/check-hardcoded-hangul.mjs"], { stdio: "pipe" })).not.toThrow();
  });
});

describe("localize-data covers the data files", () => {
  it("imports every non-TSX file listed in scripts/i18n/data-files.json (Hangul literals are TM sources)", async () => {
    const { readFileSync } = await import("node:fs");
    const files: string[] = JSON.parse(readFileSync("scripts/i18n/data-files.json", "utf8"));
    const src = readFileSync("src/i18n/localize-data.ts", "utf8");
    for (const f of files.filter((x) => x.endsWith(".ts"))) {
      const spec = f.replace(/^src\//, "../").replace(/^\.\.\/i18n\//, "./").replace(/\.ts$/, "");
      expect(src, f).toContain(`"${spec}"`);
    }
  });
});
