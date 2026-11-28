#!/usr/bin/env node
/**
 * CI-1.2: decides whether a main commit needs a production Worker release, and whether the automatic path may
 * do it (D-100). Pure functions are exported for tests; the CLI is used by deploy-online-worker-auto.yml.
 *
 *  - Worker inputs = every file esbuild bundles from worker/src/index.ts (type-only imports are erased, so a
 *    UI-only change to a shared type file does not count) + the Worker config; the dependency lock only when
 *    the bundle contains npm packages.
 *  - Guarded inputs need the manual release workflow (D-143, narrowing D-100): only what a release cannot take back
 *    or what touches secrets and permissions. `worker/wrangler.toml` is guarded unless the ONLY change is the value,
 *    addition or removal of plain feature-flag/limit variables in `[vars]` (see `configChange`); bindings,
 *    Durable Object migrations, compatibility settings, routes, security variables (origins, sign-in return
 *    address, admin approval, anything secret-like) and data-deleting switches (cleanup flags) stay manual. Admin roles/permissions stay manual. Economy and
 *    reward code is released automatically like any other Worker code, after CI and the independent review of its PR.
 *
 * Usage: node scripts/ci/worker-release-plan.mjs <deployed sha> <head sha>
 *   prints `worker=<none|auto|manual>` and the matching paths; exits 1 when the range cannot be read.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");

/** Always Worker inputs even though esbuild does not report them. */
export const WORKER_EXTRA_INPUTS = ["worker/wrangler.toml", "worker/tsconfig.json"];
/** Added only when the bundle contains npm packages (today it bundles none: the lock only pins the toolchain). */
export const PACKAGE_INPUTS = ["package-lock.json", "package.json"];

/** Inputs whose change needs a reviewed manual release (D-100, narrowed by D-143). */
export const GUARDED = [
  /^worker\/wrangler\.toml$/, // bindings, DO migrations, security vars; plain flag-only [vars] edits are released automatically
  /^worker\/src\/admin\/roles\.ts$/, // admin roles and permissions (who may approve payouts) — permission change
];

export const WRANGLER = "worker/wrangler.toml";
/**
 * `[vars]` keys that are not plain feature flags: security settings, and switches that delete data (an irreversible
 * cleanup such as FRIEND_RESIDUE_CLEANUP). Changing, adding or removing them stays on the manual path.
 */
export const GUARDED_VARS = ["ALLOWED_ORIGINS", "APP_URL", "ADMIN_APPROVAL", "DAILY_SECRET_FROM", "FRIEND_RESIDUE_CLEANUP"];
const SECRET_LIKE = /SECRET|TOKEN|PASSWORD|CREDENTIAL|PRIVATE|_KEY$|^KEY_|ACCOUNT|AUTH|ORIGIN|URL|CLEANUP|DELETE|PURGE|WIPE|ERASE|RESIDUE/;
const PLAIN_VAR = /^([A-Z][A-Z0-9_]*) = "([^"\\]*)"$/;

/** Strict reading of wrangler.toml: everything outside `[vars]` as text, and the plain `[vars]` entries. null = unreadable. */
export function parseConfig(text) {
  if (typeof text !== "string") return null;
  if (/"""|'''/.test(text)) return null;
  const lines = text.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const outside = [], vars = new Map();
  let inVars = false, seen = 0;
  for (const line of lines) {
    if (line.startsWith("[")) {
      inVars = line === "[vars]";
      if (inVars && ++seen > 1) return null;
      if (!inVars) outside.push(line);
      continue;
    }
    if (!inVars) { outside.push(line); continue; }
    const m = PLAIN_VAR.exec(line);
    if (!m || vars.has(m[1])) return null;
    vars.set(m[1], m[2]);
  }
  if (outside.some((l) => /^vars\s*[.=]/.test(l) || /^\[[^\]]*\bvars\b/.test(l))) return null;
  return { outside: outside.join("\n"), vars };
}

/** The plain `[vars]` of a wrangler.toml, or null when it cannot be read strictly. */
export const tomlVars = (text) => parseConfig(text)?.vars ?? null;

/**
 * Classifies a `worker/wrangler.toml` change. Returns "vars" only when everything outside the `[vars]` table is
 * identical (comments and blank lines ignored) and every changed, added or removed variable is a plain
 * `NAME = "value"` line whose name is not a security setting. Anything it cannot read that strictly — multi-line
 * strings, a second `[vars]`, inline tables, dotted keys, odd lines — is "guarded" (fail closed).
 * @param {string | null | undefined} before  file at the active release commit (null: missing)
 * @param {string | null | undefined} after   file at the release candidate
 * @returns {{ kind: "same" | "vars" | "guarded", vars: string[], reason?: string }}
 */
export function configChange(before, after) {
  const read = parseConfig;
  const a = read(before), b = read(after);
  if (!a || !b) return { kind: "guarded", vars: [], reason: "Worker config could not be read strictly" };
  if (a.outside !== b.outside) return { kind: "guarded", vars: [], reason: "Worker config outside [vars] changed (bindings, migrations or settings)" };
  const names = [...new Set([...a.vars.keys(), ...b.vars.keys()])].filter((k) => a.vars.get(k) !== b.vars.get(k)).sort();
  if (names.length === 0) return { kind: "same", vars: [] };
  const security = names.filter((k) => GUARDED_VARS.includes(k) || SECRET_LIKE.test(k));
  if (security.length) return { kind: "guarded", vars: names, reason: `security variables changed (${security.join(", ")})` };
  return { kind: "vars", vars: names };
}

export async function workerInputs(root = ROOT) {
  const { build } = await import("esbuild");
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["worker/src/index.ts"],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
    external: ["cloudflare:*", "node:*"],
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"],
  });
  const all = Object.keys(result.metafile.inputs).map((f) => relative(root, resolve(root, f)));
  const files = all.filter((f) => !f.startsWith("node_modules/") && !f.startsWith(".."));
  const packages = all.some((f) => f.startsWith("node_modules/")) ? PACKAGE_INPUTS : [];
  return [...new Set([...files, ...WORKER_EXTRA_INPUTS, ...packages])].sort();
}

/**
 * @param {string[]} changed  paths changed between the active release and the candidate
 * @param {string[]} inputs   Worker inputs of the candidate
 * @param {(path: string) => { before: string | null, after: string | null }} [readConfig]  file contents at both
 *   commits; without it a Worker config change is always guarded (fail closed)
 * @returns {{ kind: "none" | "auto" | "manual", worker: string[], guarded: string[], vars: string[] }}
 */
export function planRelease(changed, inputs, readConfig) {
  const set = new Set(inputs);
  const worker = changed.filter((f) => set.has(f));
  const vars = [];
  const guarded = worker.filter((f) => {
    if (!GUARDED.some((re) => re.test(f))) return false;
    if (f !== WRANGLER || !readConfig) return true;
    let change;
    try {
      const { before, after } = readConfig(f);
      change = configChange(before, after);
    } catch {
      return true;
    }
    vars.push(...change.vars);
    return change.kind === "guarded";
  });
  return { kind: worker.length === 0 ? "none" : guarded.length ? "manual" : "auto", worker, guarded, vars };
}

/** Reads a file at two commits with git (null when it does not exist there). */
export function gitConfigReader(git, from, to) {
  const show = (sha, path) => {
    const r = git("show", `${sha}:${path}`);
    return r.status === 0 ? r.stdout : null;
  };
  return (path) => ({ before: show(from, path), after: show(to, path) });
}

/** The deploy script annotates releases with `git:<sha> actions:<run>/<attempt>`. Anything else ⇒ null. */
export function deployedCommit(message) {
  const m = /^git:([0-9a-f]{40}) actions:\d+\/\d+$/.exec(message ?? "");
  return m ? m[1] : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [from, to] = process.argv.slice(2);
  let changed;
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", from, to], { cwd: ROOT, stdio: "ignore" });
    changed = execFileSync("git", ["diff", "--no-renames", "--name-only", from, to], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch {
    console.error(`Cannot read the range ${from}..${to} (not an ancestor or missing history).`);
    process.exit(1);
  }
  const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const plan = planRelease(changed, await workerInputs(), gitConfigReader(git, from, to));
  console.log(`worker=${plan.kind}`);
  if (plan.vars.length) console.error(`vars    ${plan.vars.join(", ")}`);
  for (const f of plan.worker) console.error(`${plan.guarded.includes(f) ? "guarded" : "worker "} ${f}`);
}
