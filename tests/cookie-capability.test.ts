import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * D-1485: the page uses the cookie session only after the API has shown it answers credentialed requests (a credentialed
 * GET /healthz succeeds). A page deployed before the Worker must keep working with tokens (the 12-14 outage).
 */
const SITE = "https://yachtdicelab.app";
const API = "https://api.yachtdicelab.app";
function store() {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}
const mode = () => import("../src/identity/session-mode");
const ok = (): typeof fetch => (async () => new Response("{}", { status: 200 })) as typeof fetch;
const corsBlocked = (): typeof fetch => (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;

describe("쿠키 세션 기능 확인(프로브)", () => {
  let ls: ReturnType<typeof store>;
  beforeEach(() => {
    vi.resetModules();
    ls = store();
    vi.stubGlobal("localStorage", ls);
    vi.stubGlobal("location", { origin: SITE });
    vi.stubGlobal("navigator", { onLine: true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("프로브 전에는 자격 증명을 보내지 않고, 성공하면 켜진다", async () => {
    const m = await mode();
    expect(m.cookieSessionCapable(API)).toBe(false);
    expect(m.credentialsFor(API)).toEqual({});
    let seen: RequestInit | undefined;
    const fetcher = (async (_u: string, init?: RequestInit) => ((seen = init), new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    expect(await m.probeCookieSupport(API, fetcher)).toBe(true);
    expect(seen?.credentials).toBe("include");
    expect(m.cookieSessionCapable(API)).toBe(true);
    expect(m.credentialsFor(API)).toEqual({ credentials: "include" });
    expect(ls.map.get("yachtlab.cookiecap.v1")).toBe(API);
  });

  it("구버전 Worker(CORS로 막힘)나 오류 응답이면 켜지지 않고 기억도 지운다", async () => {
    const m = await mode();
    ls.setItem("yachtlab.cookiecap.v1", API);
    expect(await m.probeCookieSupport(API, corsBlocked())).toBe(false);
    expect(m.credentialsFor(API)).toEqual({});
    expect(ls.map.has("yachtlab.cookiecap.v1")).toBe(false);
    expect(await m.probeCookieSupport(API, (async () => new Response("no", { status: 404 })) as typeof fetch)).toBe(false);
  });

  it("다음 로드는 기억된 확인으로 바로 켜져 있고, 이후 프로브가 실패하면 꺼진다(롤백된 Worker)", async () => {
    ls.setItem("yachtlab.cookiecap.v1", API);
    const m = await mode();
    expect(m.cookieSessionCapable(API)).toBe(true); // before any probe returns
    await m.probeCookieSupport(API, corsBlocked());
    expect(m.cookieSessionCapable(API)).toBe(false);
  });

  it("오프라인 실패는 기억된 확인을 지우지 않는다", async () => {
    ls.setItem("yachtlab.cookiecap.v1", API);
    vi.stubGlobal("navigator", { onLine: false });
    const m = await mode();
    expect(await m.probeCookieSupport(API, corsBlocked())).toBe(false);
    expect(ls.map.get("yachtlab.cookiecap.v1")).toBe(API);
  });

  it("같은 사이트가 아니면(github.io·workers.dev·로컬) 프로브도 요청하지 않는다", async () => {
    const m = await mode();
    const fetcher = vi.fn(ok());
    vi.stubGlobal("location", { origin: "https://oyueo-mm.github.io" });
    expect(await m.probeCookieSupport(API, fetcher)).toBe(false);
    vi.stubGlobal("location", { origin: SITE });
    expect(await m.probeCookieSupport("https://x.hoho.workers.dev", fetcher)).toBe(false);
    expect(await m.probeCookieSupport(null, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    expect(m.cookieSessionEligible(API, SITE)).toBe(true);
    expect(m.cookieSessionEligible(API, "https://yachtdicelab.app.evil.com")).toBe(false);
  });

  it("다른 서버의 확인은 이 서버에 적용되지 않는다", async () => {
    ls.setItem("yachtlab.cookiecap.v1", "https://api.other.app");
    const m = await mode();
    expect(m.cookieSessionCapable(API)).toBe(false);
  });
});
