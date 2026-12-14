import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs engine
import { scanSecrets, loadPolicy } from "../scripts/harness/engine.mjs";

// D-1344: Project cloud threads do not run Claude Code Hooks, so the edit-time secret block is not guaranteed there.
// This whole-tree scan is the server-side backstop: a secret-looking value anywhere in a tracked file fails CI.
describe("repository secret scan (HARNESS-ENGINEERING-1)", () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);

  it("finds no secret-looking value in any tracked text file", () => {
    const files: { path: string; content: string }[] = [];
    for (const path of tracked) {
      let content: string;
      try { content = readFileSync(path, "utf8"); } catch { continue; }
      if (content.includes("\0")) continue;
      files.push({ path, content });
    }
    expect(files.length).toBeGreaterThan(1000);
    // report path:line and rule only; never print the matched value
    expect(scanSecrets(files).map((h: { path: string; line: number; rule: string }) => `${h.path}:${h.line} ${h.rule}`)).toEqual([]);
  });

  it("does catch a real-looking secret and honours only the exact fake allowlist", () => {
    const real = `const t = "github_pat_${"A1b2C3d4E5".repeat(4)}";`;
    expect(scanSecrets([{ path: "src/x.ts", content: real }])).toHaveLength(1);
    const fake = `const TOKEN = "github_pat_${"TESTSECRET".repeat(3)}";`; // built at run time so this file holds no token-shaped literal
    expect(scanSecrets([{ path: "tests/dev-dashboard.test.ts", content: fake }])).toEqual([]);
    // the allowance is per file AND per line: the same fake elsewhere, or a real secret on another line, is still a hit
    expect(scanSecrets([{ path: "src/other.ts", content: fake }])).toHaveLength(1);
    expect(scanSecrets([{ path: "tests/dev-dashboard.test.ts", content: real }])).toHaveLength(1);
  });

  it("keeps the allowlist small", () => {
    expect(loadPolicy().secretScan.allow.length).toBeLessThanOrEqual(2);
  });
});
