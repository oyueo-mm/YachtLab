import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLocalWorker, type LocalWorker } from "./helpers/wrangler";
import { startFakeIdp, type FakeIdp } from "./helpers/fake-idp";
import { returnUrl } from "../worker/src/accounts-api";
import { MOVE_MAX_BLOB, MOVE_TTL_MS, saveMove, takeMove } from "../worker/src/move";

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
  it("분당 저장 한도(10회)를 넘으면 429", async () => {
    const same = { "cf-connecting-ip": "10.9.9.9", origin: OLD, "content-type": "application/json" };
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await fetch(worker.url + "/api/move", { method: "POST", headers: same, body: JSON.stringify({ blob: BLOB }) })).status);
    expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe("보관함 단위 규칙", () => {
  const rows = new Map<string, { blob: string; expires_at: number }>();
  const sql = {
    exec(query: string, ...b: unknown[]) {
      if (query.startsWith("DELETE FROM move_box WHERE expires_at")) {
        for (const [k, v] of rows) if (v.expires_at <= (b[0] as number)) rows.delete(k);
      } else if (query.startsWith("SELECT COUNT")) return { toArray: () => [{ n: rows.size }] };
      else if (query.startsWith("INSERT")) rows.set(b[0] as string, { blob: b[1] as string, expires_at: b[2] as number });
      else if (query.startsWith("SELECT blob")) return { toArray: () => (rows.has(b[0] as string) ? [rows.get(b[0] as string)!] : []) };
      else if (query.startsWith("DELETE FROM move_box WHERE id")) rows.delete(b[0] as string);
      return { toArray: () => [] };
    },
  };
  it("만료된 암호문은 꺼낼 수 없고, 꺼내면 만료 여부와 상관없이 지워진다", () => {
    const id = saveMove(sql, BLOB, 1_000)!;
    expect(takeMove(sql, id, 1_000 + MOVE_TTL_MS)).toBeNull();
    expect(rows.size).toBe(0);
    const id2 = saveMove(sql, BLOB, 1_000)!;
    expect(takeMove(sql, id2, 1_000 + MOVE_TTL_MS - 1)).toBe(BLOB);
    expect(takeMove(sql, id2, 1_001)).toBeNull();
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
