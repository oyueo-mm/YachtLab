import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Login availability must survive a transient failure (e.g. right after a domain change) instead of caching "not ready". */
describe("signInAvailable", () => {
  const real = globalThis.fetch;
  beforeEach(() => {
    vi.resetModules();
    (globalThis as { localStorage?: unknown }).localStorage ??= { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    (globalThis as { window?: unknown }).window ??= { dispatchEvent: () => true };
    (globalThis as { Event?: unknown }).Event ??= class {};
  });
  afterEach(() => {
    globalThis.fetch = real;
  });
  const ok = (google: boolean) => new Response(JSON.stringify({ google }), { status: 200, headers: { "content-type": "application/json" } });
  const noWait = async () => undefined;

  it("일시적인 네트워크 실패는 재시도해 성공하면 true를 돌려준다", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls < 3) throw new TypeError("net::ERR_FAILED");
      return ok(true);
    }) as typeof fetch;
    const { signInAvailable } = await import("../src/identity/account-client");
    expect(await signInAvailable("https://api.example.test", noWait)).toBe(true);
    expect(calls).toBe(3);
  });

  it("끝내 실패하면 false지만 캐시하지 않아 다음 호출에서 다시 묻는다", async () => {
    let calls = 0;
    let up = false;
    globalThis.fetch = (async () => {
      calls += 1;
      if (!up) throw new TypeError("net::ERR_FAILED");
      return ok(true);
    }) as typeof fetch;
    const { signInAvailable } = await import("../src/identity/account-client");
    expect(await signInAvailable("https://api.example.test", noWait)).toBe(false);
    expect(calls).toBe(3);
    up = true;
    expect(await signInAvailable("https://api.example.test", noWait)).toBe(true);
  });

  it("서버의 명확한 답(google:false)은 캐시한다", async () => {
    let calls = 0;
    globalThis.fetch = (async () => (calls++, ok(false))) as typeof fetch;
    const { signInAvailable } = await import("../src/identity/account-client");
    expect(await signInAvailable("https://api.example.test", noWait)).toBe(false);
    expect(await signInAvailable("https://api.example.test", noWait)).toBe(false);
    expect(calls).toBe(1);
  });

  it("서버 주소가 없으면 묻지 않는다", async () => {
    const { signInAvailable } = await import("../src/identity/account-client");
    expect(await signInAvailable(null, noWait)).toBe(false);
  });

  it("signInStatus: 끝내 실패하면 unreachable(준비 중 아님)이고 캐시하지 않는다", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("net::ERR_BLOCKED_BY_CLIENT");
    }) as typeof fetch;
    const { signInStatus } = await import("../src/identity/account-client");
    expect(await signInStatus("https://api.example.test", noWait)).toBe("unreachable");
    globalThis.fetch = (async () => ok(false)) as typeof fetch;
    expect(await signInStatus("https://api.example.test", noWait)).toBe("off");
    globalThis.fetch = (async () => ok(true)) as typeof fetch;
    expect(await signInStatus("https://api.example.test", noWait)).toBe("off"); // a definite answer stays cached
  });
});
