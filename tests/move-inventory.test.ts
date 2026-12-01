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
  "yachtlab.moved.v1": "the move's own note",
  "yachtlab.moved.backup.v1": "the move's own backup",
};
const NOT_MOVED_PREFIX = ["yachtlab.admin."]; // the admin console (kept on its own host) and its sessionStorage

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
