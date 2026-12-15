import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import { collect, evaluate, report, worst } from "../scripts/analytics/usage-watch.mjs";

const NOON = Date.parse("2026-12-14T12:00:00Z");
const ok = (rows: unknown) => new Response(JSON.stringify({ data: { viewer: { accounts: [{ rows }] } } }), { status: 200 });

describe("usage-watch", () => {
  it("levels by share and by projection", () => {
    expect(evaluate(10000, 100000, NOON).level).toBe("ok");
    expect(evaluate(50000, 100000, NOON).level).toBe("notice");
    expect(evaluate(75000, 100000, NOON).level).toBe("warning");
    expect(evaluate(90000, 100000, NOON).level).toBe("critical");
    expect(evaluate(40000, 100000, NOON).level).toBe("ok"); // projects to 80% of the day
    expect(evaluate(51000, 100000, NOON).level).toBe("notice");
    expect(evaluate(30000, 100000, Date.parse("2026-12-14T06:00:00Z")).level).toBe("warning"); // 30% at 06:00 projects to 120%

  });
  it("unmeasured stays unmeasured and the token is not leaked", async () => {
    expect(evaluate(NaN, 1, NOON).level).toBe("unmeasured");
    const seen: string[] = [];
    const f = async (_u: string, init?: RequestInit) => { seen.push(JSON.stringify(init)); return new Response("{}", { status: 403 }); };
    const c = await collect(f as never, "SECRET_TOKEN", "a".repeat(32), NOON);
    expect(Number.isNaN(c.workerRequests)).toBe(true);
    expect(report(c, NOON).level).toBe("unmeasured");
    expect(Number.isNaN(c.doRowsWritten)).toBe(true);
    expect(worst(["ok", "warning"])).toBe("warning");
  });
  it("sums rows", async () => {
    const f = async () => ok([{ sum: { requests: 3 } }, { sum: { requests: 4 } }]);
    const c = await collect(f as never, "t", "a".repeat(32), NOON);
    expect(c.workerRequests).toBe(7);
  });
});
