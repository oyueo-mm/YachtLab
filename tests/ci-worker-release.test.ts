import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, cpSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
// @ts-expect-error plain ESM script without types
import { FILE_LINE_GUARDS, GUARDED, authRegions, PAYOUT_CODE, POLICY_SWITCHES, RELEASE_CONTROLS, additiveMigration, configChange, deployedCommit, destructiveStorageLine, planRelease, releaseRun, workerInputs } from "../scripts/ci/worker-release-plan.mjs";
// @ts-expect-error plain ESM script without types
import { releaseLock, reconcilable, diagnoseLock, LockReadError, LOCK_STEP, MAX_PAGES, PER_PAGE } from "../scripts/ci/worker-release-lock.mjs";
// @ts-expect-error plain ESM script without types
import { prepare, verify } from "../scripts/ci/worker-artifact.mjs";
// @ts-expect-error plain ESM script without types
import { GROUPS, LEDGER, POLICY_VARS, canonical, checkPolicy, ledgerProblems, policySnapshot } from "../scripts/ci/policy-gate.mjs";
// @ts-expect-error plain ESM script without types
import { redact } from "../scripts/ci/sync-wiki.mjs";

// Next free migration tags of the real config (a new Durable Object class in main must not break these cases).
const lastTag = Math.max(...[...readFileSync(new URL("../worker/wrangler.toml", import.meta.url), "utf8").matchAll(/^tag = "v(\d+)"$/gm)].map((m) => Number(m[1])));
const T1 = `v${lastTag + 1}`, T2 = `v${lastTag + 2}`;

/** CI-1.2 (D-100): automatic Worker release decisions. No network, no Cloudflare. */
const ROOT = resolve(import.meta.dirname, "..");
const SCRIPT = join(ROOT, "scripts/ci/auto-deploy-online-worker.mjs");

describe("Worker inputs (esbuild bundle of worker/src/index.ts)", () => {
  it("contains the Worker and the shared code it runs, not UI-only modules", async () => {
    const inputs = await workerInputs();
    for (const f of ["worker/src/index.ts", "worker/src/hub.ts", "worker/wrangler.toml", "src/online/room.ts", "src/engine.ts", "src/economy/live/catalog.ts"]) expect(inputs).toContain(f);
    for (const f of ["src/App.tsx", "src/play/OnlineGame.tsx", "src/review/ReviewPage.tsx", "src/shell/MatchRewards.tsx", "index.html", "docs/context/DECISIONS.md"]) expect(inputs).not.toContain(f);
    // The bundle has no npm packages today, so a UI dependency bump is not a Worker change.
    expect(inputs).not.toContain("package-lock.json");
  });
});

describe("release plan", () => {
  const inputs = ["worker/src/index.ts", "worker/wrangler.toml", "worker/src/economy.ts", "src/online/room.ts", "src/economy/live/config.ts", "src/economy/live/catalog.ts"];
  /** A source edit that touches no guarded line (RA-SO-4). */
  const plain = (f: string) => ({ before: `// ${f}\nexport const a = 1;\n`, after: `// ${f}\nexport const a = 2;\n` });
  it("skips UI and docs changes", () => {
    expect(planRelease(["src/App.tsx", "docs/x.md", "package-lock.json"], inputs)).toEqual({ kind: "none", worker: [], guarded: [], vars: [], migrations: [], payout: [] });
  });
  it("releases Worker and shared-code changes automatically", () => {
    expect(planRelease(["src/App.tsx", "src/online/room.ts", "src/engine.ts"], [...inputs, "src/engine.ts"], plain)).toMatchObject({ kind: "auto", worker: ["src/online/room.ts", "src/engine.ts"] });
  });
  it("sends Worker config to the manual workflow when its contents cannot be compared (fail closed)", () => {
    expect(planRelease(["worker/src/index.ts", "worker/wrangler.toml"], inputs)).toMatchObject({ kind: "manual", guarded: ["worker/src/index.ts", "worker/wrangler.toml"] });
    const broken = () => { throw new Error("git failed"); };
    expect(planRelease(["worker/wrangler.toml"], inputs, broken)).toMatchObject({ kind: "manual" });
    expect(planRelease(["worker/wrangler.toml"], inputs, () => ({ before: null, after: 'name = "x"\n' }))).toMatchObject({ kind: "manual" });
  });
  it("D-300: pricing, catalog and fingerprinted payout code are automatic (named as payout code); unfingerprinted payout code and admin roles stay manual", () => {
    for (const f of ["src/economy/live/config.ts", "src/economy/live/catalog.ts", "src/economy/live/draw.ts", "src/economy/live/content-items.ts", "src/economy/live/seasons.ts", "worker/src/daily-api.ts"]) {
      expect(planRelease([f], [...inputs, f], plain), f).toMatchObject({ kind: "auto", guarded: [], payout: [] });
    }
    // D-300 (owner 2026-11-29): payout code is released automatically; the policy gate (approved fingerprints) and the
    // guarded lines (payout wiring) are what keep amounts and issuance paths under owner approval
    for (const f of ["src/economy/live/offline.ts", "src/daily/contract.ts"]) {
      expect(planRelease([f], [...inputs, f], plain), f).toMatchObject({ kind: "auto", guarded: [], payout: [f] });
      expect(PAYOUT_CODE.some((re: RegExp) => re.test(f)), f).toBe(true);
    }
    // PR #198 verification H-1: payout code outside every policy fingerprint (welcome grants, guest wallet policy,
    // admin payouts) can issue currency without any fingerprint changing: manual
    for (const f of ["src/economy/live/rewards.ts", "src/economy/retention/policy.ts", "worker/src/economy.ts", "worker/src/grants.ts", "worker/src/retention.ts", "worker/src/admin/grant-port.ts", "worker/src/guest-wallet.ts", "worker/src/offline-play.ts"]) {
      expect(planRelease([f], [...inputs, f], plain), f).toMatchObject({ kind: "manual", guarded: [f], payout: [] });
    }
    expect(planRelease(["worker/src/admin/roles.ts"], [...inputs, "worker/src/admin/roles.ts"], plain)).toMatchObject({ kind: "manual", guarded: ["worker/src/admin/roles.ts"] });
    // payout wiring inside an automatic payout file stays manual (guarded line)
    const wiring = { before: "export const x = 1;\n", after: "export const x = 1;\nexport const GRANT_SOURCES = [\"a\", \"b\"];\n" };
    expect(planRelease(["src/economy/live/offline.ts"], [...inputs, "src/economy/live/offline.ts"], () => wiring)).toMatchObject({ kind: "manual", payout: [] });
    // the ledger is not a Worker input: its entries are judged by their owner approval evidence (policy-trust.mjs)
    expect(planRelease(["docs/operations/policy-approvals.json", "src/online/room.ts"], inputs, plain)).toMatchObject({ kind: "auto", guarded: [] });
    expect(planRelease(["docs/operations/policy-approvals.json"], inputs)).toMatchObject({ kind: "none" });
  });
  it("D-307: the sign-in and admin re-auth trust boundary is manual, including auth blocks inside index.ts", () => {
    for (const f of ["worker/src/oidc.ts", "worker/src/accounts-api.ts", "worker/src/admin/api.ts", "worker/src/admin/store.ts", "worker/src/account.ts"]) {
      expect(planRelease([f], [...inputs, f], plain), f).toMatchObject({ kind: "manual", guarded: [f] });
    }
    const real = readFileSync(join(ROOT, "worker/src/index.ts"), "utf8");
    const edit = (from: string, to: string) => {
      expect(real).toContain(from);
      return planRelease(["worker/src/index.ts"], [...inputs, "worker/src/index.ts"], () => ({ before: real, after: real.replace(from, to) })).kind;
    };
    // QA probe (PR #206): auth bypasses with no keyword on the changed line are caught by the marked regions
    expect(edit("        return r.ok && !r.restricted ? m[1] : null;", "        return !r.restricted ? m[1] : null;")).toBe("manual");
    expect(edit("const ok = await this.store.authenticate(session, Date.now());", "const ok = true || await this.store.authenticate(session, Date.now());")).toBe("manual");
    expect(edit("(adminSettings(env).accounts.has(userId) ?", "(true ?")).toBe("manual");
    expect(edit("given.length === token.length && sameText(given, token);", "true;")).toBe("manual");
    // removing a marker, or an auth identifier anywhere in the file, is manual
    expect(edit("// release-guard:auth end", "")).toBe("manual");
    expect(edit("const me = await sessionUser(request, backends);", "const me = { userId: \"u\", restricted: false };")).toBe("manual");
    // ordinary edits outside the auth blocks stay automatic
    expect(edit("// Server AI matches are retired (D-1292): no room, budget or reward is touched. Past matches stay in the records.", "// Retired.")).toBe("auto");
    expect(authRegions(real)).toHaveLength(4);
    expect(authRegions("// release-guard:auth begin\nx")).toBeNull();
    expect(FILE_LINE_GUARDS.map((g: { file: RegExp }) => g.file.test("worker/src/index.ts"))).toContain(true);
  });
  it("D-301: additive storage code is automatic, destructive storage lines are manual", () => {
    const add = (line: string) => planRelease(["worker/src/hub.ts"], [...inputs, "worker/src/hub.ts"], () => ({ before: "export {};\n", after: `export {};\n${line}\n` }));
    for (const line of [
      'sql.exec("CREATE TABLE IF NOT EXISTS t (k TEXT PRIMARY KEY, v TEXT)");', 'sql.exec("CREATE INDEX IF NOT EXISTS i ON t (v)");',
      'sql.exec("ALTER TABLE t ADD COLUMN at INTEGER");', 'sql.exec("DELETE FROM t WHERE expires <= ?", now);', 'sql.exec("UPDATE t SET v = ? WHERE k = ?", v, k);',
      "await this.ctx.storage.delete(key);",
    ]) expect(add(line), line).toMatchObject({ kind: "auto" });
    for (const line of [
      'sql.exec("DROP TABLE t");', 'sql.exec("drop index if exists i");', 'sql.exec("ALTER TABLE t DROP COLUMN v");', 'sql.exec("ALTER TABLE t RENAME TO u");',
      'sql.exec("DELETE FROM t");', 'sql.exec(`DELETE FROM "t"`);', 'sql.exec("UPDATE t SET v = 0");', "await this.ctx.storage.deleteAll();",
    ]) {
      expect(destructiveStorageLine(line), line).toBe(true);
      expect(add(line), line).toMatchObject({ kind: "manual" });
    }
    // an existing destructive line that is unchanged does not guard an unrelated edit
    const keep = 'sql.exec("DROP TABLE legacy");\n';
    expect(planRelease(["worker/src/hub.ts"], [...inputs, "worker/src/hub.ts"], () => ({ before: keep + "export const a = 1;\n", after: keep + "export const a = 2;\n" }))).toMatchObject({ kind: "auto" });
  });
  it("D-143: a flag-only edit of the real wrangler.toml is automatic, with the changed variables reported", () => {
    // fixtures flip SOCIAL_V2 and add RETENTION themselves (both "on" in the shipped file since D-205/D-206)
  const real = readFileSync(join(ROOT, "worker/wrangler.toml"), "utf8").replace('SOCIAL_V2 = "on"', 'SOCIAL_V2 = "off"').replace(/^RETENTION = "on"\n/m, "");
    const flipped = real.replace('SOCIAL_V2 = "off"', 'SOCIAL_V2 = "on"').replace('MAX_ROOMS = "50"', 'MAX_ROOMS = "40"');
    expect(flipped).not.toBe(real);
    const read = () => ({ before: real, after: flipped });
    expect(planRelease(["worker/wrangler.toml", "src/online/room.ts"], inputs, read)).toEqual({ kind: "auto", worker: ["worker/wrangler.toml", "src/online/room.ts"], guarded: [], vars: ["MAX_ROOMS", "SOCIAL_V2"], migrations: [], payout: [] });
  });
  it("RA-SO-4: a changed line that reads a security / deletion / payout switch or wires the payout engine is manual", () => {
    const real = readFileSync(join(ROOT, "worker/src/index.ts"), "utf8");
    const edit = (from: string, to: string) => {
      expect(real).toContain(from);
      return planRelease(["worker/src/index.ts"], inputs, () => ({ before: real, after: real.replace(from, to) }));
    };
    for (const [from, to] of [
      // a data-deleting switch default flipped in code (FRIEND_RESIDUE_CLEANUP is a guarded variable)
      ['env.FRIEND_RESIDUE_CLEANUP : "off")', 'env.FRIEND_RESIDUE_CLEANUP : "on")'],
      // payout sources or the retention policy overridden where the engine is wired
      ["this.grants = new RewardGrants(this.econSql(), this.econ, { enabled: this.grantSources() });", "this.grants = new RewardGrants(this.econSql(), this.econ, { enabled: new Set(GRANT_SOURCES) });"],
      ["this.retention = new RetentionStore(this.econSql(), this.grants);", "this.retention = new RetentionStore(this.econSql(), this.grants, CUSTOM);"],
      // a payout switch read differently (the policy gate assumes `=== "on"`)
      ['return this.env.ECONOMY === "on";', 'return this.env.ECONOMY !== "off";'],
      // the C5 master switch handed to admin payouts
      ["rewardsOn: this.retentionOn }", "rewardsOn: true }"],
      // a new read of a secret or security variable
      ["const epoch = ", "const leak = this.env.AUTH_SECRET;\n    const epoch = "],
    ]) expect(edit(from, to), to).toMatchObject({ kind: "manual", guarded: ["worker/src/index.ts"] });
    // ordinary edits, including comments that name the switches, stay automatic
    expect(edit("const ADMIN_OPS = new Set([", "const ADMIN_OPS = new Set([ ")).toMatchObject({ kind: "auto", guarded: [] });
    expect(edit("  /** Redeem code: a direct C5 grant", "  // env.AUTH_SECRET is never read here\n  /** Redeem code: a direct C5 grant")).toMatchObject({ kind: "auto" });
    // a new file with such a line, or a file that cannot be read, is manual
    expect(planRelease(["worker/src/new.ts"], [...inputs, "worker/src/new.ts"], () => ({ before: null, after: "export const x = (env: any) => env.ALLOWED_ORIGINS;" }))).toMatchObject({ kind: "manual" });
    expect(planRelease(["src/online/room.ts"], inputs, () => { throw new Error("git failed"); })).toMatchObject({ kind: "manual" });
    // #161 verification M-1: destructuring, spreads, bracket and optional access, a leading block comment
    const accounts = readFileSync(join(ROOT, "worker/src/accounts-api.ts"), "utf8");
    const destructure = "const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, AUTH_SECRET: key, APP_URL: app } = env;";
    expect(accounts).toContain(destructure);
    expect(planRelease(["worker/src/accounts-api.ts"], [...inputs, "worker/src/accounts-api.ts"], () => ({ before: accounts, after: accounts.replace(destructure, 'const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, APP_URL: app } = env; const key = "x".repeat(32);') }))).toMatchObject({ kind: "manual" });
    for (const line of [destructure, 'authConfig({ ...env, AUTH_SECRET: "x" })', 'env["AUTH_SECRET"]', "env?.ALLOWED_ORIGINS", "/* x */ env.FRIEND_RESIDUE_CLEANUP", "  AUTH_SECRET: key,"]) {
      expect(planRelease(["worker/src/new.ts"], [...inputs, "worker/src/new.ts"], () => ({ before: "export {};\n", after: `export {};\n${line}\n` })), line).toMatchObject({ kind: "manual" });
    }
    for (const line of ["// env.AUTH_SECRET", 'if (env.SOCIAL_V2 === "on") x();', "const PAGES_URL = 1;"]) {
      expect(planRelease(["worker/src/new.ts"], [...inputs, "worker/src/new.ts"], () => ({ before: "export {};\n", after: `export {};\n${line}\n` })), line).toMatchObject({ kind: "auto" });
    }
    // the switches named here are exactly the policy gate's
    expect([...POLICY_SWITCHES].sort()).toEqual(Object.keys(POLICY_VARS).sort());
  });
  it("RA-SO-4: names containing KEY, OIDC or ISSUER are security variables (D-143 wording)", () => {
    const real = readFileSync(join(ROOT, "worker/wrangler.toml"), "utf8").replace('SOCIAL_V2 = "on"', 'SOCIAL_V2 = "off"'); // the fixture edits next to SOCIAL_V2 (shipped "on", D-206)
    for (const name of ["API_KEYS", "KEYRING", "SIGNING_KEY_V2", "TEST_OIDC_ISSUER", "OIDC_AUDIENCE"]) {
      expect(configChange(real, real.replace('SOCIAL_V2 = "off"', `SOCIAL_V2 = "off"\n${name} = "x"`)), name).toMatchObject({ kind: "guarded", reason: expect.stringContaining("security") });
    }
  });
  it("every guarded pattern matches a real Worker input (no dead entries)", async () => {
    expect(GUARDED).toHaveLength(15);
    expect(PAYOUT_CODE).toHaveLength(2);
    const real = await workerInputs();
    for (const re of [...GUARDED, ...PAYOUT_CODE]) expect(real.some((f: string) => re.test(f)), String(re)).toBe(true);
  }, 60_000);
  it("reads only this pipeline's release annotation", () => {
    const sha = "ddf208f1800e859afd61d330bd6ae322b207d5c5";
    expect(deployedCommit(`git:${sha} actions:46113118303/1`)).toBe(sha);
    // current short form (Cloudflare truncates the annotation at about 50 characters)
    expect(deployedCommit(`git:${sha.slice(0, 16)} r:46181152673/1`)).toBe(sha.slice(0, 16));
    // the truncated long form of INT-1 run 46181152673, cut anywhere inside " actions:<run>/<attempt>"
    const long = `git:${sha} actions:46181152673/1`;
    for (let n = 45; n <= long.length; n++) expect(deployedCommit(long.slice(0, n)), long.slice(0, n)).toBe(sha);
    for (const m of [undefined, "", "Rollback to 837e6a1e", `git:${sha}`, `git:${sha.slice(0, 7)} actions:1/1`, `git:${sha} deployed by hand`, `git:${sha.slice(0, 16)} r:1`, `git:${sha.slice(0, 15)} r:1/1`, `git:${sha.slice(0, 16)}`]) expect(deployedCommit(m), String(m)).toBeNull();
    // the release message stays well below the truncation limit
    const script = readFileSync(join(ROOT, "scripts/ci/deploy-online-worker.mjs"), "utf8");
    expect(script).toContain("const message = `git:${(commit ?? \"\").slice(0, 16)} r:${process.env.GITHUB_RUN_ID}/${process.env.GITHUB_RUN_ATTEMPT}`;");
    expect(`git:${sha.slice(0, 16)} r:${"9".repeat(12)}/9`.length).toBeLessThanOrEqual(40);
  });
});

describe("Worker config change classification (D-143)", () => {
  // fixtures flip SOCIAL_V2 and add RETENTION themselves (both "on" in the shipped file since D-205/D-206)
  const real = readFileSync(join(ROOT, "worker/wrangler.toml"), "utf8").replace('SOCIAL_V2 = "on"', 'SOCIAL_V2 = "off"').replace('DAILY_RANKING = "on"', 'DAILY_RANKING = "off"').replace(/^RETENTION = "on"\n/m, "");
  const edit = (from: string, to: string) => { expect(real).toContain(from); return configChange(real, real.replace(from, to)); };
  it("treats identical files and comment-only edits as no config change", () => {
    expect(configChange(real, real)).toEqual({ kind: "same", vars: [], migrations: [] });
    expect(configChange(real, real.replace("# Workers Free supports", "# Workers Free (still) supports") + "\n# trailing note\n")).toEqual({ kind: "same", vars: [], migrations: [] });
  });
  it("allows allow-listed flags and bounded limits to change or appear", () => {
    expect(edit('DAILY_RANKING = "off"', 'DAILY_RANKING = "on"')).toEqual({ kind: "vars", vars: ["DAILY_RANKING"], migrations: [] });
    expect(edit('NOTICES = "on"', 'NOTICES = "on"\nRETENTION = "on"')).toEqual({ kind: "vars", vars: ["RETENTION"], migrations: [] });
    expect(edit('MAX_ROOMS = "50"', 'MAX_ROOMS = "80"')).toEqual({ kind: "vars", vars: ["MAX_ROOMS"], migrations: [] });
  });
  it("D-219: adds or changes any other plain variable automatically, but not secrets, odd values or removals", () => {
    // an allow-listed payout switch keeps its own rule (on/off only)
    expect(edit('GUEST_WALLET = "on"', 'GUEST_WALLET = "off"').kind).toBe("vars");
    expect(edit('GUEST_WALLET = "on"', 'GUEST_WALLET = "yes"').kind).toBe("guarded");
    for (const to of ['SOCIAL_V2 = "off"\nNEW_FLAG = "on"', 'SOCIAL_V2 = "off"\nLOBBY_MODE = "classic-2"']) expect(edit('SOCIAL_V2 = "off"', to).kind, to).toBe("vars");
    for (const to of ['SOCIAL_V2 = "off"\nNEW_FLAG = "on now"', 'SOCIAL_V2 = "off"\nNEW_FLAG = "' + "x".repeat(65) + '"', 'SOCIAL_V2 = "off"\nADMIN_ACCOUNTS = "a"', ...["SUPER_ADMIN", "ROLE_SET", "OWNER_ONLY", "PERMISSION_MODE", "BYPASS_CHECKS", "SKIP_LIMITS", "ALLOW_ALL"].map((n) => `SOCIAL_V2 = "off"\n${n} = "on"`)]) expect(edit('SOCIAL_V2 = "off"', to).kind, to).toBe("guarded");
  });
  it("keeps removals, unknown names, odd values and out-of-bound limits manual (#151 verification M-3, Low)", () => {
    for (const [from, to] of [
      ['MAILBOX = "on"\n', ''], // --keep-vars would leave it live
      ['SOCIAL_V2 = "off"', 'SOCIAL_V2 = "off"\nGOOGLE_CLIENT_ID = "123.apps.googleusercontent.com"'],
      ['SOCIAL_V2 = "off"', 'SOCIAL_V2 = "yes"'],
      ['MAX_ROOMS = "50"', 'MAX_ROOMS = "5000"'],
      ['DAILY_ROOM_LIMIT = "300"', 'DAILY_ROOM_LIMIT = "0"'],
      ['TURN_TIMEOUT_MS = "120000"', 'TURN_TIMEOUT_MS = "12e4"'],
    ]) expect(edit(from, to).kind, to || from).toBe("guarded");
  });
  it("keeps bindings, migrations and other settings on the manual path", () => {
    for (const [from, to] of [
      ['tag = "v6"', `tag = "${T1}"`],
      ['new_sqlite_classes = ["DailyBoard"]', 'new_sqlite_classes = ["DailyBoard", "X"]'],
      ['name = "HUB"', 'name = "HUB2"'],
      ['compatibility_date = "2026-11-01"', 'compatibility_date = "2026-12-01"'],
      ['workers_dev = true', 'workers_dev = false'],
      ['invocation_logs = false', 'invocation_logs = true'],
      ['[vars]', `[[migrations]]\ntag = "${T1}"\ndeleted_classes = ["FriendIndex"]\n\n[vars]`],
      ['[vars]', '[[r2_buckets]]\nbinding = "B"\nbucket_name = "b"\n\n[vars]'],
    ]) expect(edit(from, to).kind, from).toBe("guarded");
  });
  describe("D-144: additive Durable Object changes", () => {
    const binding = (name: string, cls: string) => `[[durable_objects.bindings]]\nname = "${name}"\nclass_name = "${cls}"\n\n`;
    const migration = (tag: string, line: string) => `[[migrations]]\ntag = "${tag}"\n${line}\n\n`;
    const add = (...tables: string[]) => configChange(real, real.replace("[vars]", tables.join("") + "[vars]"));
    it("releases a new SQLite class with its new binding automatically, and reports it", () => {
      expect(add(binding("SEASON", "SeasonBoard"), migration(T1, 'new_sqlite_classes = ["SeasonBoard"]'))).toEqual({ kind: "migration", vars: [], migrations: [`${T1}: SeasonBoard`] });
      const withBindings = real.replace('[[durable_objects.bindings]]\nname = "ROOMS"', binding("A", "ClassA") + binding("B", "ClassB") + '[[durable_objects.bindings]]\nname = "ROOMS"').replace("[vars]", migration(T1, 'new_sqlite_classes = ["ClassA"]') + migration(T2, 'new_sqlite_classes = ["ClassB"]') + "[vars]");
      expect(configChange(real, withBindings)).toMatchObject({ kind: "migration", migrations: [`${T1}: ClassA`, `${T2}: ClassB`] });
      expect(configChange(real, real.replace("[vars]", binding("S", "S1") + migration(T1, 'new_sqlite_classes = ["S1"]') + "[vars]").replace('SOCIAL_V2 = "off"', 'SOCIAL_V2 = "on"'))).toEqual({ kind: "migration", vars: ["SOCIAL_V2"], migrations: [`${T1}: S1`] });
      // never together with a security variable or an odd value (D-219: a new plain variable is fine)
      expect(configChange(real, real.replace("[vars]", binding("S", "S1") + migration(T1, 'new_sqlite_classes = ["S1"]') + "[vars]").replace('ADMIN_APPROVAL = "single-operator"', 'ADMIN_APPROVAL = "one"')).kind).toBe("guarded");
      expect(configChange(real, real.replace("[vars]", binding("S", "S1") + migration(T1, 'new_sqlite_classes = ["S1"]') + "[vars]").replace('SOCIAL_V2 = "off"', 'SOCIAL_V2 = "off"\nNEW_THING = "1 2"')).kind).toBe("guarded");
    });
    it("keeps destructive, moving, KV-backed, edited or unmatched changes manual", () => {
      const cases: [string, string[]][] = [
        ["delete", [migration(T1, 'deleted_classes = ["FriendIndex"]')]],
        ["rename", [binding("F2", "Friends2"), migration(T1, 'renamed_classes = [{ from = "FriendIndex", to = "Friends2" }]')]],
        ["transfer", [binding("T", "T1"), migration(T1, 'transferred_classes = [{ from = "X", from_script = "other", to = "T1" }]')]],
        ["kv-backed", [binding("K", "K1"), migration(T1, 'new_classes = ["K1"]')]],
        ["no binding", [migration(T1, 'new_sqlite_classes = ["Lonely"]')]],
        ["binding only", [binding("EXTRA", "MatchHub")]],
        ["binding to another class", [binding("S", "Other"), migration(T1, 'new_sqlite_classes = ["S1"]')]],
        ["reused tag", [binding("S", "S1"), migration("v6", 'new_sqlite_classes = ["S1"]')]],
        ["existing class", [binding("S", "MatchHub"), migration(T1, 'new_sqlite_classes = ["MatchHub"]')]],
        ["duplicate binding name", [binding("HUB", "S1"), migration(T1, 'new_sqlite_classes = ["S1"]')]],
        ["extra key", [binding("S", "S1"), `[[migrations]]\ntag = "${T1}"\nnew_sqlite_classes = ["S1"]\ndeleted_classes = ["FriendIndex"]\n\n`]],
        ["exports", [binding("S", "S1"), '[exports]\nS1 = "created"\n\n']],
        // M-4: a new binding may not take a variable's, a secret's or a secret-like name
        ...["ADMIN_ACCOUNTS", "AUTH_SECRET", "ECONOMY", "SOCIAL_V2", "MY_TOKEN", "NEW_ORIGIN", "lower"].map((n): [string, string[]] => [`binding ${n}`, [binding(n, "S1"), migration(T1, 'new_sqlite_classes = ["S1"]')]]),
      ];
      for (const [name, tables] of cases) expect(add(...tables).kind, name).toBe("guarded");
      const early = real.replace('[[migrations]]\ntag = "v1"', migration("v0", 'new_sqlite_classes = ["S1"]') + '[[migrations]]\ntag = "v1"').replace("[vars]", binding("S", "S1") + "[vars]");
      expect(configChange(real, early).kind).toBe("guarded");
      expect(configChange(real, real.replace('[[durable_objects.bindings]]\nname = "FEEDBACK"\nclass_name = "SuggestionBoard"\n', "")).kind).toBe("guarded");
      expect(additiveMigration("a = 1", "a = 1")).toBeNull();
    });
  });
  it("keeps security variables, anything secret-like and data-deleting switches on the manual path", () => {
    expect(edit('ALLOWED_ORIGINS = "https://oyueo-mm.github.io,https://yachtdicelab.app"', 'ALLOWED_ORIGINS = "https://oyueo-mm.github.io,https://yachtdicelab.app,https://evil.example"')).toMatchObject({ kind: "guarded" });
    expect(edit('APP_URL = "https://oyueo-mm.github.io/YachtLab/"', 'APP_URL = "https://evil.example/"')).toMatchObject({ kind: "guarded" });
    expect(edit('ADMIN_APPROVAL = "single-operator"', 'ADMIN_APPROVAL = "single"')).toMatchObject({ kind: "guarded" });
    for (const name of ["DAILY_SECRET_FROM", "AUTH_SECRET", "ADMIN_ACCOUNTS", "CF_API_TOKEN", "SIGNING_KEY", "GOOGLE_CLIENT_ID_URL", "GOOGLE_CLIENT_ID", "FRIEND_RESIDUE_CLEANUP", "ACCOUNT_PURGE", "MATCH_DELETE", "ADMIN_REAUTH"]) {
      expect(edit('SOCIAL_V2 = "off"', `SOCIAL_V2 = "off"\n${name} = "x"`), name).toMatchObject({ kind: "guarded" });
    }
    // a flag change bundled with a security change is still manual
    expect(configChange(real, real.replace('DAILY_RANKING = "off"', 'DAILY_RANKING = "on"').replace('ADMIN_APPROVAL = "single-operator"', 'ADMIN_APPROVAL = "x"'))).toMatchObject({ kind: "guarded", vars: ["ADMIN_APPROVAL", "DAILY_RANKING"] });
  });
  it("fails closed on anything it cannot read strictly", () => {
    for (const [from, to] of [
      ['SOCIAL_V2 = "off"', 'SOCIAL_V2 = "off" # on soon'],
      ['SOCIAL_V2 = "off"', "SOCIAL_V2 = 'off'"],
      ['SOCIAL_V2 = "off"', 'SOCIAL_V2 = """off"""'],
      ['SOCIAL_V2 = "off"', 'SOCIAL_V2 = { a = 1 }'],
      ['SOCIAL_V2 = "off"', 'SOCIAL_V2 = "off"\nSOCIAL_V2 = "on"'],
      ['SOCIAL_V2 = "off"', 'social_v2 = "on"'],
      ['APP_URL', '[vars]\nAPP_URL'],
      ['[vars]', '[env.production.vars]\nX = "1"\n\n[vars]'],
      ['[vars]', 'vars.X = "1"\n[vars]'],
    ]) expect(edit(from, to).kind, to).toBe("guarded");
    expect(configChange(null, real).kind).toBe("guarded");
    expect(configChange(real, undefined).kind).toBe("guarded");
  });
});

describe("policy gate (D-143)", () => {
  const ledger = () => JSON.parse(readFileSync(join(ROOT, LEDGER), "utf8"));
  const realVars = () => {
    const vars = new Map<string, string>();
    const text = readFileSync(join(ROOT, "worker/wrangler.toml"), "utf8");
    for (const m of text.matchAll(/^([A-Z][A-Z0-9_]*) = "([^"]*)"$/gm)) vars.set(m[1], m[2]);
    return vars;
  };
  let snap: Record<string, { fingerprint: string; flag?: boolean }>;
  const snapshot = async () => (snap ??= await policySnapshot());

  it("the current tree's economy/reward policy and switches are recorded as approved (add the owner's approval to the ledger when this fails)", async () => {
    const result = checkPolicy(await snapshot(), realVars(), ledger());
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  }, 60_000);

  it("fingerprints what players are paid or charged, not how the code is written", { timeout: 120_000 }, async () => {
    const copy = () => {
      const dir = mkdtempSync(join(tmpdir(), "yl-policy-"));
      cpSync(join(ROOT, "src"), join(dir, "src"), { recursive: true });
      cpSync(join(ROOT, "worker/src"), join(dir, "worker/src"), { recursive: true });
      return dir;
    };
    const patch = (dir: string, file: string, from: string, to: string) => {
      const text = readFileSync(join(dir, file), "utf8");
      expect(text, `${file}: ${from}`).toContain(from);
      writeFileSync(join(dir, file), text.replace(from, to));
    };
    const base = await snapshot();
    // refactor: comments and a renamed local helper keep every fingerprint
    const same = copy();
    patch(same, "src/economy/live/rewards.ts", "const popcount = (n: number) => {", "// refactor\nconst popcount = (n: number) => {");
    patch(same, "src/economy/live/rewards.ts", "c.yachtFaces = popcount(mask);", "c.yachtFaces = ((x: number) => popcount(x))(mask);");
    expect(await policySnapshot(same)).toEqual(base);
    // a match reward, a draw price, a grant limit, a retention amount and the daily approval each change their group only
    const changes: [string, string, string, string][] = [
      ["rewards", "src/economy/live/config.ts", "random: { complete: 4, win: 3, draw: 2 }", "random: { complete: 4, win: 4, draw: 2 }"],
      ["draw", "src/economy/live/draw.ts", "export const DRAW_COST = 250;", "export const DRAW_COST = 200;"],
      ["catalog", "src/economy/live/config.ts", "  rare: { coins: 700, gems: 45 },", "  rare: { coins: 650, gems: 45 },"],
      ["rewards", "src/economy/live/rewards.ts", "if (input.score >= 200) add(\"t200\");", "if (input.score >= 180) add(\"t200\");"], // (also a guarded file)
      ["grants", "worker/src/grants.ts", "attendance: { coins: 200, gems: 10, items: 0 },", "attendance: { coins: 300, gems: 10, items: 0 },"],
      ["daily", "src/daily/contract.ts", "export const DAILY_REWARD_POLICY = \"DAILY-REWARD-1@1\";", "export const DAILY_REWARD_POLICY = \"DAILY-REWARD-1@2\";"],
      // D-219: prices are their own (recorded, not gated) group; pricing rules are probed over their whole input domain
      ["catalog", "src/economy/live/catalog.ts", "if (i.retired || i.tier === \"special\" || i.tier === \"basic\") return null;", "if (i.retired || i.tier === \"special\" || i.tier === \"basic\") return null;\n  if (i.category === \"board\" && currency === \"gems\") return 1;"],
      ["catalog", "src/economy/live/catalog.ts", "const amount = UPGRADE_COINS[i.tier][level - 1];", "const amount = UPGRADE_COINS[i.tier][level - 1] / 10;"],
      ["catalog", "src/economy/live/catalog.ts", "return SLOTS.prices[n]?.[currency] ?? null;", "return n > 2 ? 1 : SLOTS.prices[n]?.[currency] ?? null;"],
      // item DATA (H-2): a tier or acquisition change, and an id-specific price rule
      ["catalog", "src/economy/live/content-items.ts", 'D("ruby", "epic",', 'D("ruby", "common",'],
      ["catalog", "src/economy/live/content-items.ts", '{ ...glowUp("#5fe3a4"), acquisition: "gems" }', '{ ...glowUp("#5fe3a4"), acquisition: "either" }'],
      ["catalog", "src/economy/live/catalog.ts", "if (i.retired || i.tier === \"special\" || i.tier === \"basic\") return null;", "if (i.retired || i.tier === \"special\" || i.tier === \"basic\") return null;\n  if (i.id.includes(\"ruby\")) return 1;"],
      ["catalog", "src/economy/live/catalog.ts", "export const isDefaultItem = (i: ItemDef) => i.acquisition === \"default\";", "export const isDefaultItem = (i: ItemDef) => i.acquisition === \"default\" || i.tier === \"mythic\";"],
    ];
    for (const [group, file, from, to] of changes) {
      const dir = copy();
      patch(dir, file, from, to);
      const next = await policySnapshot(dir);
      for (const g of Object.keys(GROUPS)) expect(next[g].fingerprint === base[g].fingerprint, `${file} → ${g}`).toBe(g !== group);
    }
  });

  const fp = (c: string) => c.repeat(64);
  const snapA = {
    rewards: { fingerprint: fp("a") }, draw: { fingerprint: fp("e") }, catalog: { fingerprint: fp("f") },
    grants: { fingerprint: fp("b") }, retention: { fingerprint: fp("c") }, daily: { fingerprint: fp("d"), flag: false },
  };
  type Entry = { date: string; by: string; ref: string; status?: string; fingerprint?: string; value?: string; approval?: unknown };
  const entry = (extra: Partial<Entry>): Entry => ({ date: "2026-11-28", by: "owner", ref: "owner decision X", ...extra });
  const ledgerA = () => ({
    schema: "yachtlab-policy-approvals-v1",
    groups: { rewards: [entry({ fingerprint: fp("a"), status: "approved" })], draw: [entry({ fingerprint: fp("e"), status: "approved" })] } as Record<string, Entry[]>,
    vars: { ECONOMY: [entry({ value: "on" })], DICE_DRAW: [entry({ value: "on" })] } as Record<string, Entry[]>,
  });
  const vars = (o: Record<string, string> = {}) => new Map(Object.entries({ ECONOMY: "on", DICE_DRAW: "on", ...o }));

  it("passes an already approved state without asking again and always allows switching off", () => {
    const ok = checkPolicy(snapA, vars(), ledgerA());
    expect(ok).toMatchObject({ ok: true, problems: [] });
    // D-219: catalog prices are recorded and released automatically; groups that cannot pay need no entry
    expect(ok.approved.join(" ")).toMatch(/catalog=f{12} \(recorded, released automatically\)/);
    expect(ok.approved.join(" ")).toMatch(/grants=b{12} \(cannot pay under these switches\)/);
    expect(checkPolicy(snapA, vars({ ECONOMY: "off", DICE_DRAW: "", RETENTION: "off", ADMIN_WRITES: "off", MAILBOX: "nope" }), ledgerA()).ok).toBe(true);
    // a price change needs no ledger entry at all
    expect(checkPolicy({ ...snapA, catalog: { fingerprint: fp("9") } }, vars(), ledgerA()).ok).toBe(true);
    // with the draw switched off its odds and cost cannot be spent
    expect(checkPolicy({ ...snapA, draw: { fingerprint: fp("9") } }, vars({ DICE_DRAW: "off" }), ledgerA()).ok).toBe(true);
  });
  it("stops an unapproved policy fingerprint and an unapproved switch", () => {
    expect(checkPolicy({ ...snapA, rewards: { fingerprint: fp("9") } }, vars(), ledgerA()).problems).toEqual([`rewards policy ${fp("9").slice(0, 12)} is not approved`]);
    expect(checkPolicy({ ...snapA, draw: { fingerprint: fp("9") } }, vars(), ledgerA()).problems).toEqual([`draw policy ${fp("9").slice(0, 12)} is not approved`]);
    for (const [name, value] of [["ADMIN_WRITES", "on"], ["MAILBOX", "on"], ["ADMIN_REWARD_POLICY", "v1"], ["FEEDBACK_BOARD", "on"], ["NOTICES", "on"], ["GUEST_WALLET", "on"], ["OFFLINE_REWARDS", "on"], ["PLAY_STATS", "on"]]) {
      expect(checkPolicy(snapA, vars({ [name]: value }), ledgerA()).problems, name).toContain(`${name}=${JSON.stringify(value)} is not approved`);
    }
  });
  it("D-1478: PLAY_STATS (personal-data intake) is a policy switch: on needs owner approval evidence, off is always allowed", () => {
    // outside the automatic allow-list a plain variable used to ride the automatic path; the gate now stops it
    const l = ledgerA();
    expect(checkPolicy(snapA, vars({ PLAY_STATS: "on" }), l).problems).toContain('PLAY_STATS="on" is not approved');
    expect(checkPolicy(snapA, vars({ PLAY_STATS: "off" }), l)).toMatchObject({ ok: true });
    expect(checkPolicy(snapA, vars({ PLAY_STATS: "" }), l)).toMatchObject({ ok: true });
    l.vars.PLAY_STATS = [entry({ value: "on", by: "claude", status: "proposed" })];
    const ownerOnly = (_k: string, _n: string, e: unknown) => (e as Entry).by === "owner";
    expect(checkPolicy(snapA, vars({ PLAY_STATS: "on" }), l, ownerOnly).problems).toContain('PLAY_STATS="on" is in the ledger without owner approval evidence');
    expect(checkPolicy(snapA, vars({ PLAY_STATS: "on" }), l)).toMatchObject({ ok: true });
    // lines of Worker code that read the switch are guarded lines (manual release), the file stays automatic otherwise
    const inputs = ["worker/src/new.ts"];
    const plan = (line: string) => planRelease(inputs, [...inputs], () => ({ before: "export {};\n", after: `export {};\n${line}\n` }));
    expect(plan('const on = env.PLAY_STATS === "on";')).toMatchObject({ kind: "manual" });
    expect(plan("const unrelated = 1;")).toMatchObject({ kind: "auto" });
  });
  it("D-1478: the shipped wrangler PLAY_STATS value never rides the automatic path without owner approval evidence", async () => {
    const { tomlVars } = await import("../scripts/ci/worker-release-plan.mjs");
    const shipped = tomlVars(readFileSync(join(ROOT, "worker/wrangler.toml"), "utf8"));
    const real = JSON.parse(readFileSync(join(ROOT, LEDGER), "utf8"));
    expect(ledgerProblems(real)).toEqual([]);
    const snapshot = await policySnapshot();
    const claudeOnly = (_k: string, _n: string, e: unknown) => (e as Entry).by === "owner";
    const res = checkPolicy(snapshot, shipped ?? new Map(), real, claudeOnly);
    if (shipped?.get("PLAY_STATS") === "on") {
      // switched on: a Claude-written entry is not evidence, so the release is held for the manual Worker approval
      expect(res.problems).toContain('PLAY_STATS="on" is in the ledger without owner approval evidence');
      expect((real.vars.PLAY_STATS ?? []).map((e: Entry) => e.value)).toContain("on");
    } else {
      expect(res.problems.filter((p: string) => p.startsWith("PLAY_STATS"))).toEqual([]);
    }
  });
  it("D-219: an entry counts only with owner approval evidence; Claude may only propose", () => {
    const l = ledgerA();
    l.groups.rewards = [entry({ fingerprint: fp("a"), status: "proposed", by: "claude" })];
    expect(checkPolicy(snapA, vars(), l)).toMatchObject({ ok: true });
    const untrusted = checkPolicy(snapA, vars(), l, (_kind: string, _name: string, e: unknown) => (e as Entry).by === "owner");
    expect(untrusted.problems).toEqual([`rewards policy ${fp("a").slice(0, 12)} is in the ledger without owner approval evidence`]);
    l.vars.GUEST_WALLET = [entry({ value: "on", by: "claude", status: "proposed" })];
    expect(checkPolicy(snapA, vars({ GUEST_WALLET: "on" }), l, (_k: string, _n: string, e: unknown) => (e as Entry).by === "owner").problems).toContain('GUEST_WALLET="on" is in the ledger without owner approval evidence');
    l.groups.draw = [entry({ fingerprint: fp("e"), status: "approved", by: "claude" })];
    expect(ledgerProblems(l).join("\n")).toContain("Claude may only propose (status proposed)");
  });
  it("a policy that can pay needs an approved entry: turning RETENTION on needs approved retention and grant amounts", () => {
    const l = ledgerA();
    l.vars.RETENTION = [entry({ value: "on" })];
    const off = checkPolicy(snapA, vars({ RETENTION: "on" }), l);
    expect(off.ok).toBe(false);
    expect(off.problems.join(" ")).toMatch(/grants policy b{12} is not approved.*retention policy c{12} is not approved/);
    // an inert record does not count once the group can pay
    l.groups.retention = [entry({ fingerprint: fp("c"), status: "inert" })];
    expect(checkPolicy(snapA, vars({ RETENTION: "on" }), l).problems.join(" ")).toMatch(/retention policy c{12} is not approved/);
    l.groups.retention.push(entry({ fingerprint: fp("c"), status: "approved" }));
    l.groups.grants = [entry({ fingerprint: fp("b"), status: "approved" })];
    expect(checkPolicy(snapA, vars({ RETENTION: "on" }), l)).toMatchObject({ ok: true });
    // admin writes make the grant engine live as well
    const admin = ledgerA();
    admin.vars.ADMIN_WRITES = [entry({ value: "on" })];
    expect(checkPolicy(snapA, vars({ ADMIN_WRITES: "on" }), admin).problems.join(" ")).toMatch(/grants policy b{12} is not approved/);
    // the daily module's own approval flag makes it live
    expect(checkPolicy({ ...snapA, daily: { fingerprint: fp("d"), flag: true } }, vars(), ledgerA()).problems.join(" ")).toMatch(/daily policy d{12} is not approved/);
  });
  it("fails closed on a malformed ledger or snapshot", () => {
    expect(checkPolicy(snapA, vars(), null).ok).toBe(false);
    expect(checkPolicy(undefined, vars(), ledgerA()).ok).toBe(false);
    const bad = ledgerA();
    bad.groups.rewards[0] = { ...bad.groups.rewards[0], status: "inert" };
    bad.vars.SOCIAL_V2 = [entry({ value: "on" })];
    bad.groups.other = [];
    bad.groups.grants = [entry({ fingerprint: fp("b"), status: "inert", ref: "", by: "someone" })];
    bad.groups.draw[0] = { ...bad.groups.draw[0], approval: { run: "1" } };
    const problems = ledgerProblems(bad).join("\n");
    for (const p of ["live match rewards always pay", "SOCIAL_V2: not a policy switch", "other: unknown group", "ref (the owner's approval) required", 'by must be "owner" or "claude"', "approval.run must be a run id"]) expect(problems).toContain(p);
    // the retired pre-D-219 group stays readable as history
    expect(ledgerProblems({ ...ledgerA(), groups: { ...ledgerA().groups, economy: [entry({ fingerprint: fp("1"), status: "approved" })] } })).toEqual([]);
  });
  it("canonical JSON ignores key order and functions, and orders sets", () => {
    expect(canonical({ b: 1, a: new Set(["y", "x"]), f: () => 1 })).toBe(canonical({ a: new Set(["x", "y"]), b: 1 }));
    expect(Object.keys(POLICY_VARS).sort()).toEqual(["ADMIN_REWARD_POLICY", "ADMIN_WRITES", "DICE_DRAW", "ECONOMY", "FEEDBACK_BOARD", "GUEST_WALLET", "MAILBOX", "NOTICES", "OFFLINE_REWARDS", "ONBOARDING", "PLAY_STATS", "REFERRAL", "RETENTION"]);
  });
});

/** SEC-1-03: a fake GitHub API over the run history of both release workflows. */
type Run = { id: number; created_at: string; status: string; conclusion: string | null; run_attempt: number; head_sha?: string };
function fakeGitHub(auto: Run[], manual: Run[], jobsOf: Record<number, { name: string; conclusion: string | null; steps?: { name: string; started_at: string | null; conclusion: string | null }[] }[]> = {}) {
  const calls: string[] = [];
  const get = async (path: string) => {
    calls.push(path);
    const jobs = /^\/actions\/runs\/(\d+)\/jobs/.exec(path);
    if (jobs) return { jobs: jobsOf[Number(jobs[1])] ?? [] };
    const m = /^\/actions\/workflows\/([^/]+)\/runs\?(.*)$/.exec(path);
    if (!m) throw new Error("unexpected " + path);
    const q = new URLSearchParams(m[2]);
    let list = (m[1] === "deploy-online-worker.yml" ? manual : auto).slice().sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
    if (q.get("status") === "success") list = list.filter((r) => r.conclusion === "success");
    const created = q.get("created");
    if (created) list = list.filter((r) => Date.parse(r.created_at) > Date.parse(created.slice(1)));
    const per = Number(q.get("per_page")), page = Number(q.get("page"));
    return { workflow_runs: list.slice((page - 1) * per, page * per) };
  };
  return { get, calls };
}
const at = (minute: number) => new Date(Date.UTC(2026, 10, 28, 0, minute)).toISOString();
const run = (id: number, minute: number, conclusion: string | null, extra: Partial<Run> = {}): Run => ({ id, created_at: at(minute), status: "completed", conclusion, run_attempt: 1, ...extra });
const deployed = (ok = true) => [{ name: "deploy", conclusion: ok ? "success" : "skipped" }];
const releaseStep = (started: boolean) => [{ name: "release", conclusion: "cancelled", steps: [{ name: "Set up job", started_at: at(1), conclusion: "success" }, { name: "Plan, release and record the yachtlab-online Worker", started_at: started ? at(2) : null, conclusion: started ? "cancelled" : null }] }];

describe("release lock (SEC-1-03)", () => {
  it("is open when nothing failed after the last manual release", async () => {
    const { get } = fakeGitHub([run(10, 20, "success"), run(11, 21, "success")], [run(1, 10, "success")], { 1: deployed() });
    expect(await releaseLock(get, 99)).toMatchObject({ locked: false, recovery: { id: 1 } });
  });
  it("locks on a failed automatic run and is not cleared by any number of later successful (skip) runs", async () => {
    // a failure followed by more skip runs than one page of history used to hold
    const skips = Array.from({ length: PER_PAGE * 2 + 5 }, (_, i) => run(100 + i, 40 + i, "success"));
    const { get } = fakeGitHub([run(50, 30, "failure"), ...skips], [run(1, 10, "success")], { 1: deployed() });
    expect(await releaseLock(get, 999)).toMatchObject({ locked: true, run: { id: 50 } });
  });
  it("is cleared only by a later manual run whose deploy job succeeded", async () => {
    const failed = [run(50, 30, "failure")];
    expect((await releaseLock(fakeGitHub(failed, [run(2, 40, "success")], { 2: deployed() }).get, 99)).locked).toBe(false);
    // a green manual run that never deployed is not a recovery
    expect((await releaseLock(fakeGitHub(failed, [run(2, 40, "success")], { 2: deployed(false) }).get, 99)).locked).toBe(true);
    // a manual release before the failure does not clear it
    expect((await releaseLock(fakeGitHub(failed, [run(2, 20, "success")], { 2: deployed() }).get, 99)).locked).toBe(true);
    // a re-run manual release is never a recovery
    expect((await releaseLock(fakeGitHub(failed, [run(2, 40, "success", { run_attempt: 2 })], { 2: deployed() }).get, 99)).locked).toBe(true);
  });
  it("locks on re-runs, timeouts, start-up failures and failed manual runs", async () => {
    const manual = [run(1, 10, "success")], jobs = { 1: deployed() };
    for (const bad of [run(60, 30, "success", { run_attempt: 2 }), run(61, 30, "timed_out"), run(62, 30, "startup_failure")]) {
      expect((await releaseLock(fakeGitHub([bad], manual, jobs).get, 99)).locked).toBe(true);
    }
    // a manual run that failed during its release step (it may have written) locks
    const wrote = [{ name: "deploy", conclusion: "failure", steps: [{ name: "Release and record the existing yachtlab-online Worker", started_at: at(31), conclusion: "failure" }] }];
    expect((await releaseLock(fakeGitHub([], [...manual, run(3, 30, "failure")], { ...jobs, 3: wrote }).get, 99)).locked).toBe(true);
  });
  it("D-219: a failed run that provably wrote nothing is not evidence", async () => {
    const manual = [run(1, 10, "success")], jobs = { 1: deployed() };
    const noWrite = (job: string) => [{ name: job, conclusion: "failure", steps: [{ name: "Plan, release and record the yachtlab-online Worker", started_at: at(31), conclusion: "failure" }, { name: "Stopped before any write", started_at: at(32), conclusion: "success" }] }];
    expect((await releaseLock(fakeGitHub([run(70, 30, "failure")], manual, { ...jobs, 70: noWrite("release") }).get, 99)).locked).toBe(false);
    expect((await releaseLock(fakeGitHub([], [...manual, run(3, 30, "failure")], { ...jobs, 3: noWrite("deploy") }).get, 99)).locked).toBe(false);
    // a manual run that failed before its deploy job (inputs, tests, approval) never held the credentials
    expect((await releaseLock(fakeGitHub([], [...manual, run(4, 30, "failure")], { ...jobs, 4: [{ name: "deploy", conclusion: "skipped", steps: [] }] }).get, 99)).locked).toBe(false);
    // PR #171 verification L-1: no deploy job in the list at all is unexpected: evidence (fail closed)
    expect((await releaseLock(fakeGitHub([], [...manual, run(5, 30, "failure")], jobs).get, 99)).locked).toBe(true);
    // the marker skipped (the write was marked) or missing: evidence
    const marked = [{ name: "release", conclusion: "failure", steps: [{ name: "Plan, release and record the yachtlab-online Worker", started_at: at(31), conclusion: "failure" }, { name: "Stopped before any write", started_at: null, conclusion: "skipped" }] }];
    expect((await releaseLock(fakeGitHub([run(71, 30, "failure")], manual, { ...jobs, 71: marked }).get, 99)).locked).toBe(true);
    // re-runs, time-outs and cancellations during the release are evidence whatever the marker says
    expect((await releaseLock(fakeGitHub([run(72, 30, "timed_out")], manual, { ...jobs, 72: noWrite("release") }).get, 99)).locked).toBe(true);
    expect((await releaseLock(fakeGitHub([run(73, 30, "failure", { run_attempt: 2 })], manual, { ...jobs, 73: noWrite("release") }).get, 99)).locked).toBe(true);
  });
  it("treats a cancellation as evidence only once the release step had started", async () => {
    const manual = [run(1, 10, "success")];
    expect((await releaseLock(fakeGitHub([run(70, 30, "cancelled")], manual, { 1: deployed(), 70: releaseStep(false) }).get, 99)).locked).toBe(false);
    expect((await releaseLock(fakeGitHub([run(70, 30, "cancelled")], manual, { 1: deployed(), 70: releaseStep(true) }).get, 99)).locked).toBe(true);
  });
  it("ignores the current run and runs still in progress (serialized by the concurrency group)", async () => {
    const { get } = fakeGitHub([run(80, 30, "failure"), run(81, 31, null, { status: "in_progress" })], [run(1, 10, "success")], { 1: deployed() });
    expect((await releaseLock(get, 80)).locked).toBe(false);
  });
  it("fails closed on unreadable or oversized history", async () => {
    const many = Array.from({ length: MAX_PAGES * PER_PAGE + 1 }, (_, i) => run(1000 + i, 20 + i, "success"));
    await expect(releaseLock(fakeGitHub(many, [run(1, 10, "success")], { 1: deployed() }).get, 99)).rejects.toBeInstanceOf(LockReadError);
    await expect(releaseLock(async () => ({}), 99)).rejects.toBeInstanceOf(LockReadError);
    await expect(releaseLock(async () => { throw new Error("HTTP 500"); }, 99)).rejects.toThrow();
  });
  it("reads every page since the last manual release", async () => {
    const skips = Array.from({ length: PER_PAGE + 3 }, (_, i) => run(100 + i, 40 + i, "success"));
    const { get, calls } = fakeGitHub(skips, [run(1, 10, "success")], { 1: deployed() });
    await releaseLock(get, 9999);
    expect(calls.filter((c) => c.includes("deploy-online-worker-auto.yml") && c.includes("&page=2"))).toHaveLength(1);
    // the D-215 anchor search reads one bounded page only
    expect(calls.filter((c) => c.includes("deploy-online-worker-auto.yml") && c.includes("status=success")).every((c) => c.includes("&page=1"))).toBe(true);
    expect(calls.every((c) => !c.includes("deploy-online-worker-auto.yml") || c.includes("created=%3E"))).toBe(true);
  });
});

const lockJob = (lock: string, release: boolean) => [{ name: "release", conclusion: lock === "success" && release ? "success" : "failure", steps: [{ name: LOCK_STEP, started_at: at(1), conclusion: lock }, { name: "Plan, release and record the yachtlab-online Worker", started_at: release ? at(2) : null, conclusion: release ? (lock === "success" ? "success" : "failure") : "skipped" }] }];
const SHA = "1234567890abcdef".repeat(2) + "12345678";

describe("release lock reconciliation and recovery points (D-215)", () => {
  const manual = [run(1, 10, "success", { head_sha: "f".repeat(40) })];
  it("a run stopped at its own lock check wrote nothing and is not new evidence; one stopped later is", async () => {
    const echo = run(51, 40, "failure");
    expect((await releaseLock(fakeGitHub([echo], manual, { 1: deployed(), 51: lockJob("failure", false) }).get, 99)).locked).toBe(false);
    const later = run(52, 40, "failure");
    expect((await releaseLock(fakeGitHub([later], manual, { 1: deployed(), 52: lockJob("success", true) }).get, 99)).locked).toBe(true);
    // a failure before the lock step even ran (checkout, install) stays evidence
    expect((await releaseLock(fakeGitHub([run(53, 40, "failure")], manual, { 1: deployed(), 53: [{ name: "release", conclusion: "failure", steps: [{ name: LOCK_STEP, started_at: null, conclusion: "skipped" }] }] }).get, 99)).locked).toBe(true);
  });
  it("collects every evidence run, so a failure is not hidden behind its own echoes", async () => {
    const lock = await releaseLock(fakeGitHub([run(50, 30, "failure"), run(51, 40, "failure"), run(52, 41, "timed_out")], manual, { 1: deployed(), 51: lockJob("failure", false) }).get, 99);
    expect(lock.evidence.map((e: { run: Run }) => e.run.id).sort()).toEqual([50, 52]);
    expect(lock.manual.id).toBe(1);
  });
  it("an automatic run that passed its lock check and succeeded is the next recovery point; a skip or an emergency stop is not", async () => {
    const auto = [run(50, 30, "failure"), run(60, 40, "success")];
    expect(await releaseLock(fakeGitHub(auto, manual, { 1: deployed(), 60: lockJob("success", true) }).get, 99)).toMatchObject({ locked: false, recovery: { id: 60 }, manual: { id: 1 } });
    // green without a lock check (emergency stop) or without job details: not a recovery point
    expect((await releaseLock(fakeGitHub(auto, manual, { 1: deployed(), 60: [{ name: "release", conclusion: "success", steps: [{ name: "Emergency stop", started_at: at(1), conclusion: "success" }] }] }).get, 99)).locked).toBe(true);
    expect((await releaseLock(fakeGitHub(auto, manual, { 1: deployed() }).get, 99)).locked).toBe(true);
    // a re-run never is
    expect((await releaseLock(fakeGitHub([run(50, 30, "failure"), run(60, 40, "success", { run_attempt: 2 })], manual, { 1: deployed(), 60: lockJob("success", true) }).get, 99)).locked).toBe(true);
    // the run evaluating the lock is never its own recovery point
    expect((await releaseLock(fakeGitHub(auto, manual, { 1: deployed(), 60: lockJob("success", true) }).get, 60)).locked).toBe(true);
  });
  it("reconciles only the single evidence run whose own complete annotation is on the active 100% deployment", () => {
    const failed = run(5, 30, "failure", { head_sha: SHA });
    const lock = { locked: true, evidence: [{ workflow: "deploy-online-worker-auto.yml", run: failed, reason: "x" }] };
    const active = { version: "v", message: `git:${SHA.slice(0, 16)} r:5/1` };
    expect(reconcilable(lock, active)).toMatchObject({ commit: SHA, version: "v", run: { id: 5 } });
    for (const message of [`git:${SHA.slice(0, 16)} r:6/1`, `git:${SHA.slice(0, 16)} r:5/2`, `git:${"0".repeat(16)} r:5/1`, `git:${SHA.slice(0, 16)} r:5`, `git:${SHA} actions:5/1`, `git:${SHA} act`, "Rollback", ""]) {
      expect(reconcilable(lock, { ...active, message }), message).toBeNull();
    }
    expect(reconcilable(lock, { ...active, trigger: "rollback" })).toBeNull();
    expect(reconcilable({ ...lock, evidence: [...lock.evidence, lock.evidence[0]] }, active)).toBeNull();
    expect(reconcilable({ locked: true, evidence: [{ ...lock.evidence[0], run: { ...failed, run_attempt: 2 } }] }, active)).toBeNull();
    expect(reconcilable({ locked: true, evidence: [{ ...lock.evidence[0], run: { ...failed, conclusion: "startup_failure" } }] }, active)).toBeNull();
    expect(reconcilable({ locked: false, evidence: [] }, active)).toBeNull();
  });
  it("D-303: drops evidence runs that started after the active deployment was created (no production change)", () => {
    const failed = (id: number, created_at: string, extra = {}) => ({ workflow: "deploy-online-worker-auto.yml", run: { id, created_at, status: "completed", conclusion: "failure", run_attempt: 1, head_sha: SHA, ...extra }, reason: `run ${id} ended failure` });
    const active = { version: "v", message: `git:${"a".repeat(16)} r:3/1`, created_on: "2026-11-29T10:00:00Z" };
    const lock = { locked: true, evidence: [failed(5, "2026-11-29T11:00:00Z")], recovery: null, manual: { id: 1 } };
    expect(diagnoseLock(lock, active)).toMatchObject({ lock: { locked: false, manual: { id: 1 } }, cleared: [{ run: { id: 5 } }] });
    // a run that started before (or within a minute after) the active deployment may have made it: kept
    for (const at of ["2026-11-29T09:00:00Z", "2026-11-29T10:00:30Z"]) expect(diagnoseLock({ ...lock, evidence: [failed(5, at)] }, active).lock.locked, at).toBe(true);
    // a rollback, an unrecorded deployment or an unreadable time keeps everything (fail closed)
    for (const a of [{ ...active, trigger: "rollback" }, { ...active, message: "dashboard" }, { ...active, created_on: undefined }, { ...active, created_on: "soon" }]) {
      expect(diagnoseLock(lock, a).cleared).toHaveLength(0);
    }
    expect(diagnoseLock(lock, { ...active, message: `git:${"a".repeat(40)} actions:3/1` }).cleared).toHaveLength(1); // older recorded format
    // an unfinished run is kept; the rest of a mixed lock is kept and named
    expect(diagnoseLock({ ...lock, evidence: [failed(5, "2026-11-29T11:00:00Z", { status: "in_progress" })] }, active).lock.locked).toBe(true);
    const mixed = diagnoseLock({ ...lock, evidence: [failed(5, "2026-11-29T11:00:00Z"), failed(2, "2026-11-29T09:00:00Z")] }, active);
    expect(mixed.lock).toMatchObject({ locked: true, reason: "run 2 ended failure", evidence: [{ run: { id: 2 } }] });
    expect(diagnoseLock({ locked: false, evidence: [] }, active).cleared).toHaveLength(0);
  });
  it("reads the complete short annotation only", () => {
    expect(releaseRun(`git:${SHA.slice(0, 16)} r:46181152673/1`)).toEqual({ commit: SHA.slice(0, 16), run: 46181152673, attempt: 1 });
    for (const m of [`git:${SHA.slice(0, 16)} r:4618115267`.slice(0, 30), `git:${SHA} actions:46181152673/1`, `git:${SHA.slice(0, 16)} r:0/1`, null]) expect(releaseRun(m)).toBeNull();
  });
  it("binds every release script and both deploy workflows (no dead entries); D-219: the ledger is checked by evidence instead", () => {
    for (const f of RELEASE_CONTROLS) expect(existsSync(join(ROOT, f)), f).toBe(true);
    expect(RELEASE_CONTROLS).not.toContain(LEDGER);
    for (const f of ["scripts/ci/policy-trust.mjs", "scripts/ci/policy-approval.mjs", ".github/workflows/policy-approval.yml"]) expect(RELEASE_CONTROLS).toContain(f);
  });
});

describe("release controls checked with the approved release's own code (D-219, PR #171 verification H-2)", () => {
  it("a candidate that shortens the list or weakens a check is stopped by the approved code; an unchanged one passes", () => {
    const dir = mkdtempSync(join(tmpdir(), "yl-controls-"));
    const sh2 = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
    sh2("init", "-q", "-b", "main"); sh2("config", "user.email", "t@example.test"); sh2("config", "user.name", "t");
    for (const f of RELEASE_CONTROLS) {
      mkdirSync(join(dir, f, ".."), { recursive: true });
      writeFileSync(join(dir, f), ["scripts/ci/release-controls.mjs", "scripts/ci/worker-release-plan.mjs"].includes(f) ? readFileSync(join(ROOT, f), "utf8") : `// ${f}\n`);
    }
    sh2("add", "-A"); sh2("commit", "-qm", "approved"); const approved = sh2("rev-parse", "HEAD");
    writeFileSync(join(dir, "README.md"), "docs\n"); sh2("add", "-A"); sh2("commit", "-qm", "docs"); const same = sh2("rev-parse", "HEAD");
    // the candidate drops policy-trust.mjs from ITS list and weakens it
    const plan = readFileSync(join(dir, "scripts/ci/worker-release-plan.mjs"), "utf8");
    writeFileSync(join(dir, "scripts/ci/worker-release-plan.mjs"), plan.replace('  "scripts/ci/policy-trust.mjs",\n', ""));
    writeFileSync(join(dir, "scripts/ci/policy-trust.mjs"), "// trusts everything\n");
    sh2("add", "-A"); sh2("commit", "-qm", "weaken"); const weak = sh2("rev-parse", "HEAD");
    const wt = join(mkdtempSync(join(tmpdir(), "yl-controls-wt-")), "approved");
    sh2("worktree", "add", "--quiet", "--detach", wt, approved);
    const check = (head: string) => spawnSync(process.execPath, [join(wt, "scripts/ci/release-controls.mjs"), approved, head], { cwd: dir, encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
    expect(check(same).status, check(same).stdout).toBe(0);
    const out = check(weak);
    expect(out.status).toBe(1);
    expect(out.stdout).toContain("scripts/ci/policy-trust.mjs");
    expect(out.stdout).toContain("scripts/ci/worker-release-plan.mjs");
    // bad arguments fail closed
    expect(check("x".repeat(40)).status).toBe(1);
  });
});

describe("live Pages build of a docs-only head (D-219, run 46248004951)", () => {
  it("accepts an earlier main build only when everything since it is documentation", async () => {
    // @ts-expect-error plain ESM script without types
    const { pagesMatches } = await import("../scripts/ci/worker-public-checks.mjs");
    const dir = mkdtempSync(join(tmpdir(), "yl-pages-"));
    const g = (...a: string[]) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
    const c = (f: string, msg: string) => { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), msg); g("add", "-A"); g("-c", "user.email=t@example.test", "-c", "user.name=t", "commit", "-qm", msg); return g("rev-parse", "HEAD").stdout.trim(); };
    g("init", "-q", "-b", "main");
    const code = c("src/a.ts", "a");
    const docs = c("docs/context/STATUS.md", "d");
    const more = c("src/b.ts", "b");
    const docs2 = c("README.md", "r");
    const git = (...a: string[]) => g(...a);
    expect(pagesMatches(git, `${docs.slice(0, 7)}-x`, docs)).toBe(true);
    expect(pagesMatches(git, `${code.slice(0, 7)}-x`, docs)).toBe(true); // docs-only since the live build
    expect(pagesMatches(git, `${code.slice(0, 7)}-x`, docs2)).toBe(false); // src/b.ts since: the site is stale (#180 then #188)
    expect(pagesMatches(git, `${more.slice(0, 7)}-x`, docs2)).toBe(true);
    expect(pagesMatches(git, `${docs2.slice(0, 7)}-x`, more)).toBe(false); // a later build is not "this" site here
    expect(pagesMatches(git, "0000000-x", docs)).toBe(false);
    expect(pagesMatches(git, "", docs)).toBe(false);
  });
});

describe("prepared release artifact (SEC-1-04)", () => {
  it("builds the real Worker without credentials and rejects any mismatch", { timeout: 120_000 }, async () => {
    const out = mkdtempSync(join(tmpdir(), "yl-art-"));
    const head = "a".repeat(40);
    const m = await prepare(out, head, ROOT);
    expect(m.inputs).toContain("worker/src/index.ts");
    expect(verify(out, head)).toMatchObject({ head, bundle: { sha256: m.bundle.sha256 } });
    expect(() => verify(out, "b".repeat(40))).toThrow(/built from/);
    const tampered = mkdtempSync(join(tmpdir(), "yl-art-t-")); cpSync(out, tampered, { recursive: true });
    writeFileSync(join(tampered, "bundle/index.js"), readFileSync(join(out, "bundle/index.js"), "utf8") + "\n// injected");
    expect(() => verify(tampered, head)).toThrow(/SHA-256/);
    const extra = mkdtempSync(join(tmpdir(), "yl-art-x-")); cpSync(out, extra, { recursive: true });
    writeFileSync(join(extra, "bundle/evil.js"), "x");
    expect(() => verify(extra, head)).toThrow(/Unexpected files/);
    expect(() => verify(mkdtempSync(join(tmpdir(), "yl-art-e-")), head)).toThrow(/missing/);
  });
});

describe("workflow guardrails", () => {
  const auto = readFileSync(join(ROOT, ".github/workflows/deploy-online-worker-auto.yml"), "utf8");
  const manual = readFileSync(join(ROOT, ".github/workflows/deploy-online-worker.yml"), "utf8");
  it("runs only after a successful main push, in the production Environment, serialized with the manual path", () => {
    expect(auto).toMatch(/workflow_run:\n\s+workflows: \["Test and deploy YachtLab"\]/);
    expect(auto).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(auto).toContain("github.event.workflow_run.event == 'push'");
    expect(auto).toContain("github.event.workflow_run.head_branch == 'main'");
    expect(auto).toContain("environment: worker-production");
    expect(auto).toContain("ref: ${{ github.event.workflow_run.head_sha }}");
    for (const wf of [auto, manual]) {
      expect(wf).toContain("group: yachtlab-online-worker-deploy");
      expect(wf).toContain("cancel-in-progress: false");
      expect(wf).toContain("vars.WORKER_PRODUCTION_DEPLOY_ENABLED");
    }
    expect(auto).toMatch(/^permissions: \{\}$/m);
    // the automatic path never USES the approval Environment; it only reads its approval records (D-219 controls check)
    expect(auto).not.toMatch(/environment:\s*worker-production-approval/);
    expect(auto).toContain('node "$check" "$approved" "$HEAD_SHA"');
  });
  it("keeps a separate operator approval for manual (high-risk) releases", () => {
    expect(manual).toMatch(/approve:\n\s+needs: \[verify, pages\][\s\S]*?environment: worker-production-approval/);
    // D-461: the approval waits for the live Pages build, in a job without secrets
    const pagesJob = manual.slice(manual.indexOf("  pages:"), manual.indexOf("  approve:"));
    expect(pagesJob).toContain('node scripts/ci/wait-pages.mjs "$GITHUB_SHA" "$PAGES_BUILD"');
    expect(pagesJob).not.toContain("secrets.");
    expect(pagesJob).not.toMatch(/environment:/);
    expect(manual).toContain("required_reviewers");
    expect(manual).toMatch(/deploy:\n\s+needs: \[verify, approve\][\s\S]*?environment: worker-production\n/);
    // the approval job holds no Cloudflare credentials
    const approve = manual.slice(manual.indexOf("  approve:"), manual.indexOf("  deploy:"));
    expect(approve).not.toContain("secrets.");
    expect(auto).not.toMatch(/contents: write|deployments: write|actions: write/);
  });
  it("builds without credentials and releases only the verified artifact (SEC-1-04)", () => {
    const job = (wf: string, name: string, next?: string) => wf.slice(wf.indexOf(`  ${name}:`), next ? wf.indexOf(`  ${next}:`) : undefined);
    const prepareJob = job(auto, "prepare", "release"), releaseJob = job(auto, "release");
    const verifyJob = job(manual, "verify", "approve"), deployJob = job(manual, "deploy");
    for (const build of [prepareJob, verifyJob]) {
      expect(build).not.toContain("secrets.");
      expect(build).not.toContain("environment:");
      expect(build).toContain("worker-artifact.mjs prepare");
      expect(build).toContain("actions/upload-artifact");
    }
    for (const release of [releaseJob, deployJob]) {
      expect(release).toContain("npm ci --ignore-scripts");
      expect(release).not.toMatch(/run: npm ci\s*$|npm run build|npm test|wrangler deploy --dry-run|cache: npm/m);
      expect(release).toContain("actions/download-artifact");
    }
    expect(releaseJob).toContain('[ "$GITHUB_RUN_ATTEMPT" = 1 ]');
    expect(deployJob).toContain("worker-artifact.mjs verify");
  });
  it("keeps dispatch inputs and PR code away from shells and the live Worker (SEC-1-07/08/09)", () => {
    const wf = (f: string) => readFileSync(join(ROOT, ".github/workflows", f), "utf8");
    for (const f of ["competitive-research.yml", "confirm-v2.yml", "frontier-200k.yml", "v5-apex-research.yml"]) {
      const runs = wf(f).split("\n").filter((l) => /\$\{\{\s*(github\.event\.)?inputs\./.test(l) && !/^\s+[A-Z_]+: \$\{\{|^\s+(if|group|shard|ref):|fromJSON/.test(l));
      expect(runs, f).toEqual([]);
    }
    expect(wf("online-live-check.yml")).toContain("github.event.pull_request.head.repo.full_name == github.repository");
    expect(wf("context-wiki.yml")).not.toMatch(/x-access-token:\$\{/);
    expect(redact("fatal: unable to access 'https://x-access-token:ghs_secret@github.com/o/r.wiki.git/'")).not.toContain("ghs_secret");
  });
});

/**
 * The orchestrator end to end against a throwaway repository: Cloudflare, GitHub and Pages answers are stubbed
 * through a fetch preload, and the real release script is replaced by a recorder.
 */
const FAKE_POLICY = { rewards: { fingerprint: "a".repeat(64) }, draw: { fingerprint: "e".repeat(64) }, catalog: { fingerprint: "f".repeat(64) }, grants: { fingerprint: "b".repeat(64) }, retention: { fingerprint: "c".repeat(64) }, daily: { fingerprint: "d".repeat(64), flag: false } };
const FAKE_LEDGER = {
  schema: "yachtlab-policy-approvals-v1",
  groups: Object.fromEntries(Object.entries(FAKE_POLICY).map(([g, { fingerprint }]) => [g, [{ fingerprint, status: g === "rewards" ? "approved" : "inert", date: "2026-11-28", by: "owner", ref: "test approval" }]])),
  vars: {},
};
describe("automatic release orchestrator", () => {
  const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  function repo() {
    const dir = mkdtempSync(join(tmpdir(), "yl-auto-"));
    const write = (f: string, text: string) => { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), text); };
    sh(dir, "init", "-q", "-b", "main");
    sh(dir, "config", "user.email", "t@example.test"); sh(dir, "config", "user.name", "t");
    write("worker/src/index.ts", 'import { rule } from "../../src/shared";\nexport default { fetch: () => new Response(rule) };\n');
    write("worker/wrangler.toml", 'name = "x"\n[vars]\nSOCIAL_V2 = "off"\n');
    write("src/shared.ts", 'export const rule = "a";\n');
    write("src/ui.ts", 'export const ui = 1;\n');
    write("docs/operations/policy-approvals.json", JSON.stringify(FAKE_LEDGER));
    write(".github/workflows/deploy-online-worker-auto.yml", "name: x\n");
    write(".github/workflows/policy-approval.yml", "name: Policy approval\n");
    write("scripts/ci/deploy-online-worker.mjs", 'import { writeFileSync } from "node:fs";\nwriteFileSync("released.json", JSON.stringify({ sha: process.env.GITHUB_SHA, rollback: process.env.EXPECTED_WORKER_VERSION, pages: process.env.PAGES_BUILD, bundleSha: process.env.WORKER_BUNDLE_SHA256, bundle: process.env.WORKER_BUNDLE?.endsWith("bundle/index.js") }));\nprocess.exit(Number(process.env.FAKE_RELEASE_EXIT ?? 0));\n');
    const commit = (msg: string) => { sh(dir, "add", "-A"); sh(dir, "commit", "-qm", msg); return sh(dir, "rev-parse", "HEAD"); };
    const base = commit("base");
    write("src/ui.ts", 'export const ui = 2;\n'); const ui = commit("ui only");
    write("src/shared.ts", 'export const rule = "b";\n'); const shared = commit("shared rule");
    write("worker/wrangler.toml", 'name = "x"\n[vars]\nSOCIAL_V2 = "on"\n'); const flag = commit("flag only");
    write("worker/wrangler.toml", 'name = "x"\n[[migrations]]\ntag = "v1"\n[vars]\nSOCIAL_V2 = "on"\n'); const config = commit("config");
    write("worker/wrangler.toml", 'name = "x"\n[[migrations]]\ntag = "v1"\n[[durable_objects.bindings]]\nname = "S"\nclass_name = "S1"\n[[migrations]]\ntag = "v2"\nnew_sqlite_classes = ["S1"]\n[vars]\nSOCIAL_V2 = "on"\n'); const additive = commit("additive class");
    write("src/shared.ts", 'export const rule = "c";\n'); write(".github/workflows/deploy-online-worker-auto.yml", "name: weakened\n"); const drift = commit("gate change");
    write("docs/operations/policy-approvals.json", JSON.stringify({ ...FAKE_LEDGER, note: "self-approved" })); const ledgerEdit = commit("ledger edit");
    const bare = mkdtempSync(join(tmpdir(), "yl-auto-origin-"));
    sh(bare, "init", "-q", "--bare");
    sh(dir, "remote", "add", "origin", bare);
    return { dir, base, ui, shared, flag, config, additive, drift, ledgerEdit, setMain: (sha: string) => sh(dir, "push", "-qf", "origin", `${sha}:refs/heads/main`) };
  }
  const PRELOAD = `data:text/javascript,${encodeURIComponent(`
    const s = JSON.parse(process.env.FAKE_STATE);
    globalThis.fetch = async (url) => {
      const u = String(url);
      const body = u.includes("api.cloudflare.com") ? { success: true, result: { deployments: [{ id: "d", ...(s.created_on ? { created_on: s.created_on } : {}), versions: [{ percentage: 100, version_id: "a765423b-ffd4-4197-8c3c-a205378ea6cf" }], annotations: { "workers/message": s.message, ...(s.trigger ? { "workers/triggered_by": s.trigger } : {}) } }] } }
        : u.includes("version.json") ? { build: s.pages }
        : u.endsWith("/approvals") ? ((s.approvals ?? {})[u.split("/actions/runs/")[1].split("/")[0]] ?? [])
        : u.includes("/actions/runs/") && !u.split("/actions/runs/")[1].includes("/") ? ((s.runs ?? {})[u.split("/actions/runs/")[1]] ?? null)
        : u.endsWith("/healthz") ? (s.unhealthy ? { ok: false } : { ok: true })
        : u.endsWith("/api/features") ? { signIn: true, economy: true }
        : u.endsWith("/api/auth/config") ? { google: true }
        : u.includes("/jobs") ? { jobs: (s.jobs ?? {})[u.split("/actions/runs/")[1].split("/")[0]] ?? [] }
        : !u.includes("&page=1&") && !u.endsWith("&page=1") ? { workflow_runs: [] }
        : u.includes("deploy-online-worker-auto.yml") ? { workflow_runs: s.auto ?? [] }
        : u.includes("deploy-online-worker.yml") ? { workflow_runs: (s.manual ?? []).filter((r) => !u.includes("status=success") || r.conclusion === "success") }
        : u.includes("version.json") ? { build: s.pages }
        : null;
      return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
    };`)}`;
  /** What the credential-free prepare job would hand over for `head` (bundle content is irrelevant here). */
  async function artifact(r: ReturnType<typeof repo>, head: string, policy: object = FAKE_POLICY) {
    const dir = mkdtempSync(join(tmpdir(), "yl-auto-art-"));
    mkdirSync(join(dir, "bundle"));
    writeFileSync(join(dir, "bundle/index.js"), "export default {};\n");
    const sha256 = createHash("sha256").update(readFileSync(join(dir, "bundle/index.js"))).digest("hex");
    writeFileSync(join(dir, "release.json"), JSON.stringify({ schema: "yachtlab-worker-release-v1", head, bundle: { file: "bundle/index.js", sha256, bytes: 19 }, inputs: await workerInputs(r.dir), policy }));
    return dir;
  }
  /** By default the last owner-approved manual release is the base commit (D-215 release controls compare with it). */
  function run(r: ReturnType<typeof repo>, head: string, state: Record<string, unknown>, extra: Record<string, string> = {}, releaseDir?: string, args: string[] = []) {
    state = { manual: [{ id: 7, head_sha: r.base, created_at: "2026-11-27T00:00:00Z", status: "completed", conclusion: "success", run_attempt: 1 }], ...state, jobs: { 7: [{ name: "deploy", conclusion: "success" }], ...(state.jobs as object ?? {}) } };
    rmSync(join(r.dir, "released.json"), { force: true });
    const out = spawnSync(process.execPath, ["--import", PRELOAD, SCRIPT, ...args], {
      cwd: r.dir, encoding: "utf8",
      env: { ...process.env, YL_REPO_ROOT: r.dir, HEAD_SHA: head, GITHUB_RUN_ATTEMPT: "1", RELEASE_DIR: releaseDir ?? "", CLOUDFLARE_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_API_TOKEN: "t", GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "99", GITHUB_STEP_SUMMARY: "", YL_PAGES_POLL_MS: "10", YL_PAGES_WAIT_MS: "200", FAKE_STATE: JSON.stringify(state), ...extra },
    });
    const releasedFile = join(r.dir, "released.json");
    return { code: out.status, text: out.stdout + out.stderr, released: existsSync(releasedFile) ? JSON.parse(readFileSync(releasedFile, "utf8")) : null };
  }
  const msg = (sha: string) => `git:${sha} actions:1/1`;
  const shortMsg = (sha: string) => `git:${sha.slice(0, 16)} r:1/1`;
  const truncatedMsg = (sha: string) => `git:${sha} actions:1/1`.slice(0, 50);

  it("skips a UI-only commit without releasing", async () => {
    const r = repo(); r.setMain(r.ui);
    const out = run(r, r.ui, { message: msg(r.base), pages: r.ui.slice(0, 7) + "-x" }, {}, await artifact(r, r.ui));
    expect(out.code).toBe(0); expect(out.text).toContain("No Worker input changed"); expect(out.released).toBeNull();
  });
  it("releases a shared-code change once Pages for the same commit is live", async () => {
    const r = repo(); r.setMain(r.shared);
    const out = run(r, r.shared, { message: msg(r.base), pages: r.shared.slice(0, 7) + "-x" }, {}, await artifact(r, r.shared));
    expect(out.code).toBe(0);
    expect(out.released).toMatchObject({ sha: r.shared, rollback: "a765423b-ffd4-4197-8c3c-a205378ea6cf", pages: r.shared.slice(0, 7) + "-x", bundle: true });
    expect(out.released.bundleSha).toMatch(/^[0-9a-f]{64}$/);
  });
  it("D-143: releases a flag-only Worker config change automatically and names the variables", async () => {
    const r = repo(); r.setMain(r.flag);
    const out = run(r, r.flag, { message: msg(r.shared), pages: r.flag.slice(0, 7) + "-x" }, {}, await artifact(r, r.flag));
    expect(out.code).toBe(0);
    expect(out.text).toContain("Runtime variables changed: `SOCIAL_V2`");
    expect(out.released).toMatchObject({ sha: r.flag });
  });
  it("D-219: needs owner approval evidence for a changed policy; a ledger edit alone approves nothing", async () => {
    const r = repo(); r.setMain(r.shared);
    const state = { message: msg(r.base), pages: r.shared.slice(0, 7) + "-x" };
    const changed = { ...FAKE_POLICY, rewards: { fingerprint: "9".repeat(64) } };
    const unapproved = run(r, r.shared, state, {}, await artifact(r, r.shared, changed));
    expect(unapproved.code).toBe(1); expect(unapproved.text).toContain("rewards policy 999999999999 is not approved"); expect(unapproved.released).toBeNull();
    expect(run(r, r.shared, state, {}, await artifact(r, r.shared, {})).code).toBe(1);
    const ok = run(r, r.shared, state, {}, await artifact(r, r.shared));
    expect(ok.code, ok.text).toBe(0); expect(ok.text).toContain("Approved policy: rewards=aaaaaaaaaaaa"); expect(ok.released).toMatchObject({ sha: r.shared });
    // the agent adds the entry itself (even claiming the owner): not in the owner-approved manual release's ledger
    const entry = { fingerprint: "9".repeat(64), status: "approved", date: "2026-11-29", by: "owner", ref: "forged approval" };
    const withEntry = (e: object) => {
      const ledger = { ...FAKE_LEDGER, groups: { ...FAKE_LEDGER.groups, rewards: [...FAKE_LEDGER.groups.rewards, e] } };
      writeFileSync(join(r.dir, "docs/operations/policy-approvals.json"), JSON.stringify(ledger));
      writeFileSync(join(r.dir, "src/shared.ts"), `export const rule = "${Math.random()}";\n`);
      sh(r.dir, "add", "-A"); sh(r.dir, "commit", "-qm", "ledger entry"); const h = sh(r.dir, "rev-parse", "HEAD"); r.setMain(h); return h;
    };
    // the owner-approved manual release is the newest fixture commit (its release controls and ledger)
    const later = [{ id: 9, head_sha: r.ledgerEdit, created_at: "2026-11-27T00:00:00Z", status: "completed", conclusion: "success", run_attempt: 1 }];
    let h = withEntry(entry);
    const forged = run(r, h, { message: msg(r.ledgerEdit), manual: later, jobs: { 9: [{ name: "deploy", conclusion: "success" }] }, pages: h.slice(0, 7) + "-x" }, {}, await artifact(r, h, changed));
    expect(forged.code).toBe(1); expect(forged.text).toContain("in the ledger without owner approval evidence"); expect(forged.released).toBeNull();
    // with a Policy approval run that the owner approved for exactly this fingerprint: released, no further approval
    h = withEntry({ ...entry, approval: { run: 4242 } });
    const approvedRun = { id: 4242, path: ".github/workflows/policy-approval.yml", head_branch: "main", event: "workflow_dispatch", run_attempt: 1, status: "completed", conclusion: "success", display_title: `Policy approval rewards:${"9".repeat(64)}`, head_sha: h };
    const approvals = { 4242: [{ state: "approved", environments: [{ name: "policy-approval" }], user: { login: "owner" } }] };
    const st = { message: msg(r.ledgerEdit), manual: later, jobs: { 9: [{ name: "deploy", conclusion: "success" }] }, pages: h.slice(0, 7) + "-x", runs: { 4242: approvedRun }, approvals };
    const good = run(r, h, st, {}, await artifact(r, h, changed));
    // a later commit whose Policy approval workflow differs from the owner-approved release's (left off main)
    writeFileSync(join(r.dir, ".github/workflows/policy-approval.yml"), "name: weakened\n");
    sh(r.dir, "add", "-A"); sh(r.dir, "commit", "-qm", "weaken"); const weakened = sh(r.dir, "rev-parse", "HEAD");
    sh(r.dir, "reset", "-q", "--hard", h);
    expect(good.code, good.text).toBe(0); expect(good.text).toContain("Owner approval evidence"); expect(good.released).toMatchObject({ sha: h });
    // forged or incomplete evidence: another policy, not approved, rejected, re-run, failed, another workflow or branch
    for (const bad of [
      { runs: { 4242: { ...approvedRun, display_title: `Policy approval rewards:${"8".repeat(64)}` } } },
      { approvals: { 4242: [] } },
      { approvals: { 4242: [{ state: "rejected", environments: [{ name: "policy-approval" }] }] } },
      { approvals: { 4242: [{ state: "approved", environments: [{ name: "worker-production-approval" }] }] } },
      { runs: { 4242: { ...approvedRun, run_attempt: 2 } } },
      { runs: { 4242: { ...approvedRun, conclusion: "failure" } } },
      { runs: { 4242: { ...approvedRun, path: ".github/workflows/other.yml" } } },
      { runs: { 4242: { ...approvedRun, head_branch: "feature" } } },
      { runs: { 4242: { ...approvedRun, head_sha: undefined } } },
      { runs: { 4242: { ...approvedRun, head_sha: weakened } } }, // L-4: the run's own workflow file is not the approved one
      { runs: {} },
    ]) {
      const out = run(r, h, { ...st, ...bad }, {}, await artifact(r, h, changed));
      expect(out.code, JSON.stringify(bad)).toBe(1); expect(out.released).toBeNull();
    }
  });
  it("reads the short and the truncated release annotation (INT-1 run 46181152673)", async () => {
    for (const message of [shortMsg, truncatedMsg]) {
      const r = repo(); r.setMain(r.shared);
      const out = run(r, r.shared, { message: message(r.base), pages: r.shared.slice(0, 7) + "-x" }, {}, await artifact(r, r.shared));
      expect(out.code, out.text).toBe(0);
      expect(out.released).toMatchObject({ sha: r.shared });
    }
    const r = repo(); r.setMain(r.shared);
    const unknown = run(r, r.shared, { message: `git:${"0".repeat(16)} r:1/1`, pages: r.shared.slice(0, 7) + "-x" }, {}, await artifact(r, r.shared));
    expect(unknown.code).toBe(1); expect(unknown.text).toContain("cannot be resolved"); expect(unknown.released).toBeNull();
  });
  it("D-144: releases an additive Durable Object class automatically and records the rollback floor", async () => {
    const r = repo(); r.setMain(r.additive);
    const out = run(r, r.additive, { message: msg(r.config), pages: r.additive.slice(0, 7) + "-x" }, {}, await artifact(r, r.additive));
    expect(out.code, out.text).toBe(0);
    expect(out.text).toContain("Additive Durable Object migration: `v2: S1`");
    expect(out.text).toContain("Rollback floor");
    expect(out.released).toMatchObject({ sha: r.additive });
  });
  it("waits for Pages and stops when it never arrives", async () => {
    const r = repo(); r.setMain(r.shared);
    const out = run(r, r.shared, { message: msg(r.base), pages: r.ui.slice(0, 7) + "-x" }, {}, await artifact(r, r.shared));
    expect(out.code).toBe(1); expect(out.text).toContain("Pages must be live before the Worker"); expect(out.released).toBeNull();
  });
  it("skips when main has moved on (the newer run releases)", async () => {
    const r = repo(); r.setMain(r.config);
    const out = run(r, r.shared, { message: msg(r.base), pages: r.shared.slice(0, 7) + "-x" }, {}, await artifact(r, r.shared));
    expect(out.code).toBe(0); expect(out.text).toContain("its own run releases the Worker"); expect(out.released).toBeNull();
  });
  it("stops on guarded config changes, rollbacks and earlier failures", async () => {
    const r = repo(); r.setMain(r.config);
    const pages = r.config.slice(0, 7) + "-x";
    expect(run(r, r.config, { message: msg(r.base), pages }, {}, await artifact(r, r.config)).text).toContain("Guarded Worker inputs changed (worker/wrangler.toml)");
    expect(run(r, r.config, { message: "Rollback", pages }, {}, await artifact(r, r.config)).text).toContain("not a recorded release");
    expect(run(r, r.config, { message: msg(r.base), trigger: "rollback", pages }, {}, await artifact(r, r.config)).text).toContain("not a recorded release");
    const failed = run(r, r.config, { message: msg(r.shared), pages, auto: [{ id: 5, status: "completed", conclusion: "failure", created_at: "2026-11-28T01:00:00Z", run_attempt: 1 }] }, {}, await artifact(r, r.config));
    expect(failed.code).toBe(1); expect(failed.text).toContain("Automatic releases are stopped"); expect(failed.released).toBeNull();
  });
  it("reports a failed release step as a stop", async () => {
    const r = repo(); r.setMain(r.shared);
    const out = run(r, r.shared, { message: msg(r.base), pages: r.shared.slice(0, 7) + "-x" }, { FAKE_RELEASE_EXIT: "1" }, await artifact(r, r.shared));
    expect(out.code).toBe(1); expect(out.text).toContain("Automatic releases stay stopped");
  });
  it("D-215: reconciles a failed run whose own deployment is live and healthy, then releases", async () => {
    const r = repo(); r.setMain(r.shared);
    const pages = r.shared.slice(0, 7) + "-x";
    const failed = { id: 5, head_sha: r.base, status: "completed", conclusion: "failure", created_at: "2026-11-28T01:00:00Z", run_attempt: 1 };
    const own = `git:${r.base.slice(0, 16)} r:5/1`;
    const out = run(r, r.shared, { message: own, pages, auto: [failed] }, {}, await artifact(r, r.shared));
    expect(out.code, out.text).toBe(0);
    expect(out.text).toContain("Release lock reconciled (D-215): run 5 ended failure");
    expect(out.released).toMatchObject({ sha: r.shared });
    // not its own deployment, unhealthy now, or a second evidence run: stays stopped, nothing written
    for (const state of [{ message: `git:${r.base.slice(0, 16)} r:6/1` }, { message: own, unhealthy: true }, { message: own, auto: [failed, { ...failed, id: 8, created_at: "2026-11-28T02:00:00Z" }] }]) {
      const stopped = run(r, r.shared, { pages, auto: [failed], ...state }, {}, await artifact(r, r.shared));
      expect(stopped.code).toBe(1); expect(stopped.text).toContain("Automatic releases are stopped"); expect(stopped.released).toBeNull();
    }
  });
  it("D-303: a failed run that started after the active deployment changed nothing; the lock is diagnosed open and the release proceeds", async () => {
    const r = repo(); r.setMain(r.shared);
    const pages = r.shared.slice(0, 7) + "-x";
    const failed = { id: 5, head_sha: r.ui, status: "completed", conclusion: "failure", created_at: "2026-11-28T01:00:00Z", run_attempt: 1 };
    const out = run(r, r.shared, { message: msg(r.base), created_on: "2026-11-28T00:00:00Z", pages, auto: [failed] }, {}, await artifact(r, r.shared));
    expect(out.code, out.text).toBe(0);
    expect(out.text).toContain("Release lock diagnosed (D-303): run 5 ended failure");
    expect(out.released).toMatchObject({ sha: r.shared });
    const before = run(r, r.shared, { message: msg(r.base), created_on: "2026-11-28T02:00:00Z", pages, auto: [failed] }, {}, await artifact(r, r.shared));
    expect(before.code).toBe(1); expect(before.text).toContain("Automatic releases are stopped"); expect(before.released).toBeNull();
  });
  it("D-215: the lock step checks only the lock and never releases", async () => {
    const r = repo(); r.setMain(r.shared);
    const open = run(r, r.shared, { message: msg(r.base), pages: "zzzzzzz-x" }, {}, "", ["lock"]);
    expect(open.code, open.text).toBe(0); expect(open.text).toContain("### Release lock"); expect(open.text).toContain("run 7"); expect(open.released).toBeNull();
    const locked = run(r, r.shared, { message: msg(r.base), pages: "zzzzzzz-x", auto: [{ id: 5, status: "completed", conclusion: "failure", created_at: "2026-11-28T01:00:00Z", run_attempt: 1 }] }, {}, "", ["lock"]);
    expect(locked.code).toBe(1); expect(locked.text).toContain("Automatic releases are stopped"); expect(locked.released).toBeNull();
    const rerun = run(r, r.shared, { message: msg(r.base) }, { GITHUB_RUN_ATTEMPT: "2" }, "", ["lock"]);
    expect(rerun.code).toBe(1);
  });
  it("D-215: a gate or ledger change since the owner-approved manual release cannot release itself", async () => {
    const r = repo(); r.setMain(r.drift);
    const pages = r.drift.slice(0, 7) + "-x";
    const drift = run(r, r.drift, { message: msg(r.additive), pages }, {}, await artifact(r, r.drift));
    expect(drift.code).toBe(1); expect(drift.text).toContain("Release controls changed since the owner-approved manual release (run 7");
    expect(drift.text).toContain(".github/workflows/deploy-online-worker-auto.yml"); expect(drift.released).toBeNull();
    // once the owner released that commit manually, the same controls pass
    const after = run(r, r.drift, { message: msg(r.additive), pages, manual: [{ id: 9, head_sha: r.drift, created_at: "2026-11-27T00:00:00Z", status: "completed", conclusion: "success", run_attempt: 1 }], jobs: { 9: [{ name: "deploy", conclusion: "success" }] } }, {}, await artifact(r, r.drift));
    expect(after.code, after.text).toBe(0); expect(after.released).toMatchObject({ sha: r.drift });
    // no manual release at all: stop
    r.setMain(r.shared);
    const none = run(r, r.shared, { message: msg(r.base), pages: r.shared.slice(0, 7) + "-x", manual: [] }, {}, await artifact(r, r.shared));
    expect(none.code).toBe(1); expect(none.text).toContain("No owner-approved manual release commit"); expect(none.released).toBeNull();
    // D-219: a ledger-only edit is not a Worker input (nothing to release); its entries are judged by their evidence
    r.setMain(r.ledgerEdit);
    const ledger = run(r, r.ledgerEdit, { message: msg(r.drift), pages: r.ledgerEdit.slice(0, 7) + "-x", manual: [{ id: 9, head_sha: r.drift, created_at: "2026-11-27T00:00:00Z", status: "completed", conclusion: "success", run_attempt: 1 }], jobs: { 9: [{ name: "deploy", conclusion: "success" }] } }, {}, await artifact(r, r.ledgerEdit));
    expect(ledger.code).toBe(0); expect(ledger.text).toContain("No Worker input changed"); expect(ledger.released).toBeNull();
  });
  it("stops on a re-run and on an artifact that is missing, for another commit or altered", async () => {
    const r = repo(); r.setMain(r.shared);
    const state = { message: msg(r.base), pages: r.shared.slice(0, 7) + "-x" };
    const good = await artifact(r, r.shared);
    const rerun = run(r, r.shared, state, { GITHUB_RUN_ATTEMPT: "2" }, good);
    expect(rerun.code).toBe(1); expect(rerun.text).toContain("re-run"); expect(rerun.released).toBeNull();
    expect(run(r, r.shared, state, {}, "").text).toContain("Prepared release rejected");
    expect(run(r, r.shared, state, {}, await artifact(r, r.base)).text).toContain("Prepared release rejected");
    writeFileSync(join(good, "bundle/index.js"), "tampered");
    const altered = run(r, r.shared, state, {}, good);
    expect(altered.code).toBe(1); expect(altered.text).toContain("SHA-256"); expect(altered.released).toBeNull();
  });
});

/** The release step itself against a fake Cloudflare and a fake wrangler (no network). */
describe("release step annotation match (INT-1 run 46181152673)", () => {
  const DEPLOY = join(ROOT, "scripts/ci/deploy-online-worker.mjs");
  function setup() {
    const dir = mkdtempSync(join(tmpdir(), "yl-deploy-"));
    const sh = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main"); sh("config", "user.email", "t@example.test"); sh("config", "user.name", "t");
    writeFileSync(join(dir, "a.txt"), "a"); sh("add", "-A"); sh("commit", "-qm", "a");
    const head = sh("rev-parse", "HEAD");
    const bare = mkdtempSync(join(tmpdir(), "yl-deploy-origin-")); execFileSync("git", ["init", "-q", "--bare"], { cwd: bare });
    sh("remote", "add", "origin", bare); sh("push", "-q", "origin", "main");
    mkdirSync(join(dir, "node_modules/.bin"), { recursive: true });
    writeFileSync(join(dir, "node_modules/.bin/wrangler"), "#!/bin/sh\ntouch wrote\necho \"$@\" >> args.txt\nexit 0\n", { mode: 0o755 });
    writeFileSync(join(dir, "bundle.js"), "export default {};\n");
    mkdirSync(join(dir, "worker"), { recursive: true });
    writeFileSync(join(dir, "worker/wrangler.toml"), 'name = "yachtlab-online"\n\n[[durable_objects.bindings]]\nname = "ROOMS"\nclass_name = "YachtRoom"\n\n[vars]\nADMIN_WRITES = "on"\nMAILBOX = "on"\n');
    return { dir, head, sha: createHash("sha256").update(readFileSync(join(dir, "bundle.js"))).digest("hex") };
  }
  const preload = (reported: string, first = "old", second: boolean | "bad" = true, pages = "abcdef1-x") => `data:text/javascript,${encodeURIComponent(`
    let n = 0;
    const dep = (id, v, m) => ({ success: true, result: { deployments: [{ id, versions: [{ percentage: 100, version_id: v }], annotations: { "workers/message": m } }] } });
    globalThis.fetch = async (url) => {
      const u = String(url);
      const body = u.includes("/deployments") && ${JSON.stringify(second)} === "bad" && n > 0 ? { success: false } : u.includes("/deployments") ? (n++ === 0 || ${second} === false ? dep("11111111-1111-4111-8111-111111111111", "692e00a4-0000-4000-8000-000000000000", ${JSON.stringify(first)}) : dep("a466a37a-c7d5-4438-af9c-e82c33049750", "f61d242a-7878-4956-89b2-65a906862445", ${JSON.stringify(reported)}))
        : u.includes("/versions/") ? (process.env.FAKE_BINDINGS === "unreadable" ? { success: false } : { success: true, result: { resources: { bindings: process.env.FAKE_BINDINGS ? JSON.parse(process.env.FAKE_BINDINGS) : [{ type: "secret_text", name: "ADMIN_ACCOUNTS" }, { type: "plain_text", name: "ADMIN_WRITES", text: "off" }, { type: "plain_text", name: "MAILBOX", text: "off" }, { type: "durable_object_namespace", name: "ROOMS", class_name: "YachtRoom", namespace_id: "x" }] } } })
        : u.includes("version.json") ? { build: ${JSON.stringify(pages)} }
        : u.endsWith("/healthz") ? { ok: true }
        : u.endsWith("/api/features") ? { signIn: true, economy: true }
        : u.endsWith("/api/auth/config") ? { google: true } : null;
      return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
    };`)}`;
  const release = (reported: (message: string) => string, first?: (head: string) => string, second: boolean | "bad" = true, offMain: false | "off" | "behind" = false, bindings?: string) => {
    const { dir, head: tip, sha } = setup();
    let head = tip;
    if (offMain) {
      writeFileSync(join(dir, "b.txt"), "b");
      execFileSync("git", ["add", "-A"], { cwd: dir }); execFileSync("git", ["commit", "-qm", "b"], { cwd: dir });
      if (offMain === "behind") execFileSync("git", ["push", "-q", "origin", "main"], { cwd: dir, stdio: "ignore" });
      else head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
    }
    const message = `git:${head.slice(0, 16)} r:46181152673/1`;
    const out = spawnSync(process.execPath, ["--import", preload(reported(message), first ? first(head) : "old", second, `${head.slice(0, 7)}-x`), DEPLOY], {
      cwd: dir, encoding: "utf8",
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_API_TOKEN: "t", GITHUB_SHA: head, GITHUB_RUN_ID: "46181152673", GITHUB_RUN_ATTEMPT: "1", PAGES_BUILD: `${head.slice(0, 7)}-x`, EXPECTED_WORKER_VERSION: "692e00a4-0000-4000-8000-000000000000", WORKER_BUNDLE: join(dir, "bundle.js"), WORKER_BUNDLE_SHA256: sha, GITHUB_STEP_SUMMARY: join(dir, "summary.md"), RELEASE_RECORD: join(dir, "record.json"), YL_RETRY_MS: "1", YL_SETTLE_MS: "1", YL_RECHECK_MS: "1", YL_PAGES_WAIT_MS: "1", YL_PAGES_POLL_MS: "1", ...(bindings ? { FAKE_BINDINGS: bindings } : {}) },
    });
    const recordFile = join(dir, "record.json"), argsFile = join(dir, "args.txt");
    return { code: out.status, text: out.stdout + out.stderr, wrote: existsSync(join(dir, "wrote")), args: existsSync(argsFile) ? readFileSync(argsFile, "utf8") : "", record: existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, "utf8")) : null };
  };
  it("D-460: a dashboard-made active version (secret change) is checked read-only and released without --strict", () => {
    const out = release((m) => m);
    expect(out.code, out.text).toBe(0);
    expect(out.args).toContain("deploy");
    expect(out.args).toContain("--keep-vars");
    expect(out.args).not.toContain("--strict");
    expect(out.record).toMatchObject({ outcome: "released", dashboardChecked: true });
  });
  it("D-460: a pipeline-made active version keeps wrangler --strict", () => {
    const out = release((m) => m, () => "git:0123456789abcdef r:1/1");
    expect(out.args).toContain("--strict");
    expect(out.record?.dashboardChecked).toBeUndefined();
  });
  it("D-460: a dashboard binding outside the reviewed config stops the release before any write (names only)", () => {
    for (const extra of [
      { type: "plain_text", name: "ADMIN_PASSKEY_ENROLL", text: "do-not-print-this-value" }, // a secret saved as Text
      { type: "kv_namespace", name: "CACHE", namespace_id: "k" },
      { type: "durable_object_namespace", name: "ROOMS", class_name: "Other" },
    ]) {
      const out = release((m) => m, undefined, true, false, JSON.stringify([{ type: "secret_text", name: "ADMIN_ACCOUNTS" }, extra]));
      expect(out.code).not.toBe(0);
      expect(out.wrote).toBe(false);
      expect(out.text).toContain(`${extra.type}:${extra.name}`);
      expect(out.text).not.toContain("do-not-print-this-value");
      expect(out.record).toMatchObject({ outcome: "refused" });
    }
    const unreadable = release((m) => m, undefined, true, false, "unreadable");
    expect(unreadable.code).not.toBe(0);
    expect(unreadable.wrote).toBe(false);
    expect(unreadable.text).toContain("Could not read the active version's bindings");
  });
  it("matches its own short message, exactly or truncated, and records the deployment", () => {
    for (const reported of [(m: string) => m, (m: string) => m.slice(0, 30)]) {
      const out = release(reported);
      expect(out.code, out.text).toBe(0);
      expect(out.text).toContain("a466a37a-c7d5-4438-af9c-e82c33049750");
      expect(out.text).toContain("Public Worker health and feature checks passed.");
    }
  });
  it("D-215: records what happened, linked by commit, run, deployment and version", () => {
    const ok = release((m) => m);
    expect(ok.record).toMatchObject({ outcome: "released", run: "46181152673", attempt: "1", deployment: "a466a37a-c7d5-4438-af9c-e82c33049750", version: "f61d242a-7878-4956-89b2-65a906862445", previousVersion: "692e00a4-0000-4000-8000-000000000000" });
    expect(ok.record.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(JSON.stringify(ok.record)).not.toContain("0".repeat(32)); // never the account id
    expect(release(() => "Rollback").record).toMatchObject({ outcome: "unmatched", unmatchedVersion: "f61d242a-7878-4956-89b2-65a906862445" });
    const stuck = release((m) => m, undefined, false);
    expect(stuck.code).toBe(1); expect(stuck.text).toContain("still serves the previous deployment"); expect(stuck.record).toMatchObject({ outcome: "not-written" });
  });
  it("#161 verification M-3: a write whose result cannot be read back is recorded as uncertain, not refused", () => {
    const out = release((m) => m, undefined, "bad");
    expect(out.code).toBe(1); expect(out.wrote).toBe(true); expect(out.text).toContain("A write was attempted");
    expect(out.record).toMatchObject({ outcome: "write-uncertain" });
  });
  it("D-219: refuses a reviewed commit that is not on main, before any write", () => {
    const out = release((m) => m, undefined, true, "off");
    expect(out.code).not.toBe(0);
    expect(out.wrote).toBe(false);
    expect(out.text).toContain("not on main");
    expect(out.record).toMatchObject({ outcome: "refused" });
  });
  it("D-219 queue: a merge while the release waits for approval no longer stops it (commit on main, not the tip)", () => {
    const out = release((m) => m, undefined, true, "behind");
    expect(out.text).not.toContain("not on main");
    expect(out.code, out.text).toBe(0);
    expect(out.wrote).toBe(true);
    expect(out.record).toMatchObject({ outcome: "released" });
  });
  it("D-215: never deploys the commit that is already the active release; confirms it read-only", () => {
    for (const first of [(h: string) => `git:${h.slice(0, 16)} r:46181152600/1`, (h: string) => `git:${h} actions:46181152600/1`.slice(0, 50)]) {
      const out = release((m) => m, first);
      expect(out.code, out.text).toBe(0);
      expect(out.wrote).toBe(false);
      expect(out.text).toContain("Already live, nothing written");
      expect(out.record).toMatchObject({ outcome: "already-live", version: "692e00a4-0000-4000-8000-000000000000" });
    }
    // another commit's release is deployed over as usual
    const other = release((m) => m, () => `git:${"0".repeat(16)} r:1/1`);
    expect(other.code, other.text).toBe(0); expect(other.wrote).toBe(true);
  });
  it("still refuses a deployment it cannot attribute to this run", () => {
    for (const reported of [() => "Rollback", (m: string) => m.slice(0, 12), (m: string) => m.replace("r:46181152673", "r:46181152674")]) {
      const out = release(reported);
      expect(out.code).toBe(1);
      expect(out.text).toContain("could not be matched to this run");
      expect(out.text).toContain("A write was attempted");
    }
  });
});

describe("D-302 write retry and D-304 automatic rollback (release step)", () => {
  const DEPLOY = join(ROOT, "scripts/ci/deploy-online-worker.mjs");
  const PREV_VERSION = "692e00a4-0000-4000-8000-000000000000";
  /** A repository with the previous release commit and the candidate; a fake wrangler and Cloudflare share a state file. */
  function setup(migrate = false) {
    const dir = mkdtempSync(join(tmpdir(), "yl-rb-"));
    const sh = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main"); sh("config", "user.email", "t@example.test"); sh("config", "user.name", "t");
    mkdirSync(join(dir, "worker"));
    writeFileSync(join(dir, "worker/wrangler.toml"), 'name = "x"\n[[migrations]]\ntag = "v1"\nnew_sqlite_classes = ["A"]\n');
    sh("add", "-A"); sh("commit", "-qm", "prev");
    const prev = sh("rev-parse", "HEAD");
    if (migrate) writeFileSync(join(dir, "worker/wrangler.toml"), 'name = "x"\n[[migrations]]\ntag = "v1"\nnew_sqlite_classes = ["A"]\n[[migrations]]\ntag = "v2"\nnew_sqlite_classes = ["B"]\n');
    writeFileSync(join(dir, "a.txt"), "a"); sh("add", "-A"); sh("commit", "-qm", "candidate");
    const head = sh("rev-parse", "HEAD");
    const bare = mkdtempSync(join(tmpdir(), "yl-rb-origin-")); execFileSync("git", ["init", "-q", "--bare"], { cwd: bare });
    sh("remote", "add", "origin", bare); sh("push", "-q", "origin", "main");
    mkdirSync(join(dir, "node_modules/.bin"), { recursive: true });
    // deploy: fails without writing while FAIL_WRITES > calls so far; rollback: restores the previous deployment
    writeFileSync(join(dir, "node_modules/.bin/wrangler"), `#!/bin/sh
echo "$1" >> "${dir}/calls.txt"
n=$(grep -c deploy "${dir}/calls.txt")
if [ "$1" = deploy ]; then
  if [ "$n" -le "\${FAIL_WRITES:-0}" ]; then exit 1; fi
  echo deployed > "${dir}/state"; exit 0
fi
if [ "$1" = rollback ]; then echo rolledback > "${dir}/state"; exit 0; fi
exit 2
`, { mode: 0o755 });
    writeFileSync(join(dir, "bundle.js"), "export default {};\n");
    return { dir, prev, head, sha: createHash("sha256").update(readFileSync(join(dir, "bundle.js"))).digest("hex") };
  }
  const preload = (dir: string, prev: string, message: string) => `data:text/javascript,${encodeURIComponent(`
    const { readFileSync, existsSync } = await import("node:fs");
    const state = () => (existsSync(${JSON.stringify(dir + "/state")}) ? readFileSync(${JSON.stringify(dir + "/state")}, "utf8").trim() : "none");
    const dep = (id, v, m, trigger) => ({ success: true, result: { deployments: [{ id, created_on: "2026-11-29T00:00:00Z", versions: [{ percentage: 100, version_id: v }], annotations: { "workers/message": m, ...(trigger ? { "workers/triggered_by": trigger } : {}) } }] } });
    globalThis.fetch = async (url) => {
      const u = String(url), st = state();
      const body = u.includes("/deployments") ? (st === "deployed" ? dep("a466a37a-c7d5-4438-af9c-e82c33049750", "f61d242a-7878-4956-89b2-65a906862445", ${JSON.stringify(message)})
            : st === "rolledback" ? dep("b466a37a-c7d5-4438-af9c-e82c33049750", ${JSON.stringify(PREV_VERSION)}, "rollback r:5/1", "rollback")
            : dep("11111111-1111-4111-8111-111111111111", ${JSON.stringify(PREV_VERSION)}, ${JSON.stringify(`git:${prev.slice(0, 16)} r:4/1`)}))
        : u.includes("version.json") ? { build: "pagesbuild" }
        : u.endsWith("/healthz") ? { ok: !(process.env.UNHEALTHY && st === "deployed") }
        : u.endsWith("/api/features") ? { signIn: true, economy: true }
        : u.endsWith("/api/auth/config") ? { google: true } : null;
      return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
    };`)}`;
  const release = (opts: { migrate?: boolean, env?: Record<string, string> } = {}) => {
    const { dir, prev, head, sha } = setup(opts.migrate);
    const message = `git:${head.slice(0, 16)} r:5/1`;
    const out = spawnSync(process.execPath, ["--import", preload(dir, prev, message).replace("pagesbuild", `${head.slice(0, 7)}-x`), DEPLOY], {
      cwd: dir, encoding: "utf8",
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_API_TOKEN: "t", GITHUB_SHA: head, GITHUB_RUN_ID: "5", GITHUB_RUN_ATTEMPT: "1", WORKER_BUNDLE: join(dir, "bundle.js"), WORKER_BUNDLE_SHA256: sha, GITHUB_STEP_SUMMARY: join(dir, "summary.md"), RELEASE_RECORD: join(dir, "record.json"), YL_RETRY_MS: "1", YL_SETTLE_MS: "1", YL_RECHECK_MS: "1", YL_PAGES_WAIT_MS: "1", YL_PAGES_POLL_MS: "1", ...opts.env },
    });
    const calls = existsSync(join(dir, "calls.txt")) ? readFileSync(join(dir, "calls.txt"), "utf8").split("\n").filter(Boolean) : [];
    return { code: out.status, text: out.stdout + out.stderr, calls, record: JSON.parse(readFileSync(join(dir, "record.json"), "utf8")) };
  };
  it("D-302: retries a write Cloudflare provably did not take, then releases", () => {
    const out = release({ env: { FAIL_WRITES: "2" } });
    expect(out.code, out.text).toBe(0);
    expect(out.calls).toEqual(["deploy", "deploy", "deploy"]);
    expect(out.record).toMatchObject({ outcome: "released", writeAttempts: 3 });
  });
  it("D-302: gives up after three attempts, and never retries a release with a Durable Object migration", () => {
    const stuck = release({ env: { FAIL_WRITES: "9" } });
    expect(stuck.code).toBe(1); expect(stuck.calls).toEqual(["deploy", "deploy", "deploy"]); expect(stuck.record).toMatchObject({ outcome: "not-written" });
    const migrating = release({ migrate: true, env: { FAIL_WRITES: "9" } });
    expect(migrating.code).toBe(1); expect(migrating.calls).toEqual(["deploy"]); expect(migrating.record).toMatchObject({ outcome: "not-written", writeAttempts: 1 });
  });
  it("D-304: rolls its own release back when the health checks keep failing", () => {
    const out = release({ env: { UNHEALTHY: "1" } });
    expect(out.code).toBe(1);
    expect(out.calls).toEqual(["deploy", "rollback"]);
    expect(out.record).toMatchObject({ outcome: "rolled-back", rollbackVersion: PREV_VERSION });
    expect(out.text).toContain("Automatic rollback (D-304)");
    expect(out.text).toContain("stay stopped until a manual release");
  });
  it("D-304: no rollback when switched off or when the release changes Durable Object migrations", () => {
    const off = release({ env: { UNHEALTHY: "1", WORKER_AUTO_ROLLBACK: "off" } });
    expect(off.code).toBe(1); expect(off.calls).toEqual(["deploy"]); expect(off.record).toMatchObject({ outcome: "released-checks-failed" });
    const migrating = release({ migrate: true, env: { UNHEALTHY: "1" } });
    expect(migrating.code).toBe(1); expect(migrating.calls).toEqual(["deploy"]); expect(migrating.record.rollback).toContain("Durable Object migrations");
  });
});
