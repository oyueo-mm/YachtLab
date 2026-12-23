import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DESIGN_SCREENS, designSlot, parseDesign } from "../src/design/variant";
import { VIEWS, sideUrl } from "../src/lab/design-views";
import { EXAMPLES } from "../src/design/examples";
import { summarize } from "../src/match-result/model";
import { teamsOf, withTeamTitle } from "../src/design/team";
import { exampleRecords } from "../src/design/example-records";
import { sanitizeRecord } from "../src/identity/records";
import { exampleAnswer, exampleSnapshot } from "../src/design/frame";
import { ITEMS } from "../src/economy/live/catalog";

describe("DESIGN-REVIEW-1 comparison pages", () => {
  it("does nothing while the labs are closed, whatever the address says", () => {
    for (const q of ["?design=home", "?design=current", "?design=home,table,result"]) expect(parseDesign(q, false)).toEqual({ frame: false, on: [] });
  });
  it("names a recommended candidate only when it is one of the theme's committed packs", () => {
    const { themes } = JSON.parse(readFileSync("art-pipeline/recommendations.json", "utf8")) as { themes: { theme: string; pick: string | null; reason: string }[] };
    expect(themes.map((t) => t.theme).sort()).toEqual(readdirSync("art-packs", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort());
    for (const t of themes) { expect(t.reason).not.toBe(""); if (t.pick) expect(existsSync(`art-packs/${t.theme}/${t.pick}`), `${t.theme}/${t.pick}`).toBe(true); }
  });
  it("turns on only known candidates; `current` is an isolated page with the live design", () => {
    expect(parseDesign("", true)).toEqual({ frame: false, on: [] });
    expect(parseDesign("?design=current", true)).toEqual({ frame: true, on: [] });
    expect(parseDesign("?design=guide,tutorial,home,nope", true)).toEqual({ frame: true, on: ["tutorial", "guide"] });
  });
  it("the adopted sheets no longer depend on the comparison attribute", () => {
    for (const file of readdirSync("src/design").filter((f) => f.endsWith(".css") && f !== "guide.css")) expect(readFileSync(`src/design/${file}`, "utf8"), file).not.toContain("data-design");
  });
  it("the comparison list: every side names a known screen, and the frames open together never share storage", () => {
    const words: string[] = [...DESIGN_SCREENS];
    expect(new Set(VIEWS.map((v) => v.id)).size).toBe(VIEWS.length);
    for (const v of VIEWS) for (const word of v.b?.split(",") ?? []) expect(words).toContain(word);
    const lesson = VIEWS.find((v) => v.id === "tutorial")!;
    const url = (side: "a" | "b", slot: string) => new URL(sideUrl("/", lesson, side, { slot })!, "http://x");
    expect(url("a", "1").searchParams.get("design")).toBe("current");
    expect(parseDesign(url("b", "2").search, true).on).toEqual(["tutorial"]);
    expect(sideUrl("/", VIEWS[0], "b")).toBeNull();
    expect([designSlot("?slot=4", []), designSlot("?slot=99", []), designSlot("", ["tutorial"]), designSlot("", ["c-tutorial"])]).toEqual([4, 1, 2, 3]);
  });
  it("the example records are real ones: every card adds up to its score", () => {
    const list = exampleRecords(Date.UTC(2026, 11, 22));
    expect(list).toHaveLength(14);
    for (const r of list) expect(sanitizeRecord(r, Date.UTC(2026, 11, 22)), r.recordId).not.toBeNull();
    expect(new Set(list.map((r) => r.outcome)).size).toBeGreaterThan(1);
  });
  it("a team match is told by its teams, also a drawn one", () => {
    const team = EXAMPLES.find((s) => s.id === "team")!.input;
    const told = (winners: string[]) => withTeamTitle({ ...team, winners }, summarize({ ...team, winners })).outcome;
    expect(teamsOf(summarize(team).standings)!.map((t) => t.rows.length)).toEqual([2, 2]);
    expect([told(["me", "a"]).title, told(["b", "c"]).title]).toEqual(["승리", "패배"]);
    expect(told(["me", "a", "b", "c"])).toMatchObject({ title: "무승부", kind: "draw" });
  });
  it("no other source file loads the candidates or the example data at start", () => {
    const boot = readFileSync("src/design/boot.ts", "utf8");
    expect(boot).not.toMatch(/import .* from "\.\/(frame|candidates)"/);
    expect(readdirSync("src/design/art")).toEqual(["home-dice.webp"]);
    expect(existsSync("src/design/candidates.ts")).toBe(true);
    expect(readFileSync("src/main.tsx", "utf8")).toContain('await import("./design/candidates")');
  });
  it("the example server reports every switch the home needs, so no entry of the live home is missing from the lab", () => {
    expect(exampleAnswer("/api/features")).toMatchObject({ quickMatch: true, economy: true, retention: true, daily: true, publicSpectate: true });
    expect(exampleAnswer("/api/me/rewards")).toMatchObject({ status: { attendance: { claimedToday: false } } });
  });
  it("the example member uses real catalogue items and knows no purchase or match route", () => {
    const ids = new Set(ITEMS.map((i) => i.id));
    for (const i of exampleSnapshot().inventory) expect(ids.has(i.id), i.id).toBe(true);
    for (const path of ["/api/me/shop/buy", "/api/me/shop/upgrade", "/api/match", "/api/rooms", "/api/stats"]) expect(exampleAnswer(path)).toBeNull();
  });
});
