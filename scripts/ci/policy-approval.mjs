#!/usr/bin/env node
/**
 * D-219 Policy approval workflow (policy-approval.yml), credential-free part: checks that the requested policy is
 * exactly what this commit contains and shows the owner what the approval means, before the Environment approval.
 *
 *   node scripts/ci/policy-approval.mjs "<group>:<64 hex fingerprint>" | "var:<NAME>=<value>"
 */
import { appendFileSync, readFileSync } from "node:fs";
import { GROUPS, LEDGER, POLICY_VARS, policySnapshot } from "./policy-gate.mjs";
import { tomlVars } from "./worker-release-plan.mjs";

const input = process.argv[2] ?? "";
const out = (lines) => {
  const text = ["### Policy approval request", "", ...lines, ""].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
};
try {
  const group = /^([a-z]+):([0-9a-f]{64})$/.exec(input);
  const variable = /^var:([A-Z][A-Z0-9_]*)=([A-Za-z0-9._-]{1,40})$/.exec(input);
  if (group) {
    const [, name, fingerprint] = group;
    if (!GROUPS[name]?.gated) throw new Error(`${name} is not a gated policy group`);
    const snapshot = await policySnapshot();
    if (snapshot[name]?.fingerprint !== fingerprint) throw new Error(`this commit's ${name} policy is ${snapshot[name]?.fingerprint}, not the requested one`);
    out([
      `- **Approving this run approves the ${name} policy \`${fingerprint}\`** as it is in commit \`${process.env.GITHUB_SHA}\` (modules: ${GROUPS[name].modules.map((m) => `\`${m}\``).join(", ")}).`,
      "- After approval, a ledger entry may name this run (`approval.run`); automatic releases then accept this exact policy without asking again.",
    ]);
  } else if (variable) {
    const [, name, value] = variable;
    if (!POLICY_VARS[name]?.(value)) throw new Error(`${name}=${value} is not an active value of a policy switch`);
    const vars = tomlVars(readFileSync("worker/wrangler.toml", "utf8"));
    out([
      `- **Approving this run approves the policy switch \`${name}=${value}\`** (currently \`${vars?.get(name) ?? "unset"}\` in worker/wrangler.toml of \`${process.env.GITHUB_SHA}\`).`,
      `- After approval, a ledger entry in \`${LEDGER}\` may name this run; automatic releases then accept this switch value.`,
    ]);
  } else {
    throw new Error('expected "<group>:<fingerprint>" or "var:<NAME>=<value>"');
  }
} catch (error) {
  out([`- **Rejected:** ${error.message}. Do not approve this run.`]);
  process.exitCode = 1;
}
