#!/usr/bin/env node
// Files under src/ that the Worker or the Node server bundle also pulls in. They run without a browser locale, so
// they must not call tr(); the client translates their data where it is shown. Lists them (one per line).
import { build } from "esbuild";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..", "..");

export async function sharedFiles() {
  const entries = ["worker/src/index.ts"].filter((f) => existsSync(join(root, f)));
  if (existsSync(join(root, "server"))) for (const f of readdirSync(join(root, "server"))) if (/\.ts$/.test(f)) entries.push(`server/${f}`);
  const shared = new Set();
  for (const entry of entries) {
    const r = await build({ entryPoints: [join(root, entry)], bundle: true, write: false, metafile: true, format: "esm", platform: "neutral", conditions: ["workerd", "worker", "browser"], logLevel: "silent", external: ["cloudflare:*", "node:*", "ws"] }).catch(() => null);
    if (!r) continue;
    for (const f of Object.keys(r.metafile.inputs)) if (f.startsWith("src/")) shared.add(f);
  }
  return [...shared].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await sharedFiles()).join("\n"));
