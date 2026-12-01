import { expect, test, type Browser } from "@playwright/test";
import { readFileSync } from "node:fs";
import { sealJson } from "../../src/move/seal";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * DOMAIN-2 (D-694): the page that receives a handed-over `#move=` link takes the old origin's saved data BEFORE the
 * app starts. The two origins here are 127.0.0.1:5173 (old) and localhost:5173 (new): different origins, so separate
 * localStorage, exactly like github.io and yachtdicelab.app. The server is the real Worker under wrangler dev.
 */
const OLD = "http://127.0.0.1:5173";
const NEW = "http://localhost:5173";
let worker: LocalWorker;
test.beforeAll(async () => {
  worker = await startLocalWorker({ ALLOWED_ORIGINS: `${OLD},${NEW}` });
});
test.afterAll(async () => {
  await worker?.stop();
});

const GUEST = JSON.stringify({ key: "G".repeat(43), createdAt: 1700000000000 });
async function park(items: Record<string, string>, hash = "#online") {
  const sealed = await sealJson({ v: 1, at: Date.now(), from: OLD, hash, items });
  const res = await fetch(worker.url + "/api/move", { method: "POST", headers: { origin: OLD, "content-type": "application/json" }, body: JSON.stringify({ blob: sealed.blob }) });
  expect(res.status).toBe(201);
  return { id: ((await res.json()) as { id: string }).id, key: sealed.key };
}
/** A replay-bearing hand-over: replays travel in sealed "parts" under the same key; the main blob lists them. */
async function parkWithReplays(items: Record<string, string>, replays: unknown[], multi: unknown[]) {
  const post = async (blob: string) => {
    const res = await fetch(worker.url + "/api/move", { method: "POST", headers: { origin: OLD, "content-type": "application/json" }, body: JSON.stringify({ blob }) });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const first = await sealJson({ v: 1, rows: [...replays.map((row) => ({ k: "r", row })), ...multi.map((row) => ({ k: "m", row }))] });
  const partId = await post(first.blob);
  const main = await sealJson({ v: 1, at: Date.now(), from: OLD, hash: "", items, parts: [partId] }, first.key);
  return { id: await post(main.blob), key: main.key };
}
const fresh = (browser: Browser) => browser.newContext({ storageState: { cookies: [], origins: [] }, reducedMotion: "reduce" });
const open = (id: string, key: string, extra = "") => `${NEW}/YachtLab/?online-server=${encodeURIComponent(worker.url)}${extra}#move=${id}.${key}`;

test("새 출처가 #move= 데이터를 앱 시작 전에 받아 저장하고 주소창에서 키를 지운다", async ({ browser }) => {
  const { id, key } = await park({ "yachtlab.guest.v1": GUEST, "yachtlab.records.v1": '[{"id":"d_1"}]', "yachtlab.session.v1": "s1.u_evil.evil", "yachtlab.admin.v1": "x" });
  const ctx = await fresh(browser);
  const page = await ctx.newPage();
  await page.goto(open(id, key), { referer: OLD + "/YachtLab/" });
  await expect(page.locator("#root")).not.toBeEmpty();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("yachtlab.moved.v1"))).not.toBeNull();
  const stored = await page.evaluate(() => ({ guest: localStorage.getItem("yachtlab.guest.v1"), records: localStorage.getItem("yachtlab.records.v1"), session: localStorage.getItem("yachtlab.session.v1"), admin: localStorage.getItem("yachtlab.admin.v1"), url: location.href }));
  expect(stored.guest).toBe(GUEST); // the moved guest identity, not a freshly minted one
  expect(stored.records).toBe('[{"id":"d_1"}]');
  expect(stored.session).toBeNull(); // a link never plants a sign-in
  expect(stored.admin).toBeNull();
  expect(stored.url).not.toContain("move=");
  expect(stored.url).toContain("#online"); // the page the old origin was on
  // a second click on the same link finds nothing and changes nothing
  const other = await (await fresh(browser)).newPage();
  await other.goto(open(id, key), { referer: OLD + "/YachtLab/" });
  await expect(other.locator("#root")).not.toBeEmpty();
  expect(await other.evaluate(() => localStorage.getItem("yachtlab.records.v1"))).toBeNull();
  await ctx.close();
});

test("이미 데이터가 있는 새 출처는 덮어쓰지 않고 이사 전 값을 백업한다", async ({ browser }) => {
  const { id, key } = await park({ "yachtlab.settings.v1": '{"from":"old"}', "yachtlab.records.v1": "[1]" });
  const ctx = await fresh(browser);
  await ctx.addInitScript(() => {
    // a browser that already has games (so it is not a "fresh profile", which the old address's identity replaces)
    if (!localStorage.getItem("yachtlab.settings.v1")) {
      localStorage.setItem("yachtlab.settings.v1", '{"from":"new"}');
      localStorage.setItem("yachtlab.records.v1", '[{"id":"new_1"}]');
    }
  });
  const page = await ctx.newPage();
  await page.goto(open(id, key), { referer: OLD + "/YachtLab/" });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("yachtlab.moved.v1"))).not.toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.settings.v1"))).toBe('{"from":"new"}');
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.records.v1"))).toBe('[{"id":"new_1"}]'); // kept, the old list is in the backup
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("yachtlab.moved.backup.v1")))!).items).toEqual({ "yachtlab.settings.v1": '{"from":"old"}', "yachtlab.records.v1": "[1]" });
  await ctx.close();
});

test("키가 틀리거나 없는 링크여도 앱은 정상적으로 시작한다", async ({ browser }) => {
  const { id } = await park({ "yachtlab.records.v1": "[1]" });
  const ctx = await fresh(browser);
  const page = await ctx.newPage();
  await page.goto(open(id, "z".repeat(43)), { referer: OLD + "/YachtLab/" });
  await expect(page.locator("#root")).not.toBeEmpty();
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.records.v1"))).toBeNull();
  expect(page.url()).not.toContain("move=");
  await ctx.close();
});

test("B1: 옛 주소에서 온 것이 아닌 링크는 묻고, 건너뛰면 아무것도 쓰지 않고, 가져오기를 눌러야 적용된다", async ({ browser }) => {
  const forged = await park({ "yachtlab.guest.v1": GUEST });
  const ctx = await fresh(browser);
  const page = await ctx.newPage();
  await page.goto(open(forged.id, forged.key)); // no referrer: someone sent this link
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "건너뛰기" }).click();
  await expect(page.locator("#root")).not.toBeEmpty();
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.guest.v1"))).not.toBe(GUEST); // not the link's key
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.moved.v1"))).toBeNull();
  await ctx.close();

  const again = await park({ "yachtlab.guest.v1": GUEST });
  const ctx2 = await fresh(browser);
  const page2 = await ctx2.newPage();
  await page2.goto(open(again.id, again.key));
  await page2.getByRole("dialog").getByRole("button", { name: "가져오기" }).click();
  await expect.poll(() => page2.evaluate(() => localStorage.getItem("yachtlab.guest.v1"))).toBe(GUEST);
  await ctx2.close();
});

test("저장한 기보가 새 출처의 IndexedDB로 옮겨지고, 이미 있는 기보는 덮어쓰지 않는다", async ({ browser }) => {
  const base = JSON.parse(readFileSync("tests/fixtures/saved-replay.json", "utf8")) as { metadata: { id: string; name: string } };
  const a = { ...base, metadata: { ...base.metadata, id: "fixture-replay-A", name: "옛 주소 기보 A" } };
  const b = { ...base, metadata: { ...base.metadata, id: "fixture-replay-B", name: "옛 주소 기보 B" } };
  const { id, key } = await parkWithReplays({ "yachtlab.guest.v1": GUEST }, [a, b], []);
  const ctx = await fresh(browser);
  // the new origin already has a replay with the same id as A, under a different name
  await ctx.addInitScript((seed) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const open = indexedDB.open("YachtLabReplays", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("replays", { keyPath: "metadata.id" });
    open.onsuccess = () => open.result.transaction("replays", "readwrite").objectStore("replays").put(seed);
  }, { ...a, metadata: { ...a.metadata, name: "새 주소에 이미 있던 기보" } });
  const page = await ctx.newPage();
  await page.goto(open(id, key), { referer: OLD + "/YachtLab/" });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("yachtlab.moved.v1"))).not.toBeNull();
  const note = JSON.parse((await page.evaluate(() => localStorage.getItem("yachtlab.moved.v1")))!);
  expect(note, JSON.stringify(note)).not.toHaveProperty("replaysFailed");
  const names = await page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open("YachtLabReplays", 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const all = req.result.transaction("replays", "readonly").objectStore("replays").getAll();
          all.onsuccess = () => resolve((all.result as { metadata: { name: string } }[]).map((r) => r.metadata.name).sort());
        };
      }),
  );
  expect(names).toEqual(["새 주소에 이미 있던 기보", "옛 주소 기보 B"]);
  await ctx.close();
});
