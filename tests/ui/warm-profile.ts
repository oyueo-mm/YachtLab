import { test as base, chromium, expect, type BrowserContext } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { returningVisitorState } from "./visitor";

/**
 * DEVOPS-7: a browser profile that survives from test to test inside one worker.
 *
 * Why: the v5 analysis model builds a 149 MB probability bank into the browser's origin-private storage the first
 * time it is needed (src/product-ai/runtime.ts). Playwright's default context is a brand-new profile per test, so
 * every review test paid the whole build again (12 s on a quiet machine, 28-45 s on a loaded CI shard, right at the
 * 45 s test limit) and the two parallel workers fought over CPU and memory while doing it. That was the main cause of
 * the first-run failures in review-bug2, and its CPU/memory use starved neighbouring specs (replay, ghost-rooms ...).
 *
 * What this keeps and what it resets: the profile keeps only the bank file. Before each test everything else (local and
 * session storage, IndexedDB, caches, cookies, other origin-private files) is wiped and the returning-visitor state is
 * written again, so a test sees a normal returning browser with a cold review cache. The bank itself is still built
 * once per worker by the first test that needs it, with the real product code, and verified by the same checksum
 * path the product uses when it reads it back.
 *
 * Use it only in specs that need the product model but not its cold start. Specs that check the preparing screen,
 * the cancel path or the one-time build (tests/ui/product-ai.spec.ts) keep the ordinary fixtures.
 */
const KEEP_OPFS = "yachtlab-product-ai";

async function reset(context: BrowserContext, origin: string, base: string) {
  for (const page of context.pages()) await page.close().catch(() => undefined);
  await context.clearCookies();
  const page = await context.newPage();
  try {
    // A static file of the app, so no app code runs while the storage is reset.
    await page.goto(new URL("robots.txt", base).href);
    const state = returningVisitorState(origin).origins[0].localStorage;
    await page.evaluate(async ({ keep, entries }) => {
      localStorage.clear();
      sessionStorage.clear();
      for (const db of await indexedDB.databases()) if (db.name) await new Promise((resolve) => { const r = indexedDB.deleteDatabase(db.name!); r.onsuccess = r.onerror = r.onblocked = () => resolve(null); });
      for (const key of await caches.keys()) await caches.delete(key);
      const root = await navigator.storage.getDirectory();
      for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) if (name !== keep) await root.removeEntry(name, { recursive: true });
      for (const { name, value } of entries) localStorage.setItem(name, value);
    }, { keep: KEEP_OPFS, entries: state });
  } finally {
    await page.close();
  }
}

export const test = base.extend<object, { profile: BrowserContext }>({
  profile: [async ({}, use, workerInfo) => {
    const dir = await mkdtemp(path.join(tmpdir(), "yachtlab-profile-"));
    const project = workerInfo.project.use;
    const context = await chromium.launchPersistentContext(dir, {
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
      headless: true,
      baseURL: project.baseURL,
      viewport: project.viewport ?? undefined,
      userAgent: project.userAgent,
      deviceScaleFactor: project.deviceScaleFactor,
      isMobile: project.isMobile,
      hasTouch: project.hasTouch,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await use(context);
    await context.close();
    await rm(dir, { recursive: true, force: true });
  }, { scope: "worker" }],
  context: async ({ profile, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    await reset(profile, origin, baseURL!);
    await use(profile);
  },
  page: async ({ context }, use, testInfo) => {
    const page = await context.newPage();
    await use(page);
    // Playwright's own failure screenshot does not cover a context it did not create.
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach("screenshot", { body: await page.screenshot().catch(() => Buffer.alloc(0)), contentType: "image/png" });
    }
    await page.close().catch(() => undefined);
  },
});
export { expect };
