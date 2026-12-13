import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ITEMS, lookAt } from "../src/economy/live/catalog";
import { diceThumbnailKey } from "../src/dice3d/thumbnail";
import { stillName } from "../src/dice3d/static-stills";

/** MOBILE-PERF-3 (D-1281): build-time dice stills — file names are a stable hash of the look key, one per look and size. */
describe("빌드 시 정적 주사위 썸네일", () => {
  it("같은 키는 같은 이름, 다른 룩·크기는 다른 이름이고 파일명으로 안전하다", () => {
    expect(stillName("152|1|{}")).toBe(stillName("152|1|{}"));
    expect(stillName("152|1|{}")).not.toBe(stillName("108|1|{}"));
    expect(stillName("152|1|{\"a\":1}")).not.toBe(stillName("152|1|{\"a\":2}"));
    expect(stillName("x")).toMatch(/^[0-9a-z]{1,12}$/);
  });
  it("모든 판매 주사위 룩(레벨 포함)이 세 크기에서 서로 다른 이름을 가진다(충돌 없음)", () => {
    const names = new Map<string, string>();
    for (const item of ITEMS.filter((i) => i.category === "dice"))
      for (let lv = 1; lv <= item.maxLevel; lv++)
        for (const px of [152, 192, 108]) {
          const key = diceThumbnailKey(lookAt(item, lv).dice ?? null, px);
          const name = stillName(key);
          expect(names.get(name) ?? key, `${item.id} Lv${lv} ${px}`).toBe(key);
          names.set(name, key);
        }
    expect(names.size).toBeGreaterThan(100);
  });
  it("Pages 빌드만 정적 썸네일을 찾고, 생성 단계는 선택적이며 PR에서는 돌지 않는다", () => {
    const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
    expect(yml).toContain('VITE_DICE_STILLS: "1"');
    const at = yml.indexOf("Dice stills (build-time shop thumbnails)");
    expect(at).toBeGreaterThan(0);
    const step = yml.slice(at, at + 600);
    expect(step).toContain("if: github.event_name != 'pull_request'");
    expect(step).toContain("continue-on-error: true");
    expect(step).toContain("build-dice-stills.mjs --out dist-pages/stills");
    // the test build (npm run build with LEGAL_PREVIEW) never sets the flag, so tests never look for stills
    expect(yml.split('VITE_DICE_STILLS: "1"').length).toBe(2);
  });
  it("yachtdicelab.app을 만드는 사이트 배포도 같은 방식으로 스틸을 만들고 실패하면 건너뛴다", () => {
    const yml = readFileSync(".github/workflows/deploy-site.yml", "utf8");
    expect(yml).toContain('VITE_DICE_STILLS: "1"');
    const at = yml.indexOf("Dice stills (build-time shop thumbnails)");
    expect(at).toBeGreaterThan(0);
    const step = yml.slice(at, at + 500);
    expect(step).toContain("continue-on-error: true");
    expect(step).toContain("build-dice-stills.mjs --out dist-site/stills");
    expect(yml.indexOf("build-site.mjs --out dist-site")).toBeLessThan(at);
  });
});
