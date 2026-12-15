#!/usr/bin/env node
/**
 * Release-order check (HARNESS-ENGINEERING-1 follow-up, D-1349, incident H-015).
 *
 * 12-14 16:3x-17:20Z production API outage: PR #664 changed the Worker (manual release, waits for the OWNER's
 * `worker-production-approval`) AND the client (cookie sessions, `credentials: "include"`). The client reached users at
 * once through the automatic Pages deploy while the old Worker still ran, and every credentialed request failed CORS.
 * #672 fixed it by turning the new client behaviour off until the Worker release.
 *
 * Rule: a PR that needs a manual Worker release and also changes client code that Pages deploys must say how the two
 * releases are ordered, in its description, as one line:
 *
 *     Release-order: gated              the new client behaviour is OFF by default (flag/constant) until a follow-up PR
 *                                       turns it on AFTER the Worker release
 *     Release-order: server-compatible  the old Worker serves the new client AND the new Worker serves the old client
 *
 * A client change that can only work against the new server (credentialed requests, cookies, new CORS headers) can
 * never be `server-compatible`: it must be `gated`. A blocking Pages hold is NOT used: a manual Worker approval must
 * not stop unrelated frontend deploys (AGENTS 8). The declaration is checked mechanically for presence and for these
 * hazards; whether it is TRUE is what the independent verifier reads the diff for.
 */

/** Files the Pages build ships to users. Tests and docs do not count. */
export const CLIENT_FILE = /^(src\/|public\/|index\.html$)/;
export const NOT_CLIENT = /(\.(test|spec)\.[cm]?[jt]sx?$|^src\/.*\/__tests__\/|\.md$)/;

/** Added client lines that only work against a server that was changed for them. */
export const HAZARDS = [
  { id: "credentials-include", re: /credentials\s*:\s*["']include["']|withCredentials\s*[:=]\s*true/, text: "credentials 포함 요청(서버 CORS 변경 필요)" },
  { id: "cookie-access", re: /document\.cookie\b/, text: "쿠키 직접 접근(서버 쿠키 발급 필요)" },
  { id: "cors-header", re: /Access-Control-[A-Za-z-]+/, text: "CORS 헤더 가정" },
  // H-016: the client declares what it needs from the live server (public/client-contract.json); the Pages deploy gate checks it.
  { id: "contract-requires", re: /"(credentialedCors|feature:[A-Za-z0-9]+)"/, text: "client-contract.json에 서버 요구 선언 추가" },
];

const DECL = /^\s*(?:[-*]\s*)?release-order\s*:\s*(gated|server-compatible)\b/im;

export const isClientFile = (name) => CLIENT_FILE.test(name) && !NOT_CLIENT.test(name);
const addedLines = (patch) => String(patch ?? "").split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));

/** Pure. `files` = GitHub PR files (filename, patch). Returns { needed, declared, hazards[], problems[] }. */
export function checkReleaseOrder({ files, body, manualWorkerRelease }) {
  const client = (files ?? []).filter((f) => isClientFile(f.filename));
  const needed = Boolean(manualWorkerRelease) && client.length > 0;
  const declared = DECL.exec(String(body ?? ""))?.[1]?.toLowerCase() ?? null;
  const hazards = [];
  for (const f of client) for (const line of addedLines(f.patch)) for (const h of HAZARDS) if (h.re.test(line)) hazards.push({ id: h.id, file: f.filename, text: h.text });
  const problems = [];
  if (needed && !declared) problems.push({ code: "release-order-missing", text: `수동 Worker 릴리스가 필요한데 클라이언트(${client.length}개 파일)도 바뀜: PR 설명에 한 줄 선언이 필요하다 — 'Release-order: gated'(새 클라이언트 동작은 Worker 릴리스 뒤 후속 PR에서 켬) 또는 'Release-order: server-compatible'(구·신 Worker·클라이언트 어느 순서로 나가도 동작). 사건 H-015(12-14 운영 API 장애)` });
  if (needed && declared === "server-compatible" && hazards.length) {
    const uniq = [...new Set(hazards.map((h) => `${h.text} (${h.file})`))].slice(0, 3).join("; ");
    problems.push({ code: "release-order-hazard", text: `'server-compatible'이라고 했지만 새 서버에서만 동작하는 클라이언트 변경이 있음: ${uniq}. 'Release-order: gated'로 기본 꺼짐 처리하거나 변경을 서버 릴리스 뒤 PR로 옮긴다` });
  }
  return { needed, declared, hazards, problems };
}
