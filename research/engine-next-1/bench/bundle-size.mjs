// Download cost of each candidate (minified, gzip -9 and brotli-11), bundled with esbuild exactly as a production chunk would be.
import { build } from "esbuild";
import { gzipSync, brotliCompressSync, constants } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const sz = (buf) => ({ raw: buf.length, gzip: gzipSync(buf, { level: 9 }).length, brotli: brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length });
const out = {};
async function bundle(name, entry, extra = {}) {
  const r = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: "js" }, bundle: true, minify: true, format: "esm", write: false, platform: "browser", target: "es2022", logLevel: "silent", ...extra });
  out[name] = sz(Buffer.from(r.outputFiles[0].contents));
}
await bundle("cannon-es (whole package)", `export * from "cannon-es"`);
await bundle("cannon-es (classes used by dice+crane)", `export {World,Body,Box,Sphere,Plane,ConvexPolyhedron,Vec3,Material,ContactMaterial,GSSolver} from "cannon-es"`);
await bundle("rapier3d-compat (wasm embedded base64)", `export {default} from "@dimforge/rapier3d-compat"`);
await bundle("jolt-physics wasm-compat (wasm embedded)", `export {default} from "jolt-physics"`, { external: ["node:*", "fs", "path", "module"] });
const jolt = (f) => readFileSync("node_modules/jolt-physics/dist/" + f);
out["jolt-physics .wasm (separate file) + glue js"] = { raw: jolt("jolt-physics.wasm.wasm").length + jolt("jolt-physics.wasm.js").length, gzip: gzipSync(jolt("jolt-physics.wasm.wasm"), { level: 9 }).length + gzipSync(jolt("jolt-physics.wasm.js"), { level: 9 }).length, brotli: brotliCompressSync(jolt("jolt-physics.wasm.wasm")).length + brotliCompressSync(jolt("jolt-physics.wasm.js")).length };
for (const f of ["particles-scalar.wasm", "particles-simd.wasm"]) out["research kernel " + f] = sz(readFileSync("wasm/out/" + f));
await bundle("prototype GL layer (gl.ts+particles.ts+water/grass/ink; production art import excluded)", `import "./lab/src/scenes.ts"; import "./lab/src/particles.ts"`, { external: ["@src/*"], loader: { ".wasm": "dataurl" }, alias: {} , plugins: [{ name: "wasm-url", setup(b) { b.onResolve({ filter: /\.wasm\?url$/ }, (a) => ({ path: a.path.replace("?url", ""), namespace: "w" })); b.onLoad({ filter: /.*/, namespace: "w" }, () => ({ contents: "export default ''", loader: "js" })); } }] });
// production references (from the real build in dist/, if present)
try { for (const [label, f] of [["production physics-worker chunk (cannon-es + physics.ts)", "physics-worker"], ["production stage chunk (three.js)", "stage"], ["production table chunk", "table"], ["production index chunk", "index"]]) { const fs = (await import("node:fs")).readdirSync("../../dist/assets").filter((x) => x.startsWith(f + "-") && x.endsWith(".js")); for (const x of fs) { const b = readFileSync("../../dist/assets/" + x); if (label.includes("index") && b.length < 300000) continue; out[label + " " + x] = sz(b); } } } catch (e) { out["production dist"] = String(e); }
mkdirSync("bench/results", { recursive: true }); writeFileSync("bench/results/bundle-size.json", JSON.stringify(out, null, 1));
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(100), typeof v === "string" ? v : `${(v.raw / 1024).toFixed(1)} KB raw | ${(v.gzip / 1024).toFixed(1)} KB gzip | ${(v.brotli / 1024).toFixed(1)} KB brotli`);
