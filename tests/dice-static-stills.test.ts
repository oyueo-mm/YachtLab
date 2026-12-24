import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ITEMS, lookAt } from "../src/economy/live/catalog";
import { diceThumbnailKey } from "../src/dice3d/thumbnail";
import { stillName } from "../src/dice3d/static-stills";
// @ts-expect-error plain ESM script without types
import { mergeStills } from "../scripts/perf/merge-stills.mjs";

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
  it("Pages 빌드만 정적 썸네일을 찾고, 생성 잡은 선택적이며 PR에서는 돌지 않는다", () => {
    const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
    expect(yml).toContain('VITE_DICE_STILLS: "1"');
    const job = yml.slice(yml.indexOf("\n  stills:\n"), yml.indexOf("\n  browser:\n"));
    expect(job).toContain("github.event_name != 'pull_request'");
    const at = job.indexOf("Dice stills (build-time shop thumbnails)");
    expect(at).toBeGreaterThan(0);
    const step = job.slice(at, at + 400);
    expect(step).toContain("continue-on-error: true");
    expect(step).toContain("timeout-minutes: 6");
    expect(step).toContain("build-dice-stills.mjs --out stills-part ${{ matrix.args }}");
    // the two halves together are the whole set
    expect(job).toContain("args: --boards 0 --fallback 0");
    expect(job).toContain("args: --dice 0 --fallback-budget 220");
    // the deploy waits for the job but never requires it
    const deploy = yml.slice(yml.indexOf("\n  deploy:\n"));
    expect(deploy).toContain("needs: [scope, ci-result, stills]");
    expect(deploy.slice(0, deploy.indexOf("steps:"))).not.toContain("needs.stills.result");
    expect(deploy.indexOf("merge-stills.mjs")).toBeLessThan(deploy.indexOf("uses: actions/deploy-pages@v5"));
    // one half alone arrives without a folder of its own; neither an upload nor a missing picture may stop the publish
    expect(deploy).toContain('"$RUNNER_TEMP/stills-parts" "$RUNNER_TEMP"/stills-parts/*/');
    const upload = deploy.slice(deploy.lastIndexOf("- uses:", deploy.indexOf("name: site-stills")), deploy.indexOf("name: site-stills"));
    expect(upload).toContain("continue-on-error: true");
    // the test build (npm run build with LEGAL_PREVIEW) never sets the flag, so tests never look for stills
    expect(yml.split('VITE_DICE_STILLS: "1"').length).toBe(2);
  });
  it("두 잡이 만든 스틸을 하나의 목록으로 합치고, 읽을 수 없는 쪽은 건너뛴다", () => {
    const root = mkdtempSync(join(tmpdir(), "stills-"));
    const part = (name: string, files: string[]) => {
      mkdirSync(join(root, name));
      writeFileSync(join(root, name, "index.json"), JSON.stringify({ v: 1, files }));
      for (const f of files) if (f !== "gone") writeFileSync(join(root, name, `${f}.webp`), f);
      return join(root, name);
    };
    const parts = [part("dice", ["aa", "gone"]), part("boards", ["bb"]), join(root, "missing")];
    expect(mergeStills(join(root, "out"), parts)).toBe(2);
    expect(JSON.parse(readFileSync(join(root, "out", "index.json"), "utf8")).files).toEqual(["aa", "bb"]);
    expect(readFileSync(join(root, "out", "bb.webp"), "utf8")).toBe("bb");
    expect(mergeStills(join(root, "none"), [join(root, "missing")])).toBe(0);
    expect(existsSync(join(root, "none"))).toBe(false);
    rmSync(root, { recursive: true, force: true });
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
