#!/usr/bin/env node
/**
 * main result reuse (DEVOPS-3, D-583).
 *
 * A main push may skip re-running the full test suite only when the exact tree it will deploy was already tested by
 * a successful full-lane pull_request run of this workflow in this repository. That run proves it by uploading an
 * artifact named `ci-full-tree-<tree sha>` from its ci-result job after every required job passed (deploy.yml). The
 * tree of a PR run is that of the merge commit it checked out, so "same tree" means byte-identical files, workflow,
 * lockfile and build config included.
 *
 * Candidates are the non-first parents of the main merge commit (the merged PR heads). Anything unexpected — not a
 * merge commit, an API error, a fork run, another workflow file, no matching artifact — prints `reuse=false`, and the
 * main run takes the full path as before. Prints `reuse=<true|false>` and `reuse_run=<run id>`.
 *
 * Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/name node scripts/ci/reuse-check.mjs <head sha>
 */
import { execFileSync } from "node:child_process";

const SHA = /^[0-9a-f]{40}$/;
const WORKFLOW = ".github/workflows/deploy.yml";

export async function findReuse({ head, tree, parents, repo, get }) {
  if (!SHA.test(head) || !SHA.test(tree) || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return { reuse: false, why: "bad input" };
  const heads = parents.slice(1).filter((p) => SHA.test(p));
  if (heads.length === 0) return { reuse: false, why: "not a merge commit" };
  for (const sha of heads) {
    const runs = await get(`/repos/${repo}/actions/workflows/deploy.yml/runs?head_sha=${sha}&event=pull_request&status=success&per_page=30`);
    for (const run of runs.workflow_runs ?? []) {
      if (run.head_sha !== sha || run.event !== "pull_request" || run.conclusion !== "success") continue;
      if (run.path !== WORKFLOW || run.head_repository?.full_name !== repo || run.repository?.full_name !== repo) continue;
      const arts = await get(`/repos/${repo}/actions/runs/${run.id}/artifacts?name=ci-full-tree-${tree}&per_page=5`);
      if ((arts.artifacts ?? []).some((a) => a.name === `ci-full-tree-${tree}` && a.expired === false && a.workflow_run?.id === run.id))
        return { reuse: true, run: run.id, why: `tree ${tree.slice(0, 12)} passed the full suite in PR run ${run.id} (head ${sha.slice(0, 12)})` };
    }
  }
  return { reuse: false, why: "no successful full-lane PR run for this exact tree" };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let result;
  try {
    const head = process.argv[2] ?? "";
    const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
    const tree = git("rev-parse", `${head}^{tree}`);
    const parents = git("rev-list", "--parents", "-n1", head).split(" ").slice(1);
    const repo = process.env.GITHUB_REPOSITORY ?? "";
    const get = async (path) => {
      const r = await fetch(`https://api.github.com${path}`, {
        headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) throw new Error(`GET ${path}: ${r.status}`);
      return r.json();
    };
    result = await findReuse({ head, tree, parents, repo, get });
  } catch (error) {
    result = { reuse: false, why: `error: ${error.message}` };
  }
  console.error(`reuse check: ${result.why}`);
  console.log(`reuse=${result.reuse ? "true" : "false"}`);
  console.log(`reuse_run=${result.run ?? ""}`);
}
