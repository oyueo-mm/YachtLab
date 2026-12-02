import { describe, expect, it } from "vitest";
import { sameKey, LAB_KEY_MIN, LAB_MAX_SEATS } from "../worker/src/lab/shared";
import { prefixed } from "../src/testlab/isolation";
import { LOOK_PRESETS, buildLook, seeded } from "../src/testlab/looks";
import { buildReport } from "../src/testlab/diagnostics";
import { labPrefix, LAB_STORAGE_ROOT } from "../src/testlab/mode";
import { sanitizeLook, GUEST_LOOK } from "../src/economy/live/catalog";
import { routes, labTools } from "../src/routes";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/** A minimal in-memory Storage (the browser object the lab seat pages get a prefixed view of). */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  [name: string]: unknown;
}

describe("TEST-LAB: lab key comparison", () => {
  it("accepts the same key and rejects every other (length, prefix, empty)", async () => {
    const key = "k".repeat(LAB_KEY_MIN);
    expect(await sameKey(key, key)).toBe(true);
    expect(await sameKey(key + "x", key)).toBe(false);
    expect(await sameKey(key.slice(0, -1), key)).toBe(false);
    expect(await sameKey("", key)).toBe(false);
    expect(await sameKey("K".repeat(LAB_KEY_MIN), key)).toBe(false);
  });
  it("keeps a small seat cap on the server", () => expect(LAB_MAX_SEATS).toBeLessThanOrEqual(8));
});

describe("TEST-LAB: seat page storage isolation", () => {
  it("reads and writes only its own prefix and never touches the real keys", () => {
    const real = new MemoryStorage();
    real.setItem("yachtlab.online.seats", "REAL");
    real.setItem("yachtlab.session", "REAL-SESSION");
    const a = prefixed(real, labPrefix("lab12345", 1));
    const b = prefixed(real, labPrefix("lab12345", 2));
    expect(a.getItem("yachtlab.online.seats")).toBeNull();
    expect(a.getItem("yachtlab.session")).toBeNull();
    a.setItem("yachtlab.online.seats", "A");
    b.setItem("yachtlab.online.seats", "B");
    expect(a.getItem("yachtlab.online.seats")).toBe("A");
    expect(b.getItem("yachtlab.online.seats")).toBe("B");
    expect(real.getItem("yachtlab.online.seats")).toBe("REAL");
    expect(a.length).toBe(1);
    expect(a.key(0)).toBe("yachtlab.online.seats");
    a.removeItem("yachtlab.online.seats");
    expect(a.getItem("yachtlab.online.seats")).toBeNull();
    expect(b.getItem("yachtlab.online.seats")).toBe("B");
    b.clear();
    expect(b.length).toBe(0);
    expect(real.getItem("yachtlab.session")).toBe("REAL-SESSION");
  });
  it("every lab key starts with the root the console clears", () => expect(labPrefix("abcdefgh", 3).startsWith(LAB_STORAGE_ROOT)).toBe(true));
});

describe("TEST-LAB: looks", () => {
  it("presets produce looks the server's sanitizer accepts unchanged in shape, and a seed reproduces a look", () => {
    expect(buildLook("default")).toBeNull();
    for (const { id } of LOOK_PRESETS) {
      if (id === "default") continue;
      const look = buildLook(id, seeded(42))!;
      const clean = sanitizeLook(look);
      expect(clean.emotes.length + clean.chats.length).toBeGreaterThan(0);
      expect(clean.dice).toBe(look.dice);
      expect(clean.board).toBe(look.board);
      expect(clean).not.toEqual(GUEST_LOOK);
      expect(buildLook(id, seeded(42))).toEqual(look);
    }
    expect(buildLook("random", seeded(1))).not.toEqual(buildLook("random", seeded(2)));
  });
});

describe("TEST-LAB: diagnostics report", () => {
  it("carries the steps and public state, and nothing that looks like a credential", () => {
    const report = buildReport({
      at: 1_700_000_000_000,
      build: "abc-123",
      page: { width: 412, height: 915, dpr: 2.6, orientation: "portrait-primary", userAgent: "UA" },
      lab: { server: "lab.example", code: "ABC234", mode: "simultaneous", timeoutMs: 120000, seats: [{ slot: 1, name: "테스터1", look: "default", lookSeed: 7 }], spectators: [] },
      size: "내 화면 그대로",
      frames: [{ slot: 1, width: 412, height: 860 }],
      snapshots: [{ slot: 1, snap: { status: "online", view: null, lobby: null, spectate: { allow: {}, active: true, key: "WATCH-KEY-SHOULD-NOT-LEAK-0123", spectators: 0, max: 5, sid: "SID" }, online: [], fatal: null, auto: false } }],
      trail: [
        { at: 1, slot: 0, kind: "op", detail: "연구실 시작" },
        { at: 2, slot: 1, kind: "view", detail: "v3 playing r1" },
      ],
    });
    const text = JSON.stringify(report);
    expect(report.steps).toHaveLength(1);
    expect(report.events[0]).toContain("view");
    expect(text).not.toContain("WATCH-KEY-SHOULD-NOT-LEAK");
    expect(text).not.toMatch(/token|x-lab-key/i);
  });
});

describe("TEST-LAB: wiring", () => {
  it("is a lab-tier route listed in the research hub", () => {
    expect(routes["test-lab"]).toMatchObject({ shell: "lab", tier: "lab" });
    expect(labTools).toContain("test-lab");
  });
  it("the Worker entry exports only what workerd accepts (classes + the default handler), and binds nothing of production", async () => {
    const toml = readFileSync(new URL("../worker/wrangler.lab.toml", import.meta.url), "utf8");
    const bindings = [...toml.matchAll(/^name = "([A-Z_]+)"/gm)].map((m) => m[1]);
    expect(bindings.sort()).toEqual(["DIRECTORY", "ROOMS"]);
    expect(toml).not.toMatch(/LAB_KEY\s*=/); // the key is a Worker secret, never in the file
    expect(toml).toMatch(/^name = "yachtlab-lab"$/m);
    const source = readFileSync(new URL("../worker/src/lab/index.ts", import.meta.url), "utf8");
    const exports = [...source.matchAll(/^export (?:default|class|interface|const|function|async function|type) ?(\w+)?/gm)].map((m) => m[0]);
    expect(exports.filter((e) => /export (const|function|async function)/.test(e))).toEqual([]);
    // no account / wallet / admin / hub code is reachable: bundle the entry the way wrangler does and list what went in
    const built = await build({ entryPoints: [fileURLToPath(new URL("../worker/src/lab/index.ts", import.meta.url))], bundle: true, write: false, metafile: true, format: "esm", platform: "neutral", external: ["cloudflare:workers"], logLevel: "silent" });
    const inputs = Object.keys(built.metafile.inputs);
    expect(inputs.filter((i) => /worker\/src\/(accounts-api|economy|guest-wallet|account|admin|hub|friends|social|daily|play-stats|retention|grants|monetization|index)/.test(i))).toEqual([]);
    expect(inputs.some((i) => i.endsWith("worker/src/host.ts"))).toBe(true);
  });
});
