import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** D-1430: the site deploy reuses the Pages build's stills only when the set is complete; anything else must send it back to rendering. */
const run = (dir: string) => spawnSync(process.execPath, ["scripts/perf/check-stills-dir.mjs", dir], { encoding: "utf8" });

describe("check-stills-dir", () => {
  it("rejects a directory without index.json", () => {
    const r = run(mkdtempSync(path.join(tmpdir(), "st-")));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("no index.json");
  });
  it("rejects an index that lists a missing file", () => {
    const d = mkdtempSync(path.join(tmpdir(), "st-"));
    writeFileSync(path.join(d, "index.json"), JSON.stringify({ v: 1, files: ["nothere"] }));
    const r = run(d);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("missing");
  });
  it("rejects a set without the fallback floors", () => {
    const d = mkdtempSync(path.join(tmpdir(), "st-"));
    writeFileSync(path.join(d, "abc.webp"), "x");
    writeFileSync(path.join(d, "index.json"), JSON.stringify({ v: 1, files: ["abc"] }));
    const r = run(d);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("fallback floors are missing");
  });
});
