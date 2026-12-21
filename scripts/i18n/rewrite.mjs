#!/usr/bin/env node
// LANG-EN-1: mechanical, idempotent conversion of Korean UI literals into translation-memory calls:
//   <b>점수</b>  →  <b>{tr("점수")}</b>      "점수"  →  tr("점수")      `${n}점`  →  tr("{n}점", { n })
// Skipped (reported instead): comparisons, switch cases, import paths, property names/lookups, regex/Map/Set/storage calls,
// JSX attributes that are identifiers (id/key/value/className/...), and every file the Worker or server bundle shares.
// Usage: node scripts/i18n/rewrite.mjs [--write] [--report] [file ...]   (no files = every player-facing file)
import ts from "typescript";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, dirname, sep, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { sharedFiles } from "./shared-files.mjs";

const root = join(fileURLToPath(import.meta.url), "..", "..", "..");
const HANGUL = /[가-힣]/;
const SKIP_FILES = [/^src\/admin\//, /^src\/lab\//, /^src\/testlab\//, /^src\/i18n\//, /\.generated\.ts$/, /\.d\.ts$/];
const DENY_CALLEE = new Set(["includes", "startsWith", "endsWith", "indexOf", "lastIndexOf", "test", "match", "matchAll", "split", "replace", "replaceAll", "search", "localeCompare", "getItem", "setItem", "removeItem", "querySelector", "querySelectorAll", "getElementById", "closest", "matches", "get", "has", "set", "add", "delete", "RegExp", "Set", "Map", "parse", "require", "Symbol", "log", "warn", "error", "info", "debug", "assert", "expect", "describe", "it", "test"]);
const DATA_ATTRS = new Set(["id", "key", "value", "className", "class", "href", "src", "to", "type", "role", "htmlFor", "name", "data-testid", "data-id", "data-kind", "data-state", "data-route", "data-tier", "data-level", "data-group", "data-renderer", "style", "ref", "target", "rel", "autoComplete", "inputMode"]);
const DATA_PROPS = new Set(["id", "key", "value", "type", "kind", "group", "category", "slug", "code", "route", "href", "src", "to", "tag", "mode", "level", "rank", "tier", "rarity", "grade", "status", "state", "event", "action", "source", "sort", "filter", "tab", "view", "scope", "pool", "theme", "variant", "className", "class", "testId", "role"]);

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}

function paramName(expr, i, used) {
  let name = /^[A-Za-z_]\w*$/.test(expr) ? expr : (expr.match(/(?:\.|\?\.)([A-Za-z_]\w*)$/)?.[1] ?? `p${i}`);
  if (name === "length") name = `p${i}`;
  let base = name, n = 2;
  while (used.has(name)) name = base + n++;
  used.add(name);
  return name;
}

export function rewriteSource(text, file, review) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const note = (kind, n, why) => review.push({ file, line: line(n), kind, why, text: n.getText(sf).slice(0, 80) });
  // Already a translation call: n is (part of) the FIRST argument of tr()/t() — its params may still hold literals.
  const insideTr = (n) => { for (let c = n, p = n.parent; p; c = p, p = p.parent) { if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && (p.expression.text === "tr" || p.expression.text === "t")) return p.arguments[0] === c; if (ts.isFunctionLike(p) || ts.isJsxElement(p)) return false; } return false; };
  const calleeName = (call) => { const e = call.expression; return ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : ts.isNewExpression(call) && ts.isIdentifier(call.expression) ? call.expression.text : ""; };
  const lit = (s) => JSON.stringify(s);

  function exprContext(n) {
    const p = n.parent;
    if (!p) return "ok";
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return "import";
    if (ts.isCaseClause(p)) return "case";
    if (ts.isLiteralTypeNode(p) || ts.isEnumMember(p) || ts.isTypeReferenceNode(p)) return "type";
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return "compare";
    if (ts.isPropertyAssignment(p)) {
      if (p.name === n) return "propname";
      const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : "";
      if (DATA_PROPS.has(key)) return "dataprop";
    }
    if (ts.isElementAccessExpression(p) || ts.isPropertyAccessExpression(p) || ts.isComputedPropertyName(p)) return "lookup";
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) { const c = calleeName(p); if (DENY_CALLEE.has(c)) return "deny:" + c; }
    if (ts.isTaggedTemplateExpression(p)) return "tagged";
    for (let a = p; a; a = a.parent) if (ts.isCallExpression(a) && ts.isPropertyAccessExpression(a.expression) && ts.isIdentifier(a.expression.expression) && a.expression.expression.text === "console") return "console";
    return "ok";
  }

  function visit(n) {
    if (ts.isJsxText(n)) {
      const raw = n.getText(sf);
      if (HANGUL.test(raw)) {
        if (/&[a-zA-Z#0-9]+;/.test(raw)) note("entity", n, "HTML entity in JSX text");
        else {
          const m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
          const core = m[2].replace(/[ \t]*\n[ \t]*/g, " ");
          edits.push([n.getStart(sf), n.getEnd(), m[1] + `{tr(${lit(core)})}` + m[3]]);
        }
      }
      return;
    }
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && HANGUL.test(n.text)) {
      if (insideTr(n)) return;
      if (ts.isJsxAttribute(n.parent)) {
        const attr = n.parent.name.getText(sf);
        if (DATA_ATTRS.has(attr) || attr.startsWith("data-")) { note("attr", n, attr); return; }
        if (/&[a-zA-Z#0-9]+;/.test(n.getText(sf))) { note("entity", n, "HTML entity in attribute"); return; }
        edits.push([n.getStart(sf), n.getEnd(), `{tr(${lit(n.text)})}`]);
        return;
      }
      const ctx = exprContext(n);
      if (ctx !== "ok") { if (ctx !== "import" && ctx !== "type" && ctx !== "console") note(ctx, n, ctx); return; }
      edits.push([n.getStart(sf), n.getEnd(), `tr(${lit(n.text)})`]);
      return;
    }
    if (ts.isTemplateExpression(n)) {
      const parts = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)];
      if (parts.some((s) => HANGUL.test(s)) && !insideTr(n)) {
        const ctx = ts.isJsxAttribute(n.parent) ? "ok" : exprContext(n);
        if (ctx !== "ok") { if (ctx !== "console") note(ctx, n, ctx); }
        else if (parts.some((s) => /[{}]/.test(s))) note("braces", n, "literal braces in template");
        else {
          const used = new Set();
          let tpl = n.head.text; const props = [];
          n.templateSpans.forEach((s, i) => { const e = s.expression.getText(sf); const nm = paramName(e, i, used); props.push(nm === e ? nm : `${nm}: ${e}`); tpl += `{${nm}}` + s.literal.text; });
          edits.push([n.getStart(sf), n.getEnd(), `tr(${lit(tpl)}, { ${props.join(", ")} })`]);
          return; // inner expressions may hold more literals, but nested edits would overlap: leave for a second run
        }
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(sf);
  if (!edits.length) return text;
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  if (!/import\s*\{[^}]*\btr\b[^}]*\}\s*from/.test(out)) {
    const rel = posix.relative(posix.dirname(file), "src/i18n/tm");
    const spec = rel.startsWith(".") ? rel : "./" + rel;
    const lines = out.split("\n");
    let last = -1;
    for (let i = 0; i < lines.length; i++) { if (/^import\s/.test(lines[i]) || /^\} from /.test(lines[i]) || /^import\(/.test(lines[i])) last = i; if (/^(export|const|function|let|type|interface)\b/.test(lines[i])) break; }
    lines.splice(last + 1, 0, `import { tr } from "${spec}";`);
    out = lines.join("\n");
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const files = args.filter((a) => !a.startsWith("--"));
  const shared = new Set(await sharedFiles());
  const targets = (files.length ? files.map((f) => join(root, f)) : walk(join(root, "src"))).filter((f) => {
    const rel = relative(root, f).split(sep).join("/");
    return !SKIP_FILES.some((re) => re.test(rel)) && !shared.has(rel);
  });
  const review = []; let changed = 0;
  for (const f of targets) {
    const rel = relative(root, f).split(sep).join("/");
    const before = readFileSync(f, "utf8");
    if (!HANGUL.test(before)) continue;
    const after = rewriteSource(before, rel, review);
    if (after !== before) { changed++; if (write) writeFileSync(f, after); }
  }
  const kinds = {}; for (const r of review) kinds[r.kind] = (kinds[r.kind] || 0) + 1;
  console.error(`files ${write ? "rewritten" : "that would change"}: ${changed}; skipped literals by reason:`, JSON.stringify(kinds));
  if (args.includes("--report")) console.log(JSON.stringify(review, null, 1));
}
