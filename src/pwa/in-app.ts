import { t } from "../i18n";
/**
 * Embedded ("in-app") browsers: KakaoTalk, NAVER, Instagram, Facebook, LINE, Android WebView… Pure helpers with no
 * browser globals, shared by the install guide (MOBILE-PWA) and the sign-in guard (IOS-AUTH-1).
 */
export type InAppKind = "kakao" | "line" | "naver" | "meta" | "other";

/** In-app (embedded) browsers cannot install a web app and Google refuses sign-in in them; they need the page opened in a real browser. */
export function inAppBrowser(ua: string): InAppKind | null {
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/\bLine\//i.test(ua)) return "line";
  if (/NAVER\(inapp|NAVER\//.test(ua)) return "naver";
  // Instagram, Facebook, Messenger and Threads share Meta's embedded browser (the usual route in from social posts).
  if (/FBAN|FBAV|FB_IAB|FBIOS|Instagram|Barcelona/i.test(ua)) return "meta";
  if (/DaumApps|everytimeApp|Snapchat|BytedanceWebview|musical_ly|TikTok|Twitter|Pinterest|LinkedInApp|\bBAND\/|; wv\)/i.test(ua)) return "other";
  return null;
}

/** Deep links that leave an in-app browser. Null when only "copy the link" works. */
export function externalOpenLink(kind: InAppKind | null, platform: "ios" | "android" | "desktop", url: string): string | null {
  if (kind === "kakao") return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  if (kind === "line") {
    const u = new URL(url);
    u.searchParams.set("openExternalBrowser", "1");
    return u.href;
  }
  if (platform === "android") {
    const u = new URL(url);
    // No `package=`: the phone's default browser (Chrome, Samsung Internet, …) takes it; a hard-wired Chrome that is not installed would leave the player stuck here.
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  }
  return null;
}

/** Where the "open in browser" item sits in each app's own menu (for apps without a deep link). */
export function inAppMenuHint(kind: InAppKind | null, platform: "ios" | "android" | "desktop"): string {
  if (kind === "meta") return t(platform === "ios" ? "inapp.hint.metaIos" : "inapp.hint.metaAndroid");
  return t("inapp.hint.menu", { browser: platform === "ios" ? "Safari" : "Chrome" });
}
