import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginBlockFor } from "../src/identity/login-env";
import { t } from "../src/i18n";

const IN_APP_LOGIN_MESSAGE = t("login.inApp");

/** IOS-AUTH-1 (D-1000~D-1002): sign-in on iPhone — embedded browsers, the return trip's state, and the messages. */
const UA = {
  safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  chrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1",
  firefox: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15",
  edge: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/126.2592.87 Mobile/15E148 Safari/605.1.15",
  /** A home-screen web app and an embedded WKWebView carry the same user agent (no Safari token); `standalone` tells them apart. */
  bare: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  kakao: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0",
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.20.113 (iPhone15,2; iOS 17_5)",
  line: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.8.0",
  naver: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 1180; 12.4.3; 15PRO)",
  androidChrome: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  androidWebview: "Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36",
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
};

describe("loginBlockFor — Google refuses embedded browsers", () => {
  it("real iPhone browsers and the installed home-screen app can sign in", () => {
    for (const k of ["safari", "chrome", "firefox", "edge"] as const) expect(loginBlockFor({ ua: UA[k], standalone: false }), k).toBeNull();
    expect(loginBlockFor({ ua: UA.bare, standalone: true })).toBeNull();
  });
  it("any other iPhone WKWebView (no Safari token, not installed) is blocked and told to open Safari", () => {
    const b = loginBlockFor({ ua: UA.bare, standalone: false }, "https://yachtdicelab.app/#profile");
    expect(b?.kind).toBe("ios-webview");
    expect(b?.message).toBe(IN_APP_LOGIN_MESSAGE);
    expect(b?.openUrl).toBeNull(); // only "copy the link" works without a deep link
  });
  it("KakaoTalk gets its own open-in-browser link; LINE adds the external-browser flag", () => {
    const k = loginBlockFor({ ua: UA.kakao, standalone: false }, "https://yachtdicelab.app/#profile");
    expect(k?.kind).toBe("kakao");
    expect(k?.openUrl).toBe("kakaotalk://web/openExternal?url=" + encodeURIComponent("https://yachtdicelab.app/#profile"));
    const l = loginBlockFor({ ua: UA.line, standalone: false }, "https://yachtdicelab.app/#profile");
    expect(l?.kind).toBe("line");
    expect(l?.openUrl).toContain("openExternalBrowser=1");
  });
  it("Instagram, NAVER and Android WebViews are blocked", () => {
    const url = "https://yachtdicelab.app/#profile";
    expect(loginBlockFor({ ua: UA.instagram, standalone: false }, url)?.kind).toBe("meta");
    expect(loginBlockFor({ ua: UA.naver, standalone: false }, url)?.kind).toBe("naver");
    expect(loginBlockFor({ ua: UA.androidWebview, standalone: false }, url)?.kind).toBe("other");
  });
  it("Android Chrome and desktop browsers are not touched", () => {
    expect(loginBlockFor({ ua: UA.androidChrome, standalone: false })).toBeNull();
    expect(loginBlockFor({ ua: UA.desktop, standalone: false })).toBeNull();
  });
});

/* ------------------------------------------------------------- the browser side of the flow ------------------------------------------------------------- */

function memory(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, get length() { return map.size; }, key: (i: number) => [...map.keys()][i] ?? null, clear: () => map.clear(), getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, String(v)), removeItem: (k: string) => void map.delete(k) } as Storage & { map: Map<string, string> };
}
const SESSION = "s1.u_" + "a".repeat(22) + "." + "b".repeat(43);

describe("account-client sign-in (browser side)", () => {
  let local: ReturnType<typeof memory>;
  let sess: ReturnType<typeof memory>;
  let loc: { hash: string; pathname: string; search: string; origin: string; assign: ReturnType<typeof vi.fn> };
  let exchanged: unknown[];
  let answer: (url: string) => unknown;
  const real = globalThis.fetch;

  beforeEach(() => {
    vi.resetModules();
    local = memory();
    sess = memory();
    loc = { hash: "", pathname: "/", search: "", origin: "https://yachtdicelab.app", assign: vi.fn() };
    exchanged = [];
    answer = () => ({ session: SESSION });
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", sess);
    vi.stubGlobal("location", loc);
    vi.stubGlobal("history", { state: null, replaceState: (_s: unknown, _t: string, url: string) => void (loc.hash = url.includes("#") ? url.slice(url.indexOf("#")) : "") });
    vi.stubGlobal("window", { dispatchEvent: () => true });
    vi.stubGlobal("Event", class {});
    vi.stubGlobal("navigator", { userAgent: UA.safari, platform: "iPhone", maxTouchPoints: 5 });
    vi.stubGlobal("confirm", () => true);
    globalThis.fetch = (async (url: string, init?: { body?: string }) => {
      exchanged.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify(answer(String(url))), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.fetch = real;
  });
  const client = () => import("../src/identity/account-client");

  it("start: remembers the state in this tab AND in the ten-minute localStorage copy, then goes to the Worker", async () => {
    const { startSignIn } = await client();
    await startSignIn("https://api.yachtdicelab.app");
    const state = sess.getItem("yachtlab.login.state")!;
    expect(state.length).toBeGreaterThanOrEqual(20);
    expect(JSON.parse(local.getItem("yachtlab.login.pending")!).state).toBe(state);
    expect(loc.assign).toHaveBeenCalledOnce();
    const to = new URL(loc.assign.mock.calls[0][0]);
    expect(to.origin + to.pathname).toBe("https://api.yachtdicelab.app/auth/google/start");
    expect(to.searchParams.get("ret")).toBe("https://yachtdicelab.app/");
    expect(to.searchParams.get("cs")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("start inside an embedded browser: nothing is sent, the player gets the reason (no age prompt, no Google error page)", async () => {
    vi.stubGlobal("navigator", { userAgent: UA.bare, platform: "iPhone", maxTouchPoints: 5 });
    vi.stubGlobal("confirm", () => { throw new Error("must not ask"); });
    const { startSignIn } = await client();
    await expect(startSignIn("https://api.yachtdicelab.app")).rejects.toMatchObject({ code: "IN_APP", message: IN_APP_LOGIN_MESSAGE });
    expect(loc.assign).not.toHaveBeenCalled();
    expect(sess.map.size + local.map.size).toBe(0);
  });

  it("start with sessionStorage blocked still works through the localStorage copy; both blocked says why", async () => {
    const { startSignIn } = await client();
    vi.stubGlobal("sessionStorage", { ...memory(), setItem: () => { throw new Error("blocked"); } });
    await startSignIn("https://api.yachtdicelab.app");
    expect(loc.assign).toHaveBeenCalledOnce();
    vi.stubGlobal("localStorage", { ...memory(), setItem: () => { throw new Error("blocked"); }, getItem: () => null, removeItem: () => undefined });
    await expect(startSignIn("https://api.yachtdicelab.app")).rejects.toMatchObject({ code: "STORAGE" });
  });

  it("return: the code is exchanged with the state of this tab, and the session is saved", async () => {
    const { completeSignIn, session } = await client();
    sess.setItem("yachtlab.login.state", "tab-state-" + "x".repeat(20));
    loc.hash = "#login=u_abc.def";
    expect(await completeSignIn("https://api.yachtdicelab.app")).toEqual({ ok: true, message: "로그인했어요." });
    expect(exchanged).toEqual([{ url: "https://api.yachtdicelab.app/api/auth/exchange", body: { code: "u_abc.def", clientState: "tab-state-" + "x".repeat(20) } }]); // D-1484: no cookie request until the cookie-capable Worker is live
    expect(session()).toBe(SESSION);
    expect(loc.hash).toBe("#profile");
    expect(sess.map.size).toBe(0);
    expect(local.getItem("yachtlab.login.pending")).toBeNull();
  });

  it("D-1482 cookie session: the server answers with who signed in, the page keeps only a secret-free marker and sends no Authorization header", async () => {
    const userId = "u_" + "a".repeat(22);
    answer = () => ({ session: null, cookie: true, userId });
    const { completeSignIn, session, authHeader } = await client();
    const { COOKIE_MARK, isCookieSession, setCookieSessionsLive } = await import("../src/identity/session-mode");
    setCookieSessionsLive(true);
    sess.setItem("yachtlab.login.state", "tab-state-" + "x".repeat(20));
    loc.hash = "#login=u_abc.def";
    expect(await completeSignIn("https://api.yachtdicelab.app")).toEqual({ ok: true, message: "로그인했어요." });
    expect(session()).toBe(`s1.${userId}.${COOKIE_MARK}`);
    expect(isCookieSession(session())).toBe(true);
    expect(authHeader()).toEqual({});
    expect(local.map.size ? JSON.stringify([...local.map.values()]) : "").not.toMatch(/b{20}/); // no token material stored
  });

  it("D-1484 the page asks for a cookie session only once the cookie-capable Worker is live; until then no credentials are sent", async () => {
    const { completeSignIn } = await client();
    const mode = await import("../src/identity/session-mode");
    expect(mode.credentialsFor("https://api.yachtdicelab.app")).toEqual({});
    sess.setItem("yachtlab.login.state", "tab-state-" + "x".repeat(20));
    loc.hash = "#login=u_abc.def";
    await completeSignIn("https://api.yachtdicelab.app");
    expect(exchanged).toEqual([{ url: "https://api.yachtdicelab.app/api/auth/exchange", body: { code: "u_abc.def", clientState: "tab-state-" + "x".repeat(20) } }]);
    mode.setCookieSessionsLive(true);
    expect(mode.credentialsFor("https://api.yachtdicelab.app")).toEqual({ credentials: "include" });
  });

  it("D-1482 other addresses (old github.io site, local) never ask for a cookie and keep the token", async () => {
    const { completeSignIn, session, authHeader } = await client();
    (await import("../src/identity/session-mode")).setCookieSessionsLive(true);
    loc.origin = "https://oyueo-mm.github.io";
    sess.setItem("yachtlab.login.state", "tab-state-" + "x".repeat(20));
    loc.hash = "#login=u_abc.def";
    expect(await completeSignIn("https://api.yachtdicelab.app")).toMatchObject({ ok: true });
    expect(exchanged).toEqual([{ url: "https://api.yachtdicelab.app/api/auth/exchange", body: { code: "u_abc.def", clientState: "tab-state-" + "x".repeat(20) } }]);
    expect(session()).toBe(SESSION);
    expect(authHeader()).toEqual({ authorization: "Bearer " + SESSION });
  });

  it("D-1482 an existing token session moves into the cookie once; a failed move keeps the token working", async () => {
    const { session, upgradeSessionToCookie } = await client();
    const { COOKIE_MARK, setCookieSessionsLive } = await import("../src/identity/session-mode");
    setCookieSessionsLive(true);
    local.setItem("yachtlab.session.v1", SESSION);
    answer = () => ({ ok: true });
    expect(await upgradeSessionToCookie("https://api.yachtdicelab.app")).toBe(true);
    expect(session()).toBe(`s1.${"u_" + "a".repeat(22)}.${COOKIE_MARK}`);
    expect(await upgradeSessionToCookie("https://api.yachtdicelab.app")).toBe(false); // already a cookie session
    local.setItem("yachtlab.session.v1", SESSION);
    globalThis.fetch = (async () => new Response("{}", { status: 400 })) as typeof fetch;
    expect(await upgradeSessionToCookie("https://api.yachtdicelab.app")).toBe(false);
    expect(session()).toBe(SESSION);
    expect(await upgradeSessionToCookie("https://x.hoho.workers.dev")).toBe(false); // not the official site
  });

  it("return in a NEW tab (no sessionStorage): the fresh localStorage copy finishes the sign-in; a stale one does not", async () => {
    const { completeSignIn, session } = await client();
    local.setItem("yachtlab.login.pending", JSON.stringify({ state: "kept-state-" + "y".repeat(20), at: Date.now() - 60_000 }));
    loc.hash = "#login=u_abc.def";
    expect((await completeSignIn("https://api.yachtdicelab.app"))?.ok).toBe(true);
    expect((exchanged[0] as { body: { clientState: string } }).body.clientState).toBe("kept-state-" + "y".repeat(20));
    expect(session()).toBe(SESSION);
    expect(local.getItem("yachtlab.login.pending")).toBeNull(); // used once

    exchanged.length = 0;
    local.setItem("yachtlab.login.pending", JSON.stringify({ state: "old-state-" + "z".repeat(20), at: Date.now() - 11 * 60_000 }));
    loc.hash = "#login=u_abc.def";
    const r = await completeSignIn("https://api.yachtdicelab.app");
    expect(r?.ok).toBe(false);
    expect(r?.message).toContain("오류 no-state");
    expect(exchanged).toEqual([]); // nothing is sent without this browser's own state
  });

  it("return without any state never calls the server", async () => {
    const { completeSignIn } = await client();
    loc.hash = "#login=u_abc.def";
    const r = await completeSignIn("https://api.yachtdicelab.app");
    expect(r).toMatchObject({ ok: false });
    expect(exchanged).toEqual([]);
  });

  it("a browser that cannot keep the session does not claim success", async () => {
    const { completeSignIn } = await client();
    sess.setItem("yachtlab.login.state", "tab-state-" + "x".repeat(20));
    const blocked = memory();
    blocked.setItem = (k: string, v: string) => { if (k === "yachtlab.session.v1") throw new Error("QuotaExceededError"); void v; };
    vi.stubGlobal("localStorage", blocked);
    loc.hash = "#login=u_abc.def";
    const r = await completeSignIn("https://api.yachtdicelab.app");
    expect(r?.ok).toBe(false);
    expect(r?.message).toContain("오류 storage");
  });

  it("each failure reason from the Worker has its own, actionable message", async () => {
    const { loginErrorMessage } = await client();
    expect(loginErrorMessage("cancelled")).toBe("로그인을 취소했어요.");
    expect(loginErrorMessage("state")).toMatch(/쿠키.*오류 state/);
    expect(loginErrorMessage("verify")).toContain("오류 verify");
    expect(loginErrorMessage("code")).toContain("오류 code");
    expect(loginErrorMessage("something-new")).toContain("오류 something-new");
    expect(loginErrorMessage("<script>")).not.toContain("script"); // only short lowercase codes are echoed
  });

  it("a Worker-side failure arrives as #login-error and clears the pending state", async () => {
    const { completeSignIn } = await client();
    local.setItem("yachtlab.login.pending", JSON.stringify({ state: "kept-state-" + "y".repeat(20), at: Date.now() }));
    loc.hash = "#login-error=state";
    const r = await completeSignIn("https://api.yachtdicelab.app");
    expect(r?.ok).toBe(false);
    expect(r?.message).toContain("오류 state");
    expect(local.getItem("yachtlab.login.pending")).toBeNull();
  });
});
