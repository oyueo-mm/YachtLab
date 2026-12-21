#!/usr/bin/env node
// LANG-EN-1: one-pass inventory of player-facing Korean literals (AST based). Output: JSON on stdout
// [{file,line,kind,ctx,fn,text,params}] — kind: jsx-text | jsx-attr | string | template.
// ctx tells whether an automatic rewrite to t(key) is safe: "ui" (JSX text/attribute, or a value under a UI-ish
// property / call argument) or "data" (comparison, case label, object key, module scope, import) which stays manual.
import ts from "typescript";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..", "..");
const SKIP = [/^src\/admin\//, /^src\/lab\//, /^src\/testlab\//, /^src\/i18n\//, /^worker\//, /\.generated\.ts$/, /\.d\.ts$/];
const HANGUL = /[가-힣]/;
const UI_PROPS = new Set(["label", "title", "note", "text", "message", "description", "desc", "placeholder", "hint", "name", "caption", "heading", "body", "subtitle", "tooltip", "ariaLabel", "alt", "cta", "empty", "summary", "reason", "help", "aria", "short", "long", "sub", "badge", "tag", "action", "confirm", "cancel", "ok"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

export function extractFile(file) {
  const rel = relative(root, file).split(sep).join("/");
  const text = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const inFunction = (n) => {
    for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p) || ts.isClassDeclaration(p)) return true;
    return false;
  };
  function ctxOf(n) {
    const p = n.parent;
    if (!p) return "data";
    if (ts.isJsxAttribute(p)) return "ui";
    if (ts.isJsxExpression(p)) return "ui";
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return "data";
    if (ts.isCaseClause(p) || ts.isLiteralTypeNode(p) || ts.isEnumMember(p)) return "data";
    if (ts.isBinaryExpression(p)) {
      const k = p.operatorToken.kind;
      if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(k)) return "data";
      return "ui";
    }
    if (ts.isPropertyAssignment(p)) {
      if (p.name === n) return "data";
      const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : "";
      return UI_PROPS.has(key) ? "ui" : "maybe";
    }
    if (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) return "data";
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) return "maybe";
    if (ts.isConditionalExpression(p) || ts.isReturnStatement(p) || ts.isArrowFunction(p) || ts.isParenthesizedExpression(p) || ts.isTemplateSpan(p) || ts.isArrayLiteralExpression(p) || ts.isVariableDeclaration(p)) return "maybe";
    return "maybe";
  }
  // Already translated: n is (part of) the first argument of tr()/t() (its params may still hold literals).
  const wrapped = (n) => { for (let c = n, p = n.parent; p; c = p, p = p.parent) { if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && (p.expression.text === "tr" || p.expression.text === "t")) return p.arguments[0] === c; if (ts.isFunctionLike(p) || ts.isJsxElement(p)) return false; } return false; };
  function visit(n) {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) && wrapped(n)) return;
    if (ts.isJsxText(n)) {
      const t = n.getText(sf).replace(/\s+/g, " ").trim();
      if (HANGUL.test(t)) found.push({ file: rel, line: line(n), kind: "jsx-text", ctx: "ui", fn: true, text: t });
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (HANGUL.test(n.text) && !ts.isImportDeclaration(n.parent) && !ts.isJsxText(n)) {
        if (!(ts.isLiteralTypeNode(n.parent))) found.push({ file: rel, line: line(n), kind: ts.isJsxAttribute(n.parent) ? "jsx-attr" : "string", ctx: ctxOf(n), fn: inFunction(n), text: n.text });
      }
    } else if (ts.isTemplateExpression(n)) {
      const parts = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)];
      if (parts.some((s) => HANGUL.test(s))) {
        const exprs = n.templateSpans.map((s) => s.expression.getText(sf));
        let tpl = n.head.text; n.templateSpans.forEach((s, i) => { tpl += `{p${i}}` + s.literal.text; });
        found.push({ file: rel, line: line(n), kind: "template", ctx: ctxOf(n), fn: inFunction(n), text: tpl, params: exprs });
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(sf);
  return found;
}

export function extractAll() {
  const out = [];
  for (const file of walk(join(root, "src"))) {
    const rel = relative(root, file).split(sep).join("/");
    if (SKIP.some((re) => re.test(rel))) continue;
    out.push(...extractFile(file));
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = extractAll();
  if (process.argv.includes("--summary")) {
    const by = {};
    for (const f of all) { const k = `${f.kind}/${f.ctx}/${f.fn ? "fn" : "module"}`; by[k] = (by[k] || 0) + 1; }
    console.log(JSON.stringify({ total: all.length, unique: new Set(all.map((f) => f.text)).size, files: new Set(all.map((f) => f.file)).size, by }, null, 1));
  } else console.log(JSON.stringify(all));
}
