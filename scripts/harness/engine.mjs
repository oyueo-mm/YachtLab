/**
 * Harness policy engine (HARNESS-ENGINEERING-1, D-1340). Pure functions: no network, no AI.
 *
 * Three questions, one source of truth (harness/policy.json):
 *   classifyCommand(cmd)   what does this shell command do?          → {tier, decision, rule, reasons}
 *   classifyEdit(path, c)  may this file receive this content?        → {tier, decision, rule, reasons}
 *   classifyPr(files)      how risky is this PR, and does it need an OWNER gate? → {risk, reasons, ownerGates, ...}
 *
 * decision: allow | verify | ask_owner | block. tier: low | medium | high.
 * The engine only decides; it never approves for the OWNER. Platform confirmations and secret-entry limits are
 * not bypassed here: a rule that says ask_owner means "stop and ask", never "work around".
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { classifyRisk, RISKS } from "../ci/pr-risk.mjs";

export const POLICY_FILE = fileURLToPath(new URL("../../harness/policy.json", import.meta.url));
const ORDER = ["allow", "verify", "ask_owner", "block"];
const TIER_OF = { allow: "low", verify: "medium", ask_owner: "high", block: "high" };

export function loadPolicy(file = POLICY_FILE) {
  const policy = JSON.parse(readFileSync(file, "utf8"));
  if (policy.schema !== "yachtlab-harness-policy-v1") throw new Error("unknown harness policy schema");
  return policy;
}

/** JS has no inline (?i): accept a leading one and turn it into the flag. */
export function re(pattern, flags = "") {
  if (pattern.startsWith("(?i)")) return new RegExp(pattern.slice(4), flags + "i");
  return new RegExp(pattern, flags);
}

const compiled = new WeakMap();
function rules(policy) {
  if (!compiled.has(policy)) {
    compiled.set(policy, {
      cmd: policy.commandRules.map((r) => ({ ...r, re: re(r.pattern) })),
      blocked: policy.editRules.blockedPaths.map((r) => ({ ...r, re: re(r.pattern) })),
      secret: policy.editRules.secretContent.map((r) => ({ ...r, re: re(r.pattern) })),
      protectedPaths: policy.protectedPaths.map((p) => re(p)),
      content: policy.prContentRules.map((r) => ({
        ...r,
        file: re(r.file),
        added: r.added ? re(r.added, "m") : null,
        removedExceeds: r.removedExceeds ? re(r.removedExceeds, "m") : null,
        anyRemoved: Boolean(r.anyRemoved),
      })),
    });
  }
  return compiled.get(policy);
}

/** Replace quoted strings and heredoc bodies with placeholders so words inside messages never match a rule. */
export function bareCommand(cmd) {
  let s = String(cmd ?? "");
  s = s.replace(/<<-?\s*(['"]?)([A-Za-z_][\w]*)\1[^\n]*\n[\s\S]*?\n\s*\2\b/g, "<<HEREDOC");
  s = s.replace(/\$\(\s*cat\s*<<[\s\S]*?\)/g, "$(HEREDOC)");
  s = s.replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/'[^']*'/g, "''");
  return s;
}

/** Split a command line into simple commands (&&, ||, ;, |, newline). Both the raw and the bare text are split together. */
function segments(cmd) {
  const raw = String(cmd ?? "");
  const bare = bareCommand(raw);
  const split = (t) => t.split(/\n|&&|\|\||;|\|(?!\|)/).map((x) => x.trim()).filter(Boolean);
  const r = split(raw);
  const b = split(bare);
  // When quoting contains separators the two splits differ in length; fall back to whole-line matching then.
  return r.length === b.length ? r.map((x, i) => ({ raw: x, bare: b[i] })) : [{ raw, bare }];
}

const strip = (s) => s.replace(/^(?:\s*\w+=\S*\s+)+/, "").replace(/^(sudo|command|exec|time|nohup)\s+/, "").replace(/^(npx|pnpm\s+dlx|npm\s+exec)\s+/, "");

export function classifyCommand(cmd, policy = loadPolicy()) {
  const R = rules(policy);
  let best = { decision: "allow", tier: "low", rule: null, reasons: [] };
  const consider = (decision, rule, why) => {
    if (ORDER.indexOf(decision) > ORDER.indexOf(best.decision)) best = { decision, tier: TIER_OF[decision], rule, reasons: [why] };
    else if (decision === best.decision && decision !== "allow" && !best.reasons.includes(why)) best.reasons.push(why);
  };
  for (const seg of segments(cmd)) {
    const bare = strip(seg.bare);
    const raw = strip(seg.raw);
    for (const r of R.cmd) if (r.re.test(r.on === "raw" ? raw : bare)) consider(r.decision, r.id, r.why);
  }
  // Some rules span a whole pipeline (curl … | sh): also test the unsplit text.
  const wholeBare = bareCommand(cmd);
  for (const r of R.cmd) if (r.on !== "raw" && r.re.test(wholeBare)) consider(r.decision, r.id, r.why);
  return best;
}

const POSIX = (p) => String(p ?? "").replace(/\\/g, "/").replace(/^\.\//, "");

/** Edit/Write: block secret-bearing files and secret-looking content; mark protected policy paths (verify, never silent). */
export function classifyEdit(path, content = "", policy = loadPolicy()) {
  const R = rules(policy);
  const p = POSIX(path);
  for (const r of R.blocked) if (r.re.test(p)) return { decision: "block", tier: "high", rule: r.id, reasons: [r.why] };
  for (const r of R.secret) if (r.re.test(String(content ?? ""))) return { decision: "block", tier: "high", rule: r.id, reasons: ["비밀 값으로 보이는 내용은 저장소 파일에 쓰지 않는다(D-098). 환경 시크릿을 쓰고 값은 OWNER가 직접 저장한다."] };
  const rel = p.replace(/^.*?\/(?=(harness|scripts|\.claude|AGENTS\.md|CLAUDE\.md|\.github)(\/|$))/, "");
  if (R.protectedPaths.some((x) => x.test(rel))) return { decision: "verify", tier: "high", rule: "protected-path", reasons: ["정책·하네스·권한 설정 파일: high 위험, 독립 검증 필요. 권한 확대·규칙 약화는 OWNER 승인 표식 필요."] };
  return { decision: "allow", tier: "low", rule: null, reasons: [] };
}

export const OWNER_APPROVAL_LINE = /^\s*YACHTLAB-OWNER-APPROVAL\s+sha=([0-9a-f]{40})\s+gate=([a-z-]+)\s+ref=(\S+)\s*$/;

/** Parse OWNER approval markers from PR comments (same trust rule as YACHTLAB-VERIFY: owner/member/collaborator only). */
export function ownerApprovals(comments, head) {
  const TRUST = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
  const out = [];
  for (const c of comments ?? []) {
    if (!TRUST.has(c.author_association)) continue;
    for (const line of String(c.body ?? "").split("\n")) {
      const m = OWNER_APPROVAL_LINE.exec(line);
      if (m && m[1] === head) out.push({ gate: m[2], ref: m[3], at: c.created_at });
    }
  }
  return out;
}

/**
 * PR-level view. `risk` starts from scripts/ci/pr-risk.mjs and is raised, never lowered. ownerGates are the changes that
 * the OWNER (not an AI reviewer) must approve: permission expansion, rule weakening, new cost.
 */
export function classifyPr(files, policy = loadPolicy()) {
  const R = rules(policy);
  const base = classifyRisk(files);
  const reasons = [...base.reasons];
  let risk = base.risk;
  const gates = [];
  const protectedTouched = [];
  for (const f of files ?? []) {
    const name = POSIX(f.filename);
    if (R.protectedPaths.some((x) => x.test(name))) protectedTouched.push(name);
    const lines = String(f.patch ?? "").split("\n");
    const added = lines.filter((l) => /^\+(?!\+\+)/.test(l)).map((l) => l.slice(1));
    const removed = lines.filter((l) => /^-(?!--)/.test(l)).map((l) => l.slice(1));
    if (f.status === "removed" && R.protectedPaths.some((x) => x.test(name)) && policy.deletedProtectedFileGate) {
      gates.push({ gate: policy.deletedProtectedFileGate.gate, rule: "protected-file-deleted", file: name, text: `${policy.deletedProtectedFileGate.text} (${name})` });
    }
    for (const r of R.content) {
      if (!r.file.test(name)) continue;
      let hit = false;
      if (r.added && added.some((l) => r.added.test(l))) hit = true;
      if (r.anyRemoved && removed.some((l) => l.trim() && !/^\s*(\/\/|\*|\/\*)/.test(l))) hit = true;
      if (r.removedExceeds) {
        const rm = removed.filter((l) => r.removedExceeds.test(l)).length;
        const ad = added.filter((l) => r.removedExceeds.test(l)).length;
        if (rm > ad) hit = true;
      }
      if (hit && !gates.some((g) => g.gate === r.gate && g.file === name)) gates.push({ gate: r.gate, rule: r.id, file: name, text: `${r.text} (${name})` });
    }
  }
  if (protectedTouched.length) {
    risk = "high";
    reasons.push(`정책·하네스·권한 설정 변경: ${[...new Set(protectedTouched)].slice(0, 4).join(", ")}`);
  }
  if (gates.length) risk = "high";
  return { risk: RISKS.includes(risk) ? risk : "high", reasons, ownerGates: gates, protectedTouched: [...new Set(protectedTouched)], base: base.risk };
}

/** Title the approval workflow gives its run (workflow `run-name`); binds a run to one PR, head and gate. */
export function approvalRunTitle(policy, pr, sha, gate) {
  return String(policy.ownerApproval?.titleFormat ?? "").replace("{pr}", String(pr)).replace("{sha}", sha).replace("{gate}", gate);
}

/**
 * Approval evidence from the protected channel (D-1343): a check run that the approval workflow created on this head
 * after a required reviewer of the `policy-approval` Environment approved the run. Accepted only when ALL hold:
 * created by the GitHub Actions app (a user, the agent proxy and PR code cannot write this app's check runs as
 * "github-actions" unless a workflow with checks:write runs, which is itself a permission-expansion gate), named
 * `<prefix><gate>`, completed/success, for this head, AND its `external_id` names a run that really is a successful
 * workflow_dispatch run of the approval workflow from main whose title binds this PR, head and gate.
 * `runs` maps run id -> run object loaded by the caller (missing = unverifiable = not accepted).
 */
export function ownerCheckApprovals(checkRuns, head, { runs = {}, pr = null, policy = loadPolicy() } = {}) {
  const cfg = policy.ownerApproval;
  if (!cfg) return [];
  const out = [];
  for (const c of checkRuns ?? []) {
    if (!String(c.name ?? "").startsWith(cfg.checkNamePrefix)) continue;
    if (c.app?.id !== cfg.appId || c.status !== "completed" || c.conclusion !== "success" || c.head_sha !== head) continue;
    const gate = c.name.slice(cfg.checkNamePrefix.length);
    const m = /^harness-approval:(\d+)$/.exec(String(c.external_id ?? ""));
    const run = m ? runs[m[1]] : null;
    if (!run || pr == null) continue;
    if (run.path !== cfg.workflow || run.head_branch !== "main" || run.event !== "workflow_dispatch") continue;
    if (run.run_attempt !== 1 || run.status !== "completed" || run.conclusion !== "success") continue;
    if (run.display_title !== approvalRunTitle(policy, pr, head, gate)) continue;
    out.push({ gate, ref: `run-${m[1]}`, via: "check" });
  }
  return out;
}

/**
 * Gates that still lack OWNER approval for this head. Evidence by mode (policy.ownerApproval.mode):
 *   marker          comment marker only (original D-1342 behaviour)
 *   marker-or-check marker or protected-channel check run (rollout)
 *   check-only      protected-channel check run only; markers are ignored
 */
export function missingOwnerApprovals(gates, comments, head, opts = {}) {
  const policy = opts.policy ?? loadPolicy();
  const mode = policy.ownerApproval?.mode ?? "marker";
  const have = new Set();
  if (mode !== "check-only") for (const a of ownerApprovals(comments, head)) have.add(a.gate);
  if (mode !== "marker") for (const a of ownerCheckApprovals(opts.checkRuns, head, { runs: opts.runs, pr: opts.pr, policy })) have.add(a.gate);
  return [...new Set((gates ?? []).map((g) => g.gate))].filter((g) => !have.has(g));
}

/**
 * D-1344: scan file contents for secret-looking values with the same patterns the edit rules use. `files` is
 * [{path, content}]; lines of an allowlisted fake test value are skipped. Returns [{path, line, rule}] (never the value).
 */
export function scanSecrets(files, policy = loadPolicy()) {
  const R = rules(policy);
  const cfg = policy.secretScan ?? { allow: [] };
  const allow = (cfg.allow ?? []).map((a) => ({ file: re(a.file), line: a.line }));
  const skip = cfg.skipFiles ? re(cfg.skipFiles, "i") : null;
  const hits = [];
  for (const f of files ?? []) {
    const path = POSIX(f.path);
    if (skip?.test(path)) continue;
    const rel = allow.filter((a) => a.file.test(path));
    const lines = String(f.content ?? "").split("\n");
    lines.forEach((text, i) => {
      if (rel.some((a) => text.includes(a.line))) return;
      for (const r of R.secret) if (r.re.test(text)) hits.push({ path, line: i + 1, rule: r.id });
    });
  }
  return hits;
}
