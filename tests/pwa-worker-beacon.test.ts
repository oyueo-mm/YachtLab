import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

/**
 * HTML-BEACON-1: the service worker must request the HTML entries like a page navigation. Cloudflare injects the Web
 * Analytics beacon only into responses for requests that accept text/html, and an injected response has no ETag. A copy
 * the worker fetched without that header lands in the browser's HTTP cache with the plain ETag, later navigations
 * revalidate to a 304 and reuse it, and the returning visitor never loads the beacon (measured on the live site, 12-15).
 */
function installRequests(failures = 0) {
  const source = readFileSync(new URL("../src/pwa-worker.js", import.meta.url), "utf8");
  const listeners: Record<string, (event: unknown) => void> = {};
  const captured: { url: string; init: { cache?: string; headers?: Record<string, string> } }[] = [];
  const sandbox = {
    BUILD: "test-build",
    ASSETS: ["assets/index-abc.js", "assets/index-abc.css", "ai/dp-values-abc.f64.gz", "icons/yachtdicelab.svg", "guide/index.html"],
    OPTIONAL_ASSETS: ["assets/ReviewPage-abc.js"],
    URL,
    Promise,
    Response: class {},
    self: {
      registration: { scope: "https://yachtdicelab.app/" },
      addEventListener: (type: string, fn: (event: unknown) => void) => { listeners[type] = fn; },
    },
    Request: class { constructor(public url: string, public init: { cache?: string; headers?: Record<string, string> } = {}) { captured.push({ url, init }); } },
    caches: { open: async () => ({ addAll: async () => { if (failures-- > 0) throw new TypeError("404"); } }), delete: async () => true, keys: async () => [], match: async () => undefined },
  };
  vm.runInNewContext(source, sandbox);
  let pending: Promise<unknown> = Promise.resolve();
  listeners.install({ waitUntil: (p: Promise<unknown>) => { pending = p; } });
  return pending.then(() => captured);
}

describe("service worker install requests (HTML-BEACON-1)", () => {
  it("asks for the HTML entries as documents so the analytics beacon is injected", async () => {
    const requests = await installRequests();
    const html = requests.filter((r) => r.url.endsWith("/index.html"));
    expect(html.map((r) => r.url).sort()).toEqual(["https://yachtdicelab.app/guide/index.html", "https://yachtdicelab.app/index.html"]);
    for (const r of html) {
      expect(r.init.headers?.Accept).toMatch(/^text\/html/);
      expect(r.init.cache).toBe("reload");
    }
  });
  it("leaves script and style assets with the default Accept header", async () => {
    const requests = await installRequests();
    for (const r of requests.filter((x) => /\.(js|css)$/.test(x.url))) expect(r.init.headers).toBeUndefined();
  });
  it("reuses the HTTP cache only for content-hashed files", async () => {
    const mode = new Map((await installRequests()).map((r) => [r.url.replace("https://yachtdicelab.app/", ""), r.init.cache]));
    expect(Object.fromEntries(mode)).toEqual({
      "index.html": "reload",
      "guide/index.html": "reload",
      "icons/yachtdicelab.svg": "reload",
      "assets/index-abc.js": "default",
      "assets/index-abc.css": "default",
      "ai/dp-values-abc.f64.gz": "default",
    });
  });
  it("tries once more from the network when a cached copy makes the install fail", async () => {
    const requests = await installRequests(1);
    const retry = requests.slice(requests.length / 2);
    expect(retry.length).toBe(requests.length / 2);
    expect(retry.every((r) => r.init.cache === "reload")).toBe(true);
  });
});
