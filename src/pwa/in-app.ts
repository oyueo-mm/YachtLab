/**
 * Embedded ("in-app") browsers: KakaoTalk, NAVER, Instagram, Facebook, LINE, Android WebView… Pure helpers with no
 * browser globals, shared by the install guide (MOBILE-PWA) and the sign-in guard (IOS-AUTH-1).
 */
export type InAppKind = "kakao" | "line" | "naver" | "other";

/** In-app (embedded) browsers cannot install a web app and Google refuses sign-in in them; they need the page opened in a real browser. */
export function inAppBrowser(ua: string): InAppKind | null {
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/\bLine\//i.test(ua)) return "line";
  if (/NAVER\(inapp|NAVER\//.test(ua)) return "naver";
  if (/FBAN|FBAV|FB_IAB|Instagram|DaumApps|everytimeApp|Snapchat|BytedanceWebview|musical_ly|Twitter|; wv\)/i.test(ua)) return "other";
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
    return `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  }
  return null;
}
