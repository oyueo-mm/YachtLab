import { afterEach, describe, expect, it, vi } from "vitest";
import { holdReload, reloadOnceWhenOnline } from "../src/screen-recovery";

/** The page reloads itself once when a screen's code is gone, but never over a game that only this page holds. */
function page() {
  const store = new Map<string, string>();
  const reload = vi.fn();
  const target = { navigator: { onLine: true }, sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }, location: { reload } } as unknown as Window;
  return { target, reload };
}

describe("reload after a failed screen", () => {
  afterEach(() => holdReload(false));
  it("reloads once, not in a loop", () => {
    const { target, reload } = page();
    reloadOnceWhenOnline(target);
    reloadOnceWhenOnline(target);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("waits while a game is running or set aside", () => {
    const { target, reload } = page();
    holdReload(true);
    reloadOnceWhenOnline(target);
    expect(reload).not.toHaveBeenCalled();
    holdReload(false);
    reloadOnceWhenOnline(target);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
