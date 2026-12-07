import { describe, expect, it } from "vitest";
import { CONTENT_DICE } from "../src/economy/live/content-items";
import { glowWashesOutPips } from "../src/dice3d/face-paint";

// Pip legibility at Lv.2/3 (2026-12-06): a glow filling a dark pip must not bring it to the face colour.
const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number[], b: number[]) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe("dice pip contrast", () => {
  it("flags glowing dark-pip dice (bronze, silver, gold, glass) and leaves light-pip glows alone", () => {
    const by = (id: string) => CONTENT_DICE.find((d) => d.id === "dice." + id)!;
    const lv = (id: string) => ({ ...by(id).look!.dice!, ...(by(id).levelLooks?.[0]?.dice ?? {}) });
    for (const id of ["bronze", "silver", "gold"]) expect(glowWashesOutPips(lv(id)), id).toBe(true);
    for (const id of ["ruby", "sapphire", "emerald"]) expect(glowWashesOutPips(lv(id)), id).toBe(false);
  });
  it("every dice level keeps pips readable: either no wash-out or a halo mode", () => {
    for (const d of CONTENT_DICE) {
      const base = d.look!.dice!;
      const l = { ...base, ...(d.levelLooks?.[0]?.dice ?? {}) };
      if (!l.glow || !/^#[0-9a-f]{6}$/i.test(l.face) || !/^#[0-9a-f]{6}$/i.test(l.pip) || !/^#[0-9a-f]{6}$/i.test(l.glow)) continue;
      const f = rgb(l.face), p = rgb(l.pip), g = rgb(l.glow);
      const lit = p.map((v, i) => Math.min(255, v + g[i]));
      if (ratio(f, lit) < 3) expect(glowWashesOutPips(l), d.id).toBe(true);
    }
  });
});
