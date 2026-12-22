import { describe, expect, it } from "vitest";
import { openJson, sealJson } from "../src/move/seal";
import { BACKUP_KEY, MOVED_KEY, applyItems, cameFromOldSite, collect, collectAll, isFreshProfile, destination, isMovableKey, parseMoveHash, runInbound, runOutbound, type FetchLike, type StorageLike } from "../src/move/transfer";

/**
 * DOMAIN-2 (D-694): the encrypted hand-over of saved data to the new origin — crypto, key rules, merge rules and
 * both directions of the redirect flow, against an in-memory server. No network.
 */
class Mem implements StorageLike {
  private m = new Map<string, string>();
  constructor(init: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(init)) this.m.set(k, v);
  }
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  all() {
    return Object.fromEntries(this.m);
  }
}

/** A fake game server: /api/move parks a blob once, /api/move/take hands it out once. */
function fakeServer(opts: { versionOk?: boolean; saveStatus?: number } = {}) {
  const parked = new Map<string, string>();
  const log: string[] = [];
  const fetcher: FetchLike = async (input, init) => {
    const url = new URL(input);
    log.push(url.pathname);
    if (url.pathname.endsWith("/version.json")) return { ok: opts.versionOk !== false, status: opts.versionOk === false ? 503 : 200, json: async () => ({}) };
    const body = init?.body ? JSON.parse(init.body) : {};
    if (url.pathname === "/api/move") {
      if (opts.saveStatus) return { ok: false, status: opts.saveStatus, json: async () => ({}) };
      const id = "A".repeat(21) + String(parked.size % 10);
      parked.set(id, body.blob);
      return { ok: true, status: 201, json: async () => ({ id }) };
    }
    if (url.pathname === "/api/move/take") {
      const blob = parked.get(body.id);
      parked.delete(body.id);
      return blob ? { ok: true, status: 200, json: async () => ({ blob }) } : { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetcher, parked, log };
}

const OLD = { origin: "https://oyueo-mm.github.io", pathname: "/YachtLab/", search: "", hash: "" };
const loc = (over: Partial<typeof OLD> = {}) => {
  const state = { ...OLD, ...over, replaced: null as string | null };
  return Object.assign(state, { replace(url: string) { state.replaced = url; } });
};

describe("seal: AES-GCM + gzip", () => {
  it("왕복하고, 서버에 가는 암호문에는 평문이 없으며, 키가 다르면 열리지 않는다", async () => {
    const value = { v: 1, items: { "yachtlab.guest.v1": "SECRET-GUEST-KEY-12345", big: "x".repeat(50_000) } };
    const { blob, key } = await sealJson(value);
    expect(blob).not.toContain("SECRET");
    expect(atob(blob.replace(/-/g, "+").replace(/_/g, "/").padEnd(blob.length + ((4 - (blob.length % 4)) % 4), "="))).not.toContain("SECRET-GUEST");
    expect(blob.length).toBeLessThan(5_000); // gzip: 50 KB of repeats shrinks
    expect(await openJson(blob, key)).toEqual(value);
    const other = await sealJson({ a: 1 });
    await expect(openJson(blob, other.key)).rejects.toThrow();
  });
  it("암호문이 바뀌면(변조) 열리지 않는다", async () => {
    const { blob, key } = await sealJson({ a: 1 });
    const flipped = blob.slice(0, 30) + (blob[30] === "A" ? "B" : "A") + blob.slice(31);
    await expect(openJson(flipped, key)).rejects.toThrow();
  });
});

describe("옮길 키 규칙", () => {
  it("yachtlab 접두사만, 관리자·로그인 세션·이사 기록은 제외", () => {
    for (const k of ["yachtlab.guest.v1", "yachtlab.records.v1", "yachtlab-config", "yachtlab.online.seats", "yachtlab.achievements.seen.first"]) expect(isMovableKey(k), k).toBe(true);
    for (const k of ["yachtlab.session.v1", "yachtlab.admin.v1", "yachtlab.admin.member.v1", "yachtlab.moved.v1", "yachtlab.login.state", "other-site", "yachtlabx", "yachtlab.", "yachtlab.a b"]) expect(isMovableKey(k), k).toBe(false);
  });
  it("collect는 같은 출처의 다른 사이트 키(github.io 공유)를 건드리지 않는다", () => {
    const s = new Mem({ "yachtlab.guest.v1": "g", "yachtlab.session.v1": "s", "someone-else.pref": "x", "yachtlab.admin.v1": "a" });
    expect(collect(s)).toEqual({ "yachtlab.guest.v1": "g" });
  });
});

describe("applyItems: 덮어쓰지 않는다", () => {
  it("없는 키만 쓰고, 값이 다른 키는 유지한 채 이사 전 값을 백업한다", () => {
    const s = new Mem({ "yachtlab.settings.v1": "new", "yachtlab.coach.v1": "same" });
    const r = applyItems(s, { "yachtlab.settings.v1": "old", "yachtlab.coach.v1": "same", "yachtlab.guest.v1": "g", "yachtlab.session.v1": "evil", "yachtlab.admin.x": "evil", other: "evil" });
    expect(r).toMatchObject({ written: 1, same: 1, conflicts: ["yachtlab.settings.v1"], failed: 0 });
    expect(s.getItem("yachtlab.settings.v1")).toBe("new");
    expect(s.getItem("yachtlab.guest.v1")).toBe("g");
    expect(s.getItem("yachtlab.session.v1")).toBeNull();
    expect(s.getItem("other")).toBeNull();
    expect(JSON.parse(s.getItem(BACKUP_KEY)!).items).toEqual({ "yachtlab.settings.v1": "old" });
  });
  it("저장소가 쓰기를 거부해도 멈추지 않는다", () => {
    const s = new Mem();
    s.setItem = () => { throw new Error("quota"); };
    expect(applyItems(s, { "yachtlab.guest.v1": "g" })).toMatchObject({ written: 0, failed: 1 });
  });
});

describe("주소 계산", () => {
  it("옛 기본 경로를 떼고 쿼리를 보존한다", () => {
    expect(destination("https://yachtdicelab.app/", "/YachtLab/", { pathname: "/YachtLab/", search: "?room=ABCDEF" })).toBe("https://yachtdicelab.app/?room=ABCDEF");
    expect(destination("https://yachtdicelab.app/", "/YachtLab/", { pathname: "/YachtLab/guide/", search: "" })).toBe("https://yachtdicelab.app/guide/");
  });
  it("#move= 조각만 인식한다", () => {
    expect(parseMoveHash("#move=" + "a".repeat(22) + "." + "b".repeat(43))).toEqual({ id: "a".repeat(22), key: "b".repeat(43) });
    for (const h of ["#online", "#move=short.key", "#move=" + "a".repeat(22) + "." + "b".repeat(42), ""]) expect(parseMoveHash(h)).toBeNull();
  });
});

describe("이사 전체 흐름", () => {
  const server = "https://api.yachtdicelab.app";
  const target = "https://yachtdicelab.app/";

  it("옛 출처 → 새 출처: 데이터가 옮겨지고 해시가 복원되며 키가 주소창에서 사라지고, 암호문은 1회만 받는다", async () => {
    const srv = fakeServer();
    const old = new Mem({ "yachtlab.guest.v1": JSON.stringify({ key: "K".repeat(43), createdAt: 1 }), "yachtlab.records.v1": "[1,2,3]", "yachtlab.session.v1": "s1.u_x.secret", "yachtlab.admin.v1": "x" });
    const from = loc({ search: "?room=ABCDEF", hash: "#online" });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: old, location: from, fetch: srv.fetcher })).toBe("moved");
    expect(from.replaced).toMatch(/^https:\/\/yachtdicelab\.app\/\?room=ABCDEF#move=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
    // the server saw ciphertext only
    const [blob] = [...srv.parked.values()];
    expect(blob).not.toContain("secret");
    expect(blob).not.toContain("guest");
    // 옛 데이터는 그대로
    expect(old.getItem("yachtlab.records.v1")).toBe("[1,2,3]");

    const fresh = new Mem();
    const to = new URL(from.replaced!);
    const calls: string[] = [];
    const history = { state: null as unknown, replaceState: (_s: unknown, _t: string, url: string) => void calls.push(url) };
    const result = await runInbound({ trusted: true, confirm: async () => false, server, storage: fresh, location: { pathname: to.pathname, search: to.search, hash: to.hash }, history, fetch: srv.fetcher });
    expect(result).toBe("applied");
    expect(calls[0]).toBe("/?room=ABCDEF"); // key removed from the address first
    expect(calls[1]).toBe("/?room=ABCDEF#online"); // original route restored
    expect(fresh.getItem("yachtlab.records.v1")).toBe("[1,2,3]");
    expect(fresh.getItem("yachtlab.guest.v1")).toContain("KKKK");
    expect(fresh.getItem("yachtlab.session.v1")).toBeNull(); // sign-in is not moved
    expect(fresh.getItem("yachtlab.admin.v1")).toBeNull();
    expect(JSON.parse(fresh.getItem(MOVED_KEY)!).written).toBe(2);
    // second use of the same link: gone, nothing written
    const again = new Mem();
    expect(await runInbound({ trusted: true, confirm: async () => false, server, storage: again, location: { pathname: to.pathname, search: to.search, hash: to.hash }, history, fetch: srv.fetcher })).toBe("gone");
    expect(again.length).toBe(0);
  });

  it("저장된 데이터가 없으면 서버를 쓰지 않고 해시를 유지한 채 이동한다", async () => {
    const srv = fakeServer();
    const from = loc({ hash: "#home" });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "other-site": "x" }), location: from, fetch: srv.fetcher })).toBe("moved");
    expect(from.replaced).toBe("https://yachtdicelab.app/#home");
    expect(srv.log).toEqual(["/version.json"]);
  });

  it("새 사이트가 응답하지 않거나 서버가 거부하면 이동하지 않는다(옛 앱 계속 사용)", async () => {
    const data = { "yachtlab.guest.v1": "g" };
    const a = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem(data), location: a, fetch: fakeServer({ versionOk: false }).fetcher })).toBe("stay");
    expect(a.replaced).toBeNull();
    const b = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem(data), location: b, fetch: fakeServer({ saveStatus: 503 }).fetcher })).toBe("stay");
    expect(b.replaced).toBeNull();
    expect(await runOutbound({ server: null, target, base: "/YachtLab/", storage: new Mem(data), location: loc(), fetch: fakeServer().fetcher })).toBe("stay");
    const c = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem(data), location: c, fetch: async () => { throw new Error("offline"); } })).toBe("stay");
  });

  it("방금 돌아온 로그인(#login=)은 옛 출처에서 끝내도록 이동하지 않는다", async () => {
    const l = loc({ hash: "#login=u_abc.def" });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "g" }), location: l, fetch: fakeServer().fetcher })).toBe("stay");
  });

  it("이미 새 출처이면 이동하지 않는다", async () => {
    const l = loc({ origin: "https://yachtdicelab.app", pathname: "/" });
    expect(await runOutbound({ server, target, base: "/", storage: new Mem({ "yachtlab.guest.v1": "g" }), location: l, fetch: fakeServer().fetcher })).toBe("stay");
  });

  it("조작된 암호문·잘못된 키는 아무것도 쓰지 않는다", async () => {
    const srv = fakeServer();
    const { blob } = await sealJson({ v: 1, items: { "yachtlab.guest.v1": "evil" } });
    srv.parked.set("B".repeat(22), blob);
    const s = new Mem();
    const history = { state: null, replaceState: () => undefined };
    const r = await runInbound({ trusted: true, confirm: async () => false, server, storage: s, location: { pathname: "/", search: "", hash: "#move=" + "B".repeat(22) + "." + "c".repeat(43) }, history, fetch: srv.fetcher });
    expect(r).toBe("failed");
    expect(s.length).toBe(0);
  });

  it("B1: 옛 주소에서 온 것이 아닌 링크는 사용자가 허락해야 적용되고, 거절하면 서버에서 받지도 않는다", async () => {
    const srv = fakeServer();
    const id = "C".repeat(22);
    const sealed = await sealJson({ v: 1, at: Date.now(), from: "https://evil.example", hash: "", items: { "yachtlab.guest.v1": "attacker" } });
    srv.parked.set(id, sealed.blob);
    const hash = "#move=" + id + "." + sealed.key;
    const history = { state: null, replaceState: () => undefined };
    const s1 = new Mem();
    let asked = 0;
    const declined = await runInbound({ trusted: false, confirm: async () => (asked++, false), server, storage: s1, location: { pathname: "/", search: "", hash }, history, fetch: srv.fetcher });
    expect(declined).toBe("declined");
    expect(asked).toBe(1);
    expect(s1.length).toBe(0);
    expect(srv.log).not.toContain("/api/move/take");
    const s2 = new Mem();
    const accepted = await runInbound({ trusted: false, confirm: async () => true, server, storage: s2, location: { pathname: "/", search: "", hash }, history, fetch: srv.fetcher });
    expect(accepted).toBe("applied");
    expect(s2.getItem("yachtlab.guest.v1")).toBe("attacker");
  });

  it("B1: 믿는 경로(옛 주소에서 이동)는 묻지 않는다", async () => {
    const srv = fakeServer();
    const sealed = await sealJson({ v: 1, at: Date.now(), from: "x", hash: "", items: { "yachtlab.records.v1": "[]" } });
    srv.parked.set("E".repeat(22), sealed.blob);
    const s = new Mem();
    const r = await runInbound({ trusted: true, confirm: async () => { throw new Error("must not ask"); }, server, storage: s, location: { pathname: "/", search: "", hash: "#move=" + "E".repeat(22) + "." + sealed.key }, history: { state: null, replaceState: () => undefined }, fetch: srv.fetcher });
    expect(r).toBe("applied");
  });

  it("이동 직전에 beforeLeave가 한 번 불린다(전체 주소를 리퍼러로 보내기 위함)", async () => {
    const srv = fakeServer();
    let n = 0;
    const l = loc({ hash: "#home" });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.records.v1": "[1]" }), location: l, fetch: srv.fetcher, beforeLeave: () => void n++ })).toBe("moved");
    expect(n).toBe(1);
    const stay = loc({ hash: "#home" });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.records.v1": "[1]" }), location: stay, fetch: fakeServer({ saveStatus: 503 }).fetcher, beforeLeave: () => void n++ })).toBe("stay");
    expect(n).toBe(1);
  });

  it("B1: 옛 주소는 남이 준 #move= 링크를 새 주소로 전달하지 않는다", async () => {
    const srv = fakeServer();
    const link = "#move=" + "F".repeat(22) + "." + "g".repeat(43);
    const empty = loc({ hash: link });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem(), location: empty, fetch: srv.fetcher })).toBe("moved");
    expect(empty.replaced).toBe("https://yachtdicelab.app/");
    const some = loc({ hash: link });
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.records.v1": "[1]" }), location: some, fetch: srv.fetcher })).toBe("moved");
    expect(some.replaced).toMatch(/^https:\/\/yachtdicelab\.app\/#move=/);
    expect(some.replaced).not.toContain("F".repeat(22));
  });

  it("B1: cameFromOldSite — 옛 출처만 믿고, 리퍼러가 없거나 다른 곳이면 믿지 않는다", () => {
    expect(cameFromOldSite("https://oyueo-mm.github.io/YachtLab/", "https://yachtdicelab.app")).toBe(true);
    expect(cameFromOldSite("https://oyueo-mm.github.io/YachtLab/?room=ABCDEF", "https://yachtdicelab.app")).toBe(true);
    expect(cameFromOldSite("https://oyueo-mm.github.io/", "https://yachtdicelab.app")).toBe(false); // origin only: ask
    expect(cameFromOldSite("https://oyueo-mm.github.io/Other/", "https://yachtdicelab.app")).toBe(false); // another repo of the account
    expect(cameFromOldSite("https://oyueo-mm.github.io/YachtLabEvil/", "https://yachtdicelab.app")).toBe(false);
    expect(cameFromOldSite("https://oyueo-mm.github.io/YachtLab/../Other/", "https://yachtdicelab.app")).toBe(false);
    expect(cameFromOldSite("", "https://yachtdicelab.app")).toBe(false);
    expect(cameFromOldSite("https://evil.example/", "https://yachtdicelab.app")).toBe(false);
    expect(cameFromOldSite("https://oyueo-mm.github.io.evil.example/", "https://yachtdicelab.app")).toBe(false);
    expect(cameFromOldSite("https://yachtdicelab.app/", "https://yachtdicelab.app")).toBe(false);
    expect(cameFromOldSite("http://127.0.0.1:5173/", "http://localhost:5173")).toBe(true);
    expect(cameFromOldSite("http://127.0.0.1:5173/", "https://yachtdicelab.app")).toBe(false);
  });

  it("데이터 보존: 새 주소에서 먼저 만들어진 빈 손님 정체성은 옛 주소의 실제 지갑 키로 교체되고, 교체된 값은 백업에 남는다", async () => {
    const srv = fakeServer();
    const oldGuest = JSON.stringify({ key: "O".repeat(43), createdAt: 1_700_000_000_000 });
    const newGuest = JSON.stringify({ key: "N".repeat(43), createdAt: 1_796_000_000_000 });
    const old = new Mem({ "yachtlab.guest.v1": oldGuest, "yachtlab.records.v1": '[{"recordId":"d_1"}]', "yachtlab.settings.v1": '{"sound":false}' });
    const from = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: old, location: from, fetch: srv.fetcher })).toBe("moved");
    const to = new URL(from.replaced!);
    const fresh = new Mem({ "yachtlab.guest.v1": newGuest, "yachtlab.settings.v1": '{"sound":true}', "yachtlab.visited.v1": "1" });
    expect(isFreshProfile(fresh)).toBe(true);
    const r = await runInbound({ trusted: true, confirm: async () => false, server, storage: fresh, location: { pathname: to.pathname, search: to.search, hash: to.hash }, history: { state: null, replaceState: () => undefined }, fetch: srv.fetcher });
    expect(r).toBe("applied");
    expect(fresh.getItem("yachtlab.guest.v1")).toBe(oldGuest);
    expect(fresh.getItem("yachtlab.settings.v1")).toBe('{"sound":false}');
    expect(fresh.getItem("yachtlab.visited.v1")).toBe("1");
    const backup = JSON.parse(fresh.getItem(BACKUP_KEY)!);
    expect(backup.replaced["yachtlab.guest.v1"]).toBe(newGuest);
    expect(backup.replaced["yachtlab.settings.v1"]).toBe('{"sound":true}');
  });

  it("데이터 보존: 새 주소에 이미 기록이 있으면 덮어쓰지 않고, 옛 값을 백업에 보관한다", async () => {
    const srv = fakeServer();
    const old = new Mem({ "yachtlab.guest.v1": "OLD", "yachtlab.records.v1": '[{"recordId":"d_1"}]' });
    const from = loc();
    await runOutbound({ server, target, base: "/YachtLab/", storage: old, location: from, fetch: srv.fetcher });
    const to = new URL(from.replaced!);
    const played = new Mem({ "yachtlab.guest.v1": "NEW", "yachtlab.records.v1": '[{"recordId":"d_9"}]' });
    expect(isFreshProfile(played)).toBe(false);
    await runInbound({ trusted: true, confirm: async () => false, server, storage: played, location: { pathname: to.pathname, search: to.search, hash: to.hash }, history: { state: null, replaceState: () => undefined }, fetch: srv.fetcher });
    expect(played.getItem("yachtlab.guest.v1")).toBe("NEW");
    expect(JSON.parse(played.getItem(BACKUP_KEY)!).items["yachtlab.guest.v1"]).toBe("OLD");
  });

  it("데이터 보존: 확인을 거친 비신뢰 링크는 빈 브라우저라도 기존 값을 교체하지 않는다", async () => {
    const srv = fakeServer();
    const sealed = await sealJson({ v: 1, at: Date.now(), from: "x", hash: "", items: { "yachtlab.guest.v1": "FROM-LINK" } });
    srv.parked.set("H".repeat(22), sealed.blob);
    const mine = new Mem({ "yachtlab.guest.v1": "MINE" });
    await runInbound({ trusted: false, confirm: async () => true, server, storage: mine, location: { pathname: "/", search: "", hash: "#move=" + "H".repeat(22) + "." + sealed.key }, history: { state: null, replaceState: () => undefined }, fetch: srv.fetcher });
    expect(mine.getItem("yachtlab.guest.v1")).toBe("MINE");
  });

  it("데이터 보존: 일부를 실을 수 없으면(너무 큰 값 등) 이동하지 않고 옛 주소에 남는다(부분 복사 금지)", async () => {
    const srv = fakeServer();
    const big = new Mem({ "yachtlab.guest.v1": "g", "yachtlab.records.v1": "x".repeat(1_600_000) });
    expect(collectAll(big).skipped).toEqual(["yachtlab.records.v1"]);
    const l = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: big, location: l, fetch: srv.fetcher })).toBe("stay");
    expect(l.replaced).toBeNull();
    expect(srv.log).toEqual(["/version.json"]); // nothing was parked
  });
});

describe("저장한 기보(IndexedDB)의 이사", () => {
  const server = "https://api.yachtdicelab.app";
  const target = "https://yachtdicelab.app/";
  const rowsOf = (n: number, pad = 0) => Array.from({ length: n }, (_, i) => ({ metadata: { id: `r${i}`, name: "기보 " + i }, pad: "p".repeat(pad) }));
  const inboundOf = async (srv: ReturnType<typeof fakeServer>, to: URL, storage: Mem, write: (rows: { replays: unknown[]; multi: unknown[] }) => Promise<{ written: number; same: number; invalid: number }>) =>
    runInbound({ trusted: true, confirm: async () => false, server, storage, location: { pathname: to.pathname, search: to.search, hash: to.hash }, history: { state: null, replaceState: () => undefined }, fetch: srv.fetcher, writeReplays: write });

  it("13칸 기보(YachtLab-13-v1)도 같은 부분에 실려 12칸 기보와 섞이지 않고 옮겨진다", async () => {
    const srv = fakeServer();
    const from = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "OLD" }), location: from, fetch: srv.fetcher, readReplays: async () => ({ replays: rowsOf(1), multi: [{ metadata: { id: "m1" } }], t13: [{ metadata: { id: "t1" } }, { metadata: { id: "t2" } }] }) })).toBe("moved");
    const got: { replays: unknown[]; multi: unknown[]; t13?: unknown[] }[] = [];
    expect(await inboundOf(srv, new URL(from.replaced!), new Mem(), async (rows) => (got.push(rows), { written: 4, same: 0, invalid: 0 }))).toBe("applied");
    expect(got[0].replays).toEqual(rowsOf(1));
    expect(got[0].multi).toEqual([{ metadata: { id: "m1" } }]);
    expect(got[0].t13).toEqual([{ metadata: { id: "t1" } }, { metadata: { id: "t2" } }]);
  });

  it("기보와 다인전 기보가 암호화된 부분으로 함께 옮겨지고 새 출처에서 저장된다", async () => {
    const srv = fakeServer();
    const old = new Mem({ "yachtlab.guest.v1": "OLD" });
    const from = loc();
    const outcome = await runOutbound({ server, target, base: "/YachtLab/", storage: old, location: from, fetch: srv.fetcher, readReplays: async () => ({ replays: rowsOf(3), multi: [{ metadata: { id: "m1" } }] }) });
    expect(outcome).toBe("moved");
    expect(srv.log.filter((p) => p === "/api/move")).toHaveLength(2); // one part + the main blob
    expect([...srv.parked.values()].join("")).not.toContain("기보");
    const got: { replays: unknown[]; multi: unknown[] }[] = [];
    const fresh = new Mem();
    expect(await inboundOf(srv, new URL(from.replaced!), fresh, async (rows) => (got.push(rows), { written: 4, same: 0, invalid: 0 }))).toBe("applied");
    expect(got[0].replays).toEqual(rowsOf(3));
    expect(got[0].multi).toEqual([{ metadata: { id: "m1" } }]);
    expect(fresh.getItem("yachtlab.guest.v1")).toBe("OLD");
    expect(JSON.parse(fresh.getItem(MOVED_KEY)!)).toMatchObject({ replays: 4 });
    expect(srv.parked.size).toBe(0); // everything taken once
  });

  it("localStorage 항목이 없고 기보만 있어도 이사한다", async () => {
    const srv = fakeServer();
    const from = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem(), location: from, fetch: srv.fetcher, readReplays: async () => ({ replays: rowsOf(1), multi: [] }) })).toBe("moved");
    expect(from.replaced).toContain("#move=");
  });

  it("너무 크면 여러 부분으로 나눠 같은 키로 올리고, 모두 도착한다", async () => {
    const srv = fakeServer();
    // incompressible filler, so each part really is large
    const noise = () => Array.from({ length: 120_000 }, () => Math.random().toString(36).slice(2, 8)).join("");
    const rows = Array.from({ length: 4 }, (_, i) => ({ metadata: { id: "big" + i }, noise: noise() }));
    const from = loc();
    expect(await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "g" }), location: from, fetch: srv.fetcher, readReplays: async () => ({ replays: rows, multi: [] }) })).toBe("moved");
    expect(srv.log.filter((p) => p === "/api/move").length).toBeGreaterThan(2);
    for (const blob of srv.parked.values()) expect(blob.length).toBeLessThanOrEqual(900_000);
    let received: unknown[] = [];
    await inboundOf(srv, new URL(from.replaced!), new Mem(), async (r) => ((received = r.replays), { written: r.replays.length, same: 0, invalid: 0 }));
    expect(received).toEqual(rows);
  });

  it("부분 복사 금지: 기보를 읽지 못하거나, 한 부분이라도 올리지 못하거나, 한 기보가 너무 크면 이동하지 않는다", async () => {
    for (const mode of ["read-error", "save-fail", "too-large"] as const) {
      const srv = fakeServer({ saveStatus: mode === "save-fail" ? 503 : undefined });
      const noise = Array.from({ length: 400_000 }, () => Math.random().toString(36).slice(2, 8)).join("");
      const l = loc();
      const outcome = await runOutbound({
        server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "g" }), location: l, fetch: srv.fetcher,
        readReplays: async () => {
          if (mode === "read-error") throw new Error("IDB blocked");
          return { replays: mode === "too-large" ? [{ metadata: { id: "huge" }, noise }] : rowsOf(1), multi: [] };
        },
      });
      expect(outcome, mode).toBe("stay");
      expect(l.replaced, mode).toBeNull();
    }
  });

  it("한 부분이 사라지거나 저장에 실패해도 필수 데이터는 적용되고 실패가 기록된다", async () => {
    const srv = fakeServer();
    const from = loc();
    await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "OLD" }), location: from, fetch: srv.fetcher, readReplays: async () => ({ replays: rowsOf(2), multi: [] }) });
    const partId = [...srv.parked.keys()][0];
    srv.parked.delete(partId); // the part is gone (expired)
    const fresh = new Mem();
    expect(await inboundOf(srv, new URL(from.replaced!), fresh, async () => ({ written: 0, same: 0, invalid: 0 }))).toBe("applied");
    expect(fresh.getItem("yachtlab.guest.v1")).toBe("OLD");
    expect(JSON.parse(fresh.getItem(MOVED_KEY)!)).toMatchObject({ replaysFailed: true });
  });

  it("기보 쓰기가 던져도 이사 자체는 끝나고(옛 주소에 기보가 남아 있음) 실패가 기록된다", async () => {
    const srv = fakeServer();
    const from = loc();
    await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "OLD" }), location: from, fetch: srv.fetcher, readReplays: async () => ({ replays: rowsOf(1), multi: [] }) });
    const fresh = new Mem();
    expect(await inboundOf(srv, new URL(from.replaced!), fresh, async () => { throw new Error("quota"); })).toBe("applied");
    expect(JSON.parse(fresh.getItem(MOVED_KEY)!)).toMatchObject({ replays: 0, replaysFailed: true });
  });

  it("두 번째 이사도 첫 백업을 지우지 않고 합친다", () => {
    const store = new Mem({ "yachtlab.settings.v1": "NEW", "yachtlab.guest.v1": "NEW-G" });
    applyItems(store, { "yachtlab.settings.v1": "OLD1" });
    applyItems(store, { "yachtlab.guest.v1": "OLD2" }, { preferIncoming: true });
    const backup = JSON.parse(store.getItem(BACKUP_KEY)!);
    expect(backup.items).toEqual({ "yachtlab.settings.v1": "OLD1" });
    expect(backup.replaced).toEqual({ "yachtlab.guest.v1": "NEW-G" });
    applyItems(store, { "yachtlab.settings.v1": "OLD3" });
    expect(JSON.parse(store.getItem(BACKUP_KEY)!).replaced).toEqual({ "yachtlab.guest.v1": "NEW-G" }); // the first move's replaced value survives
  });

  it("기보가 없으면 예전과 같이 한 덩어리만 올린다", async () => {
    const srv = fakeServer();
    await runOutbound({ server, target, base: "/YachtLab/", storage: new Mem({ "yachtlab.guest.v1": "g" }), location: loc(), fetch: srv.fetcher, readReplays: async () => ({ replays: [], multi: [] }) });
    expect(srv.log.filter((p) => p === "/api/move")).toHaveLength(1);
  });
});
