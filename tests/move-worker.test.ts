import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { returnUrl } from "../worker/src/accounts-api";
import { DatabaseSync } from "node:sqlite";
import { MOVE_MAX_BLOB, MOVE_MAX_ROWS, MOVE_PER_CLIENT, MOVE_TTL_MS, migrateMove, saveMove, takeMove } from "../worker/src/move";

/**
 * DOMAIN-2: the Worker side of the move to yachtdicelab.app, in the real Workers runtime (wrangler dev --local):
 * the one-time ciphertext box (/api/move), a sign-in that returns to the origin that started it (`ret`, D-692), and
 * the admin console staying on its own host (ADMIN_HOST, D-693).
 */
const OLD = "http://127.0.0.1:5173";
const NEW = "https://yachtdicelab.app";
let worker: LocalWorker;
let idp: FakeIdp;
beforeAll(async () => {
  idp = await startFakeIdp();
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: `${OLD},${NEW}`,
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    AUTH_SECRET: "s".repeat(40),
    APP_URL: OLD + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer,
    ADMIN_HOST: "admin.example.test",
  });
}, 120_000);
afterAll(async () => {
  await worker?.stop();
  idp?.close();
});

const BLOB = "A".repeat(80);
let ip = 0;
const post = (path: string, body: unknown, origin: string | null = OLD) =>
  fetch(worker.url + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "10.1.0." + (++ip % 250), ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });

describe("/api/move: 일회용 암호문 보관함", () => {
  it("출처가 없거나 허용되지 않으면 거부한다", async () => {
    expect((await post("/api/move", { blob: BLOB }, null)).status).toBe(403);
    expect((await post("/api/move", { blob: BLOB }, "https://evil.example")).status).toBe(403);
    expect((await post("/api/move/take", { id: "A".repeat(22) }, "https://evil.example")).status).toBe(403);
  });
  it("보관하면 id를 주고, 한 번만 꺼낼 수 있으며 CORS는 요청 출처에만 열린다", async () => {
    const saved = await post("/api/move", { blob: BLOB }, NEW);
    expect(saved.status).toBe(201);
    expect(saved.headers.get("access-control-allow-origin")).toBe(NEW);
    const { id, ttlMs } = (await saved.json()) as { id: string; ttlMs: number };
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(ttlMs).toBe(MOVE_TTL_MS);
    const taken = await post("/api/move/take", { id }, NEW);
    expect(taken.status).toBe(200);
    expect(taken.headers.get("cache-control")).toBe("no-store");
    expect(await taken.json()).toEqual({ blob: BLOB });
    const again = await post("/api/move/take", { id }, NEW);
    expect(again.status).toBe(404);
    expect(((await again.json()) as { error: { code: string } }).error.code).toBe("MOVE_GONE");
  });
  it("잘못된 입력은 400이고 아무것도 보관하지 않는다", async () => {
    for (const body of [{}, { blob: "short" }, { blob: "!".repeat(80) }, { blob: 12 }]) expect((await post("/api/move", body)).status).toBe(400);
    expect((await post("/api/move/take", { id: "short" })).status).toBe(400);
    expect((await post("/api/move/take", {})).status).toBe(400);
    const big = await fetch(worker.url + "/api/move", { method: "POST", headers: { origin: OLD, "content-type": "application/json" }, body: JSON.stringify({ blob: "A".repeat(MOVE_MAX_BLOB + 10) }) });
    expect(big.status).toBe(400);
  });
  it("조회·목록용 GET 경로는 없다", async () => {
    for (const path of ["/api/move", "/api/move/take", "/api/move/" + "A".repeat(22)]) expect((await fetch(worker.url + path, { headers: { origin: OLD } })).status).not.toBe(200);
  });
  it("분당 저장 한도(10회)를 넘으면 429, 한 발신자가 동시에 맡길 수 있는 수(5)를 넘으면 503", async () => {
    // The Worker counts per fixed one-minute window (floor(now / 60 s)). Twelve requests that straddle a window edge
    // see the counter reset and the last two get 201 instead of 429 (CI flake, 12-15). Start the run just after an edge
    // so every request lands in one window; the limit and the assertions are unchanged.
    const toNextWindow = 60_000 - (Date.now() % 60_000);
    if (toNextWindow < 15_000) await new Promise((r) => setTimeout(r, toNextWindow + 50));
    const same = { "cf-connecting-ip": "10.9.9.9", origin: OLD, "content-type": "application/json" };
    const save = async () => fetch(worker.url + "/api/move", { method: "POST", headers: same, body: JSON.stringify({ blob: BLOB }) });
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await save();
      codes.push(r.status);
      if (r.status === 201) await fetch(worker.url + "/api/move/take", { method: "POST", headers: { ...same, "cf-connecting-ip": "10.9.9.10" }, body: JSON.stringify({ id: ((await r.json()) as { id: string }).id }) }); // empty the box again
    }
    expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  }, 45_000);
  it("한 발신자가 보관함을 채워도 다른 발신자는 계속 맡길 수 있다", async () => {
    const as = (ip: string) => ({ "cf-connecting-ip": ip, origin: OLD, "content-type": "application/json" });
    const save = (ip: string) => fetch(worker.url + "/api/move", { method: "POST", headers: as(ip), body: JSON.stringify({ blob: BLOB }) });
    const flood: number[] = [];
    for (let i = 0; i < MOVE_PER_CLIENT + 2; i++) flood.push((await save("10.7.7.7")).status);
    expect(flood.slice(0, MOVE_PER_CLIENT).every((c) => c === 201)).toBe(true);
    expect(flood.slice(MOVE_PER_CLIENT)).toEqual([503, 503]);
    expect((await save("10.7.7.8")).status).toBe(201);
  });
});

describe("보관함 단위 규칙", () => {
  /** The same SQL dialect the Durable Object uses, in memory. */
  function memory() {
    const db = new DatabaseSync(":memory:");
    return {
      db,
      exec(query: string, ...b: unknown[]) {
        const stmt = db.prepare(query);
        const rows = /^\s*(SELECT|PRAGMA)/i.test(query) ? (stmt.all(...(b as never[])) as Record<string, unknown>[]) : (stmt.run(...(b as never[])), []);
        return { toArray: () => rows };
      },
      count: () => Number((db.prepare("SELECT COUNT(*) AS n FROM move_box").get() as { n: number }).n),
      owned: (c: string) => Number((db.prepare("SELECT COUNT(*) AS n FROM move_box WHERE client = ?").get(c) as { n: number }).n),
    };
  }
  it("만료된 암호문은 꺼낼 수 없고, 꺼내면 만료 여부와 상관없이 지워진다", () => {
    const sql = memory();
    migrateMove(sql);
    const id = saveMove(sql, BLOB, 1_000, "a")!;
    expect(takeMove(sql, id, 1_000 + MOVE_TTL_MS)).toBeNull();
    expect(sql.count()).toBe(0);
    const id2 = saveMove(sql, BLOB, 1_000, "a")!;
    expect(takeMove(sql, id2, 1_000 + MOVE_TTL_MS - 1)).toBe(BLOB);
    expect(takeMove(sql, id2, 1_001)).toBeNull();
  });
  it("한 발신자는 동시에 MOVE_PER_CLIENT개까지, 그 뒤는 거절(만료되면 다시 가능)", () => {
    const sql = memory();
    migrateMove(sql);
    for (let i = 0; i < MOVE_PER_CLIENT; i++) expect(saveMove(sql, BLOB, 1_000 + i, "flood")).not.toBeNull();
    expect(saveMove(sql, BLOB, 2_000, "flood")).toBeNull();
    expect(saveMove(sql, BLOB, 2_000, "other")).not.toBeNull();
    expect(saveMove(sql, BLOB, 1_000 + MOVE_TTL_MS + MOVE_PER_CLIENT + 1, "flood")).not.toBeNull();
  });
  it("전체가 가득 차면 가장 많이 맡긴 발신자의 가장 오래된 행을 비워 새 발신자를 받는다", () => {
    const sql = memory();
    migrateMove(sql);
    const attackers = Math.ceil(MOVE_MAX_ROWS / MOVE_PER_CLIENT);
    for (let a = 0; a < attackers; a++) for (let i = 0; i < MOVE_PER_CLIENT; i++) expect(saveMove(sql, BLOB, 1_000 + a * 10 + i, "atk" + a)).not.toBeNull();
    expect(sql.count()).toBe(MOVE_MAX_ROWS);
    const legit = saveMove(sql, BLOB, 5_000, "legit");
    expect(legit).not.toBeNull();
    expect(sql.count()).toBe(MOVE_MAX_ROWS);
    expect(takeMove(sql, legit!, 5_001)).toBe(BLOB);
    expect(Math.max(...Array.from({ length: attackers }, (_, a) => sql.owned("atk" + a)))).toBe(MOVE_PER_CLIENT);
    // never exceeds the cap however long the flood goes on
    for (let n = 0; n < 50; n++) saveMove(sql, BLOB, 6_000 + n, "late" + (n % 7));
    expect(sql.count()).toBeLessThanOrEqual(MOVE_MAX_ROWS);
  });
  it("옛 스키마(client 열 없음)에서도 마이그레이션이 한 번만 열을 더하고, 다시 실행해도 안전하다", () => {
    const sql = memory();
    sql.db.exec("CREATE TABLE move_box (id TEXT PRIMARY KEY, blob TEXT NOT NULL, expires_at INTEGER NOT NULL)");
    sql.db.exec("INSERT INTO move_box VALUES ('old', 'x', 99999999999)");
    migrateMove(sql);
    migrateMove(sql);
    expect(sql.owned("")).toBe(1);
  });
});

describe("로그인 ret (D-692)", () => {
  it("허용 출처의 단순 경로만 인정한다", () => {
    const origins = [OLD, NEW];
    expect(returnUrl(NEW + "/", origins)).toBe(NEW + "/");
    expect(returnUrl(OLD + "/YachtLab/", origins)).toBe(OLD + "/YachtLab/");
    for (const bad of [null, "", "https://evil.example/", NEW + "/?x=1", NEW + "/#a", NEW + "/a/../../b/", "https://user:pw@yachtdicelab.app/", "javascript:alert(1)", NEW + "//evil.example/", NEW + "/%2e%2e/", "https://yachtdicelab.app.evil.example/", NEW + "/" + "a/".repeat(10)]) expect(returnUrl(bad, origins), String(bad)).toBeNull();
  });

  async function start(ret: string | null) {
    idp.next("ret-" + ++ip);
    const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("client-state-" + ip))).toString("base64url");
    const res = await fetch(worker.url + "/auth/google/start?cs=" + hash + (ret === null ? "" : "&ret=" + encodeURIComponent(ret)), { redirect: "manual", headers: { "cf-connecting-ip": "10.2.0." + (ip % 250) } });
    expect(res.status).toBe(302);
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const auth = await fetch(res.headers.get("location")!, { redirect: "manual" });
    const back = await fetch(auth.headers.get("location")!, { redirect: "manual", headers: { cookie } });
    return back.headers.get("location")!;
  }
  it("허용된 새 출처로 돌아온다", async () => {
    expect(await start(NEW + "/")).toMatch(/^https:\/\/yachtdicelab\.app\/#login=/);
  });
  it("ret이 없거나 허용되지 않으면 APP_URL로 돌아온다(열린 리디렉션 없음)", async () => {
    for (const ret of [null, "https://evil.example/", "https://yachtdicelab.app.evil.example/", NEW + "/?next=https://evil.example"]) expect(await start(ret), String(ret)).toMatch(/^http:\/\/127\.0\.0\.1:5173\/YachtLab\/#login=/);
  });
});

describe("관리자 호스트 (D-693)", () => {
  it("ADMIN_HOST와 다른 호스트에서는 관리자 화면·API가 404", async () => {
    for (const path of ["/admin/", "/admin/assets/x.js", "/api/admin/session", "/api/admin/metrics"]) {
      const r = await fetch(worker.url + path, { headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } });
      expect(r.status, path).toBe(404);
    }
  });
  it("게임 API는 영향이 없다", async () => {
    expect((await fetch(worker.url + "/healthz")).status).toBe(200);
  });
});
