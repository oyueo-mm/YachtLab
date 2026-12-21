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

describe("check-stills-dir: image validity", () => {
  it("accepts only real WebP files", async () => {
    // @ts-expect-error a plain .mjs script without declarations
    const { isWebp } = await import("../scripts/perf/check-stills-dir.mjs");
    const ok = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(200)]);
    expect(isWebp(ok)).toBe(true);
    expect(isWebp(Buffer.from("x"))).toBe(false);
    expect(isWebp(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("PNG "), Buffer.alloc(200)]))).toBe(false);
  });
});
