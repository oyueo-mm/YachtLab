import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { QuotaExhaustedError } from "./lib/limits";
import { estimate, providerById } from "./lib/providers";
import { seedFor } from "./lib/prompts";

/**
 * CELESTIAL-INFERNAL-7 (D-1690): wide scene pictures for the heaven and hell boards, from the prompts in art-pipeline/scenes/celestial.json.
 * Free quota only (FLUX.2 klein 4B / FLUX.1 schnell on Workers AI). The account's free neurons are shared by threads, so every call is added to a ledger and
 * the script stops at this thread's allowance for the last 24 hours.
 *
 *   node --import tsx scripts/art/scene-gen.ts <heaven|hell> <A|B|C> [--seeds 2] [--seed-offset 0] [--model klein|schnell] [--size 1536x768] [--out <dir>] [--extra "<sentence>"] [--allow 5000] [--dry]
 */
const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const LEDGER = process.env.ART_LEDGER ?? "/mnt/project-files/art-pipeline-1/quota-ledger.md";
const TAG = "celestial-infernal-7";
const flag = (a: string[], n: string) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };

function reexecThroughProxy(): void {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy || process.env.NODE_USE_ENV_PROXY || process.env.ART_PIPELINE_NO_PROXY_REEXEC) return;
  const r = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } });
  process.exit(r.status ?? 1);
}

/** Neurons this thread wrote to the ledger in the last 24 hours (ledger lines: `<UTC time> | <thread> | <neurons> | <note>`). */
export function spentLast24h(text: string, now = Date.now()): number {
  let sum = 0;
  for (const line of text.split("\n")) {
    const p = line.split("|").map((s) => s.trim());
    if (p.length < 3 || !p[1].includes(TAG)) continue;
    const t = Date.parse(p[0]);
    if (Number.isFinite(t) && now - t < 24 * 3600e3) sum += Number(p[2].replace(/[^0-9.]/g, "")) || 0;
  }
  return sum;
}

async function main() {
  const args = process.argv.slice(2);
  const [theme, dir] = args;
  const scenes = JSON.parse(readFileSync(join(ROOT, "art-pipeline/scenes/celestial.json"), "utf8"));
  const spec = scenes[theme]?.[dir];
  if (!spec) throw new Error("usage: scene-gen <heaven|hell> <A|B|C> ...");
  const model = flag(args, "model") ?? "klein";
  const [w, h] = (flag(args, "size") ?? scenes.size.join("x")).split("x").map(Number);
  const seeds = Number(flag(args, "seeds") ?? 2), off = Number(flag(args, "seed-offset") ?? 0);
  const out = resolve(flag(args, "out") ?? `/mnt/project-files/celestial-infernal-7/gen/${theme}`);
  const allow = Number(flag(args, "allow") ?? 5000);
  const dry = args.includes("--dry");
  const prompt = [spec.prompt, flag(args, "extra")].filter(Boolean).join(" ");
  const provider = providerById(model === "schnell" ? "cf-flux1-schnell" : "cf-flux2-klein-4b");
  const est = estimate(provider, { prompt, width: w, height: h, seed: 0 });
  mkdirSync(out, { recursive: true });
  const ledger = existsSync(LEDGER) ? readFileSync(LEDGER, "utf8") : "";
  let spent = spentLast24h(ledger);
  console.log(`${theme}/${dir} ${spec.name}: ${seeds} x ${model} ${w}x${h}, about ${Math.round(est.neurons)} neurons each; this thread used ${Math.round(spent)} of ${allow} in the last 24 h`);
  if (dry) return;
  for (let i = 0; i < seeds; i++) {
    if (spent + est.neurons > allow) { console.log(`stop: allowance ${allow} reached`); break; }
    const seed = seedFor("celestial7", `${theme}${dir}${model}${w}x${h}`, off + i);
    try {
      const r = await provider.generate({ prompt, width: w, height: h, seed, steps: model === "klein" ? undefined : 4 });
      const name = `${theme}-${dir}-${model}-${w}x${h}-s${off + i}`;
      const ext = r.image[0] === 0x89 ? "png" : "jpg";
      writeFileSync(join(out, `${name}.${ext}`), r.image);
      spent += r.neurons;
      appendFileSync(LEDGER, `${new Date().toISOString().slice(0, 19)}Z | 천국·지옥 ${TAG} | ${Math.round(r.neurons)} | ${model} ${w}x${h} ${name}\n`);
      console.log(`saved ${name}.${ext} (~${Math.round(r.neurons)} neurons)`);
    } catch (e) {
      if (e instanceof QuotaExhaustedError) { console.log("stop: the free daily allocation is used up"); return; }
      console.log(`error: ${(e as Error).message}`);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) { reexecThroughProxy(); main().catch((e) => { console.error(e); process.exit(1); }); }
