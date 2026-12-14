#!/usr/bin/env node
/**
 * Least-permission request check (HARNESS-ENGINEERING-1 follow-up, D-1348; principle `least-permission-expansion`,
 * OWNER 12-14). Before an agent asks the OWNER to widen network, environment, secret or repository access it must
 * (1) have tried the alternatives that need no new permission and (2) ask for the narrowest scope, written out in full.
 * This check refuses a request that is not that: a wildcard or "all internet" scope, a sandbox switch-off, write
 * access where read is enough, no end date, no recovery path, no alternative tried, or an unrelated scope.
 *
 *   permission-request.mjs check FILE.json    exit 1 with the reasons; exit 0 prints the request text for the OWNER
 *   permission-request.mjs example            print a valid example request
 *
 * Pure and offline. It decides nothing about approval: the OWNER still grants or refuses; the platform's own prompt and
 * the `permission-expansion` gate stay in force.
 */
import { readFileSync } from "node:fs";

export const KINDS = ["network", "environment", "secret", "repository"];
const HOST = /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/i;
const IP = /^\d{1,3}(\.\d{1,3}){3}$/;
const DANGER = /(sandbox\s*(off|disable|해제)|disable\s*sandbox|dangerously|all\s*(internet|network|hosts|domains)|전체\s*인터넷|모든\s*(도메인|호스트|네트워크)|bypass\s*permissions)/i;
const FILLER = /^(n\/a|none|없음|해당 없음|-|tbd|todo)$/i;

const text = (v) => (typeof v === "string" ? v.trim() : "");

/** Pure. Returns { ok, problems[] } for a request object (see `example`). */
export function checkPermissionRequest(req) {
  const problems = [];
  const bad = (code, msg) => problems.push({ code, msg });
  if (!req || typeof req !== "object") return { ok: false, problems: [{ code: "no-request", msg: "요청 객체가 없다" }] };
  if (!KINDS.includes(req.kind)) bad("kind", `kind는 ${KINDS.join("|")} 중 하나`);
  if (text(req.purpose).length < 10) bad("purpose", "무엇을 위해 필요한지(작업·산출물)를 적는다");
  const tried = Array.isArray(req.alternativesTried) ? req.alternativesTried.filter((a) => text(a?.what) && text(a?.result)) : [];
  if (!tried.length) bad("alternatives", "기존 권한으로 시도한 대체 경로와 그 결과(alternativesTried: [{what, result}])가 먼저 필요하다");
  if (req.access !== "read-only") bad("access", "access는 read-only만 허용한다(쓰기가 꼭 필요하면 OWNER에게 별도 사유로 문의)");
  const all = JSON.stringify(req);
  if (DANGER.test(all)) bad("blanket", "전체 인터넷 허용·샌드박스 해제·권한 우회는 요청하지 않는다");
  if (req.kind === "network") {
    const hosts = Array.isArray(req.domains) ? req.domains.map(text) : [];
    if (!hosts.length) bad("domains", "대상 도메인(구체 호스트) 목록이 필요하다");
    for (const h of hosts) {
      const wild = h.startsWith("*.");
      if (h === "*" || IP.test(h) || !HOST.test(h)) bad("domain-shape", `'${h}': 구체 호스트가 아니다(스킴·경로·IP·전체 와일드카드 금지)`);
      else if (wild && h.slice(2).split(".").length < 3) bad("domain-wide", `'${h}': 와일드카드가 너무 넓다(예: *.law.go.kr 이상으로 좁힌다)`);
    }
    if (hosts.length > 8) bad("domain-count", "도메인이 8개를 넘는다: 필요한 것만 남긴다");
  } else if (req.domains?.length) bad("domains-unused", `${req.kind} 요청에는 domains를 쓰지 않는다`);
  if (req.kind === "secret" || req.kind === "repository") {
    if (!text(req.scope)) bad("scope", `${req.kind} 요청은 최소 범위(scope: 이름·저장소·권한)를 적는다`);
    else if (/\*|all|전체|모든|admin/i.test(req.scope)) bad("scope-wide", "scope가 넓다(전체·모든·admin 금지)");
  }
  const until = text(req.until);
  if (!until) bad("duration", "적용 기간(until: ISO 시각 또는 'session')이 필요하다");
  else if (until !== "session" && !Number.isFinite(Date.parse(until))) bad("duration", "until은 ISO 시각 또는 'session'");
  if (text(req.impact).length < 5 || FILLER.test(text(req.impact))) bad("impact", "다른 작업에 미치는 영향을 적는다(없으면 이유와 함께 '없음: …')");
  if (text(req.recovery).length < 10 || FILLER.test(text(req.recovery))) bad("recovery", "권한을 되돌리는 방법(어디서 무엇을 끄는지)을 적는다");
  return { ok: problems.length === 0, problems };
}

/** The short request text the OWNER reads (Korean), only for a valid request. */
export function renderRequest(req) {
  const lines = [
    `권한 요청(${req.kind}, 읽기 전용): ${text(req.purpose)}`,
    req.kind === "network" ? `- 대상: ${req.domains.map(text).join(", ")}` : `- 범위: ${text(req.scope) || text(req.kind)}`,
    `- 기간: ${text(req.until) === "session" ? "이 세션 동안" : `${text(req.until)}까지`}`,
    `- 다른 작업 영향: ${text(req.impact)}`,
    `- 복구 방법: ${text(req.recovery)}`,
    "- 먼저 시도한 대체 경로:",
    ...req.alternativesTried.map((a) => `  · ${text(a.what)} → ${text(a.result)}`),
  ];
  return lines.join("\n");
}

export const EXAMPLE = {
  kind: "network",
  purpose: "법령 원문(조문) 확인: 사업자등록·게임물 관련 조항 재확인",
  access: "read-only",
  domains: ["www.law.go.kr"],
  until: "2026-12-15T00:00:00Z",
  impact: "없음: 해당 호스트 읽기만, 다른 스레드의 허용 목록·쓰기 동작 변화 없음",
  recovery: "환경 설정(Network)에서 추가한 호스트 한 줄을 삭제하면 이전 상태로 돌아간다",
  alternativesTried: [
    { what: "이미 허용된 호스트(github.com·raw.githubusercontent.com)의 공식 법령 미러·저장소", result: "원문 조항 없음" },
    { what: "Claude in Chrome으로 법제처 페이지 읽기", result: "브라우저 연결 없음 또는 본문 접근 불가" },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === "example") console.log(JSON.stringify(EXAMPLE, null, 2));
  else if (cmd === "check" && file) {
    const req = JSON.parse(readFileSync(file, "utf8"));
    const r = checkPermissionRequest(req);
    if (!r.ok) { console.error(["요청을 보내기 전에 고친다:", ...r.problems.map((p) => `- ${p.code}: ${p.msg}`)].join("\n")); process.exit(1); }
    console.log(renderRequest(req));
  } else { console.error("usage: permission-request.mjs check FILE.json | example"); process.exit(2); }
}
