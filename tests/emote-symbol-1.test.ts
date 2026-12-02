import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SymbolArt, type SymbolKind } from "../src/emote-art/symbol-art";
import { SYMBOL_ART, emoteArt } from "../src/emote-art/specs";
import { EMOTE_FX, EMOTE_LEVEL_TEXT } from "../src/emote-fx";
import { EMOTE_VOICES } from "../src/sound";
import { itemById } from "../src/economy/live/catalog";
import { socialItem } from "../src/social/catalog";

/** EMOTE-SYMBOL-1: the five mark emotes share one red design; ids, tiers and level paths stay as they were. */
const IDS = ["emote.question", "emote.double_question", "emote.exclaim", "emote.double_exclaim", "emote.interrobang"];
const KINDS: SymbolKind[] = ["question", "double_question", "exclaim", "double_exclaim", "interrobang"];

describe("EMOTE-SYMBOL-1 mark emotes", () => {
  it("all five ids draw the YachtDiceLab mark and keep their id, tier and the epic price class", () => {
    expect(Object.keys(SYMBOL_ART)).toEqual(IDS);
    for (const id of IDS) {
      expect(emoteArt(id)?.symbol, id).toBeTruthy();
      expect(socialItem(id)?.tier, id).toBe("epic");
      expect(socialItem(id)?.acquisition, id).toBe("shop");
      expect(itemById(id), id).toBeTruthy();
      expect(socialItem(id)!.text.length, id).toBeGreaterThan(0); // plain-text fallback stays
    }
  });

  it("every kind renders as plain SVG in the same red family: no emoji text, no gradient or filter, one fill colour", () => {
    for (const k of KINDS) {
      const html = renderToStaticMarkup(createElement(SymbolArt, { kind: k }));
      expect(html, k).toContain("<svg");
      expect(html, k).not.toMatch(/<text|<image|filter=|url\(#/);
      const fills = new Set([...html.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()));
      expect([...fills], k).toEqual(["#e8302b"]);
    }
  });

  it("pairs sit tight: ?? and !! and ?! use two marks that are closer than one mark's width", () => {
    const marks = (k: SymbolKind) => (renderToStaticMarkup(createElement(SymbolArt, { kind: k })).match(/translate\(([\d.]+) 0\) scale/g) ?? []).map((m) => Number(m.match(/[\d.]+/)![0]));
    expect(marks("question")).toHaveLength(1);
    expect(marks("exclaim")).toHaveLength(1);
    for (const k of ["double_question", "double_exclaim", "interrobang"] as const) {
      const [a, b] = marks(k);
      expect(b - a, k).toBeLessThanOrEqual(28);
      expect(b - a, k).toBeGreaterThanOrEqual(16);
    }
  });

  it("Lv.2/Lv.3 are different things: Lv.3 adds particles on the motion's beat, a sound and its own level text", () => {
    for (const id of IDS) {
      const fx = EMOTE_FX[id];
      expect(fx.burst?.length, id).toBeGreaterThan(0);
      expect(fx.at?.length, id).toBeGreaterThan(0);
      expect(fx.at!.every((ms) => ms >= 300 && ms <= 1200), id).toBe(true);
      expect(EMOTE_VOICES[fx.voice], id).toBeTypeOf("function");
      expect(EMOTE_LEVEL_TEXT[id].every((s) => s.length > 3), id).toBe(true);
    }
  });
});
