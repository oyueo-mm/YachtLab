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
  it("PAGES-DECOUPLE-1: 사이트 배포 판정과 스틸 재사용이 GitHub Pages 산출물에 의존하지 않는다", () => {
    const wf = readFileSync(".github/workflows/deploy-site.yml", "utf8");
    const code = wf.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    // not the Pages deploy job of the triggering run, nor the github-pages artifact, nor github.io
    expect(code).not.toContain("github-pages");
    expect(code).not.toContain("github.io");
    expect(code).not.toMatch(/select\(\.name==\"deploy\"/);
    // the live commit comes from the official site and a documentation-only change skips the build (fail safe: build)
    expect(code).toContain("https://yachtdicelab.app/version.json");
    expect(code).toContain("scripts/ci/classify-changes.mjs");
    expect(code).toContain('[ "$mode" = docs ] && build=false');
    expect(code).toContain("fetch-depth: 0");
    // stills are reused from the dedicated artifact the pipeline uploads
    expect(code).toContain('select(.name=="site-stills"');
    const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");
    const at = deploy.indexOf("name: site-stills");
    expect(at).toBeGreaterThan(0);
    const step = deploy.slice(at - 120, at + 200);
    expect(step).toContain("github.event_name != 'pull_request'");
    expect(step).toContain("path: ${{ runner.temp }}/site/stills");
  });
  it("옛 해시 파일은 마지막 검증 빌드에서 꺼내고, 그 단계가 실패해도 배포는 계속된다", () => {
    const wf = readFileSync(".github/workflows/deploy-site.yml", "utf8");
    const prepare = wf.slice(wf.indexOf("  prepare:"), wf.indexOf("\n  release:"));
    const at = prepare.indexOf("- name: Last verified release");
    const step = prepare.slice(at, prepare.indexOf("- name: Retain previous deployments' assets"));
    expect(at).toBeGreaterThan(0);
    expect(step).toContain("continue-on-error: true");
    // only this repository's main can provide it (a pull request cannot plant one), and its hash is checked before unpacking
    expect(step).toContain('.expired == false and .workflow_run.head_branch == "main" and .workflow_run.head_repository_id == .workflow_run.repository_id');
    expect(step.indexOf("sha256sum")).toBeGreaterThan(0);
    expect(step.indexOf("sha256sum")).toBeLessThan(step.indexOf("tar -C"));
    // the folder is announced last, so a half-finished download is never used
    expect(step.indexOf("GITHUB_OUTPUT")).toBeGreaterThan(step.indexOf("tar -C"));
    expect(prepare).toContain('${EARLIER:+--from "$EARLIER"}');
    // still no Cloudflare credential and no write permission in this job
    expect(prepare).not.toContain("secrets.");
    expect(prepare).not.toMatch(/: write\b/);
  });
});
