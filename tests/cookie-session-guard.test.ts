import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {}, env: {} }));
// The worker entry needs Cloudflare types the root tsconfig does not load, so it is imported by a computed path.
const entry = "../worker/src/index";
const { default: worker } = (await import(/* @vite-ignore */ entry)) as { default: { fetch(request: Request, env: never): Promise<Response> } };
import { SOCKET_TOKEN } from "../worker/src/socket-token";

/**
 * D-1482: the HttpOnly session cookie must not open a cross-site request forgery hole. A state-changing request that carries only
 * the cookie (no Authorization header) must name an allowed page in Origin; reads and bearer requests are not affected.
 */
// Anything past the guard needs Durable Objects; this stub makes every such access throw, which tells us "the guard let it through".
const gone = { idFromName: () => { throw new Error("PAST_GUARD"); }, get: () => { throw new Error("PAST_GUARD"); } };
const env = { ALLOWED_ORIGINS: "https://oyueo-mm.github.io,https://yachtdicelab.app", AUTH_SECRET: "k".repeat(40), DIRECTORY: gone, USERS: gone, ROOMS: gone, HUB: gone } as never;
const COOKIE = "__Host-yl_sess=s1.u_" + "a".repeat(22) + "." + "b".repeat(43);
const call = (method: string, headers: Record<string, string>, path = "/api/me/logout") => worker.fetch(new Request("https://api.yachtdicelab.app" + path, { method, headers }), env);

describe("쿠키 세션 CSRF 가드 (D-1482)", () => {
  it("쿠키만 실은 쓰기 요청은 Origin이 없거나 허용 목록 밖이면 403 ORIGIN", async () => {
    for (const origin of [undefined, "https://evil.example", "https://evil.yachtdicelab.app", "https://yachtdicelab.app.evil.com", "null"]) {
      for (const method of ["POST", "PUT", "DELETE"]) {
        const res = await call(method, { cookie: COOKIE, ...(origin ? { origin } : {}) });
        expect(res.status, `${method} ${origin}`).toBe(403);
        expect(((await res.json()) as { error: { code: string } }).error.code).toBe("ORIGIN");
        expect(res.headers.get("access-control-allow-origin")).toBeNull();
      }
    }
  });

  it("허용된 페이지, Authorization 토큰, 읽기 요청은 이 가드에 걸리지 않는다", async () => {
    const guarded = async (p: Promise<Response>) => {
      try {
        const res = await p;
        return res.status === 403 && ((await res.json()) as { error?: { code?: string } }).error?.code === "ORIGIN";
      } catch {
        return false; // got as far as the Durable Objects
      }
    };
    expect(await guarded(call("POST", { cookie: COOKIE, origin: "https://yachtdicelab.app" }))).toBe(false);
    expect(await guarded(call("POST", { cookie: COOKIE, authorization: "Bearer x" }))).toBe(false);
    expect(await guarded(call("GET", { cookie: COOKIE }, "/api/me"))).toBe(false);
    expect(await guarded(call("POST", {}))).toBe(false); // no cookie at all: the route decides, not the guard
  });

  it("CORS: 허용된 출처에는 자격 증명 허용과 그 출처 그대로만 돌려주고 * 는 쓰지 않는다", async () => {
    const pre = await call("OPTIONS", { origin: "https://yachtdicelab.app", "access-control-request-method": "POST" });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe("https://yachtdicelab.app");
    expect(pre.headers.get("access-control-allow-credentials")).toBe("true");
    const denied = await call("OPTIONS", { origin: "https://evil.example" });
    expect(denied.status).toBe(403);
    expect(denied.headers.get("access-control-allow-credentials")).toBeNull();
    const answer = await call("POST", { cookie: COOKIE, origin: "https://evil.example" });
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("소켓 토큰 모양은 세션(s1.)과 겹치지 않는다", () => {
    expect(SOCKET_TOKEN.test("s1.u_" + "a".repeat(22) + "." + "b".repeat(43))).toBe(false);
  });
});
