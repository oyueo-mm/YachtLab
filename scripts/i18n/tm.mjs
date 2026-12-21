#!/usr/bin/env node
// LANG-EN-1 translation-memory tool. The Korean source text is the key; a language only ever gets the entries it lacks.
//   node scripts/i18n/tm.mjs sources [--out f]           unique Korean sources found in tr("…") calls (+ where used)
//   node scripts/i18n/tm.mjs missing <lang> [--shard i/n] [--out f] [--keys]   what <lang> still needs (tr sources or t() keys)
//   node scripts/i18n/tm.mjs merge <lang> <file> [--keys] [--dry]   validate and merge {source: translation} into src/i18n/tm/<lang>.json
//   node scripts/i18n/tm.mjs check <lang> [--keys]       params, leftover Korean, stale entries; exit 1 on errors
//   node scripts/i18n/tm.mjs coverage                    per-language coverage table
import ts from "typescript";
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..", "..");
const tmDir = join(root, "src/i18n/tm");
const HANGUL = /[가-힣]/;
const LANGS = ["en", "ja", "zh-Hans", "zh-Hant", "es", "pt", "de", "fr"];
const params = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(",");

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(n)) out.push(p); }
  return out;
}

/** Every `tr("…")` source in src/ with its files. */
export function collectSources() {
  const map = new Map();
  for (const file of walk(join(root, "src"))) {
    const rel = relative(root, file).split(sep).join("/");
    const text = readFileSync(file, "utf8");
    if (!/\btr\(/.test(text)) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    (function visit(n) {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "tr" && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) {
        const s = n.arguments[0].text;
        if (HANGUL.test(s)) { const e = map.get(s) ?? { files: new Set(), n: 0 }; e.files.add(rel); e.n++; map.set(s, e); }
      }
      ts.forEachChild(n, visit);
    })(sf);
  }
  // Shared-with-server data files cannot call tr(); their Hangul literals are translated at start-up by
  // src/i18n/localize-data.ts, so they are TM sources too (scripts/i18n/data-files.json lists them).
  // Server replies reach the screen through tr() at the client (OnlineApiError, room end/notice), so the
  // fixed Korean messages the Worker and room engine send are TM sources as well.
  const dataFiles = ["data-files", "server-message-files"].flatMap((n) => JSON.parse(readFileSync(join(root, `scripts/i18n/${n}.json`), "utf8")));
  for (const rel of dataFiles) {
    const file = join(root, rel);
    const text = readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    (function visit(n) {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && HANGUL.test(n.text) && !ts.isImportDeclaration(n.parent) && !(ts.isCallExpression(n.parent) && ts.isIdentifier(n.parent.expression) && n.parent.expression.text === "tr")) {
        const e = map.get(n.text) ?? { files: new Set(), n: 0 };
        e.files.add(rel); e.n++; map.set(n.text, e);
      }
      ts.forEachChild(n, visit);
    })(sf);
  }
  return map;
}

async function koKeys() {
  const out = "/tmp/yd-messages.mjs";
  await build({ entryPoints: [join(root, "src/i18n/messages.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent" });
  return (await import(pathToFileURL(out).href + "?t=" + Date.now())).ko;
}
const readTm = (lang, keys) => { const f = join(tmDir, `${lang}${keys ? ".keys" : ""}.json`); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {}; };
async function enKeys() { const out = "/tmp/yd-en.mjs"; await build({ entryPoints: [join(root, "src/i18n/en/index.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent" }); return (await import(pathToFileURL(out).href + "?t=" + Date.now())).default; }
const readLang = async (lang, keys) => (keys && lang === "en" ? enKeys() : readTm(lang, keys));
const universe = async (keys) => (keys ? koKeys() : Object.fromEntries([...collectSources()].map(([s]) => [s, s])));
const write = (lang, keys, obj) => { mkdirSync(tmDir, { recursive: true }); const sorted = Object.fromEntries(Object.entries(obj).sort(([a], [b]) => (a < b ? -1 : 1))); writeFileSync(join(tmDir, `${lang}${keys ? ".keys" : ""}.json`), JSON.stringify(sorted, null, 1) + "\n"); };
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };

export function validate(source, translation, lang) {
  const errs = [];
  if (typeof translation !== "string" || !translation.trim()) errs.push("empty");
  else {
    if (params(source) !== params(translation)) errs.push(`params {${params(source)}} vs {${params(translation)}}`);
    if (HANGUL.test(translation)) errs.push("Korean left in translation");
  }
  return errs;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, lang] = process.argv.slice(2);
  const keys = process.argv.includes("--keys");
  if (cmd === "sources") {
    const rows = [...collectSources()].map(([text, e]) => ({ text, uses: e.n, files: [...e.files].slice(0, 2) }));
    const out = arg("--out");
    if (out) writeFileSync(out, JSON.stringify(rows, null, 1)); else console.log(JSON.stringify(rows));
    console.error(`${rows.length} unique sources`);
  } else if (cmd === "missing") {
    const uni = await universe(keys), have = await readLang(lang, keys);
    let rows = Object.entries(uni).filter(([k]) => !(k in have)).map(([k, v]) => ({ key: k, ko: v }));
    const sh = arg("--shard");
    if (sh) { const [i, n] = sh.split("/").map(Number); rows = rows.filter((_, j) => j % n === i - 1); }
    const out = arg("--out");
    if (out) writeFileSync(out, JSON.stringify(rows, null, 1)); else console.log(JSON.stringify(rows));
    console.error(`${rows.length} missing for ${lang}${keys ? " (keys)" : ""}`);
  } else if (cmd === "merge") {
    const file = process.argv[4];
    const incoming = JSON.parse(readFileSync(file, "utf8"));
    const uni = await universe(keys), have = await readLang(lang, keys);
    let added = 0; const bad = [];
    for (const [k, v] of Object.entries(incoming)) {
      if (!(k in uni)) { bad.push([k, "not a current source"]); continue; }
      const errs = validate(keys ? uni[k] : k, v, lang);
      if (errs.length) bad.push([k, errs.join("; ")]); else { have[k] = v; added++; }
    }
    if (!process.argv.includes("--dry")) write(lang, keys, have);
    console.error(`${process.argv.includes("--dry") ? "would merge" : "merged"} ${added}, rejected ${bad.length}`);
    if (process.argv.includes("--dry") && bad.length) process.exitCode = 1;
    for (const [k, why] of bad.slice(0, 20)) console.error("  ✘", k.slice(0, 60), "—", why);
  } else if (cmd === "check") {
    const uni = await universe(keys), have = await readLang(lang, keys);
    let stale = 0, errors = 0;
    for (const [k, v] of Object.entries(have)) {
      if (!(k in uni)) { stale++; continue; }
      const errs = validate(keys ? uni[k] : k, v, lang);
      if (errs.length) { errors++; if (errors <= 20) console.error("✘", k.slice(0, 60), "—", errs.join("; ")); }
    }
    const missing = Object.keys(uni).filter((k) => !(k in have)).length;
    console.log(`${lang}${keys ? " keys" : ""}: ${Object.keys(uni).length - missing}/${Object.keys(uni).length} covered, ${missing} missing, ${stale} stale, ${errors} errors`);
    process.exit(errors || (process.argv.includes("--complete") && missing) ? 1 : 0);
  } else if (cmd === "coverage") {
    const tmU = await universe(false), keyU = await universe(true);
    console.log("lang      tr()-sources      t()-keys");
    for (const l of LANGS) {
      const tmHave = readTm(l, false), keyHave = await readLang(l, true);
      const a = Object.keys(tmU).filter((k) => k in tmHave).length, b = Object.keys(keyU).filter((k) => k in keyHave).length;
      console.log(`${l.padEnd(9)} ${a}/${Object.keys(tmU).length}`.padEnd(30) + `${b}/${Object.keys(keyU).length}`);
    }
  } else console.error("usage: tm.mjs sources|missing|merge|check|coverage");
}
