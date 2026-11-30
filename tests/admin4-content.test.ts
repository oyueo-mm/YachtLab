import { describe, expect, it } from "vitest";
import { codeFormErrors, codePreview, codeState } from "../src/admin/screens/Codes";
import { noticeErrors, noticeState } from "../src/admin/screens/Notices";
import { sanctionPeriod } from "../src/admin/screens/Community";

/** ADMIN-4F/4G: the guidance the console shows before a write (the server stays the authority). */
const NOW = Date.UTC(2026, 10, 30, 3, 0);
const form = { mode: "auto" as const, code: "", title: "겨울 이벤트", coins: "100", gems: "", noEnd: true, totalMode: "count" as const, maxTotal: "100", perMode: "count" as const, perAccount: "1" };

describe("교환 코드", () => {
  it("both total and per-account unlimited is refused before submit (store.ts UNBOUNDED)", () => {
    const f = { ...form, totalMode: "unlimited" as const, perMode: "unlimited" as const };
    expect(codeFormErrors(f, NOW).combo).toMatch(/둘 다 무제한/);
    expect(codePreview(f).unbounded).toBe(true);
    expect(codeFormErrors({ ...form, totalMode: "unlimited" }, NOW).combo).toBeUndefined();
    expect(codeFormErrors({ ...form, perMode: "unlimited" }, NOW).combo).toBeUndefined();
  });
  it("checks code format, name, amount, counts and period", () => {
    expect(codeFormErrors(form, NOW)).toEqual({});
    const e = codeFormErrors({ ...form, mode: "manual", code: "AB1", title: "x", coins: "0", maxTotal: "0", perAccount: "", noEnd: false }, NOW);
    expect(Object.keys(e).sort()).toEqual(["amount", "code", "maxTotal", "perAccount", "period", "title"]);
    expect(codeFormErrors({ ...form, noEnd: false, startsAt: NOW + 10, endsAt: NOW }, NOW).period).toMatch(/뒤/);
    expect(codeFormErrors({ ...form, mode: "manual", code: "WINTER2026" }, NOW).code).toBeUndefined();
  });
  it("issuance preview: finite total × amount; unlimited total bounded per account; confirm rule mirrors CONFIRM_ISSUANCE_AT", () => {
    expect(codePreview({ ...form, gems: "5" })).toMatchObject({ totalCoins: 10_000, totalGems: 500, confirm: false });
    expect(codePreview({ ...form, maxTotal: "101" }).confirm).toBe(true);
    expect(codePreview({ ...form, coins: "2001" }).confirm).toBe(true);
    expect(codePreview({ ...form, totalMode: "unlimited", perAccount: "3" })).toMatchObject({ totalCoins: null, perCoins: 300, confirm: true });
  });
  it("derived state from status, period and uses", () => {
    const c = { status: "active", starts_at: NOW - 1, ends_at: Number.MAX_SAFE_INTEGER, max_total: 10, used: 3 };
    expect(codeState(c, NOW)).toBe("active");
    expect(codeState({ ...c, status: "draft" }, NOW)).toBe("draft");
    expect(codeState({ ...c, status: "inactive" }, NOW)).toBe("inactive");
    expect(codeState({ ...c, starts_at: NOW + 1 }, NOW)).toBe("scheduled");
    expect(codeState({ ...c, ends_at: NOW }, NOW)).toBe("expired");
    expect(codeState({ ...c, used: 10 }, NOW)).toBe("exhausted");
    expect(codeState({ ...c, max_total: 0, used: 1e6 }, NOW)).toBe("active");
  });
});

describe("공지사항", () => {
  it("state: draft / scheduled / live / expired / ended", () => {
    const n = { status: "published", publishAt: NOW - 1, endAt: null };
    expect(noticeState(n, NOW)).toBe("live");
    expect(noticeState({ ...n, publishAt: NOW + 1 }, NOW)).toBe("scheduled");
    expect(noticeState({ ...n, endAt: NOW }, NOW)).toBe("expired");
    expect(noticeState({ ...n, status: "draft" }, NOW)).toBe("draft");
    expect(noticeState({ ...n, status: "ended" }, NOW)).toBe("ended");
  });
  it("needs a title and body, and an end after the start", () => {
    const f = { id: "", kind: "notice", title: "점검 안내", body: "내용", important: false };
    expect(noticeErrors(f, NOW)).toEqual({});
    expect(Object.keys(noticeErrors({ ...f, title: " ", body: "" }, NOW)).sort()).toEqual(["body", "title"]);
    expect(noticeErrors({ ...f, endAt: NOW - 1 }, NOW).period).toBeTruthy();
    expect(noticeErrors({ ...f, publishAt: NOW + 10, endAt: NOW + 5 }, NOW).period).toBeTruthy();
  });
});

describe("제재 기간 표시", () => {
  it("무기한, 남은 일수, 즉시 처리", () => {
    expect(sanctionPeriod({ kind: "suspend", starts_at: NOW, until: null, status: "active" }, "kst", NOW)).toEqual({ text: "무기한", tone: "danger" });
    expect(sanctionPeriod({ kind: "restrict", starts_at: NOW, until: NOW + 2.5 * 86_400_000, status: "active" }, "kst", NOW).text).toMatch(/3일 남음/);
    expect(sanctionPeriod({ kind: "warning", starts_at: NOW, until: null, status: "done" }, "kst", NOW).text).toBe("즉시 처리");
    expect(sanctionPeriod({ kind: "suspend", starts_at: NOW, until: null, status: "lifted" }, "kst", NOW).tone).toBe("neutral");
  });
});
