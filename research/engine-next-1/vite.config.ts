// Research lab only (never part of the production build). `npx vite build -c research/engine-next-1/vite.config.ts`
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root: path.join(here, "lab"),
  base: "./",
  build: { outDir: path.join(here, "lab-dist"), emptyOutDir: true, target: "es2022", minify: "esbuild", chunkSizeWarningLimit: 4000 },
  resolve: { alias: { "@src": path.resolve(here, "../../src") } },
  server: { fs: { allow: [path.resolve(here, "../..")] } },
  assetsInclude: ["**/*.wasm"],
});
