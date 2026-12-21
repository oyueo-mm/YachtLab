/**
 * OPS-ALERTS-1: automatic anomaly detection on the counters the service ALREADY keeps (MatchHub KST day counters).
 * No new collection, no identifiers, independent of PLAY_STATS. Pure function: `evaluateAlerts(days)`.
 *
 * `days` is `hub.reportRange(...).days`, oldest first, the LAST entry being today (partial). Volumes of today are
 * compared with the largest of the earlier days, so a partial day can only hide a spike, never invent one. Every
 * rule has a minimum sample so a quiet service does not alarm. Output carries codes and severities only (the public
 * endpoint exposes no counts).
 */
export type AlertSeverity = "high" | "medium";
export type OpsAlert = { code: string; severity: AlertSeverity; message: string };
type Day = Record<string, number | string>;

const num = (d: Day | undefined, k: string) => (d && typeof d[k] === "number" && Number.isFinite(d[k] as number) ? (d[k] as number) : 0);

export function evaluateAlerts(days: Day[]): { alerts: OpsAlert[]; basis: { today: string | null; baselineDays: number } } {
  const today = days[days.length - 1];
  const before = days.slice(0, -1).filter((d) => d.basis === "kst" || d.basis === undefined);
  const alerts: OpsAlert[] = [];
  const add = (code: string, severity: AlertSeverity, message: string) => alerts.push({ code, severity, message });
  const basis = { today: typeof today?.day === "string" ? today.day : null, baselineDays: before.length };
  if (!today) return { alerts, basis };
  const peakBefore = (k: string) => before.reduce((m, d) => Math.max(m, num(d, k)), 0);

  // Server errors: unexpected 500s of the online Worker.
  const err = num(today, "worker.error");
  if (err >= 5 && err >= 3 * Math.max(1, peakBefore("worker.error"))) add("worker-error-spike", err >= 20 ? "high" : "medium", "서버 오류(500)가 평소보다 크게 늘었어요.");

  // Matchmaking failures.
  const fail = num(today, "match.fail"), made = num(today, "match.random");
  if (fail >= 5 && fail / (fail + made) > 0.2) add("match-failure-rate", "high", "빠른 매칭 방 생성 실패 비율이 높아요.");

  // Forfeit rate per mode (a broken sync or reconnect shows here first).
  for (const kind of ["random", "friend"]) {
    const done = num(today, `finished.${kind}.completed`), lost = num(today, `finished.${kind}.forfeit`);
    const n = done + lost;
    if (n >= 10 && lost / n > 0.6) add(`forfeit-rate-${kind}`, "medium", `${kind === "random" ? "빠른 매칭" : "친구 대전"} 중도 포기 비율이 높아요.`);
  }

  // Queue ghosts (players that disappeared while waiting).
  const joins = num(today, "queue.join"), ghosts = num(today, "queue.ghost");
  if (joins >= 10 && ghosts / joins > 0.3) add("queue-ghost-rate", "medium", "대기열에서 사라지는 이용자 비율이 높아요.");

  // Currency issuance: sudden jump over the largest earlier day (volume), and one account far above its earlier peak.
  const coins = num(today, "econ.coins"), gems = num(today, "econ.gems");
  if (before.length >= 3) {
    const prevCoins = peakBefore("econ.coins"), prevGems = peakBefore("econ.gems");
    if (coins >= 2000 && coins > 2 * Math.max(500, prevCoins)) add("coin-issuance-spike", "high", "오늘 코인 지급량이 최근 최대치의 2배를 넘었어요.");
    if (gems >= 100 && gems > 2 * Math.max(50, prevGems)) add("gem-issuance-spike", "high", "오늘 젬 지급량이 최근 최대치의 2배를 넘었어요.");
    const one = num(today, "econ.maxCoinsOneAccount"), prevOne = peakBefore("econ.maxCoinsOneAccount");
    if (one >= 500 && one > 2 * Math.max(250, prevOne)) add("coin-one-account-spike", "high", "한 계정의 하루 코인 획득이 평소 최대치의 2배를 넘었어요.");
  }
  // Grants of one kind concentrated: any reward.* key far above its own earlier peak.
  for (const k of Object.keys(today)) {
    if (!k.startsWith("reward.") && !k.startsWith("grant.")) continue;
    const v = num(today, k), p = peakBefore(k);
    if (before.length >= 3 && v >= 50 && v > 4 * Math.max(10, p)) add(`grant-spike:${k.slice(0, 60)}`, "medium", "특정 보상 지급이 평소보다 급증했어요.");
  }
  return { alerts, basis };
}
