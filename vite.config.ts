import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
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
        if (chunk?.type === "chunk") {
          for (const dependency of chunk.imports) include(dependency, group);
          // The stylesheets Vite loads together with a chunk (also the ones of shared chunks) are needed offline too.
          for (const css of (chunk as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata?.importedCss ?? []) group.add(css);
        }
      };
      // DEVOPS-7: the screens split out of the first bundle (App.tsx `screen()`) stay in the offline cache, as they were part of it.
      for (const file of roots) {
        if (/^assets\/(?:index|worker|stage|table|physics-worker|HumanGame|LocalGame|SoloGame|OnlineEntry|OnlineGame|OnlineWatch|Onboarding|Tutorial|MyGames|Profile|MatchRewards)-.*\.(?:js|css)$/.test(file)) include(file, assets);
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

/** D-1013: private legal release. All-or-nothing; a partial or unresolved release fails the build instead of publishing. */
function legalRelease(): { release: boolean; operator: Record<string, string> | null } {
  const e = process.env;
  const operator = { contactEmail: e.LEGAL_CONTACT_EMAIL, privacyOfficer: e.LEGAL_PRIVACY_OFFICER, operatorName: e.LEGAL_OPERATOR_NAME, effectiveDate: e.LEGAL_EFFECTIVE_DATE };
  if (e.LEGAL_RELEASE !== "1") return { release: false, operator: null };
  const missing = Object.entries(operator).filter(([, v]) => !v?.trim()).map(([k]) => k);
  const dir = new URL("./src/legal/content/", import.meta.url);
  const marked = readdirSync(dir).filter((f) => f.endsWith(".md") && /\[\[확인 필요/.test(readFileSync(new URL(f, dir), "utf8").replace(/<!--[\s\S]*?-->/g, "")));
  if (missing.length || marked.length) throw new Error(`LEGAL_RELEASE=1 refused: missing ${missing.join(",") || "-"}; unresolved markers in ${marked.join(",") || "-"}`);
  return { release: true, operator: operator as Record<string, string> };
}
const LEGAL = legalRelease();

export default defineConfig({
  base: SITE_BASE,
  plugins: [react(), tailwindcss(), versionFile(), offlineFiles(), siteUrlInHtml()],
  // C4.3: draft policy pages are only in dev and in test builds made with LEGAL_PREVIEW=1.
  define: { __LEGAL_RELEASE__: JSON.stringify(LEGAL.release), __LEGAL_OPERATOR__: JSON.stringify(LEGAL.operator), __BUILD_ID__: JSON.stringify(BUILD_ID), __LEGAL_PREVIEW__: JSON.stringify(process.env.LEGAL_PREVIEW === "1") },
  worker: { format: "es" },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60000 },
} as Parameters<typeof defineConfig>[0]);
