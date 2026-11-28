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
 *    addition or removal of plain feature-flag/limit variables in `[vars]`, or an additive Durable Object change
 *    (new SQLite classes with their new bindings, D-144; see `configChange`/`additiveMigration`); other bindings,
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
 * @returns {{ kind: "same" | "vars" | "migration" | "guarded", vars: string[], migrations: string[], reason?: string }}
 */
export function configChange(before, after) {
  const read = parseConfig;
  const a = read(before), b = read(after);
  if (!a || !b) return { kind: "guarded", vars: [], migrations: [], reason: "Worker config could not be read strictly" };
  let migrations = [];
  if (a.outside !== b.outside) {
    const added = additiveMigration(a.outside, b.outside);
    if (!added) return { kind: "guarded", vars: [], migrations: [], reason: "Worker config outside [vars] changed (bindings, migrations or settings)" };
    migrations = added;
  }
  const names = [...new Set([...a.vars.keys(), ...b.vars.keys()])].filter((k) => a.vars.get(k) !== b.vars.get(k)).sort();
  const security = names.filter((k) => GUARDED_VARS.includes(k) || SECRET_LIKE.test(k));
  if (security.length) return { kind: "guarded", vars: names, migrations, reason: `security variables changed (${security.join(", ")})` };
  if (migrations.length) return { kind: "migration", vars: names, migrations };
  if (names.length === 0) return { kind: "same", vars: [], migrations: [] };
  return { kind: "vars", vars: names, migrations: [] };
}

const BINDING_HEADER = "[[durable_objects.bindings]]";
const MIGRATION_HEADER = "[[migrations]]";
const STR = /^([a-z_]+) = "([A-Za-z][A-Za-z0-9_]*)"$/;
const CLASS_LIST = /^(new_sqlite_classes|new_classes) = \[\s*((?:"[A-Za-z][A-Za-z0-9_]*"\s*,?\s*)+)\]$/;
const classList = (line) => {
  const m = CLASS_LIST.exec(line);
  return m ? { kind: m[1], classes: [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]) } : null;
};
function blocks(outside) {
  const out = [{ header: "", lines: [] }];
  for (const line of outside.split("\n").filter(Boolean)) {
    if (line.startsWith("[")) out.push({ header: line, lines: [] });
    else out[out.length - 1].lines.push(line);
  }
  return out;
}
const same = (x, y) => x.header === y.header && x.lines.join("\n") === y.lines.join("\n");

/**
 * D-144: an ADDITIVE Durable Object change — every existing table of the Worker config is unchanged and in place, and
 * the only additions are new `[[durable_objects.bindings]]` tables (exactly `name` + `class_name`) and new trailing
 * `[[migrations]]` tables (exactly `tag` + `new_sqlite_classes`) that create exactly the classes those bindings use.
 * Such a release cannot delete, rename or move stored data (only `deleted_classes` destroys data; renames and
 * transfers move it), but it does move the rollback floor: Cloudflare refuses rollbacks to versions before a class
 * lifecycle change. Anything else — deleted/renamed/transferred classes, KV-backed `new_classes`, edited or reordered
 * tables, a binding to an existing class, `exports` — returns null (manual).
 * @returns {string[] | null}  "tag: Class, Class" per added migration, or null
 */
export function additiveMigration(beforeOutside, afterOutside) {
  const A = blocks(beforeOutside), B = blocks(afterOutside);
  const added = [];
  let i = 0;
  for (const block of B) {
    if (i < A.length && same(A[i], block)) { i++; continue; }
    added.push(block);
  }
  if (i !== A.length || added.length === 0) return null;
  if (B.some((b) => /^\[+exports\b/.test(b.header) || b.lines.some((l) => /^exports\b/.test(l)))) return null;
  const known = new Set(A.flatMap((b) => b.lines.map(classList).filter(Boolean).flatMap((c) => c.classes)));
  const tags = new Set(A.filter((b) => b.header === MIGRATION_HEADER).flatMap((b) => b.lines.map((l) => STR.exec(l)).filter((m) => m?.[1] === "tag").map((m) => m[2])));
  const bindingNames = new Set(A.filter((b) => b.header === BINDING_HEADER).flatMap((b) => b.lines.map((l) => STR.exec(l)).filter((m) => m?.[1] === "name").map((m) => m[2])));
  const boundClasses = [], createdClasses = [], out = [];
  for (const block of added) {
    if (block.lines.length !== 2) return null;
    if (block.header === BINDING_HEADER) {
      const kv = Object.fromEntries(block.lines.map((l) => STR.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
      if (Object.keys(kv).sort().join() !== "class_name,name" || bindingNames.has(kv.name)) return null;
      bindingNames.add(kv.name);
      boundClasses.push(kv.class_name);
    } else if (block.header === MIGRATION_HEADER) {
      const tag = block.lines.map((l) => STR.exec(l)).find((m) => m?.[1] === "tag")?.[2];
      const list = block.lines.map(classList).find(Boolean);
      if (!tag || !list || list.kind !== "new_sqlite_classes" || tags.has(tag)) return null;
      tags.add(tag);
      createdClasses.push(...list.classes);
      out.push(`${tag}: ${list.classes.join(", ")}`);
    } else return null;
  }
  // new migrations must come after every existing one (they apply in file order)
  const order = B.filter((b) => b.header === MIGRATION_HEADER);
  const firstNew = order.findIndex((b) => added.includes(b));
  if (firstNew >= 0 && order.slice(firstNew).some((b) => !added.includes(b))) return null;
  const created = new Set(createdClasses);
  if (created.size !== createdClasses.length || createdClasses.some((c) => known.has(c))) return null;
  if (boundClasses.length !== created.size || boundClasses.some((c) => !created.has(c)) || new Set(boundClasses).size !== boundClasses.length) return null;
  return out;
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
 * @returns {{ kind: "none" | "auto" | "manual", worker: string[], guarded: string[], vars: string[], migrations: string[] }}
 */
export function planRelease(changed, inputs, readConfig) {
  const set = new Set(inputs);
  const worker = changed.filter((f) => set.has(f));
  const vars = [], migrations = [];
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
    migrations.push(...(change.migrations ?? []));
    return change.kind === "guarded";
  });
  return { kind: worker.length === 0 ? "none" : guarded.length ? "manual" : "auto", worker, guarded, vars, migrations };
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
  for (const m of plan.migrations) console.error(`migration (additive) ${m}`);
  for (const f of plan.worker) console.error(`${plan.guarded.includes(f) ? "guarded" : "worker "} ${f}`);
}
