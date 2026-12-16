import { beforeEach, describe, expect, it, vi } from "vitest";
import { currentRoute } from "../src/routes";
import { hasPlayedBefore } from "../src/play/tutorial-progress";

/** QUICK-START-1: a #quick landing opens an AI game for a browser that never played, and the home for anyone who did. */
describe("quick start landing", () => {
  const store = new Map<string, string>();
  const setHash = (hash: string) => vi.stubGlobal("location", { hash, search: "", pathname: "/", href: "https://example.test/" + hash });
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), key: () => null, length: 0, clear: () => store.clear() });
    setHash("#quick");
  });

  it("goes straight to the AI game on a browser with no play history", () => {
    expect(hasPlayedBefore()).toBe(false);
    expect(currentRoute()).toBe("play");
  });

  it("keeps the home screen for a browser that has played or signed in", () => {
    store.set("yachtlab.records.v1", JSON.stringify([{ id: 1 }]));
    expect(hasPlayedBefore()).toBe(true);
    expect(currentRoute()).toBe("home");
  });

  it("keeps the home screen for a browser seen before (returning marker) or one that answered the welcome", () => {
    store.set("yachtlab.visited.v1", "1");
    expect(currentRoute()).toBe("home");
    store.set("yachtlab.visited.v1", "new");
    expect(currentRoute()).toBe("play");
    store.set("yachtlab.tutorial-outcome.v1", "experienced");
    expect(currentRoute()).toBe("home");
  });

  it("treats an empty record as no history, and does not change other hashes", () => {
    store.set("yachtlab.records.v1", "[]");
    expect(currentRoute()).toBe("play");
    setHash("#online");
    expect(currentRoute()).toBe("online");
  });
});
