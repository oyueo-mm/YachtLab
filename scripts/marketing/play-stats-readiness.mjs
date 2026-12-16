#!/usr/bin/env node
/**
 * PLAY_STATS activation readiness: which gates are closed, read from the repository (and the live /api/features).
 *   node scripts/marketing/play-stats-readiness.mjs [--live]
 * Read-only. It never turns anything on. "open" = a gate that still blocks activation, "unknown" = cannot be read from here.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

export function gates(files = {}) {
  const get = (p) => files[p] ?? read(p);
  const toml = get("worker/wrangler.toml");
  const server = /^PLAY_STATS\s*=\s*"(\w+)"/m.exec(toml)?.[1] ?? "missing";
  const mode = /STATS_CONSENT_MODE: StatsConsentMode = "([\w-]+)"/.exec(get("src/analytics/consent.ts"))?.[1] ?? "missing";
  const ko = /"stats\.consent\.body": "([^"]*)"/.exec(get("src/i18n/messages.ts"))?.[1] ?? "";
  const en = /"stats\.consent\.body": "([^"]*)"/.exec(get("src/i18n/en/guide.ts"))?.[1] ?? "";
  const dir = "src/legal/content";
  const names = files.__legalNames ?? readdirSync(join(ROOT, dir)).filter((n) => n.endsWith(".md"));
  const markers = names.reduce((a, n) => a + (get(`${dir}/${n}`).match(/\[\[확인 필요/g) ?? []).length, 0);
  const approvals = get("docs/operations/policy-approvals.json");
  return [
    { id: "server-switch", state: server === "off" ? "off" : server, note: "worker/wrangler.toml PLAY_STATS (켜기는 수동 Worker 승인 대상: 자동 허용 목록에 없음)" },
    { id: "opt-in-consent", state: mode === "opt-in" ? "closed" : "open", note: `STATS_CONSENT_MODE=${mode}` },
    { id: "consent-age-wording", state: /14세/.test(ko) && /14/.test(en) ? "closed" : "open", note: "동의 카드에 만 14세 이상 문구(LEGAL-RELEASE-CHECKLIST #4)" },
    { id: "legal-markers", state: markers === 0 ? "closed" : "open", note: `src/legal/content 의 [[확인 필요]] 마커 ${markers}개 (개인정보위 회신 12-22 예정)` },
    { id: "legal-release-var", state: "unknown", note: "Actions 변수 LEGAL_RELEASE·운영자 값은 이 환경에서 읽을 수 없음(OWNER/Chrome 확인)" },
    { id: "policy-approval-record", state: /PLAY_STATS/.test(approvals) ? "closed" : "open", note: "docs/operations/policy-approvals.json 의 PLAY_STATS 승인 기록(활성화 PR에서 추가)" },
  ];
}

async function main(argv) {
  const g = gates();
  for (const x of g) console.log(`${x.state.padEnd(8)} ${x.id.padEnd(22)} ${x.note}`);
  if (argv.includes("--live")) {
    try {
      const r = await fetch("https://api.yachtdicelab.app/api/features", { signal: AbortSignal.timeout(10_000) });
      const f = await r.json();
      console.log(`live     playStats=${f.playStats} (api.yachtdicelab.app/api/features)`);
    } catch { console.log("live     unreachable"); }
  }
  const open = g.filter((x) => x.state === "open" || x.state === "unknown").length;
  console.log(`\n${open} gate(s) still open or unknown`);
  return 0;
}
if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).then((c) => process.exit(c));
