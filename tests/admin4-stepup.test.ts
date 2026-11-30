import { describe, expect, it, vi } from "vitest";
import { resumeRun, stepUpRun } from "../src/admin/core";
import { AdminError } from "../src/admin/admin-client";
import { csvCell, fromLocalInput, pct, ratio, toLocalInput, num } from "../src/admin/ui/format";
import { daySeries, seriesState } from "../src/admin/ui/series";
import { niceTicks } from "../src/admin/ui/charts";

/** ADMIN-4 D-496: automatic passkey step-up — resend the same request once, only after a successful check, only if unchanged. */
describe("stepUpRun", () => {
  const stale = () => new AdminError("REAUTH_REQUIRED", "패스키로 다시 인증해 주세요.", 401);
  it("no step-up needed: one request, no prompt", async () => {
    const send = vi.fn().mockResolvedValue({ ok: 1 }), reauth = vi.fn();
    expect(await stepUpRun({ send, reauth, changed: () => false })).toEqual({ ok: true, data: { ok: 1 } });
    expect(send).toHaveBeenCalledTimes(1);
    expect(reauth).not.toHaveBeenCalled();
  });
  it("REAUTH_REQUIRED and REAUTH_AFTER_DRAFT → passkey, then the same request exactly once more", async () => {
    for (const code of ["REAUTH_REQUIRED", "REAUTH_AFTER_DRAFT"]) {
      const send = vi.fn().mockRejectedValueOnce(new AdminError(code, "x", 401)).mockResolvedValueOnce("done"), reauth = vi.fn().mockResolvedValue({});
      expect(await stepUpRun({ send, reauth, changed: () => false })).toEqual({ ok: true, data: "done" });
      expect(send).toHaveBeenCalledTimes(2);
      expect(reauth).toHaveBeenCalledTimes(1);
    }
  });
  it("cancelled or failed passkey → nothing is resent", async () => {
    const send = vi.fn().mockRejectedValue(stale()), reauth = vi.fn().mockRejectedValue(new Error("취소"));
    const r = await stepUpRun({ send, reauth, changed: () => false });
    expect(r).toMatchObject({ ok: false, code: "REAUTH_FAILED" });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("input changed during the prompt → not resent", async () => {
    const send = vi.fn().mockRejectedValue(stale()), reauth = vi.fn().mockResolvedValue({});
    expect(await stepUpRun({ send, reauth, changed: () => true })).toMatchObject({ ok: false, code: "CHANGED" });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("a second refusal is reported, never looped", async () => {
    const send = vi.fn().mockRejectedValue(stale()), reauth = vi.fn().mockResolvedValue({});
    expect(await stepUpRun({ send, reauth, changed: () => false })).toMatchObject({ ok: false, code: "REAUTH_REQUIRED" });
    expect(send).toHaveBeenCalledTimes(2);
    expect(reauth).toHaveBeenCalledTimes(1);
  });
  it("other errors (permissions, policy, typed totals) never trigger a passkey prompt", async () => {
    for (const code of ["FORBIDDEN", "ISSUANCE_MISMATCH", "WRITES_DISABLED", "POLICY_PENDING"]) {
      const send = vi.fn().mockRejectedValue(new AdminError(code, "x", 403)), reauth = vi.fn();
      expect(await stepUpRun({ send, reauth, changed: () => false })).toMatchObject({ ok: false, code });
      expect(reauth).not.toHaveBeenCalled();
    }
  });
});

describe("ADMIN-4 data contract", () => {
  it("ratios never produce NaN/Infinity; small samples are null", () => {
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(3, 4, 5)).toBeNull();
    expect(pct(ratio(5, 10))).toBe("50.0%");
    expect(pct(null)).toBe("—");
    expect(num(Number.NaN)).toBe("—");
  });
  it("days before the metric existed are 'pre', a counted day without events is a real 0", () => {
    const now = Date.UTC(2026, 10, 30, 12);
    const p = daySeries(5, "utc", [{ day: "2026-11-29", v: 3 }], (r) => r.v, "2026-11-28", now);
    expect(p.map((x) => x.state)).toEqual(["pre", "pre", "none", "ok", "none"]);
    expect(p.map((x) => x.value)).toEqual([null, null, 0, 3, 0]);
    expect(seriesState([daySeries(3, "utc", [], () => 0, null, now)])).toBe("pre");
  });
  it("date inputs are read in KST regardless of the browser zone", () => {
    expect(fromLocalInput("2026-12-01T09:00", "kst")).toBe(Date.UTC(2026, 11, 1, 0, 0));
    expect(toLocalInput(Date.UTC(2026, 11, 1, 0, 0), "kst")).toBe("2026-12-01T09:00");
    expect(fromLocalInput("", "kst")).toBeUndefined();
  });
  it("CSV cells cannot start a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("@x")).toBe(`"'@x"`);
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell('a"b,c')).toBe('"a""b,c"');
  });
  it("count axes use whole-number ticks", () => {
    expect(niceTicks(2)).toEqual([0, 1, 2]);
    expect(niceTicks(10)).toEqual([0, 5, 10]);
    expect(niceTicks(1234).every(Number.isInteger)).toBe(true);
    expect(niceTicks(1, 4, false)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});

describe("resumeRun (click-started continue after a failed automatic prompt)", () => {
  it("checks the passkey first, then sends once", async () => {
    const order: string[] = [];
    const r = await resumeRun({ send: async () => (order.push("send"), 1), reauth: async () => void order.push("reauth"), changed: () => false });
    expect(r).toEqual({ ok: true, data: 1 });
    expect(order).toEqual(["reauth", "send"]);
  });
  it("sends nothing when the passkey check fails again or the inputs changed", async () => {
    let sent = 0;
    const fail = await resumeRun({ send: async () => ++sent, reauth: async () => { throw new Error("NotAllowedError"); }, changed: () => false });
    expect(fail.ok).toBe(false);
    expect(!fail.ok && fail.code).toBe("REAUTH_FAILED");
    const moved = await resumeRun({ send: async () => ++sent, reauth: async () => undefined, changed: () => true });
    expect(!moved.ok && moved.code).toBe("CHANGED");
    expect(sent).toBe(0);
  });
});
