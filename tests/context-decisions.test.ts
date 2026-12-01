import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
// @ts-expect-error plain ESM script without types
import { parseHistory, readFiles, checkAll, HISTORY, DIR } from "../scripts/context/decisions.mjs";

/** D-679: one file per new decision. No network. */
const ROOT = resolve(import.meta.dirname, "..");
const file = (name: string, text: string) => ({ file: `${DIR}/${name}.md`, name, text, heading: /^## (D-[A-Za-z0-9-]+)\.\s*(.*)$/.exec(text.split("\n")[0]) });

describe("decision records", () => {
  it("the committed history and files are consistent", () => {
    const history = parseHistory(readFileSync(resolve(ROOT, HISTORY), "utf8"));
    expect(history.length).toBeGreaterThan(400);
    expect(checkAll(history, readFiles(resolve(ROOT, DIR)))).toEqual([]);
  });
  it("accepts a well-formed file and rejects mismatches, missing state and ids already in the history", () => {
    const history = [{ id: "D-677", line: 3, title: "x" }];
    expect(checkAll(history, [file("D-679", "## D-679. text\n\n**상태: 적용.**\n")])).toEqual([]);
    expect(checkAll(history, [file("D-679", "## D-680. text\n\n**상태: 적용.**")]).join()).toMatch(/file name says D-679/);
    expect(checkAll(history, [file("D-679", "## D-679. text")]).join()).toMatch(/상태/);
    expect(checkAll(history, [file("D-677", "## D-677. again\n\n**상태: 적용.**")]).join()).toMatch(/already in/);
    expect(checkAll(history, [file("D-679", "no heading")]).join()).toMatch(/first line/);
  });
  it("treats leading zeros as the same number", () => {
    expect(checkAll([{ id: "D-700", line: 1, title: "" }], [file("D-0700", "## D-0700. t\n\n**상태: 적용.**")]).join()).toMatch(/already in/);
    expect(checkAll([], [file("D-0700", "## D-0700. t\n\n**상태: 적용.**"), file("D-700", "## D-700. t\n\n**상태: 적용.**")]).join()).toMatch(/duplicate file/);
    expect(checkAll([{ id: "D-0700", line: 1, title: "" }, { id: "D-700", line: 5, title: "" }], []).join()).toMatch(/twice/);
    expect(checkAll([{ id: "D-V7-6", line: 1, title: "" }, { id: "D-V7-5", line: 2, title: "" }], [])).toEqual([]);
  });
  it("flags a number written twice in the history", () => {
    expect(checkAll([{ id: "D-1", line: 1, title: "" }, { id: "D-1", line: 9, title: "" }], []).join()).toMatch(/twice/);
  });
});
