import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

/**
 * D-451: the admin console as its own page for the Worker's /admin/ (scripts/build-admin-ui.mjs compiles
 * it into worker/src/admin/ui.generated.ts). Deterministic: no build time, no git id, one entry.
 */
export default defineConfig({
  root: fileURLToPath(new URL("./src/admin/standalone", import.meta.url)),
  base: "/admin/",
  plugins: [react()],
  logLevel: "warn",
  build: {
    outDir: process.env.ADMIN_UI_OUT ?? fileURLToPath(new URL("./node_modules/.cache/admin-ui", import.meta.url)),
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    sourcemap: false,
    rollupOptions: { output: { manualChunks: undefined, inlineDynamicImports: true } },
  },
});
