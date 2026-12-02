import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STAT_ROUTES, browserBucket, osBucket, sanitizeBatch, screenTimeBucket, sessionDurBucket, sessionPagesBucket, validKey, vitalRating, kstDay,
} from "../src/analytics/play-stats-contract";
import { routes } from "../src/routes";
import { categories } from "../src/engine";
import { STAT_CATEGORIES, pairBucket } from "../src/analytics/play-stats-contract";

/**
 * ANALYTICS-3 (D-900~D-919): screens, sessions, environment and vitals are counters in the ANALYTICS-2 pipeline.
 * Closed route list (admin and labs excluded), foreground time, 30-minute session gap, nothing recorded while off.
 */
const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
const t0 = Date.UTC(2026, 11, 2, 3);
const MIN = 60_000;
const pending = () => {
  const s = JSON.parse(store.get("yachtlab.playstats.v1") ?? "{}");
  return Object.assign({}, ...Object.values((s.pending ?? {}) as Record<string, Record<string, number>>)) as Record<string, number>;
};

describe("contract", () => {
  it("lists only real routes and never the admin console or test labs", () => {
    for (const r of STAT_ROUTES) expect(Object.keys(routes)).toContain(r);
    for (const r of ["admin", "dice-lab", "economy-lab", "cosmetics-lab"]) expect(STAT_ROUTES as readonly string[]).not.toContain(r);
    expect(validKey("screen.view|home|guest")).toBe(true);
    expect(validKey("screen.view|admin|guest")).toBe(false);
    expect(validKey("screen.view|online-room?code=ABCD|guest")).toBe(false);
    expect(validKey("screen.flow|home|shop")).toBe(true);
    expect(validKey("env|pwa|portrait|ios|safari")).toBe(true);
    expect(validKey("env|pwa|portrait|ios|Mozilla/5.0")).toBe(false);
    expect(validKey("perf|lcp|good")).toBe(true);
  });
  it("buckets time, pages, vitals and user agents without keeping the string", () => {
    expect(screenTimeBucket(9_000)).toBe("<10s");
    expect(screenTimeBucket(200_000)).toBe("3m+");
    expect(sessionDurBucket(100_000)).toBe("30s-2m");
    expect(sessionPagesBucket(1)).toBe("1");
    expect(sessionPagesBucket(5)).toBe("4-7");
    expect(vitalRating("lcp", 2000)).toBe("good");
    expect(vitalRating("cls", 0.2)).toBe("ni");
    expect(vitalRating("ttfb", 3000)).toBe("poor");
    expect(osBucket("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("ios");
    expect(browserBucket("Mozilla/5.0 (Linux; Android 13) SamsungBrowser/22.0 Chrome/115")).toBe("samsung");
    expect(browserBucket("Mozilla/5.0 Chrome/120 Safari/537 Edg/120")).toBe("edge");
  });
  it("accepts the new counters in a batch", () => {
    const b = { id: "batch0001".padEnd(22, "x"), days: { [kstDay(t0)]: { "screen.view|home|guest": 2, "session|guest|<30s|1": 1 } } };
    expect(sanitizeBatch(b, t0)).toEqual(b);
  });
});

describe("screen and session counters", () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
  });
  const load = async (on = true) => {
    const p = await import("../src/analytics/play-stats");
    const s = await import("../src/analytics/screen-stats");
    p.setOptOutSource(() => false);
    p.setServerEnabled(on);
    s.resetScreenStats();
    return s;
  };
  it("records nothing, not even session state, while statistics are off", async () => {
    const s = await load(false);
    s.trackScreen("home", t0, true);
    s.trackScreen("shop", t0 + 5000, true);
    expect(store.get("yachtlab.playstats.v1")).toBeUndefined();
    expect(store.get("yachtlab.session.v1")).toBeUndefined();
  });
  it("counts views, moves and foreground time per screen", async () => {
    const s = await load();
    s.trackScreen("home", t0, true);
    s.trackScreen("shop", t0 + 20_000, true);
    s.trackScreen("shop", t0 + 21_000, true); // same screen again: a re-render, not a move
    const p = pending();
    expect(p["screen.view|home|guest"]).toBe(1);
    expect(p["screen.view|shop|guest"]).toBe(1);
    expect(p["screen.flow|home|shop"]).toBe(1);
    expect(p["screen.time|home|10-30s"]).toBe(1);
  });
  it("does not count admin or lab screens, and a hidden page does not accrue time", async () => {
    const s = await load();
    s.trackScreen("home", t0, true);
    s.trackVisibility(true, t0 + 5_000);
    s.trackVisibility(false, t0 + 20 * MIN);
    s.trackScreen("admin", t0 + 20 * MIN + 2000, true);
    s.trackScreen("dice-lab", t0 + 20 * MIN + 4000, true);
    const p = pending();
    expect(p["screen.time|home|<10s"]).toBe(1); // 5 s foreground, the 20 minutes hidden are not time
    expect(Object.keys(p).some((k) => k.includes("admin") || k.includes("dice-lab"))).toBe(false);
  });
  it("closes a session after a 30-minute gap exactly once and starts the next", async () => {
    const s = await load();
    s.trackScreen("home", t0, true);
    s.trackScreen("shop", t0 + 40_000, true);
    s.trackVisibility(true, t0 + 100_000);
    s.trackVisibility(false, t0 + 100_000 + 31 * MIN);
    let p = pending();
    expect(p["session|guest|30s-2m|2-3"]).toBe(1);
    expect(p["session.entry|home"]).toBe(1);
    expect(p["session.exit|shop"]).toBe(1);
    s.trackVisibility(true, t0 + 100_000 + 31 * MIN + 1000);
    s.trackVisibility(false, t0 + 100_000 + 62 * MIN);
    p = pending();
    expect(p["session|guest|30s-2m|2-3"]).toBe(1); // the second session (1 screen) is a different key, the first is not re-counted
    expect(Object.entries(p).filter(([k]) => k.startsWith("session|")).reduce((a, [, n]) => a + n, 0)).toBe(2);
  });
});

describe("§11 feature counters (D-904)", () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
  });
  it("pins the category vocabulary to the engine", () => {
    expect([...STAT_CATEGORIES].filter((c) => c !== "upperBonus")).toEqual([...categories]);
    expect(pairBucket(3)).toBe("3");
    expect(pairBucket(12)).toBe("10+");
  });
  it("accepts only closed values and records nothing while off", async () => {
    const m = await import("../src/analytics/play-stats");
    m.setOptOutSource(() => false);
    m.setServerEnabled(false);
    m.trackShare("review", "png", "ok", t0);
    expect(store.get("yachtlab.playstats.v1")).toBeUndefined();
    m.setServerEnabled(true);
    m.trackTutorial("start", null, t0);
    m.trackTutorial("exit", 4, t0);
    m.trackTutorialStepTime(4, 45_000, t0);
    m.trackHelp("full", "tutorial", t0);
    m.trackLearnWrong("yacht", "category-learn", t0);
    m.trackReviewDetail("result", "quota", t0);
    m.trackShare("review", "native", "cancel", t0);
    m.trackShareRender("result", false, t0);
    m.trackPassPrompt("shown", t0);
    m.trackPairLimit("pair", t0);
    m.trackPairGames(4, t0);
    const p = pending();
    expect(p).toMatchObject({ "tutorial|start|-": 1, "tutorial|exit|4": 1, "tutorial.time|4|30-60s": 1, "help.open|full|tutorial": 1, "learn.wrong|yacht|category-learn": 1, "review.detail|result|quota": 1, "share|review|native|cancel": 1, "share.render|result|fail": 1, "pass.prompt|shown": 1, "pair.limit|pair": 1, "pair.games|4-5": 1 });
    expect(validKey("share|review|instagram|ok")).toBe(false);
    expect(validKey("help.open|full|game?x=1")).toBe(false);
  });
});
