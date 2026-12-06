import { describe, expect, it } from "vitest";
import { isAutomated, isInternalDevice, parseTrafficFlag } from "../src/analytics/traffic-class";

/** D-1171: the exclusion signals are local, closed and can only switch collection off. */
describe("traffic class", () => {
  it("accepts only the two known link values", () => {
    expect(parseTrafficFlag("?traffic=internal")).toBe("internal");
    expect(parseTrafficFlag("?utm_source=x&traffic=public")).toBe("public");
    expect(parseTrafficFlag("?traffic=anything")).toBeNull();
    expect(parseTrafficFlag("")).toBeNull();
  });
  it("reads the device flag and tolerates unavailable storage", () => {
    expect(isInternalDevice({ getItem: () => "internal" })).toBe(true);
    expect(isInternalDevice({ getItem: () => "1" })).toBe(false);
    expect(isInternalDevice({ getItem: () => { throw new Error("blocked"); } })).toBe(false);
  });
  it("treats only a WebDriver-declared browser as automated", () => {
    expect(isAutomated({ webdriver: true })).toBe(true);
    expect(isAutomated({ webdriver: false })).toBe(false);
    expect(isAutomated({})).toBe(false);
  });
});
