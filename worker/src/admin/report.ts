/**
 * ADMIN-REPORT-1 — the operator's statistics as one aggregate report an AI assistant can read without screenshots.
 * Pure: it only reshapes what the admin statistics already compute (stats.ts), the member activity index, the last
 * ledger reconciliation and, when PLAY_STATS is on, the client-reported counters. It adds NO collection.
 *
 * Contract for the reader (also printed in the Markdown header):
 *  - every metric has a `status`; `zero` (counted, really 0) is never mixed up with `not_collected` (no counter) or
 *    `disabled` (collection switched off) — those have `value: null`;
 *  - breakdown cells that count people or rare events below MIN_CELL are `suppressed` (value null);
 *  - nothing here carries an account id, nickname, e-mail, IP or any per-person row; only sums.
 */
import type { SearchConsoleData } from "./seo-dashboard";
import type { CloudflareAnalyticsData } from "./web-analytics";
import { endStats, economyStats, firstSeen, has, itemStats, ledgerStats, matchStats, matchingStats, quality, sum, systemStats, type DayCounters, type LedgerReport } from "./stats";

export const REPORT_SCHEMA = "yachtdicelab.admin-report";
export const REPORT_VERSION = 1;
/** Smallest count a breakdown cell may show. Smaller non-zero cells could point at a handful of people. */
export const MIN_CELL = 5;
/** A ratio needs at least this many in its denominator to be shown (same spirit as the admin screens' "표본 부족"). */
export const MIN_DENOM = 20;
export const SECTIONS = ["users", "games", "economy", "gacha", "shop", "growth", "behavior", "ops"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_LABELS: Record<Section, string> = { users: "이용자", games: "게임", economy: "경제", gacha: "뽑기", shop: "상점·상품", growth: "홍보·성장", behavior: "이용 행동·온보딩", ops: "운영" };

export type Status = "measured" | "zero" | "not_collected" | "disabled" | "suppressed" | "insufficient";
export type Basis = "server-verified" | "server-counter" | "ledger-scan" | "client-reported" | "external-report" | "estimate" | "none";
export type Metric = {
  id: string; section: Section; group?: string; label: string; unit: string; value: number | null; status: Status; basis: Basis;
  previous?: number | null; change?: number | null; changePct?: number | null; denominator?: number | null; since?: string | null; definition?: string; note?: string;
};
export type Group = { id: string; section: Section; title: string; definition: string };
export type ActDay = { day: string; dau: number; wau: number; mau: number; signups: number; deleted: number; returns: Record<string, number> };
export type PlayRow = { day: string; key: string; n: number };
export type Audience = "all" | "member" | "guest";
/** Position of the member/guest dimension per PLAY_STATS metric (same table as the admin screen's behavior-model). */
const WHO_AT: Record<string, number> = { visit: 0, "game.start": 3, "game.finish": 4, "game.abandon": 3, feature: 1, "screen.view": 1, session: 0 };
export function filterAudience(rows: PlayRow[], audience: Audience): PlayRow[] {
  if (audience === "all") return rows;
  return rows.filter((r) => { const p = r.key.split("|"); const at = WHO_AT[p[0]!]; return at === undefined || p[1 + at] === audience; });
}
export type PlayInput = { status: "off" | "failed" | "ok"; rows: PlayRow[]; keptFrom?: string | null; clamped?: boolean };

export type ReportInput = {
  now: number; sections: Section[]; compare: boolean;
  range: { from: string; to: string; days: number }; prev: { from: string; to: string };
  hub: DayCounters[]; hubPrev: DayCounters[] | null; hourlySince: string | null;
  act: ActDay[]; actPrev: ActDay[]; indexed: number | null; actSince: string | null;
  ledger: LedgerReport; ledgerPrev: LedgerReport; play: PlayInput; usage: unknown;
  /** SEO-GSC-1: Search Console collection (absent = not collected). */
  search?: SearchConsoleData | null;
  /** CF-ANALYTICS-1: Cloudflare Web Analytics / HTTP analytics collection (absent = not collected). */
  web?: CloudflareAnalyticsData | null;
  /** AUDIENCE-1: which browsers' counters the client-reported metrics cover. Server metrics are member accounts only. */
  audience?: Audience;
};

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const KST = (t: number) => new Date(t + 9 * 3_600_000).toISOString().replace("Z", "+09:00");

type Opts = {
  prev?: number | null | undefined; people?: boolean; status?: Status; basis?: Basis; since?: string | null; definition?: string; note?: string; group?: string;
  denominator?: number | null; decimals?: number;
};

class Builder {
  metrics: Metric[] = [];
  groups: Group[] = [];
  constructor(private compare: boolean) {}
  group(section: Section, id: string, title: string, definition: string) { this.groups.push({ id, section, title, definition }); }
  /** One metric. `cur` null/undefined = nothing counted; a forced `status` always wins and yields value null. */
  put(section: Section, id: string, label: string, unit: string, cur: number | null | undefined, o: Opts = {}) {
    const basis = o.basis ?? "server-counter";
    const small = (v: number | null | undefined) => (o.people && typeof v === "number" && v > 0 && v < MIN_CELL);
    let status: Status, value: number | null = null;
    if (o.status) status = o.status;
    else if (cur === null || cur === undefined || !Number.isFinite(cur)) status = "not_collected";
    else if (small(cur)) status = "suppressed";
    else { value = o.decimals === undefined ? cur : round(cur, o.decimals); status = cur === 0 ? "zero" : "measured"; }
    const m: Metric = { id, section, label, unit, value, status, basis: status === "not_collected" || status === "disabled" ? "none" : basis };
    if (o.group) m.group = o.group;
    if (o.definition) m.definition = o.definition;
    if (o.note) m.note = o.note;
    if (o.since !== undefined) m.since = o.since;
    if (o.denominator !== undefined) m.denominator = o.denominator;
    if (this.compare && o.prev !== undefined) {
      const pv = o.prev === null || small(o.prev) || !Number.isFinite(o.prev as number) ? null : o.decimals === undefined ? (o.prev as number) : round(o.prev as number, o.decimals);
      m.previous = pv;
      if (value !== null && pv !== null) {
        m.change = round(value - pv, 6);
        m.changePct = pv !== 0 ? round((value - pv) / Math.abs(pv), 4) : null;
      }
    }
    this.metrics.push(m);
  }
  /** value ÷ denominator, `insufficient` when the denominator is too small. */
  ratio(section: Section, id: string, label: string, num: number | null | undefined, den: number | null | undefined, o: Opts & { prevNum?: number | null; prevDen?: number | null } = {}) {
    const r = (a: number | null | undefined, b: number | null | undefined) => (typeof a === "number" && typeof b === "number" && b >= MIN_DENOM ? a / b : null);
    if (num === null || num === undefined || den === null || den === undefined) return this.put(section, id, label, "ratio", null, { ...o, status: o.status ?? "not_collected" });
    const cur = r(num, den);
    const prev = o.prevNum === undefined ? undefined : r(o.prevNum, o.prevDen);
    this.put(section, id, label, "ratio", cur, { ...o, prev, decimals: 4, denominator: den, status: cur === null ? "insufficient" : o.status });
  }
}

/** Sum of values under `prefix` split by the rest of the key (e.g. `finished.` → { "random.completed": 3 }). */
const split = (days: DayCounters[], prefix: string) => {
  const s = sum(days, (k) => k.startsWith(prefix));
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k.slice(prefix.length), v]));
};
const totalOf = (o: Record<string, number>) => Object.values(o).reduce((a, v) => a + v, 0);

/** Client-reported counters of a day window → { "metric|a|b": n }. */
function playSum(rows: PlayRow[], from: string, to: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) if (r.day >= from && r.day <= to) out.set(r.key, (out.get(r.key) ?? 0) + r.n);
  return out;
}
const pSum = (m: Map<string, number>, test: (parts: string[]) => boolean) => { let t = 0; for (const [k, v] of m) if (test(k.split("|"))) t += v; return t; };

/**
 * Complementary suppression: a total printed next to a breakdown would let the reader recover a hidden small cell by
 * subtraction. When any cell of a breakdown is hidden, the totals derived from the same events are hidden too (and the
 * daily series of the same total). Previous-period values and changes of a hidden total go with it.
 */
const LINKED_TOTALS: Record<string, { ids: string[]; series?: string[] }> = {
  "shop.tier": { ids: ["shop.purchases.total"] },
  "shop.upgradeLevel": { ids: ["shop.upgrades"] },
  "gacha.hand": { ids: ["gacha.draws"] },
  "games.end": { ids: ["games.finished.total", "games.kind.random.total", "games.kind.friend.total", "games.kind.ai.total"], series: ["games.finished"] },
  "games.players": { ids: ["games.finished.total", "games.kind.random.total", "games.kind.friend.total", "games.kind.ai.total"], series: ["games.finished"] },
};
const NOTE_HIDDEN = "같은 분류 표에 숨긴 소수 셀이 있어 역산을 막으려고 합계도 숨김";
function protectTotals(metrics: Metric[], series: Record<string, { day: string; value: number | null; status: Status }[]>) {
  for (const [group, link] of Object.entries(LINKED_TOTALS)) {
    if (!metrics.some((m) => m.group === group && m.status === "suppressed")) continue;
    for (const m of metrics) {
      if (!link.ids.includes(m.id) || m.status === "suppressed") continue;
      m.value = null; m.status = "suppressed"; m.note = [m.note, NOTE_HIDDEN].filter(Boolean).join(" · ");
      delete m.previous; delete m.change; delete m.changePct; delete m.denominator;
    }
    for (const id of link.series ?? []) if (series[id]) series[id] = series[id].map((p) => ({ day: p.day, value: null, status: "suppressed" as Status }));
  }
}

export function buildReport(i: ReportInput) {
  const b = new Builder(i.compare);
  const want = new Set(i.sections);
  const hubQ = quality(i.hub, i.range.days);
  const hubPrevQ = i.hubPrev ? quality(i.hubPrev, i.range.days) : null;
  const P = i.hubPrev; // previous period's counters (null = no comparison data)
  const series: Record<string, { day: string; value: number | null; status: Status }[]> = {};
  const playOn = i.play.status === "ok";
  const audience: Audience = i.audience ?? "all";
  const playRows = playOn ? filterAudience(i.play.rows, audience) : [];
  const playCur = playOn ? playSum(playRows, i.range.from, i.range.to) : new Map<string, number>();
  const playPrv = playOn ? playSum(playRows, i.prev.from, i.prev.to) : new Map<string, number>();
  const playOff: Opts = { status: i.play.status === "off" ? "disabled" : "not_collected", note: i.play.status === "off" ? "기기 보고 통계(PLAY_STATS)가 꺼져 있어 수집하지 않음" : "기기 보고 통계를 읽지 못함" };
  const playBasis: Opts = { basis: "client-reported", note: "기기 보고 값은 옵트아웃·광고 차단·오프라인으로 과소 집계될 수 있음" };
  const cmpSum = (f: (days: DayCounters[]) => number | null | undefined) => (P ? f(P) : undefined);

  /* ----------------------------------------------------------------- users ----------------------------------------------------------------- */
  if (want.has("users")) {
    const dauSum = i.act.reduce((a, x) => a + x.dau, 0), dauPrev = i.actPrev.reduce((a, x) => a + x.dau, 0);
    const known = i.actSince !== null;
    const last = i.act[i.act.length - 1];
    const lastPrev = i.actPrev[i.actPrev.length - 1];
    const o: Opts = { basis: "server-verified", since: i.actSince, definition: "회원 계정이 그날 서버에 첫 활동을 보고한 수. 게스트·비로그인 방문 제외" };
    if (!known) b.put("users", "users.dau.avg", "일평균 활성 회원(DAU)", "members", null, { ...o, status: "not_collected" });
    else {
      b.put("users", "users.dau.avg", "일평균 활성 회원(DAU)", "members", i.act.length ? dauSum / i.act.length : null, { ...o, decimals: 1, prev: i.actPrev.length ? dauPrev / i.actPrev.length : undefined });
      b.put("users", "users.dau.peak", "기간 중 최고 DAU", "members", Math.max(0, ...i.act.map((x) => x.dau)), { ...o, prev: i.actPrev.length ? Math.max(0, ...i.actPrev.map((x) => x.dau)) : undefined });
      b.put("users", "users.dau.last", "마지막 날 DAU", "members", last?.dau ?? null, { ...o, prev: lastPrev?.dau });
      b.put("users", "users.wau.last", "마지막 날이 속한 주의 WAU(그날까지 누계)", "members", last?.wau ?? null, { ...o, prev: lastPrev?.wau, definition: "그날이 속한 주(KST)에 활동한 서로 다른 회원 수, 그날까지" });
      b.put("users", "users.mau.last", "마지막 날이 속한 달의 MAU(그날까지 누계)", "members", last?.mau ?? null, { ...o, prev: lastPrev?.mau, definition: "그날이 속한 달(KST)에 활동한 서로 다른 회원 수, 그날까지" });
      b.put("users", "users.signups", "신규 가입 회원", "members", i.act.reduce((a, x) => a + x.signups, 0), { ...o, prev: i.actPrev.length ? i.actPrev.reduce((a, x) => a + x.signups, 0) : undefined, definition: "기간 중 가입한 회원 수" });
      b.put("users", "users.deleted", "탈퇴 회원", "members", i.act.reduce((a, x) => a + x.deleted, 0), { ...o, prev: i.actPrev.length ? i.actPrev.reduce((a, x) => a + x.deleted, 0) : undefined });
      const mau = last?.mau;
      b.put("users", "users.stickiness", "DAU/MAU 근사(일평균 DAU ÷ 마지막 날 MAU)", "ratio", mau && mau >= MIN_DENOM && i.act.length ? dauSum / i.act.length / mau : null, { basis: "estimate", decimals: 4, since: i.actSince, status: mau && mau >= MIN_DENOM ? undefined : "insufficient", definition: "방문 빈도의 근사. 회원당 방문 빈도 자체는 계정별 기록이 없어 산출하지 않음" });
      series["users.dau"] = i.act.map((x) => ({ day: x.day, value: x.dau > 0 && x.dau < MIN_CELL ? null : x.dau, status: x.dau === 0 ? "zero" : x.dau < MIN_CELL ? "suppressed" : "measured" }));
      b.group("users", "users.return", "복귀 간격(직전 활동일과의 차이) 분포", "그날 활동한 회원이 직전에 활동한 날로부터 며칠 만인지. 정확한 D1·D7·D30 코호트 재방문율이 아니라 구간 근사");
      const ret = new Map<string, number>();
      for (const x of i.act) for (const [k, v] of Object.entries(x.returns)) ret.set(k, (ret.get(k) ?? 0) + v);
      const retPrev = new Map<string, number>();
      for (const x of i.actPrev) for (const [k, v] of Object.entries(x.returns)) retPrev.set(k, (retPrev.get(k) ?? 0) + v);
      for (const k of [...ret.keys()].sort()) b.put("users", `users.return.${k}`, `복귀 간격 ${k}`, "members", ret.get(k), { ...o, group: "users.return", people: true, prev: retPrev.size ? retPrev.get(k) ?? 0 : undefined });
    }
    for (const d of ["d1", "d7", "d30"]) b.put("users", `users.retention.${d}`, `${d.toUpperCase()} 재방문율(가입 코호트)`, "ratio", null, { status: "not_collected", note: "가입일별 코호트 추적표가 없어 정확히 산출하지 못함(복귀 간격 분포는 근사). 계정별 활동일 저장은 개인정보 정책 판단 전까지 하지 않음" });
    b.put("users", "users.frequency", "회원당 이용 빈도", "days", null, { status: "not_collected", note: "계정별 활동일을 저장하지 않아 산출하지 않음" });
    b.put("users", "users.members.indexed", "회원 색인 수", "members", i.indexed, { basis: "server-verified", definition: "관리자 색인에 있는 회원 수. 활동 집계 시작 이후 활동한 계정만 있어 실제 전체 회원보다 적을 수 있음" });
    // guests and visits come from the client-reported counters
    const visits = (m: Map<string, number>, who: string | null, kind: string | null) => pSum(m, (p) => p[0] === "visit" && (!who || p[1] === who) && (!kind || p[2] === kind));
    const vdef = "브라우저당 KST 하루 1회 보고된 방문 수(사람 수·고유 방문자 수가 아님)";
    if (!playOn) {
      b.put("users", "users.visits.total", "방문 수(회원+게스트)", "visits", null, { ...playOff, definition: vdef });
    } else {
      for (const [id, label, who, kind] of [["total", "방문 수(회원+게스트)", null, null], ["guest", "게스트 방문 수", "guest", null], ["member", "회원 방문 수", "member", null], ["new", "신규 방문 수", null, "new"], ["return", "재방문 수", null, "return"]] as const)
        b.put("users", `users.visits.${id}`, label, "visits", visits(playCur, who, kind), { ...playBasis, definition: vdef, prev: visits(playPrv, who, kind) });
    }
  }

  /* ----------------------------------------------------------------- games ----------------------------------------------------------------- */
  if (want.has("games")) {
    const cur = matchStats(i.hub), prv = P ? matchStats(P) : null;
    const cu = matchingStats(i.hub, null), pu = P ? matchingStats(P, null) : null;
    b.put("games", "games.finished.total", "종료된 서버 경기(온라인)", "games", cur.total, { basis: "server-verified", prev: prv?.total, definition: "서버가 확인한 종료 경기(랜덤·친구·AI 방). 오프라인 경기는 포함하지 않음" });
    b.group("games", "games.kind", "경기 유형별(서버 확인)", "랜덤 매칭·친구 방·AI 방. 완료율 = 완료 ÷ (완료+기권), 분모 20 미만은 표본 부족");
    for (const kind of ["random", "friend", "ai"]) {
      const c = cur.byKind[kind], p = prv?.byKind[kind];
      b.put("games", `games.kind.${kind}.total`, `${kind} 경기 수`, "games", c.total, { basis: "server-verified", group: "games.kind", prev: p?.total });
      b.put("games", `games.kind.${kind}.completed`, `${kind} 완료`, "games", c.completed, { basis: "server-verified", group: "games.kind", prev: p?.completed });
      b.put("games", `games.kind.${kind}.forfeit`, `${kind} 기권`, "games", c.forfeit, { basis: "server-verified", group: "games.kind", prev: p?.forfeit });
      b.ratio("games", `games.kind.${kind}.completionRate`, `${kind} 완료율`, c.completed, c.total, { basis: "server-verified", group: "games.kind", prevNum: p?.completed, prevDen: p?.total });
      b.put("games", `games.kind.${kind}.avgDurationSec`, `${kind} 평균 경기 시간`, "seconds", c.avgDurationSec, { basis: "server-verified", group: "games.kind", prev: p?.avgDurationSec, definition: "완료 경기의 평균. 중앙값은 서버가 저장하지 않아 산출하지 않음" });
    }
    b.put("games", "games.duration.median", "중앙 경기 시간", "seconds", null, { status: "not_collected", note: "서버는 합계만 저장(분포 없음). 기기 보고 `game.duration` 구간으로 대체 가능" });
    if (cur.players) {
      b.group("games", "games.players", "참가 인원 분포(서버 확인)", "경기당 참가 인원 수별 경기 수");
      for (const [k, v] of Object.entries(cur.players)) b.put("games", `games.players.${k}`, `참가 인원 ${k}`, "games", v, { basis: "server-verified", group: "games.players", people: true, since: cur.playersSince, prev: prv?.players ? prv.players[k] ?? 0 : undefined });
    } else b.put("games", "games.players", "참가 인원 분포", "games", null, { status: "not_collected" });
    b.put("games", "games.matching.requests", "빠른 대전 대기 요청", "requests", cu.requests, { basis: "server-verified", prev: pu?.requests });
    b.ratio("games", "games.matching.successRate", "매칭 성사율", Math.min(cu.matchedPlayers, cu.requests), cu.requests, { basis: "server-verified", prevNum: pu ? Math.min(pu.matchedPlayers, pu.requests) : undefined, prevDen: pu?.requests, definition: "성사된 인원 ÷ 대기 요청" });
    b.ratio("games", "games.matching.cancelRate", "매칭 취소율", cu.cancels, cu.requests, { basis: "server-verified", prevNum: pu?.cancels, prevDen: pu?.requests });
    b.put("games", "games.matching.avgWaitMs", "평균 대기 시간", "ms", cu.avgWaitMs, { basis: "server-verified", prev: pu?.avgWaitMs });
    series["games.finished"] = cur.daily.map((d) => ({ day: d.day, value: d.value, status: d.value === 0 ? "zero" : "measured" }));
    const ends = endStats(i.hub);
    if (ends) {
      b.group("games", "games.end", "종료 사유(유형별)", "경기 종료 사유별 건수");
      for (const [kind, reasons] of Object.entries(ends.byKind)) for (const [r, v] of Object.entries(reasons)) b.put("games", `games.end.${kind}.${r}`, `${kind} 종료 사유 ${r}`, "games", v, { basis: "server-verified", group: "games.end", since: ends.since, people: true });
    }
    // client-reported: modes, AI difficulty, starts, abandon
    if (!playOn) {
      for (const [id, label] of [["games.mode.start", "모드별 이용(오프라인·게스트 포함)"], ["games.ai.winRate", "AI 난이도별 이용·승률"], ["games.start.completionRate", "경기 시작 대비 완료율"], ["games.invite.sent", "친구 초대 링크 보냄"]]) b.put("games", id, label, "games", null, { ...playOff });
    } else {
      b.group("games", "games.mode", "모드별 이용(기기 보고, 오프라인·게스트 포함)", "game.start 건수. 완료율 = game.finish ÷ game.start, 분모 20 미만은 표본 부족");
      const modes = new Set<string>();
      for (const k of playCur.keys()) { const p = k.split("|"); if (p[0] === "game.start") modes.add(p[1]); }
      for (const mode of [...modes].sort()) {
        const st = pSum(playCur, (p) => p[0] === "game.start" && p[1] === mode), fi = pSum(playCur, (p) => p[0] === "game.finish" && p[1] === mode);
        const stp = pSum(playPrv, (p) => p[0] === "game.start" && p[1] === mode), fip = pSum(playPrv, (p) => p[0] === "game.finish" && p[1] === mode);
        b.put("games", `games.mode.${mode}.start`, `${mode} 시작`, "games", st, { ...playBasis, group: "games.mode", prev: stp });
        b.put("games", `games.mode.${mode}.finish`, `${mode} 완료`, "games", fi, { ...playBasis, group: "games.mode", prev: fip });
        b.ratio("games", `games.mode.${mode}.completionRate`, `${mode} 완료율`, fi, st, { ...playBasis, group: "games.mode", prevNum: fip, prevDen: stp });
      }
      b.group("games", "games.ai", "AI 난이도별(기기 보고)", "AI 모드(ai·online-ai) 경기. 난이도 0=매우 쉬움 … 4=매우 어려움. 승률 = 승 ÷ (승+패+무), 분모 20 미만은 표본 부족");
      for (const lv of ["0", "1", "2", "3", "4"]) {
        const f = (m: Map<string, number>, o: string | null) => pSum(m, (p) => p[0] === "game.finish" && (p[1] === "ai" || p[1] === "online-ai") && p[3] === lv && (!o || p[4] === o));
        const s = (m: Map<string, number>) => pSum(m, (p) => p[0] === "game.start" && (p[1] === "ai" || p[1] === "online-ai") && p[3] === lv);
        b.put("games", `games.ai.${lv}.start`, `난이도 ${lv} 시작`, "games", s(playCur), { ...playBasis, group: "games.ai", prev: s(playPrv) });
        b.put("games", `games.ai.${lv}.finish`, `난이도 ${lv} 완료`, "games", f(playCur, null), { ...playBasis, group: "games.ai", prev: f(playPrv, null) });
        b.ratio("games", `games.ai.${lv}.winRate`, `난이도 ${lv} 승률`, f(playCur, "win"), f(playCur, null), { ...playBasis, group: "games.ai", prevNum: f(playPrv, "win"), prevDen: f(playPrv, null) });
      }
      const feat = (m: Map<string, number>, name: string) => pSum(m, (p) => p[0] === "feature" && p[1] === name);
      b.put("games", "games.invite.sent", "친구 초대 링크 보냄", "events", feat(playCur, "invite.sent"), { ...playBasis, prev: feat(playPrv, "invite.sent") });
      b.put("games", "games.rematch", "재대결 누름", "events", feat(playCur, "rematch"), { ...playBasis, prev: feat(playPrv, "rematch") });
    }
  }

  /* ---------------------------------------------------------------- economy ---------------------------------------------------------------- */
  if (want.has("economy") || want.has("gacha") || want.has("shop")) {
    const e = economyStats(i.hub), pe = P ? economyStats(P) : null;
    if (want.has("economy")) {
      const eo: Opts = { basis: "server-counter" };
      b.put("economy", "economy.coins.issued", "코인 발행(서버 지급)", "coins", e.issued.coins, { ...eo, prev: pe?.issued.coins, definition: "경기·퀘스트·업적·운영 지급 등 서버가 회원 지갑에 지급한 합계" });
      b.put("economy", "economy.gems.issued", "보석 발행(서버 지급)", "gems", e.issued.gems, { ...eo, prev: pe?.issued.gems });
      b.put("economy", "economy.coins.spent", "코인 소비", "coins", e.spent?.coins, { ...eo, since: e.spentSince, prev: pe?.spent?.coins, note: e.spentSince && e.spentSince > i.range.from ? `소비 집계가 ${e.spentSince}부터라 기간 앞부분은 미집계` : undefined });
      b.put("economy", "economy.gems.spent", "보석 소비", "gems", e.spent?.gems, { ...eo, since: e.spentSince, prev: pe?.spent?.gems });
      b.put("economy", "economy.coins.net", "코인 순증감(발행−소비)", "coins", e.spent ? e.issued.coins - e.spent.coins : null, { basis: "estimate", prev: pe?.spent ? pe.issued.coins - pe.spent.coins : undefined, note: "소비 집계 시작일 이후만 의미 있음" });
      for (const [id, label, v, pv] of [
        ["offline", "오프라인 경기 코인 지급", e.issued.offlineCoins, pe?.issued.offlineCoins], ["guest", "게스트 지갑 코인 발행", e.issued.guestCoins, pe?.issued.guestCoins],
        ["admin", "운영 지급 코인", e.issued.adminCoins, pe?.issued.adminCoins], ["redeem", "교환 코드 코인", e.issued.redeemCoins, pe?.issued.redeemCoins], ["daily", "일일 퍼즐·챌린지 코인", e.issued.dailyContentCoins, pe?.issued.dailyContentCoins],
      ] as const) b.put("economy", `economy.coins.source.${id}`, label, "coins", v, { ...eo, prev: pv === undefined ? undefined : pv });
      b.group("economy", "economy.reward", "경로별 보상 지급 카운터", "서버가 센 보상 경로별 지급 카운터(경로 이름은 서버 정의)");
      for (const [k, v] of Object.entries(e.rewardSources)) b.put("economy", `economy.reward.${k}`, `보상 경로 ${k}`, "counter", v, { ...eo, group: "economy.reward", prev: pe ? pe.rewardSources[k] ?? 0 : undefined });
      b.group("economy", "economy.balance", "보유 코인 구간 분포(표본)", "그날 처음 보상을 받은 회원의 잔액 구간. 하루 1회 표본이며 전체 회원 분포가 아님");
      for (const [k, v] of Object.entries(e.balanceBuckets)) b.put("economy", `economy.balance.${k}`, `잔액 구간 ${k}`, "members", v, { basis: "estimate", group: "economy.balance", people: true });
      b.put("economy", "economy.distribution.full", "전체 회원 보유량 분포", "members", null, { status: "not_collected", note: "계정별 지갑을 순회하지 않아 전체 분포는 없음(위 표본만)" });
      series["economy.coinsIssued"] = e.daily.map((d) => ({ day: d.day, value: d.coinsIssued, status: d.coinsIssued === 0 ? "zero" : "measured" }));
      const L = ledgerStats(i.ledger), LP = ledgerStats(i.ledgerPrev);
      if (!L) b.put("economy", "economy.ledger.coinsIn", "원장 기준 코인 유입", "coins", null, { status: "not_collected", note: "원장 대조를 아직 실행하지 않음(관리자 > 경제 통계에서 실행)" });
      else {
        const lo: Opts = { basis: "ledger-scan", note: `계정 원장 재합산(마지막 대조 ${KST(L.finishedAt)}, 대조 시점 색인 ${L.indexed}명)` };
        b.put("economy", "economy.ledger.coinsIn", "원장 기준 코인 유입", "coins", L.totals.coinsIn, { ...lo, prev: LP?.totals.coinsIn });
        b.put("economy", "economy.ledger.coinsOut", "원장 기준 코인 유출", "coins", L.totals.coinsOut, { ...lo, prev: LP?.totals.coinsOut });
        b.group("economy", "economy.ledger.kind", "원장 종류별(코인 유출 = 소비 경로)", "원장 항목 종류별 건수와 코인 유입·유출. 소비 비중 = 종류별 유출 ÷ 전체 유출");
        for (const [kind, v] of Object.entries(L.byKind)) {
          b.put("economy", `economy.ledger.kind.${kind}.n`, `원장 ${kind} 건수`, "entries", v.n, { ...lo, group: "economy.ledger.kind", prev: LP ? LP.byKind[kind]?.n ?? 0 : undefined });
          b.put("economy", `economy.ledger.kind.${kind}.coinsOut`, `원장 ${kind} 코인 유출`, "coins", v.coinsOut, { ...lo, group: "economy.ledger.kind", prev: LP ? LP.byKind[kind]?.coinsOut ?? 0 : undefined });
          if (L.totals.coinsOut > 0) b.put("economy", `economy.ledger.kind.${kind}.outShare`, `${kind} 소비 비중`, "ratio", v.coinsOut / L.totals.coinsOut, { ...lo, group: "economy.ledger.kind", decimals: 4, denominator: L.totals.coinsOut });
        }
      }
    }
    if (want.has("gacha")) {
      const it = itemStats(i.hub), pit = P ? itemStats(P) : null;
      b.put("gacha", "gacha.draws", "뽑기 이용 횟수(결과 수)", "draws", it.draws, { prev: pit?.draws, definition: "서버가 확정한 뽑기 결과 수(10연은 10으로 셈)" });
      b.put("gacha", "gacha.duplicates", "중복 획득", "draws", it.drawDuplicates, { prev: pit?.drawDuplicates, since: firstSeen(i.hub, "draw.duplicate") });
      b.ratio("gacha", "gacha.duplicateRate", "중복률", it.drawDuplicates, it.drawDuplicates === null ? null : it.draws, { prevNum: pit?.drawDuplicates, prevDen: pit?.draws, definition: "중복 ÷ 뽑기 결과 수" });
      if (it.drawHands) {
        b.group("gacha", "gacha.hand", "뽑기 족보별 결과", "뽑기 주사위 족보(등급 산정 기준)별 건수");
        for (const [k, v] of Object.entries(it.drawHands)) b.put("gacha", `gacha.hand.${k}`, `족보 ${k}`, "draws", v, { group: "gacha.hand", people: true, prev: pit?.drawHands ? pit.drawHands[k] ?? 0 : undefined });
      }
      for (const [id, label, note] of [
        ["gacha.users", "뽑기 이용자 수·비중", "계정별 뽑기 기록을 집계하지 않아 산출하지 않음(원장 대조에도 이용자 수 없음)"],
        ["gacha.single10", "1회·10회 이용 비율", "서버가 10연과 단발을 구분해 세지 않음"],
        ["gacha.grade", "등급별 실제 획득 결과", "등급별 카운터 없음(족보별 결과만 있음)"],
        ["gacha.refund", "중복 환급량", "환급 코인 카운터 없음(원장 종류별 표에서 환급 항목이 있으면 확인)"],
        ["gacha.repeat", "반복 이용 빈도", "계정별 기록을 집계하지 않음"],
      ] as const) b.put("gacha", id, label, "n/a", null, { status: "not_collected", note });
    }
    if (want.has("shop")) {
      const it = itemStats(i.hub), pit = P ? itemStats(P) : null;
      b.put("shop", "shop.purchases.total", "상품 구매 횟수", "purchases", totalOf(it.purchasesByTier), { prev: pit ? totalOf(pit.purchasesByTier) : undefined, definition: "직접 구매 건수(뽑기 제외)" });
      b.group("shop", "shop.tier", "등급별 구매", "등급별 직접 구매 건수");
      for (const [k, v] of Object.entries(it.purchasesByTier)) b.put("shop", `shop.tier.${k}`, `구매 ${k}`, "purchases", v, { group: "shop.tier", people: true, prev: pit ? pit.purchasesByTier[k] ?? 0 : undefined });
      if (it.purchasesByItem) {
        b.group("shop", "shop.item", "상품별 구매(상위 20)", `상품별 구매 건수. ${MIN_CELL} 미만 항목은 숨김(suppressed)이며 하위 항목은 생략`);
        const top = Object.entries(it.purchasesByItem).sort((a, c) => c[1] - a[1]).slice(0, 20);
        for (const [k, v] of top) b.put("shop", `shop.item.${k}`, `구매 ${k}`, "purchases", v, { group: "shop.item", people: true, since: it.since, prev: pit?.purchasesByItem ? pit.purchasesByItem[k] ?? 0 : undefined });
      } else b.put("shop", "shop.item", "상품별 구매", "purchases", null, { status: "not_collected" });
      b.put("shop", "shop.upgrades", "강화 횟수", "upgrades", it.upgrades, { prev: pit?.upgrades });
      if (it.upgradeLevels) {
        b.group("shop", "shop.upgradeLevel", "강화 단계별", "도달한 강화 단계별 건수");
        for (const [k, v] of Object.entries(it.upgradeLevels)) b.put("shop", `shop.upgradeLevel.${k}`, `강화 ${k}단계`, "upgrades", v, { group: "shop.upgradeLevel", people: true });
      }
      b.put("shop", "shop.equipRate", "장착률", "ratio", null, { status: "not_collected", note: "장착 상태는 각 계정에만 있어 집계하지 않음" });
      b.put("shop", "shop.buyers", "직접 구매 이용자 수·비중", "members", null, { status: "not_collected", note: "구매 이용자 수 카운터 없음(구매 건수만 있음)" });
      b.put("shop", "shop.collection", "컬렉션 보유·완성 현황", "members", null, { status: "not_collected", note: "계정별 인벤토리 순회가 필요해 집계하지 않음" });
      if (!playOn) b.put("shop", "shop.screenViews", "상점 화면 조회", "views", null, { ...playOff });
      else b.put("shop", "shop.screenViews", "상점 화면 조회", "views", pSum(playCur, (p) => p[0] === "screen.view" && p[1] === "shop"), { ...playBasis, prev: pSum(playPrv, (p) => p[0] === "screen.view" && p[1] === "shop") });
    }
  }

  /* ---------------------------------------------------------------- growth ---------------------------------------------------------------- */
  if (want.has("growth")) {
    if (!playOn) {
      for (const [id, label] of [["growth.channel", "유입 채널"], ["growth.newVisits", "신규 방문"], ["growth.firstGame", "신규 방문당 경기 시작"], ["growth.share", "결과 공유 동작"], ["growth.invite", "초대 링크 보냄"]]) b.put("growth", id, label, "visits", null, { ...playOff });
    } else {
      const nv = (m: Map<string, number>) => pSum(m, (p) => p[0] === "visit" && p[2] === "new");
      b.put("growth", "growth.newVisits", "신규 방문(브라우저)", "visits", nv(playCur), { ...playBasis, prev: nv(playPrv), definition: "처음 보고된 브라우저의 첫 방문 수" });
      b.group("growth", "growth.channel", "유입 채널(신규 방문의 첫 접촉)", "신규 방문 첫 접촉의 utm source·medium(닫힌 목록). 캠페인·소재 단위는 저장하지 않음. UTM 없는 자연 검색·직접 방문은 구분되지 않음");
      const ch = new Set<string>();
      for (const k of playCur.keys()) { const p = k.split("|"); if (p[0] === "utm") ch.add(`${p[1]}|${p[2]}`); }
      for (const c of [...ch].sort()) {
        const [src, med] = c.split("|");
        const f = (m: Map<string, number>) => pSum(m, (p) => p[0] === "utm" && p[1] === src && p[2] === med);
        b.put("growth", `growth.channel.${src}.${med}`, `유입 ${src}/${med}`, "visits", f(playCur), { ...playBasis, group: "growth.channel", people: true, prev: f(playPrv) });
      }
      const st = pSum(playCur, (p) => p[0] === "game.start"), stp = pSum(playPrv, (p) => p[0] === "game.start");
      b.put("growth", "growth.firstGame", "신규 방문당 경기 시작(근사)", "ratio", nv(playCur) >= MIN_DENOM ? st / nv(playCur) : null, { basis: "estimate", decimals: 4, denominator: nv(playCur), status: nv(playCur) >= MIN_DENOM ? undefined : "insufficient", prev: nv(playPrv) >= MIN_DENOM ? stp / nv(playPrv) : undefined, note: "같은 기간 전체 경기 시작 ÷ 신규 방문. 신규 방문자의 첫 경기 전환율이 아님(코호트 연결 없음)" });
      const feat = (m: Map<string, number>, test: (n: string) => boolean) => pSum(m, (p) => p[0] === "feature" && test(p[1]));
      b.put("growth", "growth.share", "결과 공유 동작(성공)", "events", feat(playCur, (n) => /^share\..*\.ok$/.test(n)), { ...playBasis, prev: feat(playPrv, (n) => /^share\..*\.ok$/.test(n)) });
      b.put("growth", "growth.invite", "초대 링크 보냄", "events", feat(playCur, (n) => n === "invite.sent"), { ...playBasis, prev: feat(playPrv, (n) => n === "invite.sent") });
      b.put("growth", "growth.signupClick", "가입 동작(기기 보고)", "events", feat(playCur, (n) => n === "signup"), { ...playBasis, prev: feat(playPrv, (n) => n === "signup") });
    }
    const sc = i.search;
    if (!sc) {
      b.put("growth", "growth.search", "검색엔진 성과(노출·클릭·색인)", "n/a", null, { status: "not_collected", note: "Google Search Console 수집 전(매일 자동 수집). Bing·네이버 수치는 수집하지 않음" });
    } else {
      const p = sc.performance, ix = sc.index?.summary, sm = sc.sitemaps;
      const ext = (has: unknown, o: Opts = {}): Opts => ({ basis: "external-report", group: "growth.search", since: p?.range.from ?? null, note: `Google Search Console ${p ? `${p.range.from}~${p.range.to}(최근 ${p.range.days}일, 약 2일 지연) · ` : ""}수집 ${sc.generatedAt.slice(0, 16).replace("T", " ")}Z · 보고서 기간 선택과 무관`, ...(has ? {} : { status: "not_collected" as Status }), ...o });
      b.group("growth", "growth.search", "검색엔진 성과(Google)", "Search Console의 최근 28일 값. 보고서의 기간 선택과 무관하며 비교 기간은 없음");
      b.put("growth", "growth.search.clicks", "Google 검색 클릭", "clicks", p?.totals.clicks, ext(p));
      b.put("growth", "growth.search.impressions", "Google 검색 노출", "impressions", p?.totals.impressions, ext(p));
      b.put("growth", "growth.search.ctr", "Google 검색 클릭률", "ratio", p?.totals.ctr, ext(p, { decimals: 4 }));
      b.put("growth", "growth.search.position", "Google 평균 게재순위", "rank", p?.totals.position, ext(p, { decimals: 2 }));
      b.put("growth", "growth.search.indexed", "Google 색인된 URL(검사한 사이트맵 URL 중)", "urls", ix?.indexed, ext(ix, { denominator: ix?.inspected ?? null }));
      b.put("growth", "growth.search.notIndexed", "Google 색인되지 않은 URL", "urls", ix?.notIndexed, ext(ix));
      b.put("growth", "growth.search.canonicalMismatch", "Google이 다른 대표 URL을 고른 URL", "urls", ix?.canonicalMismatch, ext(ix));
      b.put("growth", "growth.search.sitemapIssues", "사이트맵 오류·경고 합계", "issues", sm ? sm.reduce((a, s) => a + s.errors + s.warnings, 0) : null, ext(sm));
    }
    const wa = i.web;
    if (!wa) {
      b.put("growth", "growth.web", "Cloudflare 웹 통계(방문·HTTP·성능)", "n/a", null, { status: "not_collected", note: "Cloudflare 수집 전(매일 자동 수집, API 토큰 설정 필요)" });
    } else {
      const r = wa.rum, h = wa.http;
      const cfNote = (range: { from: string; to: string; days: number } | undefined, si: number | null | undefined, what: string) =>
        `Cloudflare ${what} ${range ? `${range.from}~${range.to}(UTC 완료일 ${range.days}일) · ` : ""}샘플링 추정치${si && si > 1 ? `(평균 간격 ${si})` : ""} · 봇·운영자·테스트 방문 분리 불가 · 수집 ${wa.generatedAt.slice(0, 16).replace("T", " ")}Z · 보고서 기간 선택과 무관`;
      const rx = (has: unknown, o: Opts = {}): Opts => ({ basis: "external-report", group: "growth.web", since: r?.range.from ?? null, note: cfNote(r?.range, r?.totals.sampleInterval, "Web Analytics"), ...(has ? {} : { status: "not_collected" as Status }), ...o });
      const hx = (has: unknown, o: Opts = {}): Opts => ({ basis: "external-report", group: "growth.web", since: h?.range.from ?? null, note: cfNote(h?.range, h?.totals.sampleInterval, "HTTP 분석"), ...(has ? {} : { status: "not_collected" as Status }), ...o });
      b.group("growth", "growth.web", "Cloudflare 웹 통계", "Cloudflare가 집계한 값(샘플링 추정). 방문 수는 사람 수가 아니며 회원·PLAY_STATS 수치와 합산하지 않음");
      b.put("growth", "growth.web.pageviews", "Cloudflare 페이지 조회", "pageviews", r?.totals.pageviews, rx(r));
      b.put("growth", "growth.web.visits", "Cloudflare 방문(다른 사이트·직접 진입 조회)", "visits", r?.totals.visits, rx(r));
      b.put("growth", "growth.web.requests", "Cloudflare HTTP 요청", "requests", h?.totals.requests, hx(h));
      b.put("growth", "growth.web.bytes", "Cloudflare 전송량", "bytes", h?.totals.bytes, hx(h));
      b.put("growth", "growth.web.status5xx", "Cloudflare 5xx 응답", "requests", h?.totals.status5xx, hx(h?.totals.status5xx !== null && h?.totals.status5xx !== undefined));
      b.put("growth", "growth.web.cacheHit", "Cloudflare 캐시 적중 비율", "ratio", h?.totals.cacheHitRatio, hx(h?.totals.cacheHitRatio !== null && h?.totals.cacheHitRatio !== undefined, { decimals: 4 }));
      for (const [k, label] of [["lcp", "LCP"], ["inp", "INP"], ["cls", "CLS"]] as const) {
        const name = Object.keys(r?.vitals?.quantiles ?? {}).find((n) => n.toLowerCase().startsWith(k) && /P75$/.test(n));
        const v = name ? r?.vitals?.quantiles[name] : null;
        b.put("growth", `growth.web.${k}`, `Cloudflare ${label} p75`, k === "cls" ? "score" : "ms", v, rx(v !== null && v !== undefined, { decimals: 3 }));
      }
    }
    b.put("growth", "growth.campaign", "캠페인·소재 단위 성과", "n/a", null, { status: "not_collected", note: "UTM은 source·medium의 닫힌 목록만 저장하고 campaign·content는 저장하지 않음" });
    b.put("growth", "growth.share.influx", "공유·초대 링크 유입", "visits", null, { status: "not_collected", note: "위 유입 채널 표에서 medium=result_card·daily_card·invite 행으로 확인(기기 보고 켜짐 필요)" });
  }


  /* ---------------------------------------------------------------- behavior (AUDIENCE-1) ---------------------------------------------------------------- */
  if (want.has("behavior")) {
    const feat = (m: Map<string, number>, name: string) => pSum(m, (p) => p[0] === "feature" && p[1] === name);
    // guest wallet issuance and guest→member carry-overs are server counters (no PLAY_STATS needed)
    const ec = economyStats(i.hub).issued, ecP = P ? economyStats(P).issued : null;
    b.put("behavior", "behavior.guest.coins", "게스트 지갑 코인 발행", "coins", ec.guestCoins, { basis: "server-counter", prev: ecP?.guestCoins, definition: "회원 지갑 발행(economy.coins.issued)과 별도", note: "비로그인 이용자의 서버 기록" });
    b.put("behavior", "behavior.guest.gems", "게스트 지갑 젬 발행", "gems", ec.guestGems, { basis: "server-counter", prev: ecP?.guestGems });
    b.put("behavior", "behavior.guest.merges", "게스트→회원 전환(지갑 이전)", "merges", ec.guestMerges, { basis: "server-counter", prev: ecP?.guestMerges, definition: "게스트 지갑이 계정으로 이전된 횟수. 이전 금액은 새 발행이 아니라 이월이라 발행에 넣지 않음" });
    // ONBOARDING-1 / REFERRAL: server counters written when a payout really happened (idempotent grants only), so they are account-based, not device-reported
    const sumKey = (days: DayCounters[] | null, key: string) => (days && days.some((d) => key in d) ? days.reduce((a, d) => a + (typeof d[key] === "number" ? (d[key] as number) : 0), 0) : days ? 0 : null);
    b.group("behavior", "behavior.mission", "신규 미션 보상 지급(미션별, 서버 기록)", "미션을 마쳐 실제로 보상이 지급된 횟수. 시작·노출 수가 없어 완료율은 아님(분모는 신규 가입 수를 따로 봐야 함)");
    for (const id of ["tutorial", "preview", "equip", "review", "friend"]) b.put("behavior", `behavior.mission.${id}`, `미션 보상 지급: ${id}`, "payouts", sumKey(i.hub, `onboarding.mission.${id}`), { basis: "server-counter", prev: sumKey(i.hubPrev, `onboarding.mission.${id}`) });
    b.put("behavior", "behavior.referral.paid", "친구 추천 초대자 보상 지급", "payouts", sumKey(i.hub, "referral.inviter.paid"), { basis: "server-counter", prev: sumKey(i.hubPrev, "referral.inviter.paid"), definition: "초대자에게 실제로 보상이 지급된 횟수(멱등). 링크 클릭·가입 수는 별도 집계가 없어 전환율을 계산하지 않음" });
    if (!playOn) {
      for (const [id, label, unit] of [["behavior.tutorial.completion", "튜토리얼 완료율", "ratio"], ["behavior.game.completion", "경기 완료율(기기 보고)", "ratio"], ["behavior.game.firstCompletion", "첫 경기 완료 비율(기기 보고)", "ratio"], ["behavior.game.abandon", "중도 이탈률", "ratio"], ["behavior.return.share", "재방문 비중", "ratio"], ["behavior.bounce", "한 화면만 보고 종료한 세션 비율", "ratio"], ["behavior.perf.poor", "성능 나쁨 비율(LCP)", "ratio"]] as const) b.put("behavior", id, label, unit, null, playOff);
    } else {
      b.ratio("behavior", "behavior.tutorial.completion", "튜토리얼 완료율", feat(playCur, "tutorial.finish"), feat(playCur, "tutorial.start"), { ...playBasis, prevNum: feat(playPrv, "tutorial.finish"), prevDen: feat(playPrv, "tutorial.start"), definition: "튜토리얼 완료 ÷ 시작(기기 보고)" });
      b.ratio("behavior", "behavior.game.firstCompletion", "첫 경기 완료 비율(기기 보고)", feat(playCur, "game.first.finish"), feat(playCur, "game.first"), { ...playBasis, prevNum: feat(playPrv, "game.first.finish"), prevDen: feat(playPrv, "game.first"), definition: "이 브라우저가 처음 시작한 경기 대비 처음 끝낸 경기(기기 불리언 1개). 같은 날 코호트가 아니라 같은 기간의 합계 비교이고, 완료는 시작보다 늦은 날에 일어날 수 있음" });
      const st = (m: Map<string, number>) => pSum(m, (p) => p[0] === "game.start"), fi = (m: Map<string, number>) => pSum(m, (p) => p[0] === "game.finish"), ab = (m: Map<string, number>) => pSum(m, (p) => p[0] === "game.abandon");
      b.ratio("behavior", "behavior.game.completion", "경기 완료율(기기 보고)", fi(playCur), st(playCur), { ...playBasis, prevNum: fi(playPrv), prevDen: st(playPrv) });
      b.ratio("behavior", "behavior.game.abandon", "중도 이탈률", ab(playCur), st(playCur), { ...playBasis, prevNum: ab(playPrv), prevDen: st(playPrv) });
      const vis = (m: Map<string, number>) => pSum(m, (p) => p[0] === "visit"), ret = (m: Map<string, number>) => pSum(m, (p) => p[0] === "visit" && p[2] === "return");
      b.ratio("behavior", "behavior.return.share", "재방문 비중", ret(playCur), vis(playCur), { ...playBasis, prevNum: ret(playPrv), prevDen: vis(playPrv), definition: "방문 중 재방문의 비중. D1·D7·D30 코호트 재방문율이 아님" });
      b.group("behavior", "behavior.return.age", "재방문까지 걸린 기간(첫 방문 기준)", "재방문 기록만, 같은 기기가 스스로 센 구간. 소수 셀은 숨김");
      for (const age of ["1", "2-6", "7-13", "14-29", "30+"]) b.put("behavior", `behavior.return.age.${age}`, `첫 방문 ${age}일 뒤`, "visits", pSum(playCur, (p) => p[0] === "visit" && p[2] === "return" && p[3] === age), { ...playBasis, group: "behavior.return.age", people: true, prev: pSum(playPrv, (p) => p[0] === "visit" && p[2] === "return" && p[3] === age) });
      const sess = (m: Map<string, number>) => pSum(m, (p) => p[0] === "session"), bounce = (m: Map<string, number>) => pSum(m, (p) => p[0] === "session" && p[3] === "1");
      b.ratio("behavior", "behavior.bounce", "한 화면만 보고 종료한 세션 비율", bounce(playCur), sess(playCur), { ...playBasis, prevNum: bounce(playPrv), prevDen: sess(playPrv) });
      const lcp = (m: Map<string, number>, band: string | null) => pSum(m, (p) => p[0] === "perf" && p[1] === "lcp" && (!band || p[2] === band));
      b.ratio("behavior", "behavior.perf.poor", "성능 나쁨 비율(LCP)", lcp(playCur, "poor"), lcp(playCur, null), { ...playBasis, prevNum: lcp(playPrv, "poor"), prevDen: lcp(playPrv, null), definition: "기기가 보고한 LCP 구간 중 ‘나쁨’의 비중" });
    }
  }

  /* ------------------------------------------------------------------- ops ------------------------------------------------------------------- */
  if (want.has("ops")) {
    const sy = systemStats(i.hub), ps = P ? systemStats(P) : null;
    b.put("ops", "ops.errors", "Worker 오류 수", "errors", sy.errors, { since: sy.errorsSince, prev: ps?.errors, definition: "서버가 센 처리 중 오류 카운터" });
    if (i.usage && typeof i.usage === "object") {
      b.group("ops", "ops.usage", "서버 사용량(현재 시점)", "생성된 방 수·한도 등 보고서 생성 시점의 값");
      for (const [k, v] of Object.entries(i.usage as Record<string, unknown>)) if (typeof v === "number" && Number.isFinite(v)) b.put("ops", `ops.usage.${k}`, `사용량 ${k}`, "count", v, { group: "ops.usage", note: "보고서 생성 시점 값(기간 합계 아님)" });
    }
    for (const [id, label, note] of [
      ["ops.requests", "전체 요청량·CPU·지연", "Cloudflare 대시보드의 Workers 분석에서 확인(서비스는 저장하지 않음)"],
      ["ops.incidents", "장애·주요 배포 이력", "이 보고서에 포함하지 않음. 관리자 > 배포·버전, 개발 현황 화면에서 확인"],
      ["ops.devStatus", "현재 개발 작업 상태", "이 보고서에 포함하지 않음. 관리자 > 개발 현황 화면에서 확인"],
    ] as const) b.put("ops", id, label, "n/a", null, { status: "not_collected", note });
  }

  if (audience === "guest") {
    // server counters and ledgers describe member accounts; for guests only the guest-wallet counters and browser reports apply
    const browserSide = /^(behavior\.|users\.visits\.|growth\.|shop\.screenViews|games\.(mode|ai|invite|rematch))/;
    b.metrics = b.metrics.filter((m) => m.id.startsWith("behavior.guest.") || (browserSide.test(m.id) && !["server-verified", "server-counter", "ledger-scan"].includes(m.basis)));
    b.groups = b.groups.filter((g) => b.metrics.some((m) => m.group === g.id));
    for (const k of Object.keys(series)) delete series[k];
  }
  protectTotals(b.metrics, series);
  const sections = i.sections;
  const playNote = i.play.status === "off" ? "꺼짐(PLAY_STATS=off): 게스트·오프라인·유입 채널·화면 이동 지표는 수집하지 않음" : i.play.status === "failed" ? "읽기 실패" : `켜짐(client-reported)${i.play.clamped ? " · 기간이 92일을 넘어 앞부분 생략" : ""}`;
  return {
    schema: REPORT_SCHEMA, schemaVersion: REPORT_VERSION,
    generatedAt: new Date(i.now).toISOString(), generatedAtKst: KST(i.now), timezone: "Asia/Seoul",
    period: { from: i.range.from, to: i.range.to, days: i.range.days },
    previousPeriod: i.compare ? { from: i.prev.from, to: i.prev.to, days: i.range.days } : null,
    dataAsOf: new Date(i.now).toISOString(),
    audience: { selected: audience, note: audience === "all" ? "서버 지표는 회원 계정 기준, 기기 보고 지표는 회원·게스트 브라우저 전체(서로 다른 단위라 합치지 않음)" : audience === "member" ? "서버 지표(회원)와 회원으로 보고된 기기 지표" : "비로그인: 게스트로 보고된 기기 지표와 게스트 지갑 서버 카운터만(회원 서버 지표는 제외)" },
    sections, sectionLabels: Object.fromEntries(sections.map((s) => [s, SECTION_LABELS[s]])),
    collection: {
      serverCounters: { basis: hubQ.basis, exactDays: hubQ.exactDays, partialDays: hubQ.partialDays, utcDays: hubQ.utcDays, daysWithoutRecord: hubQ.unknownDays, hourlySince: i.hourlySince, previousBasis: hubPrevQ?.basis ?? null, note: "서버 카운터는 KST 일 단위. 2026-11-30 이전 유실분은 복구 불가이며 추정으로 채우지 않음" },
      memberActivity: { since: i.actSince, indexedMembers: i.indexed, note: "회원 색인 기준. 활동 집계 시작 이후 활동한 계정만 포함" },
      clientReported: { status: i.play.status, note: playNote, keptFrom: i.play.keptFrom ?? null },
      ledgerScan: ledgerStats(i.ledger) ? { finishedAt: new Date(i.ledger!.finishedAt).toISOString(), indexed: i.ledger!.total, accounts: i.ledger!.accounts, absent: i.ledger!.absent, failed: i.ledger!.failed } : null,
    },
    statusLegend: {
      measured: "집계된 값(0보다 큼)", zero: "집계 중이며 실제로 0", not_collected: "수집 구조가 없거나 집계 시작 전. 0이 아님",
      disabled: "수집 기능이 꺼져 있음. 0이 아님", suppressed: `소수 집단 보호로 숨김(0 초과 ${MIN_CELL} 미만)`, insufficient: `분모가 ${MIN_DENOM} 미만이라 비율을 내지 않음`,
    },
    basisLegend: {
      "server-verified": "서버가 직접 확인·기록(회원 계정 기준)", "server-counter": "서버 일 카운터 합계", "ledger-scan": "계정 원장 재합산(마지막 대조 시점까지)",
      "client-reported": "기기가 보고한 값(과소 집계 가능, 근거 약함)", "external-report": "외부 서비스(Google Search Console)가 보고한 값(정의·지연은 해당 서비스 기준)", estimate: "추정·근사(정의 참고)", none: "값 없음",
    },
    privacy: {
      aggregatesOnly: true, minCell: MIN_CELL, minDenominator: MIN_DENOM,
      excluded: ["이메일", "인증 정보", "계정·기기 식별값", "IP", "닉네임", "개별 계정 행", "단일 계정 최댓값"],
      note: `분류 표의 셀은 0 초과 ${MIN_CELL} 미만이면 숨김. 기간 전체의 서비스 합계·평균은 숨기지 않으며, 같은 분류 표에 숨긴 셀이 있으면 그 표에서 파생되는 합계(구매·강화·뽑기·경기 합계)도 함께 숨겨 뺄셈 역산을 막음. 서로 다른 지표나 기간 사이의 교차 역산은 보장하지 않음`,
    },
    references: {
      definitions: ["docs/analytics/GROWTH-ANALYTICS-1.md", "docs/analytics/ANALYTICS-2-PLAY-STATS.md", "docs/admin/ANALYTICS-1-STATS-ACCURACY.md"],
      campaignRegistry: "docs/marketing/ (캠페인 코드 등록부는 MARKETING 작업에서 추가 예정, 현재 UTM은 source·medium 닫힌 목록만 집계)",
    },
    groups: b.groups, metrics: b.metrics, series,
  };
}
export type Report = ReturnType<typeof buildReport>;
