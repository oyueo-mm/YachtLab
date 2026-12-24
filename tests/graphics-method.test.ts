import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ITEMS, itemById } from "../src/economy/live/catalog";
import { FX_NEXT } from "../src/lab/graphics/fx-next";
import { CEILING, Governor, STEPS } from "../src/lab/graphics/space/quality";

/** GRAPHICS-METHOD-1: the new artwork is a lab comparison only, and its files stay inside the budget of docs/art/GRAPHICS-METHOD-1.md. */
const src = join(__dirname, "../src"), dir = join(src, "lab/graphics"), assets = join(dir, "assets");
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const kb = (files: string[]) => files.reduce((n, f) => n + statSync(f).size, 0) / 1024;

describe("GRAPHICS-METHOD-1 candidates", () => {
  it("are reached from the lab and, for the draw screen (D-1198), from the shop's machine stage only, through dynamic imports", () => {
    const users = walk(src).filter((f) => /\.tsx?$/.test(f) && !f.startsWith(dir) && /["/]graphics\//.test(readFileSync(f, "utf8"))).map((f) => f.slice(src.length + 1)).sort();
    expect(users).toEqual(["lab/CosmeticsLab.tsx", "lab/crane/CraneLab.tsx", "shell/draw/crane/CraneShopStage.tsx"]);
    for (const f of users) expect(readFileSync(join(src, f), "utf8")).not.toMatch(/^import (?!type).*graphics\//m);
  });
  it("send nothing and store nothing", () => {
    for (const f of walk(dir).filter((x) => /\.tsx?$/.test(x))) expect(readFileSync(f, "utf8"), f).not.toMatch(/XMLHttpRequest|WebSocket|sendBeacon|sessionStorage/);
    // the device measurement keeps its last result on the device, nothing else is stored
    for (const f of walk(dir).filter((x) => /\.tsx?$/.test(x) && !x.endsWith("/SpaceProbe.tsx"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/localStorage/);
  });
  it("space: the whole download of a board stays under 1 MB", () => {
    const all = walk(join(assets, "space"));
    expect(kb(all.filter((f) => !f.includes("/smoke.")))).toBeLessThan(1024);
  });
  it("every title has its own emblem, and no emblem is left over", () => {
    const names: string[] = JSON.parse(readFileSync(join(assets, "title/emblems.json"), "utf8"));
    const titles = ITEMS.filter((i) => i.category === "title" && i.id !== "title.none" && !i.retired).map((i) => i.id.slice(6));
    expect(names.filter((n) => !n.startsWith("_")).sort()).toEqual(titles.sort());
  });
  it("keep every file inside its budget", () => {
    const of = (d: string) => walk(join(assets, d));
    expect(kb(of("crane"))).toBeLessThan(2048);
    for (const f of of("fx")) expect(kb([f]), f).toBeLessThan(300);
    const dice = new Set(of("dice").map((f) => f.split("/").pop()!.split(".")[0]));
    for (const d of dice) { expect(kb(of("dice").filter((f) => f.includes(`/${d}.`))), d).toBeLessThan(230); expect(itemById(`dice.${d.replace(/-[23]$/, "")}`), d).toBeTruthy(); }
    for (const f of of("crest")) { const [, id, lv] = /([a-z_]+)-([23])\.webp$/.exec(f)!; expect(kb([f]), f).toBeLessThan(16); expect(itemById(`profile.${id}`)!.maxLevel, f).toBeGreaterThanOrEqual(+lv); }
    for (const f of of("profile")) { expect(kb([f]), f).toBeLessThan(20); expect(itemById(`profile.${f.split("/").pop()!.replace(".webp", "")}`), f).toBeTruthy(); }
    const bubbles = of("bubble").map((f) => f.split("/").pop()!.replace(".webp", ""));
    for (const f of of("bubble")) expect(kb([f]), f).toBeLessThan(25);
    for (const n of bubbles) { const it = itemById(`bubble.${n.replace(/-[123]$/, "")}`); expect(it, n).toBeTruthy(); expect(/-[123]$/.test(n), n).toBe(it!.maxLevel > 1); }
    for (const f of of("name")) { expect(kb([f]), f).toBeLessThan(6); const n = f.split("/").pop()!.replace(".webp", ""); if (!n.startsWith("_")) expect(itemById(`nameFx.${n === "holo" ? "hologram" : n}`), f).toBeTruthy(); }
    expect(kb(of("title"))).toBeLessThan(140);
    for (const f of of("fx-bits")) expect(kb([f]), f).toBeLessThan(130);
  });
  it("has a candidate moment for every special effect on sale", () => {
    for (const i of ITEMS) if (i.category === "fx" && i.look.fx) expect(FX_NEXT, i.id).toContain(i.id.slice(3));
  });
});

describe("board space quality governor", () => {
  const feed = (g: Governor, ms: number, n: number) => { let changes = 0; for (let i = 0; i < n; i++) if (g.push(ms)) changes++; return changes; };
  it("stays at the ceiling while frames are on time", () => {
    const g = new Governor(CEILING.high);
    expect(feed(g, 16.7, 2000)).toBe(0);
    expect(g.step).toBe(0);
  });
  it("steps down under slow frames and never past the last step", () => {
    const g = new Governor(CEILING.high);
    feed(g, 25, 70); expect(g.step).toBe(1);
    feed(g, 60, 2000); expect(g.step).toBe(STEPS.length - 1);
  });
  it("climbs back at most twice, so a warm phone does not hunt between steps", () => {
    const g = new Governor(CEILING.high);
    let downs = 0;
    for (let i = 0; i < 12; i++) { const before = g.step; feed(g, 25, 70); if (g.step > before) downs++; feed(g, 16.7, 1000); }
    const settled = g.step; expect(downs).toBeGreaterThan(2); expect(feed(g, 16.7, 5000)).toBe(0); expect(g.step).toBe(settled);
  });
  it("ignores a hidden tab's gap, and never goes above the player's setting", () => {
    const g = new Governor(CEILING.mid);
    expect(feed(g, 5000, 200)).toBe(0);
    feed(g, 16.7, 5000); expect(g.step).toBe(CEILING.mid);
  });
  it("does nothing when a fixed step was chosen", () => expect(feed(new Governor(0, false), 90, 500)).toBe(0));
});
