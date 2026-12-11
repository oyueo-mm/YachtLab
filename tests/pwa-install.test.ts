import { describe, expect, it } from "vitest";
import { externalOpenUrl, inAppBrowser, installState } from "../src/pwa/install";

const UA = {
  androidChrome: "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
  iosSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iosChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iosKakao: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0",
  androidKakao: "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410960",
  androidNaver: "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.10.1)",
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101",
  line: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0",
  desktopChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  desktopFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  macSafari17: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
  macSafari16: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15",
};
const env = (ua: string, extra: Partial<{ platform: string; touchPoints: number; standalone: boolean }> = {}) =>
  ({ ua, platform: "", touchPoints: 0, standalone: false, ...extra });

describe("install path (MOBILE-PWA)", () => {
  it("uses the native dialog when the browser offered one", () => {
    expect(installState(env(UA.androidChrome), true, false)).toMatchObject({ path: "prompt", platform: "android", installed: false });
    expect(installState(env(UA.desktopChrome), true, false).path).toBe("prompt");
    expect(installState(env(UA.samsung), true, false).path).toBe("prompt");
  });
  it("explains the browser menu on Android without a dialog", () => {
    expect(installState(env(UA.samsung), false, false).path).toBe("android-menu");
    expect(installState(env(UA.androidChrome), false, false).path).toBe("android-menu");
  });
  it("guides iOS Safari, other iOS browsers and iPadOS desktop mode", () => {
    expect(installState(env(UA.iosSafari), false, false)).toMatchObject({ path: "ios-safari", platform: "ios" });
    expect(installState(env(UA.iosChrome), false, false).path).toBe("ios-other");
    expect(installState(env(UA.macSafari17, { platform: "MacIntel", touchPoints: 5 }), false, false).path).toBe("ios-safari");
  });
  it("sends in-app browsers to a real browser, even if they fire a prompt", () => {
    expect(installState(env(UA.iosKakao), false, false)).toMatchObject({ path: "in-app", inApp: "kakao" });
    expect(installState(env(UA.androidKakao), true, false)).toMatchObject({ path: "in-app", inApp: "kakao" });
    expect(inAppBrowser(UA.androidNaver)).toBe("naver");
    expect(inAppBrowser(UA.instagram)).toBe("meta");
    expect(inAppBrowser(UA.line)).toBe("line");
    expect(inAppBrowser(UA.iosSafari)).toBeNull();
    expect(inAppBrowser(UA.samsung)).toBeNull();
  });
  it("hides the offer when installed or when the browser has no install path", () => {
    expect(installState(env(UA.iosSafari, { standalone: true }), false, false)).toMatchObject({ installed: true, path: "none" });
    expect(installState(env(UA.androidChrome), true, true)).toMatchObject({ installed: true, path: "none" });
    expect(installState(env(UA.desktopChrome), false, false).path).toBe("none");
    expect(installState(env(UA.desktopFirefox), false, false).path).toBe("none");
    expect(installState(env(UA.macSafari17), false, false).path).toBe("mac-safari");
    expect(installState(env(UA.macSafari16), false, false).path).toBe("none");
  });
  it("builds external-browser links", () => {
    const url = "https://oyueo-mm.github.io/YachtLab/#home";
    expect(externalOpenUrl("kakao", "ios", url)).toBe(`kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`);
    expect(externalOpenUrl("line", "ios", url)).toBe("https://oyueo-mm.github.io/YachtLab/?openExternalBrowser=1#home");
    expect(externalOpenUrl("naver", "android", url)).toBe(
      `intent://oyueo-mm.github.io/YachtLab/#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(url)};end`,
    );
    expect(externalOpenUrl("other", "ios", url)).toBeNull();
  });
});

describe("IN-APP-1 — Instagram and other social in-app browsers", () => {
  it("recognises Meta, TikTok, Pinterest and BAND browsers", () => {
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 Instagram 320.0.0.0 Android")).toBe("meta");
    expect(inAppBrowser("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]")).toBe("meta");
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36 TikTok 30.1")).toBe("other");
    expect(inAppBrowser("Mozilla/5.0 (iPhone) Mobile/15E148 BAND/12.0")).toBe("other");
  });
  it("Android opens the default browser (no hard-wired Chrome) and keeps the campaign query; iOS has only the menu hint", () => {
    const link = externalOpenUrl("meta", "android", "https://yachtdicelab.app/?utm_source=instagram#home")!;
    expect(link.startsWith("intent://yachtdicelab.app/?utm_source=instagram#Intent;scheme=https;")).toBe(true);
    expect(link).not.toContain("package=");
    expect(externalOpenUrl("meta", "ios", "https://yachtdicelab.app/")).toBeNull();
  });
});
