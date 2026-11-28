import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver, type AutosaveStatus } from "../src/shell/shop/loadout-autosave";

/** A save whose replies the test releases by hand, in any order it likes. */
function harness(opts: { retryable?: boolean } = {}) {
  const calls: { value: number; resolve: (r: string) => void; reject: (e: unknown) => void }[] = [];
  const saved: { result: string; sent: number; settled: boolean }[] = [];
  const failed: { error: unknown; attempted: number }[] = [];
  const statuses: AutosaveStatus[] = [];
  const saver = createAutosaver<number, string>({
    save: (value) => new Promise((resolve, reject) => calls.push({ value, resolve, reject })),
    onSaved: (result, sent, settled) => saved.push({ result, sent, settled }),
    onFailed: (error, attempted) => failed.push({ error, attempted }),
    onStatus: (s) => statuses.push(s),
    retryable: opts.retryable ? (e) => e === "network" : undefined,
    delayMs: 300,
    retryDelayMs: 500,
  });
  return { saver, calls, saved, failed, statuses };
}
const tick = () => vi.advanceTimersByTimeAsync(0);

describe("inventory autosave scheduler (1-D)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("coalesces rapid changes into one save of the last value", async () => {
    const h = harness();
    h.saver.set(1);
    await vi.advanceTimersByTimeAsync(100);
    h.saver.set(2);
    await vi.advanceTimersByTimeAsync(100);
    h.saver.set(3);
    expect(h.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.calls.map((c) => c.value)).toEqual([3]);
    h.calls[0].resolve("s3");
    await tick();
    expect(h.saved).toEqual([{ result: "s3", sent: 3, settled: true }]);
    expect(h.statuses.at(-1)).toBe("saved");
    expect(h.saver.busy()).toBe(false);
  });

  it("never has two saves in flight; a change during a save is sent right after it (last intent wins)", async () => {
    const h = harness();
    h.saver.set(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.calls).toHaveLength(1);
    h.saver.set(2);
    h.saver.set(3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.calls).toHaveLength(1); // still waiting for the first reply
    h.calls[0].resolve("s1");
    await tick();
    expect(h.saved).toEqual([{ result: "s1", sent: 1, settled: false }]);
    expect(h.calls.map((c) => c.value)).toEqual([1, 3]);
    h.calls[1].resolve("s3");
    await tick();
    expect(h.saved.at(-1)).toEqual({ result: "s3", sent: 3, settled: true });
  });

  it("reports a failure of the last intent so the page can restore the server state", async () => {
    const h = harness();
    h.saver.set(7);
    await vi.advanceTimersByTimeAsync(300);
    h.calls[0].reject(new Error("NOT_OWNED"));
    await tick();
    expect(h.failed).toHaveLength(1);
    expect(h.failed[0].attempted).toBe(7);
    expect(h.saved).toHaveLength(0);
    expect(h.statuses.at(-1)).toBe("failed");
    expect(h.saver.busy()).toBe(false);
  });

  it("a failed save superseded by a newer change is not reported; the newer one is sent", async () => {
    const h = harness();
    h.saver.set(1);
    await vi.advanceTimersByTimeAsync(300);
    h.saver.set(2);
    h.calls[0].reject(new Error("CONFLICT"));
    await tick();
    expect(h.failed).toHaveLength(0);
    expect(h.calls.map((c) => c.value)).toEqual([1, 2]);
    h.calls[1].resolve("s2");
    await tick();
    expect(h.saved).toEqual([{ result: "s2", sent: 2, settled: true }]);
  });

  it("retries a dropped connection once with the same value, then gives up", async () => {
    const h = harness({ retryable: true });
    h.saver.set(5);
    await vi.advanceTimersByTimeAsync(300);
    h.calls[0].reject("network");
    await vi.advanceTimersByTimeAsync(500);
    expect(h.calls.map((c) => c.value)).toEqual([5, 5]);
    h.calls[1].reject("network");
    await tick();
    expect(h.calls).toHaveLength(2);
    expect(h.failed).toEqual([{ error: "network", attempted: 5 }]);
  });

  it("flush sends a waiting change at once; cancel drops it", async () => {
    const h = harness();
    h.saver.set(1);
    h.saver.flush();
    expect(h.calls.map((c) => c.value)).toEqual([1]);
    h.calls[0].resolve("s1");
    await tick();
    h.saver.set(2);
    h.saver.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.calls).toHaveLength(1);
    expect(h.saver.busy()).toBe(false);
  });

  it("dispose flushes the last change instead of losing it", async () => {
    const h = harness();
    h.saver.set(9);
    h.saver.dispose();
    expect(h.calls.map((c) => c.value)).toEqual([9]);
  });
});
