import { t } from "../i18n";
import { externalOpenLink, inAppBrowser, type InAppKind } from "../pwa/in-app";

/**
 * IOS-AUTH-1 (D-1000): can Google sign-in work in this browser at all?
 *
 * Google refuses OAuth inside embedded browsers (KakaoTalk, Instagram, Facebook, LINE, NAVER, … and any iOS
 * WKWebView), answering "403 disallowed_useragent" or a blank error page. Sending the player there looks like
 * "login does nothing". So every sign-in entry point asks here first and shows how to open the page in
 * Safari / Chrome instead.
 *
 * iOS: a real browser (Safari, Chrome, Firefox, Edge, …) always carries a `Safari/` token in its user agent, and
 * an installed home-screen web app is told apart by `standalone`. An iPhone/iPad user agent with neither is an
 * embedded WKWebView of some other app (Gmail, Slack, Telegram, Discord, mail clients, …).
 */
export type LoginBlock = {
  kind: InAppKind | "ios-webview";
  /** What to tell the player (short, no jargon). */
  message: string;
  /** A deep link that leaves the embedded browser, or null when only "copy the link" works. */
  openUrl: string | null;
};

export type LoginEnv = { ua: string; standalone: boolean; platform?: string; touchPoints?: number };

const IOS_UA = /iPhone|iPad|iPod/;

/** Pure decision (unit-tested): null when sign-in can start here. */
export function loginBlockFor(env: LoginEnv, url = "https://yachtdicelab.app/#profile"): LoginBlock | null {
  const { ua } = env;
  const ios = IOS_UA.test(ua);
  const kind: LoginBlock["kind"] | null = inAppBrowser(ua) ?? (ios && !env.standalone && !/Safari\//.test(ua) ? "ios-webview" : null);
  if (!kind) return null;
  const platform = ios ? "ios" : /Android/i.test(ua) ? "android" : "desktop";
  return { kind, message: t("login.inApp"), openUrl: externalOpenLink(kind === "ios-webview" ? "other" : kind, platform, url) };
}

/** The block for the browser we are running in (reads `navigator`). */
export function loginBlock(): LoginBlock | null {
  if (typeof navigator === "undefined") return null;
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || (typeof window !== "undefined" && !!window.matchMedia?.("(display-mode: standalone)").matches);
  // The profile page is where the guidance (and the "open in browser" buttons) live, so the link comes back to it.
  const base = typeof location !== "undefined" ? location.origin + ((import.meta as { env?: Record<string, string | undefined> }).env?.BASE_URL ?? "/") + "#profile" : undefined;
  return loginBlockFor({ ua: navigator.userAgent, standalone, platform: navigator.platform, touchPoints: navigator.maxTouchPoints }, base);
}
