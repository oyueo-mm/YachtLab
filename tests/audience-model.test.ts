import { describe, expect, it } from "vitest";
import { audienceRows, pick } from "../src/admin/screens/audience-model";

const play = [
  { day: "2026-12-20", key: "visit|member|new|0|phone|ko", n: 4 },
  { day: "2026-12-20", key: "visit|guest|new|0|phone|ko", n: 10 },
  { day: "2026-12-20", key: "visit|guest|return|1|phone|ko", n: 5 },
  { day: "2026-12-20", key: "game.start|solo|2|-|member", n: 4 },
  { day: "2026-12-20", key: "game.start|solo|2|-|guest", n: 10 },
  { day: "2026-12-20", key: "game.finish|solo|2|-|win|guest", n: 6 },
];
const input = { members: { dauSum: 30, signups: 3, deleted: 0 }, economy: { coins: 900, gems: 5, guestCoins: 100, guestGems: 0, guestMerges: 2, offlineCoins: null }, play };
const row = (k: string, rows = audienceRows(input)) => rows.find((r) => r.key === k)!;

describe("audienceRows", () => {
  it("keeps member and guest apart and splits PLAY_STATS by the member/guest dimension", () => {
    expect(row("active")).toMatchObject({ member: 30, guest: 15 });
    expect(row("starts")).toMatchObject({ member: 4, guest: 10 });
    expect(row("completion").guest).toBeCloseTo(0.6);
    expect(row("completion").member).toBe(0);
    expect(row("return").guest).toBeCloseTo(5 / 15);
  });
  it("shows null, not 0, when PLAY_STATS is off", () => {
    const off = audienceRows({ ...input, play: null });
    expect(off.find((r) => r.key === "starts")).toMatchObject({ member: null, guest: null });
    expect(off.find((r) => r.key === "coins")).toMatchObject({ member: 900, guest: 100 });
  });
  it("totals only where the units are the same and independent", () => {
    expect(pick(row("coins"), "all")).toBe(1000);
    expect(pick(row("active"), "all")).toBeNull();
    expect(pick(row("completion"), "all")).toBeNull();
    expect(pick(row("coins"), "guest")).toBe(100);
    expect(pick({ ...row("coins"), guest: null }, "all")).toBeNull();
  });
});
