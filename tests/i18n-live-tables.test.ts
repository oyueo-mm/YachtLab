import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/**
 * LANG-LIVE-1: a label table built from tr()/t() at module level keeps the language it was built in, so a language
 * switch without a reload would leave it behind. The scan lists every such initializer that is not wrapped in
 * live(() => ...) (src/i18n/live.ts). A scalar constant is a function instead: `const label = () => tr("...")`.
 */
describe("module-level translated tables follow a language switch", () => {
  it("has none left outside live()", () => {
    let out = "";
    try {
      out = execFileSync("node", ["scripts/i18n/live-wrap.mjs"], { encoding: "utf8" });
    } catch (e) {
      out = String((e as { stdout?: string }).stdout ?? e);
    }
    const left = out.split("\n").filter((l) => /^src\//.test(l) && !/^src\/match-result\/fixtures\.ts|^src\/ai-display\.ts/.test(l));
    expect(left).toEqual([]);
  });
});
