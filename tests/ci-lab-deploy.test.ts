import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain .mjs build script
import { labConfigProblems } from "../scripts/lab/check-lab-config.mjs";

/** TEST-LAB (D-945): the credentialed lab release may only ever deploy the isolated `yachtlab-lab` Worker. */
const good = readFileSync("worker/wrangler.lab.toml", "utf8");

describe("lab Worker release guards", () => {
  it("accepts the committed lab config", () => {
    expect(labConfigProblems(good)).toEqual([]);
  });
  it("rejects another name, a production binding, a route, a secret value, another entry or another origin", () => {
    for (const bad of [
      good.replace('name = "yachtlab-lab"', 'name = "yachtlab-online"'),
      good.replace('main = "src/lab/index.ts"', 'main = "src/index.ts"'),
      good + '\n[[kv_namespaces]]\nbinding = "K"\n',
      good + '\nroutes = ["example.com/*"]\n',
      good + '\n[[d1_databases]]\nbinding = "DB"\n',
      good + '\n[[services]]\nbinding = "HUB"\n',
      good.replace('ALLOWED_ORIGINS = "https://yachtdicelab.app"', 'ALLOWED_ORIGINS = "*"'),
      good.replace("[vars]", '[vars]\nLAB_KEY = "x"'),
      good.replace("https://api.yachtdicelab.app/api/lab/verify", "https://example.com/api/lab/verify"),
      good.replace('LAB_VERIFY_URL = "https://api.yachtdicelab.app/api/lab/verify"', 'LAB_VERIFY_URL = "http://api.yachtdicelab.app/api/lab/verify"'),
      good.replace("redact_query_string = true", "redact_query_string = false"),
    ]) expect(labConfigProblems(bad).length, bad.slice(0, 80)).toBeGreaterThan(0);
    expect(labConfigProblems("")).not.toEqual([]);
  });
  it("workflow: dispatch only, main only, no re-run, approval before release, name pinned, no secret written", () => {
    const wf = readFileSync(".github/workflows/deploy-lab-worker.yml", "utf8");
    expect(wf).toMatch(/^on:\n  workflow_dispatch: \{\}\n/m);
    const jobs = wf.split(/\n  (?=prepare:|approve:|release:)/);
    expect(jobs.length).toBe(4);
    for (const job of jobs.slice(1)) {
      const head = job.split("runs-on:")[0];
      expect(head).toContain("github.ref == 'refs/heads/main'");
      expect(head).toContain("github.run_attempt == '1'");
    }
    expect(wf).toMatch(/approve:\n\s+needs: prepare[\s\S]*?environment: worker-production-approval/);
    expect(wf).toMatch(/release:\n\s+needs: \[prepare, approve\][\s\S]*?environment: worker-production\n/);
    expect(wf.match(/--name yachtlab-lab/g)?.length).toBe(1);
    expect(wf).toContain("scripts/lab/check-lab-config.mjs");
    expect(wf).toContain("WORKER_PRODUCTION_DEPLOY_ENABLED");
    // the credentials appear only in the release job, and the key only as a secret / env value (never echoed)
    const release = jobs[3];
    for (const job of jobs.slice(1, 3)) expect(job).not.toContain("WORKER_PRODUCTION_API_TOKEN");
    expect(release).toContain("WORKER_PRODUCTION_API_TOKEN");
    expect(wf).not.toContain("LAB_KEY");
    expect(wf).not.toContain("secret put");
  });
});
