import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { RenderRecord, RunsFile } from "./types";

/**
 * ART-PIPELINE-1: automatic in-game render check. Starts the dev server if none answers, opens the admin art pack lab in a real browser at PC, phone and
 * phone-landscape sizes (scripts/art/verify-render.mjs), and keeps the summary in the run history so the art center can show it next to the scores.
 * Only technical facts are recorded (errors, overflow, texture memory, draw calls); how it looks is the OWNER's call.
 */
const URL_BASE = "http://127.0.0.1:5173/YachtLab/";

async function up(url: string): Promise<boolean> { try { const r = await fetch(url); return r.ok; } catch { return false; } }

function chromiumPath(): string | undefined {
  if (process.env.PW_CHROMIUM_PATH) return process.env.PW_CHROMIUM_PATH;
  const base = "/opt/pw-browsers";
  if (!existsSync(base)) return undefined;
  const dir = readdirSync(base).find((d) => d.startsWith("chromium_headless_shell-"));
  const p = dir ? join(base, dir, "chrome-headless-shell-linux64", "chrome-headless-shell") : "";
  return p && existsSync(p) ? p : undefined;
}

export async function verifyPack(root: string, packDir: string, shotsDir: string, themeLabel: string, log: (s: string) => void): Promise<RenderRecord> {
  let server: ChildProcess | null = null;
  try {
    if (!(await up(URL_BASE))) {
      log("starting the dev server (vite, port 5173)");
      server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], { cwd: root, stdio: "ignore" });
      for (let i = 0; i < 90 && !(await up(URL_BASE)); i++) await new Promise((r) => setTimeout(r, 1000));
      if (!(await up(URL_BASE))) throw new Error("the dev server did not start within 90 s");
    }
    const exe = chromiumPath();
    const r = spawnSync("node", [join(root, "scripts/art/verify-render.mjs"), "--dir", packDir, "--out", shotsDir, "--theme", themeLabel, "--url", URL_BASE], { cwd: root, encoding: "utf8", env: { ...process.env, ...(exe ? { PW_CHROMIUM_PATH: exe } : {}) }, timeout: 15 * 60 * 1000 });
    const line = (r.stdout || "").trim().split("\n").filter((l) => l.startsWith("{")).pop();
    if (!line) throw new Error(`the render check produced no summary: ${(r.stderr || r.stdout || "").slice(0, 300)}`);
    const s = JSON.parse(line) as RenderRecord & { pack?: string };
    delete s.pack;
    log(`render check ${s.ok ? "passed" : "FOUND PROBLEMS"}: errors ${s.errors}, draw calls ${s.drawCalls}, texture ${s.textureMB} MB${s.software ? " (software renderer: timings are not a phone's)" : ""}`);
    return s;
  } finally { if (server?.pid) { try { process.kill(server.pid); } catch { /* already gone */ } } }
}

/** Writes the summary into the candidate's record in runs.json. */
export function recordRender(f: RunsFile, pack: string, render: RenderRecord): boolean {
  for (const r of f.runs) for (const c of r.candidates) if (c.pack === pack) { c.render = render; return true; }
  return false;
}
export const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));
