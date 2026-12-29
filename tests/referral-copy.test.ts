import { describe, expect, it } from "vitest";
import { coinsLeft, eligibilityNote, invitedNote, inviteHeadline, inviteeTiming, shareMessage, slotsLeft } from "../src/social/referral-copy";
import { inviterAmount } from "../src/economy/referral/policy";

const stats = (o: Partial<{ paidCount: number; paidCoins: number; todayCount: number; nextAmount: number }>) => ({ paidCount: 0, paidCoins: 0, todayCount: 0, nextAmount: 500, ...o });

describe("referral card wording", () => {
  it("promises the amount the server will pay for the next invite", () => {
    const h = inviteHeadline(stats({ nextAmount: 500 }));
    expect(h.pays).toBe(true);
    expect(h.chip).toContain("7,000");
    expect(h.note).toContain("3분 이상·60점 이상");
    expect(inviteHeadline(stats({ nextAmount: 100, paidCount: 12 })).chip).toContain("1,800");
  });
  it("never advertises more than the slots left can pay, and it is what the payout rule adds up to", () => {
    for (const paidCount of [0, 2, 9, 10, 12, 29, 30, 31]) {
      let sum = 0;
      for (let n = paidCount; inviterAmount(n, 0) > 0; n++) sum += inviterAmount(n, 0);
      expect(coinsLeft({ paidCount })).toBe(sum);
    }
  });
  it("names the friend's coins in the shared text only while the invite pays", () => {
    expect(shareMessage(500)).toContain("500코인");
    expect(shareMessage()).not.toContain("코인");
  });
  it("says the friend's coins come with my reward, up to 14 days", () => {
    const t = inviteeTiming(500);
    expect(t).toContain("500");
    expect(t).toContain("내 보상이 확정될 때");
    expect(t).toContain("14일 안에 확정되지 않으면");
  });
  it("says plainly when an invite pays nothing (daily cap or limit)", () => {
    const daily = inviteHeadline(stats({ nextAmount: 0, todayCount: 3 }));
    expect(daily.pays).toBe(false);
    expect(daily.note).toContain("내일");
    const limit = inviteHeadline(stats({ nextAmount: 0, todayCount: 0, paidCount: 30 }));
    expect(limit.pays).toBe(false);
    expect(limit.note).toContain("보상이 없어요");
  });
  it("tells an invited member their coins wait for the inviter's reward", () => {
    expect(invitedNote(null, 500)).toBeNull();
    expect(invitedNote({ state: "pending" }, 500)).toContain("초대한 친구에게 보상이 확정되면");
    expect(invitedNote({ state: "paid" }, 500)).toContain("받았어요");
    expect(invitedNote({ state: "void" }, 500)).toBeNull();
  });
  it("counts the slots I can still be paid for (30 in total, 3 a day)", () => {
    expect(slotsLeft(stats({ paidCount: 2, todayCount: 1 }))).toEqual({ today: 2, total: 28 });
    expect(slotsLeft(stats({ paidCount: 29, todayCount: 0 }))).toEqual({ today: 1, total: 1 });
    expect(slotsLeft(stats({ paidCount: 30, todayCount: 0 }))).toEqual({ today: 0, total: 0 });
    expect(slotsLeft(stats({ paidCount: 5, todayCount: 3 })).today).toBe(0);
  });
  it("says why an invited member's coins wait, and what an inviter still needs", () => {
    expect(invitedNote({ state: "pending", wait: "inviter-eligibility" }, 500)).toContain("보상 자격이 갖춰지면");
    expect(invitedNote({ state: "pending", wait: "inviter-daily-limit" }, 500)).toContain("내일");
    expect(invitedNote({ state: "pending", wait: "retrying" }, 500)).toContain("보상이 확정되면");
    expect(eligibilityNote({ eligible: true, daysLeft: 0, matchesLeft: 0 })).toBeNull();
    expect(eligibilityNote(undefined)).toBeNull();
    const n = eligibilityNote({ eligible: false, daysLeft: 2, matchesLeft: 1 })!;
    expect(n).toContain("2일");
    expect(n).toContain("정상 경기 1회");
    expect(eligibilityNote({ eligible: false, daysLeft: 0, matchesLeft: 3 })).toContain("정상 경기 3회");
  });
});
