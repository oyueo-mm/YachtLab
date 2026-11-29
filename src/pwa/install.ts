import { useSyncExternalStore } from "react";

/**
 * App install state (MOBILE-PWA, D-246). One module-level store so the home banner, the sidebar and the
 * settings sheet agree. `beforeinstallprompt` can fire before React mounts, so `watchInstall()` is called
 * from main.tsx at start-up. Nothing here asks on its own: the native prompt is only shown from a click.
 */
export type InstallPrompt = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** How this browser can install the app. "none" = no install path we can explain (the button is hidden). */
export type InstallPath =
  | "prompt" // native dialog available (Chromium on Android/desktop, Samsung Internet, Edge)
  | "ios-safari" // Share → Add to Home Screen
  | "ios-other" // Chrome/Firefox/Edge on iOS: Share menu (iOS 16.4+) or open in Safari
  | "in-app" // KakaoTalk, NAVER, Instagram, Facebook, LINE, Android WebView…: open in a real browser
  | "android-menu" // Android browser without a prompt yet (Samsung Internet, Firefox, Chrome before the event)
  | "mac-safari" // macOS Safari 17+: File → Add to Dock
  | "none";

export type InAppKind = "kakao" | "line" | "naver" | "other";

export type InstallState = { installed: boolean; path: InstallPath; inApp: InAppKind | null; platform: "ios" | "android" | "desktop" };

let deferred: InstallPrompt | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
let snapshot: InstallState | null = null;
const emit = () => {
  snapshot = null;
  for (const l of listeners) l();
};

type Env = { ua: string; platform: string; touchPoints: number; standalone: boolean };

function env(): Env {
  if (typeof navigator === "undefined" || typeof window === "undefined") return { ua: "", platform: "", touchPoints: 0, standalone: false };
  // The Fullscreen API (our 전체 화면 toggle) also matches display-mode: fullscreen in a browser tab;
  // only count it as installed when no element is fullscreen.
  const fullscreenApi = typeof document !== "undefined" && !!document.fullscreenElement;
  const displayStandalone = ["standalone", "minimal-ui", "window-controls-overlay"].some(
    (mode) => !!window.matchMedia?.(`(display-mode: ${mode})`).matches,
  ) || (!fullscreenApi && !!window.matchMedia?.("(display-mode: fullscreen)").matches);
  return {
    ua: navigator.userAgent,
    platform: navigator.platform ?? "",
    touchPoints: navigator.maxTouchPoints ?? 0,
    standalone: displayStandalone || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

/** In-app (embedded) browsers cannot install a web app; they need the page opened in a real browser. */
export function inAppBrowser(ua: string): InAppKind | null {
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/\bLine\//i.test(ua)) return "line";
  if (/NAVER\(inapp|NAVER\//.test(ua)) return "naver";
  if (/FBAN|FBAV|FB_IAB|Instagram|DaumApps|everytimeApp|Snapchat|BytedanceWebview|musical_ly|Twitter|; wv\)/i.test(ua)) return "other";
  return null;
}

/** Pure decision used by the hook and the unit tests. */
export function installState(e: Env, hasPrompt: boolean, installed: boolean): InstallState {
  const { ua } = e;
  const ios = /iPhone|iPad|iPod/.test(ua) || (e.platform === "MacIntel" && e.touchPoints > 1);
  const android = /Android/i.test(ua);
  const platform = ios ? "ios" : android ? "android" : "desktop";
  const inApp = inAppBrowser(ua);
  const done = installed || e.standalone;
  const base = { installed: done, inApp, platform } as const;
  if (done) return { ...base, path: "none" };
  if (inApp) return { ...base, path: "in-app" };
  if (hasPrompt) return { ...base, path: "prompt" };
  if (ios) return { ...base, path: /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser|Whale/i.test(ua) ? "ios-other" : "ios-safari" };
  if (android) return { ...base, path: "android-menu" };
  // Desktop: Chromium without an event is usually already installed or not eligible; Firefox cannot install.
  const macSafari = /Macintosh/.test(ua) && /Version\/(\d+)[^ ]* Safari/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)
    && Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) >= 17;
  return { ...base, path: macSafari ? "mac-safari" : "none" };
}

export function currentInstallState(): InstallState {
  return (snapshot ??= installState(env(), !!deferred, installedNow));
}

let watching = false;
/** Start listening for the browser's install events (idempotent). */
export function watchInstall() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's own mini-infobar away; the player installs from our button when they choose to.
    event.preventDefault();
    deferred = event as InstallPrompt;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    emit();
  });
  for (const mode of ["standalone", "fullscreen", "minimal-ui"]) window.matchMedia?.(`(display-mode: ${mode})`).addEventListener?.("change", emit);
  document.addEventListener("fullscreenchange", emit);
}

export function useInstallState(): InstallState {
  return useSyncExternalStore((listener) => {
    watchInstall();
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, currentInstallState, currentInstallState);
}

/** Show the native install dialog. Must run inside a click handler. Resolves to the player's answer. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const offer = deferred;
  if (!offer) return "unavailable";
  // A prompt can be used once; the browser fires a new event later if the app is still installable.
  deferred = null;
  emit();
  try {
    await offer.prompt();
    const { outcome } = await offer.userChoice;
    if (outcome === "accepted") {
      installedNow = true;
      emit();
    }
    return outcome;
  } catch {
    return "unavailable";
  }
}

// ---- Install guide sheet (opened from the sidebar, settings or the banner) ----
let guideOpen = false;
const guideListeners = new Set<() => void>();
export function setInstallGuide(open: boolean) {
  guideOpen = open;
  for (const l of guideListeners) l();
}
export function useInstallGuideOpen(): boolean {
  return useSyncExternalStore((l) => {
    guideListeners.add(l);
    return () => guideListeners.delete(l);
  }, () => guideOpen, () => false);
}

/** The click action of every "앱 설치" button: native dialog when the browser offers one, else the guide. */
export function requestInstall() {
  if (deferred) void promptInstall();
  else setInstallGuide(true);
}

/** The page address to open in an external browser (home, without campaign query). */
export function appUrl(): string {
  return `${location.origin}${import.meta.env.BASE_URL}#home`;
}

/** Deep links that leave an in-app browser. Null when only "copy the link" works. */
export function externalOpenUrl(kind: InAppKind | null, platform: InstallState["platform"], url = appUrl()): string | null {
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
