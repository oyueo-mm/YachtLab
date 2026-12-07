import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const keysIn = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.(ts|tsx)$/.test(f.name))
    .flatMap((f) => [...readFileSync(`${f.parentPath}/${f.name}`, "utf8").matchAll(/"(yachtlab\.[a-z0-9.-]+)"/g)].map((m) => m[1]));

describe("이용 통계 저장 키", () => {
  it("로그인 세션 등 다른 기능의 저장 키를 쓰지 않는다(ANALYTICS-3 키 충돌 회귀)", () => {
    const stats = new Set(keysIn("src/analytics"));
    expect(stats.has("yachtlab.session.v1")).toBe(false);
    const own = new Set(stats);
    const clashes: string[] = [];
    for (const dir of ["src/identity", "src/review", "src/play", "src/shell", "src/settings.ts"].filter((d) => !d.endsWith(".ts"))) {
      for (const k of keysIn(dir)) if (own.has(k)) clashes.push(`${dir}: ${k}`);
    }
    expect(clashes).toEqual([]);
  });
});
