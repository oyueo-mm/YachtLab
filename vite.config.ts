import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import dpManifest from "./src/dp-manifest.json";

/**
 * Build id: the commit (or the build time). The page compares its own id with `version.json`
 * (fetched without cache) so a browser holding an old cached page is told to reload — an old bundle
 * was the most likely reason players did not see the Phase 3 chat / spectate buttons.
 */
const BUILD_ID = (() => {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() + "-" + Date.now().toString(36);
  } catch {
    return "b-" + Date.now().toString(36);
  }
})();
const versionFile = (): Plugin => ({
  name: "yachtlab-version",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD_ID }) });
  },
});

const offlineFiles = (): Plugin => ({
  name: "yachtlab-offline-files",
  apply: "build",
  enforce: "post",
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      const roots = Object.keys(bundle);
      const assets = new Set<string>();
      const optional = new Set<string>();
      const include = (file: string, group: Set<string>) => {
        if (group.has(file)) return;
        group.add(file);
        const chunk = bundle[file];
        if (chunk?.type === "chunk") for (const dependency of chunk.imports) include(dependency, group);
      };
      for (const file of roots) {
        if (/^assets\/(?:index|worker|stage|table|physics-worker)-.*\.(?:js|css)$/.test(file)) include(file, assets);
        if (/^assets\/(?:(?:product-worker|review-worker|ReviewPage|EconomyPages)-.*\.(?:js|css)|pmf-.*\.wasm)$/.test(file)) include(file, optional);
      }
      for (const file of [`ai/${dpManifest.asset}`, "icons/yachtdicelab.svg", "icons/yachtdicelab-wordmark.svg",
        "icons/santa-penguin.svg", "icons/rudolph.svg", "icons/harbor-snowman.svg", "guide/index.html"]) include(file, assets);
      for (const file of assets) optional.delete(file);
      const source = readFileSync(new URL("./src/pwa-worker.js", import.meta.url), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const BUILD = ${JSON.stringify(BUILD_ID)};\nconst ASSETS = ${JSON.stringify([...assets])};\nconst OPTIONAL_ASSETS = ${JSON.stringify([...optional])};\n${source}`,
      });
    },
  },
});

/**
 * DOMAIN-2: the site build for yachtdicelab.app is served from the root (SITE_BASE=/); every other build keeps the
 * GitHub Pages path. Only a plain absolute path is accepted.
 */
const SITE_BASE = /^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(process.env.SITE_BASE ?? "") ? (process.env.SITE_BASE as string) : "/YachtLab/";

/**
 * BRAND-2: the search-facing address in index.html (canonical, og:url, og:image, JSON-LD) is `%SITE_URL%`, filled from
 * site/site.config.json — the one place the domain name is written (DOMAIN-2 §12). Every build, including the old
 * GitHub Pages one, names the official address as canonical.
 */
function siteUrlInHtml(): Plugin {
  const { siteUrl } = JSON.parse(readFileSync(new URL("./site/site.config.json", import.meta.url), "utf8")) as { siteUrl: string };
  return { name: "site-url-in-html", transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", siteUrl) };
}

export default defineConfig({
  base: SITE_BASE,
  plugins: [react(), tailwindcss(), versionFile(), offlineFiles(), siteUrlInHtml()],
  // C4.3: draft policy pages are only in dev and in test builds made with LEGAL_PREVIEW=1.
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __LEGAL_PREVIEW__: JSON.stringify(process.env.LEGAL_PREVIEW === "1") },
  worker: { format: "es" },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60000 },
} as Parameters<typeof defineConfig>[0]);
