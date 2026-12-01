import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { siteConfigProblems } from "../scripts/site/check-site-config.mjs";

/** DOMAIN-2 (B2): the site release holds the production token, so its guards are tested like the game Worker's. */
describe("사이트 Worker 배포 보호", () => {
  const good = readFileSync("site/wrangler.toml", "utf8");
  it("저장소의 site/wrangler.toml은 정적 파일 전용 설정이다", () => {
    expect(siteConfigProblems(good)).toEqual([]);
  });
  it("코드·바인딩·변수·경로·다른 이름·다른 자산 폴더는 거부한다", () => {
    for (const bad of [
      good.replace('"yachtdicelab-site"', '"yachtlab-online"'),
      good + '\nmain = "worker.js"\n',
      good + '\n[vars]\nX = "1"\n',
      good + '\n[[durable_objects.bindings]]\nname = "ROOMS"\n',
      good + '\nroutes = ["example.com/*"]\n',
      good.replace('"../dist-site"', '"../worker"'),
      good + '\n[[kv_namespaces]]\nbinding = "K"\n',
    ]) expect(siteConfigProblems(bad).length, bad).toBeGreaterThan(0);
    expect(siteConfigProblems("")).not.toEqual([]);
  });
  it("워크플로: main이 아닌 참조와 재실행은 prepare·release 모두 건너뛰고, 배포 이름을 고정하고, 설정을 검사한다", () => {
    const wf = readFileSync(".github/workflows/deploy-site.yml", "utf8");
    const jobs = wf.split(/\n  (?=prepare:|release:)/);
    expect(jobs.length).toBe(3);
    for (const job of jobs.slice(1)) {
      const head = job.split("runs-on:")[0];
      expect(head).toContain("github.ref == 'refs/heads/main'");
      expect(head).toContain("github.run_attempt == '1'");
    }
    expect(wf).toContain("--name yachtdicelab-site");
    expect(wf).toContain("scripts/site/check-site-config.mjs");
    expect(wf).toMatch(/environment: worker-production\b/);
  });
});
