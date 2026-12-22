import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sealJson, openJson } from "../src/move/seal";
import { applyItems, collectAll, isMovableKey, type StorageLike } from "../src/move/transfer";

/**
 * DOMAIN-2 data-preservation guard: every browser storage key the app can write must be classified on purpose.
 * A new `yachtlab.*` key moves to the new address automatically; a key that would NOT move must be listed here with
 * the reason, so nobody loses data to a typo in a key name.
 */
const NOT_MOVED: Record<string, string> = {
  "yachtlab.session.v1": "sign-in session: a link must never plant a session; one Google sign-in after the move (account data is on the server)",
  "yachtlab.login.state": "sign-in handshake state, lives in sessionStorage and is only valid for one redirect",
  "yachtlab.login.pending": "sign-in handshake state copy in localStorage (IOS-AUTH-1), valid for ten minutes and removed on first use",
  "yachtlab.moved.v1": "the move's own note",
  "yachtlab.moved.backup.v1": "the move's own backup",
};
const NOT_MOVED_PREFIX = ["yachtlab.admin."]; // the admin console (kept on its own host) and its sessionStorage

/** IndexedDB databases the app opens: each is moved (with the move's replay parts) or explained here. */
const IDB_MOVED = ["YachtLabReplays", "YachtLabMultiReplays"];
const IDB_NOT_MOVED: Record<string, string> = {
  YachtLabReview: "recomputable analysis cache of finished games; rebuilt on demand, holds no player-authored data",
  "yachtlab-dice-stills": "shop dice thumbnails rendered from the catalog and keyed by build id (D-1271); rebuilt on demand, no player data",
  YachtLab13Replays: "13칸 기보(YachtLab-13-v1, 기능 플래그 ?rule13 뒤, D-1580 ③). 기기 이사 연결은 13칸 전적·기록 통합 단계에서 함께 한다(후속). 그때까지는 기보 JSON 내보내기로 옮길 수 있다",
  "yachtlab-board-floors": "baked board floor bitmaps keyed by build id (D-1271); rebuilt on demand, no player data",
};

function walk(dir: string, out: string[] = []) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}
/** Every "yachtlab.x" / "yachtlab-x" string literal in a file that touches browser storage (a superset of the real keys). */
function storageLiterals(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of walk("src")) {
    const text = readFileSync(file, "utf8");
    if (!/(local|session)Storage|\bstorage\./.test(text)) continue;
    for (const m of text.matchAll(/(["'`])(yachtlab[.-][A-Za-z0-9][A-Za-z0-9._:-]*)\1/g)) found.set(m[2], file);
  }
  return found;
}

describe("브라우저 저장소 키 목록과 이사 대상", () => {
  const literals = storageLiterals();
  it("앱이 쓰는 저장소 키가 충분히 모였다(검색이 깨지지 않았는지)", () => {
    expect(literals.size).toBeGreaterThan(40);
    for (const key of ["yachtlab.guest.v1", "yachtlab.records.v1", "yachtlab.solo-records.v1", "yachtlab.local-records.v1", "yachtlab.settings.v1", "yachtlab.offline.queue.v1", "yachtlab-daily-archive"]) expect(literals.has(key), key).toBe(true);
  });
  it("모든 키는 이사 대상이거나, 이사하지 않는 이유가 목록에 적혀 있다", () => {
    const unexplained: string[] = [];
    for (const [key, file] of literals) {
      if (isMovableKey(key)) continue;
      if (key in NOT_MOVED || NOT_MOVED_PREFIX.some((p) => key.startsWith(p))) continue;
      unexplained.push(`${key} (${file})`);
    }
    expect(unexplained).toEqual([]);
  });
  it("접두사로 붙는 키(계정·소유자별)도 이사 대상 모양이다", () => {
    for (const prefix of ["yachtlab.achievements.seen.", "yachtlab.loadout-presets.v1:", "yachtlab.draw.pending:"]) expect(isMovableKey(prefix + "u_Ab12-cd34"), prefix).toBe(true);
  });
});

describe("IndexedDB 데이터베이스와 이사 대상", () => {
  const opened = new Map<string, string>();
  for (const file of walk("src")) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/indexedDB\.open\(\s*(["'`])([A-Za-z0-9_-]+)\1/g)) opened.set(m[2], file);
  }
  it("앱이 여는 모든 IndexedDB는 이사하거나 이사하지 않는 이유가 적혀 있다", () => {
    expect(opened.size).toBeGreaterThanOrEqual(3);
    const unexplained = [...opened].filter(([name]) => !IDB_MOVED.includes(name) && !(name in IDB_NOT_MOVED)).map(([n, f]) => `${n} (${f})`);
    expect(unexplained).toEqual([]);
  });
  it("이사하는 기보 저장소는 이사 코드의 이름·버전·저장소 정의와 앱 저장소 모듈이 같다", () => {
    const mover = readFileSync("src/move/replays.ts", "utf8");
    for (const [name, file] of [["YachtLabReplays", "src/replay-storage.ts"], ["YachtLabMultiReplays", "src/multi-replay-storage.ts"]] as const) {
      expect(mover).toContain(`"${name}"`);
      const app = readFileSync(file, "utf8");
      expect(app).toMatch(new RegExp(`indexedDB\\.open\\(\\s*"${name}",\\s*1\\)`));
      expect(app).toContain('createObjectStore("replays", { keyPath: "metadata.id" })');
    }
    expect(mover).toContain('createObjectStore(STORE, { keyPath: "metadata.id" })');
    expect(mover).toContain("indexedDB.open(name, 1)");
  });
});

describe("전체 프로필 왕복", () => {
  class Mem implements StorageLike {
    private m = new Map<string, string>();
    get length() { return this.m.size; }
    key(i: number) { return [...this.m.keys()][i] ?? null; }
    getItem(k: string) { return this.m.get(k) ?? null; }
    setItem(k: string, v: string) { this.m.set(k, v); }
    entries() { return Object.fromEntries(this.m); }
  }
  it("모든 이사 대상 키의 값이 새 저장소에 그대로 도착하고, 이사하지 않는 키는 도착하지 않는다", async () => {
    const old = new Mem();
    const expected: Record<string, string> = {};
    let n = 0;
    for (const key of [...storageLiterals().keys()].sort()) {
      const value = JSON.stringify({ key, n: ++n, text: "값 ✓ " + "x".repeat(200) });
      old.setItem(key, value);
      if (isMovableKey(key)) expected[key] = value;
    }
    // a heavy player: 500 device records and 1000 solo records
    const records = JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ recordId: "d_" + i, score: 200 + (i % 90), card: Array.from({ length: 12 }, (_, c) => c * 3), name: "요트러" + i, startedAt: 1_700_000_000_000 + i })));
    old.setItem("yachtlab.records.v1", records);
    expected["yachtlab.records.v1"] = records;
    const { items, skipped } = collectAll(old);
    expect(skipped).toEqual([]);
    expect(items).toEqual(expected);
    // through the real seal (encrypt → decrypt) and apply
    const sealed = await sealJson({ v: 1, items });
    expect(sealed.blob.length).toBeLessThan(900_000);
    const opened = (await openJson(sealed.blob, sealed.key)) as { items: Record<string, string> };
    const fresh = new Mem();
    const applied = applyItems(fresh, opened.items);
    expect(applied.failed).toBe(0);
    expect(fresh.entries()).toEqual(expected);
  });
});
