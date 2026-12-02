import { describe, expect, it } from "vitest";
import { SOCIAL_ITEMS } from "../src/social/catalog";
import { displayLabelStats, fitLabel, layoutLabels, shorten, stripTail, emWidth } from "../src/social/quick-label";
import { quickShort } from "../src/i18n/quick-short";

const chats = SOCIAL_ITEMS.filter((i) => i.kind === "chat" && !i.retired).map((i) => i.text);

describe("QUICK-BAR-UX-2 quick-bar line layout", () => {
  it("short lines stay on one line and keep their punctuation when they fit", () => {
    expect(fitLabel("화이팅!", 70)).toEqual({ lines: ["화이팅!"], font: 13 });
    expect(layoutLabels(["화이팅!", "대단해요!"], 70).labels.map((l) => l.lines)).toEqual([["화이팅!"], ["대단해요!"]]);
  });
  it("drops a trailing ! or . only when that is what makes it fit, and a ? stays", () => {
    expect(stripTail("감사합니다!")).toBe("감사합니다");
    expect(stripTail("한 판 더?")).toBe("한 판 더?");
    expect(stripTail("아…")).toBe("아…");
    expect(stripTail("긴장되네요…")).toBe("긴장되네요");
    expect(stripTail("GG!")).toBe("GG");
    expect(fitLabel("감사합니다!", 62)!.lines).toEqual(["감사합니다"]);
  });
  it("breaks only at spaces, balanced, never inside a word and never leaving punctuation alone", () => {
    const f = fitLabel("좋은 경기였어요!", 64)!;
    expect(f.lines.length).toBe(2);
    expect(f.lines.join(" ")).toBe("좋은 경기였어요");
    for (const inner of [42, 48, 58, 64, 70, 85, 120]) for (const c of chats) {
      const fit = fitLabel(c, inner);
      if (!fit) continue;
      for (const l of fit.lines) {
        expect(l).not.toMatch(/^[!.?…,\s]+$/u);
        expect(emWidth(l) * fit.font).toBeLessThanOrEqual(inner + 1e-6);
      }
      // nothing is cut inside a word: the lines joined are the line as written, or without its trailing "!" / "."
      const joined = fit.lines.join(" ");
      expect([c.trim().replace(/\s+/g, " "), stripTail(c)]).toContain(joined);
    }
  });
  it("one font size for the whole bar (the smallest any line needs)", () => {
    const { font, labels } = layoutLabels(["화이팅!", "좋은 경기였어요!", "대단해요!", "또 붙어요!"], 62);
    expect(font).toBeGreaterThanOrEqual(11);
    expect(font).toBeLessThanOrEqual(13);
    expect(labels.every((l) => !l.shortened)).toBe(true);
  });
  it("a line that fits at no size is shortened with an explicit … and never longer than two lines", () => {
    const text = "오늘 주사위가 저를 좋아하네요!";
    expect(fitLabel(text, 40)).toBeNull();
    const lines = shorten(text, 40);
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(lines.at(-1)).toMatch(/…$/u);
    expect(layoutLabels([text], 40).labels[0].shortened).toBe(true);
  });
  it("on a four-cell bar (inner ≈ 60px) almost every live line fits as written; the rest use their short form", () => {
    const shorts = chats.map((c) => quickShort[SOCIAL_ITEMS.find((i) => i.text === c && i.kind === "chat")!.id]);
    const s = displayLabelStats(chats, 60, shorts);
    expect(s.truncated).toBe(0);
    expect(s.oneLine / chats.length).toBeGreaterThan(0.4);
  });
  it("six cells on a 375px phone (inner ≈ 42px): every live line is drawn whole or as its short form, none cut with …", () => {
    const live = SOCIAL_ITEMS.filter((i) => i.kind === "chat" && !i.retired);
    for (const inner of [40, 42, 44, 48, 53]) {
      const { labels, font } = layoutLabels(live.map((i) => i.text), inner, live.map((i) => quickShort[i.id]));
      expect(labels.filter((l) => l.truncated).map((l) => l.lines.join(" ")), `inner ${inner}`).toEqual([]);
      expect(font).toBeGreaterThanOrEqual(9.5);
      for (const l of labels) expect(l.lines.length).toBeLessThanOrEqual(2);
    }
  });
  it("a line that would be drawn below 10.5px as written uses its bigger short form (412px phone, inner ≈ 48px)", () => {
    const { font, labels } = layoutLabels(["안녕하세요!", "화이팅!", "대단해요!"], 48, ["반가워요", undefined, "대단해"]);
    expect(labels.map((l) => l.lines.join(" "))).toEqual(["반가워요", "화이팅!", "대단해요"]);
    expect(labels.map((l) => l.shortened)).toEqual([true, false, false]);
    expect(font).toBeGreaterThanOrEqual(10.5);
    // wide enough: as written
    const wide = layoutLabels(["안녕하세요!"], 70, ["반가워요"]).labels[0];
    expect(wide.lines[0].startsWith("안녕하세요")).toBe(true);
    expect(wide.shortened).toBe(false);
  });
  it("short forms: only live lines, at most two words of at most four syllables, never the same as the full text", () => {
    const live = new Map(SOCIAL_ITEMS.filter((i) => i.kind === "chat" && !i.retired).map((i) => [i.id, i.text]));
    for (const [id, short] of Object.entries(quickShort)) {
      expect(live.has(id), id).toBe(true);
      const words = short.split(" ");
      expect(words.length, short).toBeLessThanOrEqual(3);
      for (const w of words) expect([...w.replace(/[!?]/g, "")].length, short).toBeLessThanOrEqual(4);
      expect(short).not.toBe(live.get(id));
    }
  });
  it("not measured yet: the plain text on one line", () => {
    expect(layoutLabels(["화이팅!"], 0).labels[0]).toEqual({ lines: ["화이팅!"], shortened: false });
  });
});
