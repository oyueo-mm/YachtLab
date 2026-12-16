import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM module
import { check, htmlEntries, staticImports } from "../scripts/perf/bundle-size.mjs";

describe("첫 번들 크기 도구 (Issue #715 ③)", () => {
  it("정적 import만 따라가고 동적 import()는 제외한다", () => {
    const code = 'import{a as b}from"./chunk-A.js";import"./side.js";const x=()=>import("./lazy.js");export{b as c};import d from\'../up.js\';';
    expect(staticImports(code).sort()).toEqual(["../up.js", "./chunk-A.js", "./side.js"]);
  });
  it("index.html의 진입 스크립트와 modulepreload를 읽는다", () => {
    const html = '<script type="module" crossorigin src="/YachtLab/assets/index-1.js"></script><link rel="modulepreload" crossorigin href="/YachtLab/assets/vendor-2.js">';
    expect(htmlEntries(html)).toEqual(["/YachtLab/assets/index-1.js", "/YachtLab/assets/vendor-2.js"]);
  });
  it("예산 초과만 문제로 돌려주고, 저장소의 예산 파일은 측정값보다 크다", () => {
    const budget = JSON.parse(readFileSync("docs/operations/bundle-budget.json", "utf8"));
    expect(budget.maxRawBytes).toBeGreaterThan(budget.measured.raw);
    expect(budget.maxGzipBytes).toBeGreaterThan(budget.measured.gzip);
    expect(check({ total: { raw: budget.maxRawBytes, gzip: budget.maxGzipBytes } }, budget)).toEqual([]);
    expect(check({ total: { raw: budget.maxRawBytes + 1, gzip: budget.maxGzipBytes + 1 } }, budget)).toHaveLength(2);
  });
});
