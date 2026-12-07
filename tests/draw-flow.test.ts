import { describe, expect, it } from "vitest";
import { METHOD_KEY, blockedText, drawQuote, effectiveMethod, goLabel, readMethod, saveMethod } from "../src/shell/draw/draw-flow";

const base = { count: 1 as const, unit: 250, coins: 1500, ready: true, busy: false, pending: false, seasonOpen: true, oddsMismatch: false, legacyLeft: null };
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("draw flow (GACHA-UX-3): quote and choices", () => {
  it("starts on a hand throw and remembers the last method", () => {
    const s = store();
    expect(readMethod(s)).toBe("throw");
    saveMethod("quick", s);
    expect(readMethod(s)).toBe("quick");
    expect(s.getItem(METHOD_KEY)).toBe("quick");
    s.setItem(METHOD_KEY, "garbage");
    expect(readMethod(s)).toBe("throw");
    expect(readMethod(null)).toBe("throw");
  });
  it("falls back to the quick draw where a throw is not possible, without losing the choice", () => {
    expect(effectiveMethod("throw", false)).toBe("quick");
    expect(effectiveMethod("throw", true)).toBe("throw");
    expect(effectiveMethod("quick", true)).toBe("quick");
  });
  it("quotes the real cost and the wallet after the run", () => {
    const one = drawQuote(base);
    expect(one).toMatchObject({ total: 250, after: 1250, shortfall: 0, blocked: null });
    const ten = drawQuote({ ...base, count: 10 });
    expect(ten).toMatchObject({ total: 2500, after: -1000, shortfall: 1000, blocked: "coins" });
    expect(blockedText(ten, null)).toBe("코인이 1,000코인 부족해요.");
    expect(drawQuote({ ...base, count: 10, coins: 2500 })).toMatchObject({ after: 0, blocked: null });
  });
  it("explains every reason that stops a run, first match wins", () => {
    expect(drawQuote({ ...base, ready: false }).blocked).toBe("loading");
    expect(drawQuote({ ...base, busy: true }).blocked).toBe("busy");
    expect(drawQuote({ ...base, pending: true }).blocked).toBe("pending");
    expect(drawQuote({ ...base, seasonOpen: false }).blocked).toBe("season");
    expect(blockedText(drawQuote({ ...base, seasonOpen: false }), "여름 뽑기")).toContain("여름 뽑기");
    expect(drawQuote({ ...base, oddsMismatch: true }).blocked).toBe("odds");
    expect(drawQuote({ ...base, legacyLeft: 0 }).blocked).toBe("limit");
    expect(drawQuote({ ...base, legacyLeft: 3, count: 10 }).blocked).toBe("count10-legacy");
    expect(drawQuote({ ...base, legacyLeft: 3 }).blocked).toBeNull();
    // a busy or pending run needs no extra sentence: the screen already shows it
    expect(blockedText(drawQuote({ ...base, busy: true }), null)).toBeNull();
  });
  it("labels the one main button with the real cost", () => {
    expect(goLabel("throw", 1, 250)).toBe("250코인으로 던지기");
    expect(goLabel("quick", 1, 250)).toBe("250코인으로 뽑기");
    expect(goLabel("throw", 10, 2500)).toBe("2,500코인으로 10회 던지기");
  });
});
