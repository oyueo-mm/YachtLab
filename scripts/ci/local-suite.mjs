#!/usr/bin/env node
/**
 * The whole test suite outside GitHub Actions (CI-BUDGET-1, D-1920).
 *
 * Runs what deploy.yml runs before a merge (sitemap check, Vitest, type check + test build, every browser spec in both
 * projects) in an agent's own container and writes a report that says exactly WHICH files were tested. It is needed once
 * the repository is private: GitHub Free then includes 2,000 runner minutes a month and one full hosted run costs about 130.
 *
 * What is tested: a separate worktree of <ref> merged with <base>, the same tree a pull request's hosted run checks out.
 * The caller's working copy (uncommitted edits included) is never tested and never touched. The report carries that
 * tree and its browser-input hash (inputs-reuse.mjs), so a later commit or a newer main does not match an old report.
 *
 * Nothing is skipped to get green: the spec list comes from the shard planner (every tests/ui spec file, asserted), a
 * file passes only when Playwright exits 0 for it, and a file that failed is run again only on request (--resume). Every
 * file that needed more than one try is listed in the report as `retried`, so a verifier sees it.
 *
 * Usage:
 *   node scripts/ci/local-suite.mjs run [--ref HEAD] [--base origin/main] [--dir <work dir>] [--workers 3] [--smoke | --only "a.spec.ts b.spec.ts"]
 *   node scripts/ci/local-suite.mjs run --resume --dir <work dir>     run what is still missing or failed (same tree)
 *   node scripts/ci/local-suite.mjs report --dir <work dir>           print the summary and, when complete, the record line
 * A run survives being stopped: every finished file is saved, --resume goes on from there.
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, openSync, closeSync } from "node:fs";
import { cpus } from "node:os";
import { join, resolve } from "node:path";
import { inputsHash } from "./inputs-reuse.mjs";

export const STEPS = ["sitemap", "records", "unit", "build"];

/** Files still to run: everything that has not passed. */
export const pending = (state) => state.specs.filter((f) => state.results[f]?.ok !== true);

/** Folds one Playwright JSON report into per-file results. A file counts as passed only when it ran and nothing in it failed. */
export function fold(state, files, json) {
  const seen = new Map();
  const walk = (suite, file) => {
    const f = suite.file ?? file;
    for (const spec of suite.specs ?? []) {
      const r = seen.get(f) ?? { passed: 0, failed: 0, skipped: 0, failures: [], ms: 0 };
      for (const t of spec.tests ?? []) {
        if (t.status === "skipped") r.skipped++;
        else if (t.status === "expected") r.passed++;
        else { r.failed++; r.failures.push(`[${t.projectName}] ${spec.title}`); }
        for (const x of t.results ?? []) r.ms += x.duration ?? 0;
      }
      seen.set(f, r);
    }
    for (const s of suite.suites ?? []) walk(s, f);
  };
  for (const s of json?.suites ?? []) walk(s, s.file);
  const broken = (json?.errors ?? []).length > 0; // e.g. a file that does not load: no file of this run may count as passed
  for (const f of files) {
    const r = seen.get(f);
    const before = state.results[f];
    const ok = Boolean(r) && !broken && r.failed === 0 && r.passed + r.skipped > 0;
    state.results[f] = { ok, tries: (before?.tries ?? 0) + 1, passed: r?.passed ?? 0, skipped: r?.skipped ?? 0, ms: r?.ms ?? 0,
      failures: [...(before?.failures ?? []), ...(ok ? [] : r?.failures?.length ? r.failures : ["did not run"])] };
  }
  return state;
}

/**
 * The record for scripts/ci/evidence.mjs: `result=fail` as soon as a step or a file failed, `result=pass` when everything passed,
 * null while the run is only incomplete. `full` = every spec file; `smoke` (--smoke) =
 * Vitest, build and the smoke specs, enough only next to an earlier full record. Any other --only list yields no record.
 */
export function recordLine(state) {
  if (!["full", "smoke"].includes(state.scope) || !state.specs.length) return null;
  const all = Object.values(state.results);
  const failed = STEPS.some((s) => state.steps[s]?.ok === false) || all.some((r) => !r.ok);
  if (!failed && (pending(state).length || STEPS.some((s) => state.steps[s]?.ok !== true))) return null;
  const sum = (k) => all.reduce((n, r) => n + r[k], 0);
  return `YACHTLAB-TESTS sha=${state.head} base=${state.base} tree=${state.tree} inputs=${state.inputs} scope=${state.scope} result=${failed ? "fail" : "pass"} specs=${state.specs.length} tests=${sum("passed")} skipped=${sum("skipped")} retried=${all.filter((r) => r.tries > 1).length}`;
}

const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", maxBuffer: 256 << 20 }).trim();

/** Children run in their own process group, so stopping this script leaves no browser or server behind (they would slow or answer the next run). */
const children = new Set();
function killChildren() { for (const p of children) try { process.kill(-p.pid, "SIGTERM"); } catch { /* already gone */ } }

function run(cmd, args, { cwd, log, env = {} }) {
  return new Promise((done) => {
    const out = openSync(log, "a");
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], detached: true });
    children.add(p);
    p.on("close", (code) => { children.delete(p); closeSync(out); done(code ?? 1); });
    p.on("error", () => { closeSync(out); done(1); });
  });
}

function browserPath() {
  if (process.env.PW_CHROMIUM_PATH) return process.env.PW_CHROMIUM_PATH;
  const root = "/opt/pw-browsers";
  if (!existsSync(root)) return "";
  const dir = readdirSync(root).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort().pop();
  const exe = dir ? join(root, dir, "chrome-headless-shell-linux64/chrome-headless-shell") : "";
  return exe && existsSync(exe) ? exe : "";
}

/**
 * The fonts of GitHub's Ubuntu runner: no Inter, no Korean font. An agent container has both, so lines wrap differently and layout
 * checks fail for a reason no CI run has (mobile-home 568x320, 12-30). Same fonts here ⇒ a result comparable to the hosted one.
 */
function fontConfig(dir) {
  const root = "/usr/share/fonts/truetype";
  if (!["dejavu", "liberation", "noto"].every((d) => existsSync(join(root, d)))) return {};
  const file = join(dir, "fonts.conf");
  writeFileSync(file, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>${["dejavu", "liberation", "noto"].map((d) => `<dir>${root}/${d}</dir>`).join("")}<cachedir>${join(dir, "font-cache")}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`);
  return { FONTCONFIG_FILE: file };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const opt = (name, fallback) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : fallback);
  const dir = resolve(opt("dir", "/tmp/yachtlab-suite"));
  const tree = join(dir, "tree");
  const statePath = join(dir, "state.json");
  const save = (s) => writeFileSync(statePath, JSON.stringify(s, null, 1));
  const report = (s) => {
    for (const k of STEPS) console.log(`${k}: ${s.steps[k] ? (s.steps[k].ok ? "pass" : "FAIL") : "not run"}${s.steps[k] ? ` ${Math.round(s.steps[k].ms / 1000)}s` : ""}`);
    const todo = pending(s);
    console.log(`browser: ${s.specs.length - todo.length}/${s.specs.length} files passed`);
    for (const f of todo) if (s.results[f]) console.log(`  FAIL ${f}: ${s.results[f].failures.slice(-4).join(" | ")}`);
    for (const [f, r] of Object.entries(s.results)) if (r.ok && r.tries > 1) console.log(`  retried ${f} (${r.tries} tries): ${r.failures.join(" | ")}`);
    console.log(recordLine(s) ?? "no record: the run is not complete");
  };
  if (command === "report") { report(JSON.parse(readFileSync(statePath, "utf8"))); return; }
  if (command !== "run") { console.error("usage: local-suite.mjs run|report (see the header)"); process.exit(2); }

  process.on("exit", killChildren);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130));
  if (await fetch("http://127.0.0.1:5173/").then(() => true, () => false)) { console.error("port 5173 already answers: stop the other server first, or its files would be tested"); process.exit(1); }
  mkdirSync(dir, { recursive: true });
  let state;
  if (rest.includes("--resume")) {
    state = JSON.parse(readFileSync(statePath, "utf8"));
  } else {
    if (existsSync(tree)) { console.error(`${tree} exists: use --resume, another --dir, or 'git worktree remove' it first`); process.exit(2); }
    const cwd = process.cwd();
    const head = git(cwd, "rev-parse", `${opt("ref", "HEAD")}^{commit}`);
    const base = git(cwd, "rev-parse", `${opt("base", "origin/main")}^{commit}`);
    git(cwd, "worktree", "add", "--quiet", "--detach", tree, head);
    try { git(tree, "merge", "--quiet", "--no-commit", "--no-ff", base); } catch { console.error("the ref does not merge cleanly with the base: update the branch first"); process.exit(1); }
    const sha = git(tree, "write-tree");
    const { specFiles, selected } = await import(join(tree, "scripts/ci/shard-plan.mjs"));
    const smoke = rest.includes("--smoke");
    const only = smoke ? (await import(join(tree, "scripts/ci/impact.mjs"))).SMOKE.join(" ") : opt("only", "");
    state = { head, base, tree: sha, inputs: inputsHash(git(tree, "ls-tree", "-r", "--full-tree", sha)), scope: smoke ? "smoke" : only ? "partial" : "full", specs: selected(specFiles(), only), steps: {}, results: {}, startedAt: new Date().toISOString() };
    save(state);
  }
  // Specs rewrite documentation screenshots in the worktree; anything else changing means the tested files are not the recorded tree.
  const changed = () => git(tree, "diff", "--name-only", state.tree).split("\n").filter((f) => f && !f.startsWith("docs/"));
  if (changed().length) { console.error(`the worktree differs from the recorded tree: ${changed().slice(0, 5).join(", ")}`); process.exit(1); }

  if (!existsSync(join(tree, "node_modules"))) if (await run("npm", ["ci", "--no-audit", "--no-fund"], { cwd: tree, log: join(dir, "install.log") })) { console.error("npm ci failed"); process.exit(1); }
  const step = async (name, cmd, args, env) => {
    if (state.steps[name]?.ok) return;
    const t = Date.now();
    const code = await run(cmd, args, { cwd: tree, log: join(dir, `${name}.log`), env });
    state.steps[name] = { ok: code === 0, ms: Date.now() - t };
    save(state);
    console.log(`${name}: ${code === 0 ? "pass" : "FAIL"} ${Math.round((Date.now() - t) / 1000)}s`);
  };
  await step("sitemap", "node", ["scripts/seo/build-pages.mjs", "--check"]);
  await step("records", "node", ["scripts/context/task-state.mjs", "check"]); // context-sync.yml's check of the hand-written task records
  await step("build", "npm", ["run", "build"], { LEGAL_PREVIEW: "1" });
  if (!state.steps.build.ok) { report(state); process.exit(1); }
  await step("unit", "npm", ["test"]);

  const { PERF_SPECS, GFX_SPECS } = await import(join(tree, "scripts/ci/shard-plan.mjs"));
  const timings = JSON.parse(readFileSync(join(tree, "scripts/ci/playwright-timings.json"), "utf8")).files ?? {};
  const workers = Number(opt("workers", String(Math.max(1, cpus().length - 1))));
  const preview = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], { cwd: tree, stdio: "ignore", detached: true });
  children.add(preview);
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { up = await fetch("http://127.0.0.1:5173/YachtLab/").then((r) => r.ok, () => false); if (!up) await new Promise((r) => setTimeout(r, 500)); }
  if (!up || preview.exitCode !== null) { console.error("the preview server did not start (is port 5173 in use?)"); process.exit(1); }

  const env = { PLAYWRIGHT_JSON_OUTPUT_NAME: join(dir, "result.json"), ...fontConfig(dir), ...(browserPath() ? { PW_CHROMIUM_PATH: browserPath() } : {}) };
  const todo = pending(state);
  const phase = (f) => (PERF_SPECS.includes(f) ? "perf" : GFX_SPECS.includes(f) ? "gfx" : "parallel");
  const slowFirst = todo.filter((f) => phase(f) === "parallel").sort((a, b) => (timings[b] ?? 60) - (timings[a] ?? 60));
  // Batches keep progress on disk (a stopped run loses at most one batch) and still fill every worker.
  const size = workers * 6;
  const bins = Array.from({ length: Math.ceil(slowFirst.length / size) }, () => []);
  slowFirst.forEach((f, i) => bins[i % bins.length].push(f));
  const batches = [...bins.map((files) => ({ files, w: workers, extra: [] })),
    ...todo.filter((f) => phase(f) === "gfx").map((f) => ({ files: [f], w: 1, extra: [] })),
    ...todo.filter((f) => phase(f) === "perf").map((f) => ({ files: [f], w: 1, extra: ["--project=desktop"] }))];
  for (const [i, b] of batches.entries()) {
    const t = Date.now();
    writeFileSync(env.PLAYWRIGHT_JSON_OUTPUT_NAME, "{}");
    await run("npx", ["playwright", "test", ...b.files.map((f) => `tests/ui/${f}`), `--workers=${b.w}`, "--trace=off", "--reporter=list,json", ...b.extra], { cwd: tree, log: join(dir, "browser.log"), env });
    let json = {};
    try { json = JSON.parse(readFileSync(env.PLAYWRIGHT_JSON_OUTPUT_NAME, "utf8")); } catch { /* no report: every file of the batch counts as not run */ }
    fold(state, b.files, json);
    save(state);
    console.log(`batch ${i + 1}/${batches.length}: ${b.files.filter((f) => state.results[f].ok).length}/${b.files.length} files passed, ${Math.round((Date.now() - t) / 1000)}s`);
  }
  if (changed().length) { console.error(`files changed while testing: ${changed().slice(0, 5).join(", ")}`); process.exit(1); }
  state.finishedAt = new Date().toISOString();
  save(state);
  report(state);
  process.exit(recordLine(state) || (state.scope === "partial" && !pending(state).length) ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
