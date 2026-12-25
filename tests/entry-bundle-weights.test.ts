import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * FIRST-LOAD-3: the AI's trained weights and the DP kernel (about 110 KB compressed, plus the algorithms) are used in the
 * AI worker and in screens that load on demand. A static import of src/ai.ts from anything on the entry path puts them back
 * in front of the home screen, so walk the static imports from main.tsx. Type-only imports are erased by the build.
 */
function staticImports(entry: string) {
  const seen = new Set([resolve(entry)]);
  for (const file of seen) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const [statement, from] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s+(?!type\s)(?:[^'";]*?from\s+)?["'](\.[^"'?]+)["']/gm)) {
      const names = /^(?:import|export)\s*\{([^}]*)\}/.exec(statement)?.[1].split(",").map((n) => n.trim()).filter(Boolean);
      if (names?.length && names.every((n) => n.startsWith("type "))) continue;
      const base = resolve(dirname(file), from);
      const hit = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => base + ext).find((p) => existsSync(p) && statSync(p).isFile());
      if (hit) seen.add(hit);
    }
  }
  return seen;
}

describe("entry bundle (FIRST-LOAD-3)", () => {
  it("does not statically import the AI algorithms or their weights", () => {
    const files = staticImports("src/main.tsx");
    expect(files.has(resolve("src/App.tsx"))).toBe(true); // the walk really followed the app
    for (const heavy of ["src/ai.ts", "src/ppo-model.json", "src/dp-kernel.json"]) expect(files.has(resolve(heavy)), heavy).toBe(false);
  });
});
