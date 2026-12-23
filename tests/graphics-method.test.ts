import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { itemById } from "../src/economy/live/catalog";

/** GRAPHICS-METHOD-1: the new artwork is a lab comparison only, and its files stay inside the budget of docs/art/GRAPHICS-METHOD-1.md. */
const src = join(__dirname, "../src"), dir = join(src, "lab/graphics"), assets = join(dir, "assets");
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const kb = (files: string[]) => files.reduce((n, f) => n + statSync(f).size, 0) / 1024;

describe("GRAPHICS-METHOD-1 candidates", () => {
  it("are reached from the lab only, through dynamic imports", () => {
    const users = walk(src).filter((f) => /\.tsx?$/.test(f) && !f.startsWith(dir) && /["/]graphics\//.test(readFileSync(f, "utf8"))).map((f) => f.slice(src.length + 1)).sort();
    expect(users).toEqual(["lab/CosmeticsLab.tsx", "lab/crane/CraneLab.tsx"]);
    for (const f of users) expect(readFileSync(join(src, f), "utf8")).not.toMatch(/^import (?!type).*graphics\//m);
  });
  it("send nothing and store nothing", () => {
    for (const f of walk(dir).filter((x) => /\.tsx?$/.test(x))) expect(readFileSync(f, "utf8"), f).not.toMatch(/XMLHttpRequest|WebSocket|localStorage|sessionStorage/);
  });
  it("keep every file inside its budget", () => {
    const of = (d: string) => walk(join(assets, d));
    expect(kb(of("crane"))).toBeLessThan(2048);
    for (const f of of("fx")) expect(kb([f]), f).toBeLessThan(300);
    for (const f of of("emote")) expect(kb([f]), f).toBeLessThan(400);
    const dice = new Set(of("dice").map((f) => f.split("/").pop()!.split(".")[0]));
    for (const d of dice) { expect(kb(of("dice").filter((f) => f.includes(`/${d}.`))), d).toBeLessThan(230); expect(itemById(`dice.${d}`), d).toBeTruthy(); }
    for (const f of of("emote")) expect(itemById(`emote.${f.split("/").pop()!.replace(".webp", "")}`), f).toBeTruthy();
  });
});
