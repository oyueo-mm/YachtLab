import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { localeTag, setLocale } from "../src/i18n/locale";

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}

describe("언어별 숫자·날짜 서식", () => {
  it("화면 숫자는 현재 언어 서식을 따른다(언어를 바꾸면 천 단위 표기가 바뀐다)", () => {
    setLocale("de");
    expect((12345.5).toLocaleString(localeTag())).toBe("12.345,5");
    setLocale("fr");
    expect((12345).toLocaleString(localeTag())).not.toBe("12,345");
    setLocale("en");
    expect((12345).toLocaleString(localeTag())).toBe("12,345");
    setLocale("ko");
  });

  it("src 화면 코드에 언어 고정 숫자 서식이 없다", () => {
    const bad: string[] = [];
    for (const f of walk("src")) {
      if (/\/(admin|lab|research)\//.test(f)) continue;
      const s = readFileSync(f, "utf8");
      if (/toLocaleString\(\)|toLocaleString\("ko-KR"\)|localeCompare\([^)]*, "ko"\)/.test(s)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });
});
