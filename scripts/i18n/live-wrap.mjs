#!/usr/bin/env node
// LANG-LIVE-1: finds module-level tr()/t() calls whose result is built once at start-up (so it would keep the old language
// after a live language switch) and, with --apply, wraps the initializer in live(() => ...). Scalars and other statements
// cannot be wrapped and are listed for hand fixing. Without --apply it only reports (exit 1 when something is left).
//   node scripts/i18n/live-wrap.mjs [--apply] [--files a.ts,b.tsx]
import ts from "typescript";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sharedFiles } from "./shared-files.mjs";

const root = join(fileURLToPath(import.meta.url), "..", "..", "..");
const apply = process.argv.includes("--apply");
const onlyArg = process.argv.indexOf("--files");
const only = onlyArg > 0 ? new Set(process.argv[onlyArg + 1].split(",")) : null;
const shared = new Set(await sharedFiles());
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (/node_modules|testlab-fixtures/.test(p) ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) && !/\.d\.ts$/.test(n) ? [p] : []; });
const files = walk(join(root, "src")).map((p) => relative(root, p)).filter((f) => !f.startsWith("src/i18n/") && !shared.has(f) && (!only || only.has(f)));

const RUNS_AT_INIT = new Set(["map", "flatMap", "filter", "reduce", "forEach", "sort", "find", "findIndex", "some", "every", "from", "fromEntries", "entries"]);
const isTr = (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === "tr" || n.expression.text === "t");

/** True when `node` holds a tr()/t() call that runs while the module is evaluated (not inside a function that runs later). */
function hasInitCall(node) {
  let found = false;
  const visit = (n, init) => {
    if (found) return;
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "live") return; // already wrapped
    if (isTr(n) && init) { found = true; return; }
    if (init && ts.isNewExpression(n) && /^Intl\./.test(n.expression.getText()) && /localeTag\(|getLocale\(/.test(n.getText())) { found = true; return; }
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) {
      // A callback of map/filter/... called at module level runs now; any other function runs later.
      const parent = n.parent;
      const runsNow = init && parent && ts.isCallExpression(parent) && parent.arguments.includes(n) && ts.isPropertyAccessExpression(parent.expression) && RUNS_AT_INIT.has(parent.expression.name.text);
      if (!runsNow) return;
      ts.forEachChild(n, (c) => visit(c, true));
      return;
    }
    ts.forEachChild(n, (c) => visit(c, init));
  };
  visit(node, true);
  return found;
}
const unwrapType = (e) => { while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression; return e; };
const objectLike = (e) => { const u = unwrapType(e); return ts.isNewExpression(u) && /^Intl\./.test(u.expression.getText()) || ts.isObjectLiteralExpression(u) || ts.isArrayLiteralExpression(u) || (ts.isCallExpression(u) && ts.isPropertyAccessExpression(u.expression) && !isTr(u)); };

const manual = [];
let wrapped = 0;
for (const f of files) {
  const text = readFileSync(join(root, f), "utf8");
  if (!/\b(tr|t)\(/.test(text)) continue;
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) continue;
    if (!hasInitCall(st)) continue;
    const line = sf.getLineAndCharacterOfPosition(st.getStart()).line + 1;
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (!d.initializer || !hasInitCall(d.initializer)) continue;
        if (ts.isIdentifier(d.name) && objectLike(d.initializer)) edits.push({ start: d.initializer.getStart(), end: d.initializer.getEnd(), text: text.slice(d.initializer.getStart(), d.initializer.getEnd()) });
        else manual.push(`${f}:${line} ${d.name.getText().slice(0, 40)} (scalar or destructured)`);
      }
    } else manual.push(`${f}:${line} ${ts.SyntaxKind[st.kind]}`);
  }
  if (!edits.length) continue;
  wrapped += edits.length;
  if (!apply) { for (const e of edits) manual.push(`${f}: wrap ${e.text.slice(0, 50).replace(/\s+/g, " ")}…`); continue; }
  let out = text;
  const all = edits.map((e) => ({ ...e, text: `live(() => (${e.text}))` }));
  if (!/import\s*\{[^}]*\blive\b[^}]*\}\s*from/.test(out)) {
    let rel = relative(dirname(join(root, f)), join(root, "src/i18n/live")).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    const imports = [...sf.statements].filter(ts.isImportDeclaration);
    const at = imports.length ? imports[imports.length - 1].getEnd() : 0;
    all.push({ start: at, end: at, text: `\nimport { live } from "${rel}";\n` });
  }
  for (const e of all.sort((x, y) => y.start - x.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  writeFileSync(join(root, f), out);
}
console.log(`${apply ? "wrapped" : "wrappable"}: ${wrapped}`);
if (manual.length) console.log("needs a hand:\n" + manual.join("\n"));
process.exitCode = manual.length || (!apply && wrapped) ? 1 : 0;
