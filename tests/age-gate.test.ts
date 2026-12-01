import { describe, expect, it } from "vitest";
import { AGE14_PROMPT, confirmAge14 } from "../src/identity/account-client";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("AGE-GATE-1 (만 14세 이상 확인)", () => {
  it("asks once and remembers only a flag", () => {
    const st = memory();
    let asked = 0;
    expect(confirmAge14((msg) => { asked++; expect(msg).toBe(AGE14_PROMPT); return true; }, st)).toBe(true);
    expect(confirmAge14(() => { asked++; return false; }, st)).toBe(true);
    expect(asked).toBe(1);
    expect([...st.m.values()]).toEqual(["1"]);
  });
  it("declining blocks sign-in and stores nothing", () => {
    const st = memory();
    expect(confirmAge14(() => false, st)).toBe(false);
    expect(st.m.size).toBe(0);
  });
  it("asks every time when storage is blocked and never throws", () => {
    const blocked = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(confirmAge14(() => true, blocked)).toBe(true);
    expect(confirmAge14(() => false, blocked)).toBe(false);
  });
  it("without a prompt available (no window) it does not sign in", () => {
    expect(confirmAge14(() => false, null)).toBe(false);
  });
});
