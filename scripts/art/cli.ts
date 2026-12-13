import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pngCodec, type Codec } from "./lib/codec";
import { sharpCodec } from "./lib/codec-sharp";
import { doctor } from "./lib/doctor";
import { fixtureMaker } from "./lib/fixture";
import { judgeSheet } from "./lib/judge";
import { parseLimits, usedToday } from "./lib/limits";
import { adopt, nextRunId, readAllRuns, readRuns, Runner, writeRuns } from "./lib/pipeline";
import { estimate, fixtureProvider, folderProvider, providerById } from "./lib/providers";
import { insideArtPacks } from "./lib/paths";
import { parseTheme } from "./lib/theme";
import { validatePack } from "./lib/validate";
import { recordRender, verifyPack } from "./lib/verify";
import type { Provider } from "./lib/types";

/**
 * ART-PIPELINE-1 command line. See docs/art/ART-PIPELINE-1.md for the runbook.
 *
 *   node --import tsx scripts/art/cli.ts plan <theme>
 *   node --import tsx scripts/art/cli.ts run <theme> [--concept <provider>] [--assets <provider>] [--out <dir>] [--resume <runId>] [--work <dir>]
 *     (a run that stops at the free daily limit keeps its raw answers in the work folder; --resume <runId> after 00:00 UTC continues without paying for them again)
 *   node --import tsx scripts/art/cli.ts import <theme> --dir <folder> [--direction A]
 *   node --import tsx scripts/art/cli.ts validate <theme> [<pack>]
 *   node --import tsx scripts/art/cli.ts status [<theme>]
 *   node --import tsx scripts/art/cli.ts doctor [--live]
 *   node --import tsx scripts/art/cli.ts verify <theme> [<pack>] [--shots <dir>]   (browser check at PC / phone / phone landscape; every candidate when no pack is given)
 *   node --import tsx scripts/art/cli.ts adopt <theme> <pack>
 *
 * Keys come from the environment (CLOUDFLARE_ACCOUNT_ID; the token is CLOUDFLARE_API_TOKEN or, in a Claude cloud session, a Network secret for api.cloudflare.com; ANTHROPIC_API_KEY only for the optional judge). Nothing is read from files.
 */
const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const flag = (args: string[], name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const load = (p: string) => JSON.parse(readFileSync(p, "utf8"));

/**
 * Node's built-in fetch ignores HTTPS_PROXY. In a Claude cloud session the proxy is what adds a Network secret (the Cloudflare token) to requests for
 * api.cloudflare.com, so when a proxy is configured the command starts itself once more with NODE_USE_ENV_PROXY=1 (Node 22.21+).
 */
function reexecThroughProxy(): void {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy || process.env.NODE_USE_ENV_PROXY || process.env.ART_PIPELINE_NO_PROXY_REEXEC) return;
  const r = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } });
  process.exit(r.status ?? 1);
}

async function main() {
  reexecThroughProxy();
  const [cmd, ...args] = process.argv.slice(2);
  const outRoot = resolve(flag(args, "out") ?? join(ROOT, "art-packs"));
  const limits = parseLimits(load(join(ROOT, "art-pipeline/limits.json")));
  const cfg = load(join(ROOT, "art-pipeline/providers.json")) as { concept: string; assets: string; fallback?: string };
  const themeArg = args.find((a) => !a.startsWith("--") && args.indexOf(a) === 0);
  const log = (s: string) => console.log(s);

  if (cmd === "doctor") {
    const live = args.includes("--live") ? { generate: async () => { const p = providerById(cfg.concept); const r = await p.generate({ prompt: "a calm deep blue ocean seen from above, soft light, digital illustration", width: 512, height: 512, seed: 1, steps: 2 }); return { bytes: r.image.length, neurons: r.neurons }; } } : null;
    const lines = await doctor(process.env, fetch, live);
    for (const l of lines) log(`${l.ok ? "ok  " : "FAIL"} ${l.text}${l.fix ? `\n     -> ${l.fix}` : ""}`);
    if (lines.some((l) => !l.ok)) process.exitCode = 1;
    return;
  }

  if (cmd === "status") {
    const files = themeArg ? [readRuns(outRoot, themeArg)] : readAllRuns(outRoot);
    if (!files.length) return log("No runs recorded yet.");
    for (const f of files) {
      log(`${f.theme}${f.adopted ? ` (adopted: ${f.adopted.pack})` : ""}`);
      for (const r of f.runs) {
        log(`  ${r.id} ${r.at.slice(0, 16)} ${r.provider.concept}/${r.provider.assets} images ${r.counts.generated}+${r.counts.retries} neurons ${r.neurons} $${r.usd}${r.note ? ` — ${r.note}` : ""}`);
        for (const c of r.candidates) log(`    ${c.pack} [${c.status}] score ${c.score} consistency ${c.consistency} texture ${c.textureMB}MB ${(c.bytes / 1048576).toFixed(1)}MB`);
      }
    }
    return;
  }

  if (!themeArg) throw new Error("Give a theme, e.g. deep_sea.");
  const theme = parseTheme(load(join(ROOT, `art-pipeline/themes/${themeArg}.json`)));
  const runs = readRuns(outRoot, theme.theme);
  const usage = usedToday(readAllRuns(outRoot), Date.now());

  if (cmd === "plan") {
    const dirs = theme.directions.length, seeds = limits.seedsPerDirection, cand = Math.min(limits.candidatesPerRun, dirs);
    const per = theme.assets.reduce((n, a) => n + (a.kind === "base" ? 0 : a.kind === "actor" ? a.frames!.poses.length : 1), 0);
    const conceptImages = dirs * seeds, assetImages = cand * (per + 1), images = conceptImages + assetImages;
    const pc = providerById(cfg.concept), pa = providerById(cfg.assets);
    const neurons = conceptImages * estimate(pc, { prompt: "", width: 1024, height: 1024, seed: 0 }).neurons + assetImages * estimate(pa, { prompt: "", width: 1024, height: 1024, seed: 0, references: [new Uint8Array(1)] }).neurons;
    log(`${theme.name} (${theme.theme}): ${dirs} directions x ${seeds} seeds, ${cand} candidates, ${per} assets each`);
    for (const d of theme.directions) log(`  ${d.id} ${d.name}: ${d.summary}`);
    log(`about ${images} images (without retries; limit ${limits.maxImagesPerRun}/run, ${limits.maxImagesPerDay}/day, used today ${usage.images})`);
    log(`about ${Math.round(neurons)} Workers AI neurons (${cfg.concept} for ${conceptImages} concepts, ${cfg.assets} for ${assetImages} assets) (free quota 10,000/day, guard ${limits.maxNeuronsPerDay}; used today ${Math.round(usage.neurons)}); paid spending allowed: $${limits.maxUsdPerRun}`);
    return;
  }

  if (cmd === "validate") {
    const codec: Codec = await sharpCodec().catch(() => pngCodec);
    const packs = themeArg && args[1] && !args[1].startsWith("--") ? [args[1]] : readdirSync(join(outRoot, theme.theme), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    let bad = 0;
    for (const p of packs) { const v = await validatePack(join(outRoot, theme.theme, p), codec, limits); log(`${p}: ${v.ok ? "OK" : "FAIL"} texture ${v.textureMB}MB ${(v.bytes / 1048576).toFixed(1)}MB ${v.images} images`); for (const e of v.errors) log(`  error: ${e}`); for (const w of v.warnings) log(`  warn: ${w}`); if (!v.ok) bad++; }
    if (bad) process.exitCode = 1;
    return;
  }

  if (cmd === "verify") {
    const names = args[1] && !args[1].startsWith("--") ? [args[1]] : runs.runs.flatMap((r) => r.candidates).filter((c) => c.status === "candidate" && !c.render).map((c) => c.pack);
    if (!names.length) return log("Nothing to verify (every candidate already has a render check; pass a pack name to repeat one).");
    const label = (load(join(ROOT, `art-pipeline/themes/${theme.theme}.json`)) as { labLabel?: string }).labLabel ?? theme.name;
    let bad = 0;
    for (const pack of names) {
      const dir = join(outRoot, theme.theme, pack);
      if (!existsSync(dir)) { log(`${pack}: folder not found`); bad++; continue; }
      const render = await verifyPack(ROOT, dir, resolve(flag(args, "shots") ?? "/tmp/art-verify"), label, log);
      recordRender(runs, pack, render);
      writeRuns(outRoot, runs);
      if (!render.ok) bad++;
    }
    if (bad) process.exitCode = 1;
    return;
  }

  if (cmd === "adopt") {
    const pack = args[1];
    if (!pack) throw new Error("adopt <theme> <pack>");
    adopt(outRoot, theme.theme, pack, new Date());
    return log(`${pack} adopted; the other candidates were removed (their records stay in runs.json). Production wiring is a separate, approved step.`);
  }

  if (cmd === "run" || cmd === "import") {
    const fixture = process.env.ART_PIPELINE_FIXTURE === "1";
    if (fixture && insideArtPacks(ROOT, outRoot)) throw new Error("Fixture (test chart) output may not go to art-packs/: give --out <temp dir>.");
    mkdirSync(outRoot, { recursive: true });
    const codec = process.env.ART_PIPELINE_CODEC === "png" ? pngCodec : await sharpCodec();
    const importDir = cmd === "import" ? resolve(flag(args, "dir") ?? "") : undefined;
    if (cmd === "import" && (!importDir || !existsSync(importDir))) throw new Error("import needs --dir <folder with the pictures>");
    const read = (path: string) => (existsSync(path) ? new Uint8Array(readFileSync(path)) : null);
    const pick = (id: string): Provider => (fixture ? fixtureProvider(async (r) => fixtureMaker(r)) : providerById(id));
    const concept = importDir ? folderProvider(importDir, read) : pick(flag(args, "concept") ?? cfg.concept);
    const assets = importDir ? concept : pick(flag(args, "assets") ?? cfg.assets);
    const fallback = importDir || fixture || !cfg.fallback ? undefined : providerById(cfg.fallback);
    const dirFlag = flag(args, "direction");
    if (importDir && dirFlag) theme.directions.sort((a, b) => (a.id === dirFlag ? -1 : b.id === dirFlag ? 1 : 0));
    for (const p of new Set([concept, assets])) for (const name of p.caps.env) if (!process.env[name] && !fixture && !importDir) throw new Error(`Missing ${name} (provider ${p.caps.id}). See docs/art/ART-PIPELINE-1.md §4 for what the OWNER has to set up.`);
    const resumeId = flag(args, "resume");
    const prior = resumeId ? runs.runs.find((r) => r.id === resumeId) : undefined;
    if (resumeId && !prior) throw new Error(`--resume ${resumeId}: no such run in ${theme.theme}/runs.json.`);
    const defaultWork = existsSync("/mnt/project-files/art-pipeline-1") ? "/mnt/project-files/art-pipeline-1/work" : join(ROOT, ".art-work");
    const runId = resumeId ?? nextRunId(runs);
    const cacheDir = importDir || fixture ? undefined : join(resolve(flag(args, "work") ?? process.env.ART_WORK_DIR ?? defaultWork), theme.theme, runId);
    const runner = new Runner({
      theme, limits, codec, concept, assets, fallback, outRoot, runId, cacheDir, now: () => new Date(), usage, importDir, log,
      judge: limits.judge.enabled && process.env.ANTHROPIC_API_KEY ? (png) => judgeSheet(png, limits.judge.model) : undefined,
    });
    const rec = await runner.run();
    if (runner.replayed) log(`${runner.replayed} calls answered from the saved answers of the stopped run (not charged)`);
    if (prior) {
      // one record per run: the new numbers are added to what the stopped part already used, so the daily ledger stays whole
      rec.counts = { generated: prior.counts.generated + rec.counts.generated, retries: prior.counts.retries + rec.counts.retries, failed: prior.counts.failed + rec.counts.failed, judgeCalls: prior.counts.judgeCalls + rec.counts.judgeCalls };
      rec.neurons = Math.round((prior.neurons + rec.neurons) * 100) / 100; rec.usd = prior.usd + rec.usd;
      runs.runs = runs.runs.filter((r) => r.id !== prior.id);
    }
    runs.runs.push(rec);
    writeRuns(outRoot, runs);
    log(`run ${rec.id}: ${rec.candidates.length} candidates, images ${rec.counts.generated}+${rec.counts.retries} (failed ${rec.counts.failed}), neurons ${rec.neurons}, $${rec.usd}${rec.note ? `\n${rec.note}` : ""}`);
    for (const c of rec.candidates) log(`  ${c.pack}: score ${c.score}, consistency ${c.consistency}, texture ${c.textureMB} MB`);
    return;
  }
  throw new Error(`Unknown command "${cmd}". Use plan, run, import, validate, status, adopt, verify or doctor.`);
}

main().catch((e) => { console.error(`error: ${(e as Error).message}`); process.exit(1); });
