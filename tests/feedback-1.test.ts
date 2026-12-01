import { describe, expect, it } from "vitest";
import { admitCue, newlyDone, balanceGain, countValue, easeOut, FEEDBACK_CLASS, FEEDBACK_SFX, MIN_GAP_MS, type FeedbackKind } from "../src/feedback/feedback";
import { stampFor } from "../src/rewards/attendance-fx";

const att = (claimed: number, claimedToday: boolean) => ({ claimedToday, claimed, cycle: 0, total: claimed, rewards: [10, 10, 15, 15, 20, 20, 60].map((coins, i) => ({ coins, gems: i === 6 ? 3 : 0 })), nextResetAt: 0 });
const grant = (coins: number, gems = 0, source = "attendance") => ({ coins, gems, source });

describe("FEEDBACK-1 shared cues", () => {
  it("every kind has a CSS class and the sounds reuse shipped effects", () => {
    const kinds = Object.keys(FEEDBACK_CLASS) as FeedbackKind[];
    expect(kinds.sort()).toEqual(Object.keys(FEEDBACK_SFX).sort());
    expect(FEEDBACK_SFX.tap).toBeNull(); // plain taps stay silent
    expect(FEEDBACK_SFX.error).toBeNull();
  });
  it("drops a repeat of the same kind inside the gap, allows others and later ones", () => {
    const mem = new Map<FeedbackKind, number>();
    expect(admitCue("reward", 1000, MIN_GAP_MS, mem)).toBe(true);
    expect(admitCue("reward", 1000 + MIN_GAP_MS - 1, MIN_GAP_MS, mem)).toBe(false);
    expect(admitCue("select", 1001, MIN_GAP_MS, mem)).toBe(true);
    expect(admitCue("reward", 1000 + MIN_GAP_MS, MIN_GAP_MS, mem)).toBe(true);
  });
  it("count-up is monotone, integer, and always ends exactly on the confirmed value", () => {
    let last = 100;
    for (let t = 0; t <= 700; t += 50) {
      const v = countValue(100, 160, t);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    expect(countValue(100, 160, 700)).toBe(160);
    expect(countValue(100, 160, 99999)).toBe(160);
    expect(easeOut(2)).toBe(1);
  });
  it("never produces NaN from missing or invalid values", () => {
    expect(countValue(Number.NaN, 160, 100)).toBe(160);
    expect(balanceGain(Number.NaN, 5)).toBe(0);
    expect(balanceGain(5, Number.POSITIVE_INFINITY)).toBe(0);
  });
  it("only a confirmed increase from a known value animates", () => {
    expect(balanceGain(undefined, 50)).toBe(0); // first load
    expect(balanceGain(50, undefined)).toBe(0);
    expect(balanceGain(50, 40)).toBe(0); // a purchase
    expect(balanceGain(50, 50)).toBe(0);
    expect(balanceGain(50, 65)).toBe(15);
  });
});

describe("ATTENDANCE-FX-1 stamp", () => {
  it("stamps the claimed cell with the server's amounts", () => {
    const s = stampFor(att(2, false), att(3, true), [grant(15)]);
    expect(s).toMatchObject({ index: 2, coins: 15, gems: 0, special: false });
  });
  it("makes the 7th day (and gem days) special", () => {
    expect(stampFor(att(6, false), att(0, true), [grant(60, 3)])).toMatchObject({ index: 6, coins: 60, gems: 3, special: true });
    expect(stampFor(att(6, false), att(0, true), [grant(60)])?.special).toBe(true); // last cell even without gems
  });
  it("shows nothing when the server confirmed nothing", () => {
    expect(stampFor(att(2, true), att(2, true), [])).toBeNull(); // already claimed
    expect(stampFor(att(2, false), att(2, false), [grant(15)])).toBeNull(); // not confirmed
    expect(stampFor(att(2, false), att(3, true), [])).toBeNull(); // nothing granted
    expect(stampFor(att(2, false), att(3, true), [grant(5, 0, "daily-play")])).toBeNull(); // other source
  });
  it("gives each claim a new key so the animation can replay", () => {
    const a = stampFor(att(0, false), att(1, true), [grant(10)])!;
    const b = stampFor(att(1, false), att(2, true), [grant(10)])!;
    expect(a.key).not.toBe(b.key);
  });
});

describe("quest completion cue", () => {
  const q = (id: string, done: boolean) => ({ id, done });
  it("reports only quests that turned done while known", () => {
    expect(newlyDone([q("a", false), q("b", true)], [q("a", true), q("b", true)])).toEqual(["a"]);
  });
  it("never replays on first load or for a re-rolled (new id) slot", () => {
    expect(newlyDone(undefined, [q("a", true)])).toEqual([]);
    expect(newlyDone([q("a", false)], [q("c", true)])).toEqual([]);
  });
});
