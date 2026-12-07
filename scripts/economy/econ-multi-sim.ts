/**
 * ECON-MULTI research (D-660~669): friend multiplayer (3~20 seats) reward scaling on top of BAL-HYBRID (M3i-W30@4).
 *
 * RESEARCH ONLY. Nothing here changes a live value; `ECONOMY` is only read for the amounts that are already live
 * (friend completion 4, score coins, daily friend / position caps, daily match bonus). The candidate functions below
 * are not in the product.
 *
 * Reproduce: npx tsx scripts/economy/econ-multi-sim.ts [--users 200] [--out docs/economy/results/econ-multi.json]
 * Seeds: development 7101..7103 (functions were tuned on these), evaluation 7201..7203 (reported).
 *
 * Assumptions (all of them are assumptions, none is measured): time per match, room size mix, AFK / early-leave rate,
 * guest share, how many users would play multiplayer. Baseline per-persona yearly coins and minutes come from
 * docs/economy/results/econ3.json (BAL-HYBRID, evaluation seeds).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { ECONOMY } from "../../src/economy/live/config";
import { scoreCoins } from "../../src/economy/live/rewards";
import { hashSeed, mulberry32, normal, type Rng } from "../../src/economy/rng";
import { mirror, type Tier } from "./econ2-sim";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : d;
};
const USERS = Number(arg("users", "200"));
const OUT = arg("out", "docs/economy/results/econ-multi.json");
const SEEDS = { dev: [7101, 7102, 7103], eval: [7201, 7202, 7203] };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/* ------------------------------------------------------------------ time model (assumption) ------------------------------------------------------------------ */
export type Mode = "seq" | "sim";
/** Minutes of one 12-round match. seq: a turn is ~20 s, one after another (2 seats = 9 min, the live friend figure). sim: a round is bounded by the slowest player. */
export const minutes = (n: number, mode: Mode) => (mode === "seq" ? 1 + 4 * n : 1 + 12 * (0.5 + 0.18 * Math.log(n / 2)));
/** Reference: the live 2-seat friend / quick match at the BAL-HYBRID amounts (4 + score 7 coins, 9 minutes). */
const BASE_SCORE = 150; // median casual score → 7 coins
export const baseCoins = (score = BASE_SCORE) => ECONOMY.match.friend.complete + scoreCoins(true, score);
export const REF_RATE = (baseCoins() / 9) * 60; // coins/hour of a 2-seat friend match without any bonus

/* ------------------------------------------------------------------ reward functions (candidates) ------------------------------------------------------------------ */
/** bonus(n): extra coins of a completed match for n ELIGIBLE participants (not seats). All shapes reach B at n = 20. */
export type Fn = { id: string; label: string; bonus: (n: number, mode: Mode) => number; rank?: (n: number, rank: number, mode: Mode) => number };
const lin = (B: number) => (n: number) => (n <= 2 ? 0 : Math.round((B * (n - 2)) / 18));
const sqrt = (B: number) => (n: number) => (n <= 2 ? 0 : Math.round((B * (Math.sqrt(n) - Math.SQRT2)) / (Math.sqrt(20) - Math.SQRT2)));
const step = (t: [number, number][]) => (n: number) => t.reduce((b, [from, v]) => (n >= from ? v : b), 0);
const STEP12 = step([[3, 3], [5, 6], [9, 9], [15, 12]]);
/** Time-proportional target: pay what a 2-seat friend match pays per hour, capped (a 20-seat sequential match is 81 minutes). */
const timeTarget = (cap: number, simFactor: number) => (n: number, mode: Mode) =>
  n <= 2 ? 0 : Math.max(0, Math.min(cap, Math.round(((REF_RATE * minutes(n, mode)) / 60 - baseCoins()) * (mode === "sim" ? simFactor : 1))));
const rankBonus = (K: number) => (n: number, rank: number, _m?: Mode) => (n < 3 ? 0 : Math.round((K * Math.min(1, (n - 2) / 8) * (n - rank)) / (n - 1)));
/** Recommended shape: separate tables per mode (a sequential room is 4x longer than a simultaneous one) and a rank pool whose floor is 50% so the bottom still earns most of it. */
const SEQ_T = step([[3, 3], [5, 7], [9, 12], [15, 18]]);
const SIM_T = step([[3, 3], [5, 5], [9, 7], [15, 9]]);
const modeTable = (n: number, m: Mode) => (m === "seq" ? SEQ_T(n) : SIM_T(n));
const rankFloor = (K: number, simShare = 0.5) => (n: number, rank: number, m: Mode = "seq") => (n < 3 ? 0 : Math.round(K * (m === "sim" ? simShare : 1) * Math.min(1, (n - 2) / 8) * (0.5 + (0.5 * (n - rank)) / (n - 1))));
export const FNS: Fn[] = [
  { id: "FLAT", label: "현행(인원 무관)", bonus: () => 0 },
  { id: "LIN12", label: "선형: 인원-2당 +0.67 (20명 +12)", bonus: lin(12) },
  { id: "LIN24", label: "선형 큰 폭(20명 +24)", bonus: lin(24) },
  { id: "SQRT12", label: "체감형: 제곱근(20명 +12)", bonus: sqrt(12) },
  { id: "STEP12", label: "구간형 3·5·9·15명: +3·+6·+9·+12", bonus: STEP12 },
  { id: "TIME", label: "시간 비례(2인 시간당 보상 유지, 상한 +24, 동시 진행 ×0.6)", bonus: timeTarget(24, 0.6) },
  { id: "STEP12+SIM", label: "구간형 + 동시 진행 ×0.6", bonus: (n, m) => Math.round(STEP12(n) * (m === "sim" ? 0.6 : 1)) },
  { id: "STEP12+RANK", label: "구간형 + 순위 연동(최대 +6, 8명부터 전액)", bonus: STEP12, rank: rankBonus(6) },
  { id: "STEP12+SIM+RANK", label: "구간형 + 동시 ×0.6 + 순위 연동", bonus: (n, m) => Math.round(STEP12(n) * (m === "sim" ? 0.6 : 1)), rank: rankBonus(6) },
  { id: "MODE-T", label: "모드별 구간표(순차 +3·7·12·18, 동시 +3·5·7·9)", bonus: modeTable },
  { id: "MODE-T+RANKF", label: "모드별 구간표 + 순위 풀(순차 최대 6·동시 최대 3, 바닥 50%)", bonus: modeTable, rank: rankFloor(6) },
  { id: "MODE-T+RANKF10", label: "모드별 구간표 + 순위 풀(최대 10, 바닥 50%)", bonus: modeTable, rank: rankFloor(10) },
];

/* ------------------------------------------------------------------ eligibility (who counts as a participant) ------------------------------------------------------------------ */
export type Room = { seats: number; members: number; guests: number; completedMembers: number; completedGuests: number; freshMembers: number; freshGuests: number };
export type Elig = { id: string; label: string; n: (r: Room) => number };
export const ELIG: Elig[] = [
  { id: "E-SEATS", label: "방 인원(나쁜 예)", n: (r) => r.seats },
  { id: "E-DONE", label: "경기를 마친 참가자", n: (r) => r.completedMembers + r.completedGuests },
  { id: "E-FRESH", label: "마친 참가자 중 오늘 같은 상대 3경기 미만", n: (r) => r.freshMembers + r.freshGuests },
  { id: "E-GUEST", label: "E-FRESH + 게스트는 0.5명 환산·방당 최대 4명", n: (r) => r.freshMembers + Math.floor(Math.min(4, r.freshGuests) / 2) + (r.freshGuests > 0 ? 0 : 0) },
  { id: "E-MEMBER", label: "E-FRESH + 게스트는 인원에 넣지 않음", n: (r) => r.freshMembers },
];

/* ------------------------------------------------------------------ personas ------------------------------------------------------------------ */
type MP = {
  id: string; label: string; member: boolean; tier: Tier; pDay: number; rooms: number; sizes: [number, number][]; pSim: number; guestShare: number;
  /** probability a co-participant leaves before finishing (AFK / disconnect) */ quit: number;
  /** the same friends every room (pair caps bite) vs a fresh set each room */ sameGroup: boolean;
  /** minutes a day spent on everything except these rooms (baseline play, for the share of time that is multiplayer) */ weight: number;
};
export const MULTI_PERSONAS: MP[] = [
  { id: "mp_party", label: "친구 파티(4~6명, 주 2회 두 판)", member: true, tier: "casual", pDay: 2 / 7, rooms: 2, sizes: [[4, 0.4], [5, 0.3], [6, 0.3]], pSim: 0.4, guestShare: 0.1, quit: 0.05, sameGroup: true, weight: 0.4 },
  { id: "mp_regular", label: "다인전 단골(매일 2판, 3~8명)", member: true, tier: "intermediate", pDay: 0.8, rooms: 2, sizes: [[3, 0.25], [4, 0.3], [6, 0.25], [8, 0.2]], pSim: 0.6, guestShare: 0.1, quit: 0.08, sameGroup: true, weight: 0.2 },
  { id: "mp_big", label: "대형 모임(10~20명, 주 1회 한 판)", member: true, tier: "casual", pDay: 1 / 7, rooms: 1, sizes: [[10, 0.4], [15, 0.3], [20, 0.3]], pSim: 0.8, guestShare: 0.3, quit: 0.15, sameGroup: true, weight: 0.1 },
  { id: "mp_host", label: "초대 호스트(주 3회, 게스트 위주 3~6명)", member: true, tier: "casual", pDay: 3 / 7, rooms: 1, sizes: [[3, 0.3], [4, 0.3], [5, 0.2], [6, 0.2]], pSim: 0.5, guestShare: 0.7, quit: 0.1, sameGroup: false, weight: 0.15 },
  { id: "mp_guestjoin", label: "초대받은 게스트(주 1회, 4~8명, 비회원)", member: false, tier: "casual", pDay: 1 / 7, rooms: 1, sizes: [[4, 0.4], [6, 0.3], [8, 0.3]], pSim: 0.5, guestShare: 0.4, quit: 0.1, sameGroup: false, weight: 0.15 },
];
const pick = <T,>(r: Rng, xs: [T, number][]): T => { let u = r(); for (const [v, p] of xs) if ((u -= p) < 0) return v; return xs[xs.length - 1][0]; };
const poisson = (r: Rng, lam: number) => { let k = 0, p = 1; const L = Math.exp(-lam); do { k++; p *= r(); } while (p > L); return k - 1; };
const tierScore = (r: Rng, tier: Tier) => { const m = mirror[tier === "strong" ? "strong" : tier]; return Math.max(40, Math.min(323, Math.round(m.meanTotal + m.sdTotal * normal(r)))); };

/* ------------------------------------------------------------------ one persona-year ------------------------------------------------------------------ */
export type Policy = { fn: Fn; elig: Elig; dailyCap: number; perMatchCap: number };
type Year = { coins: number; bonus: number; rank: number; capHit: number; rooms: number; minutes: number; dmbCoins: number };
export function simulate(p: MP, pol: Policy, seed: number, idx: number): Year {
  const r = mulberry32(hashSeed(seed, p.id, idx, "multi"));
  const y: Year = { coins: 0, bonus: 0, rank: 0, capHit: 0, rooms: 0, minutes: 0, dmbCoins: 0 };
  const dmb = ECONOMY.dailyMatchBonus.online;
  // the same friends every time: a fixed group size; how many times they have already shared a rewarded match today
  for (let d = 0; d < 365; d++) {
    if (r() >= p.pDay) continue;
    const n = poisson(r, p.rooms - 1) + 1;
    let dayBonus = 0, pos = 0, pair = 0;
    const group = pick(r, p.sizes);
    for (let k = 0; k < n && pos < ECONOMY.daily.friendRewarded; k++) {
      const seats = p.sameGroup ? group : pick(r, p.sizes);
      const mode: Mode = r() < p.pSim ? "sim" : "seq";
      const others = seats - 1;
      const guests = Math.round(others * p.guestShare);
      const doneM = Array.from({ length: others - guests }, () => r() >= p.quit).filter(Boolean).length;
      const doneG = Array.from({ length: guests }, () => r() >= p.quit).filter(Boolean).length;
      // same friends: the pair counter reaches the same-opponent cap after 3 rooms; a changing set is always fresh
      const stale = p.sameGroup && ECONOMY.multi.freshBelow !== null && pair >= ECONOMY.multi.freshBelow;
      pair++;
      const room: Room = { seats, members: seats - guests, guests, completedMembers: doneM + 1, completedGuests: doneG, freshMembers: stale ? 1 : doneM + 1, freshGuests: stale ? 0 : doneG };
      const ne = pol.elig.n(room);
      const my = tierScore(r, p.tier);
      // my rank among the eligible field (others score like the same tier, ties broken by chance)
      const field = Array.from({ length: Math.max(0, ne - 1) }, () => tierScore(r, p.tier));
      const rank = 1 + field.filter((s) => s > my || (s === my && r() < 0.5)).length;
      let bonus = Math.min(pol.perMatchCap, pol.fn.bonus(ne, mode));
      const rb = pol.fn.rank ? pol.fn.rank(ne, rank, mode) : 0;
      const room_ = Math.max(0, Math.min(bonus + rb, pol.dailyCap - dayBonus));
      if (bonus + rb > room_) y.capHit++;
      const baseC = baseCoins(my);
      const d5 = pos < dmb.length ? dmb[pos] : 0;
      pos++;
      dayBonus += room_;
      y.coins += baseC + room_ + d5;
      y.dmbCoins += d5;
      y.bonus += Math.min(bonus, room_);
      y.rank += Math.max(0, room_ - Math.min(bonus, room_));
      y.rooms++;
      y.minutes += minutes(seats, mode);
    }
  }
  return y;
}

/** EA-1 (PR #283, `ECONOMY.daily.guestOpponentRewarded`): a member earns from at most this many matches a day against guest seats. Not on main yet, so fixed here. */
const GUEST_OPPONENT_CAP = 5;

/* ------------------------------------------------------------------ attack scenarios ------------------------------------------------------------------ */
/** Coins one controlled account can take from multiplayer rooms in a day, with perfect play for the attacker. */
export function attack(kind: "guestKeys" | "ring", seatsN: number, pol: Policy) {
  const best = baseCoins(240); // 240 points: the attacker feeds itself, ~16 coins
  const dmb = ECONOMY.dailyMatchBonus.online;
  let day = 0, bonusDay = 0, rooms = 0, mins = 0;
  const maxRooms = kind === "guestKeys" ? GUEST_OPPONENT_CAP : ECONOMY.daily.friendRewarded;
  for (let k = 0; k < maxRooms; k++) {
    const stale = kind === "ring" && ECONOMY.multi.freshBelow !== null && k >= ECONOMY.multi.freshBelow; // the same N−1 accounts again
    const room: Room = kind === "guestKeys"
      ? { seats: seatsN, members: 1, guests: seatsN - 1, completedMembers: 1, completedGuests: seatsN - 1, freshMembers: 1, freshGuests: seatsN - 1 }
      : { seats: seatsN, members: seatsN, guests: 0, completedMembers: seatsN, completedGuests: 0, freshMembers: stale ? 1 : seatsN, freshGuests: 0 };
    const ne = pol.elig.n(room);
    const mode: Mode = "sim"; // fastest
    const b = Math.min(pol.perMatchCap, pol.fn.bonus(ne, mode)) + (pol.fn.rank ? pol.fn.rank(ne, 1, mode) : 0); // attacker takes rank 1
    const take = Math.max(0, Math.min(b, pol.dailyCap - bonusDay));
    bonusDay += take;
    day += best + take + (dmb[k] ?? 0);
    rooms++;
    mins += minutes(seatsN, mode);
  }
  return { coinsPerDay: day, bonusPerDay: bonusDay, rooms, minutes: mins, perHour: (day / mins) * 60 };
}

/* ------------------------------------------------------------------ run ------------------------------------------------------------------ */
const econ3 = JSON.parse(readFileSync("docs/economy/results/econ3.json", "utf8"));
const baselineYear = (() => {
  // population baseline under BAL-HYBRID (evaluation seeds): yearly coins and play minutes per user, weighted by persona weight
  const ps = econ3.personas as { id: string; weight: number }[];
  const w = ps.filter((x) => x.weight > 0);
  const tot = w.reduce((s, x) => s + x.weight, 0);
  const coins = w.reduce((s, x) => s + x.weight * econ3.earn.eval[x.id]["BAL-HYBRID"].coinsAtDays["365"].mean, 0) / tot;
  const mins = w.reduce((s, x) => s + x.weight * econ3.earn.eval[x.id]["BAL-HYBRID"].playMinutesYear.mean, 0) / tot;
  return { coins, minutes: mins };
})();

const POLICIES = (() => {
  const out: Record<string, Policy> = {};
  for (const fn of FNS) out[`${fn.id}|E-DONE`] = { fn, elig: ELIG[1], dailyCap: 60, perMatchCap: 24 };
  return out;
})();

function runPersona(p: MP, pol: Policy, seeds: number[]) {
  const ys = seeds.flatMap((s) => Array.from({ length: USERS }, (_, i) => simulate(p, pol, s, i)));
  return { coins: mean(ys.map((y) => y.coins)), bonus: mean(ys.map((y) => y.bonus)), rank: mean(ys.map((y) => y.rank)), capHit: mean(ys.map((y) => y.capHit)), rooms: mean(ys.map((y) => y.rooms)), minutes: mean(ys.map((y) => y.minutes)), dmb: mean(ys.map((y) => y.dmbCoins)) };
}

export function main() {
  const totW0 = MULTI_PERSONAS.reduce((s, p) => s + p.weight, 0);
  const out: Record<string, unknown> = { generatedBy: "scripts/economy/econ-multi-sim.ts", users: USERS, seeds: SEEDS, refRatePerHour: REF_RATE, baseCoins: baseCoins(), baselineYear };

  // 1) per-hour table by eligible count and mode (median score, neutral rank)
  const sizes = [2, 3, 4, 6, 8, 10, 15, 20];
  out.perHour = Object.fromEntries(FNS.map((f) => [f.id, Object.fromEntries((["seq", "sim"] as Mode[]).map((m) => [m, sizes.map((n) => {
    const b = Math.min(24, f.bonus(n, m)) + (f.rank ? Math.round(mean(Array.from({ length: n }, (_, i) => f.rank!(n, i + 1, m)))) : 0);
    const coins = baseCoins() + b;
    // what finishing is worth to the first, the median and the last player (median score each): the stake a trailing player gives up by leaving
    const at = (rk: number) => baseCoins() + Math.min(24, f.bonus(n, m)) + (f.rank ? f.rank(n, rk, m) : 0);
    return { n, minutes: Math.round(minutes(n, m) * 10) / 10, bonus: b, coins, perHour: Math.round((coins / minutes(n, m)) * 60), stake: { top: at(1), median: at(Math.ceil(n / 2)), last: at(n) } };
  })]))]));

  // 2) persona years per function (eligibility E-DONE) on development and evaluation seeds
  const personas: Record<string, Record<string, ReturnType<typeof runPersona>>> = {};
  for (const split of ["dev", "eval"] as const)
    for (const [pid, pol] of Object.entries(POLICIES))
      for (const p of MULTI_PERSONAS) ((personas[split] ??= {})[`${p.id}|${pid}`] = runPersona(p, pol, SEEDS[split]));
  out.personaYear = personas;

  // 3) eligibility rules: STEP12+SIM on every eligibility rule, with and without the daily cap
  const elig: Record<string, unknown> = {};
  const fn = FNS.find((f) => f.id === "MODE-T+RANKF")!;
  for (const e of ELIG)
    for (const cap of [20, 40, 60, 100])
      for (const p of MULTI_PERSONAS) (elig[`${e.id}|cap${cap}`] ??= {} as Record<string, unknown>), ((elig[`${e.id}|cap${cap}`] as Record<string, unknown>)[p.id] = runPersona(p, { fn, elig: e, dailyCap: cap, perMatchCap: 24 }, SEEDS.eval));
  out.eligibility = elig;

  // 4) abuse: best attacker take per account-day
  const att: Record<string, unknown> = {};
  for (const e of ELIG)
    for (const f of FNS.filter((x) => ["FLAT", "LIN24", "STEP12", "MODE-T", "MODE-T+RANKF"].includes(x.id)))
      for (const cap of [30, 60, 100]) {
        const pol: Policy = { fn: f, elig: e, dailyCap: cap, perMatchCap: 24 };
        att[`${e.id}|${f.id}|cap${cap}`] = { guestKeys19: attack("guestKeys", 20, pol), guestKeys5: attack("guestKeys", 6, pol), ring20: attack("ring", 20, pol), ring6: attack("ring", 6, pol) };
      }
  out.attack = att;
  // 4b) the recommended policy (ECON-MULTI-1): mode tables + rank pool (seq max 6, sim max 3, floor 50%), guests 0.5 each (max 4), 40 coins a day, 24 a match
  const RECO: Policy = { fn: FNS.find((f) => f.id === "MODE-T+RANKF")!, elig: ELIG.find((e) => e.id === "E-GUEST")!, dailyCap: 40, perMatchCap: 24 };
  const reco: Record<string, unknown> = {};
  const recoYear: Record<string, ReturnType<typeof runPersona>> = {};
  for (const p of MULTI_PERSONAS) {
    recoYear[p.id] = runPersona(p, RECO, SEEDS.eval);
    reco[p.id] = { ...recoYear[p.id], flat: runPersona(p, POLICIES["FLAT|E-DONE"], SEEDS.eval), coinsPerHour: (recoYear[p.id].coins / recoYear[p.id].minutes) * 60 };
  }
  const extra = MULTI_PERSONAS.reduce((s, p) => s + (p.weight / totW0) * (recoYear[p.id].coins - (reco[p.id] as { flat: { coins: number } }).flat.coins), 0);
  out.recommended = { policy: "MODE-T+RANKF | E-GUEST | cap40 | perMatch24", personas: reco, extraCoinsPerMultiUserYear: extra, issuancePct: Object.fromEntries([0.03, 0.1, 0.25].map((sh) => [`share${sh * 100}`, Math.round(((sh * extra) / baselineYear.coins) * 10000) / 100])), attack: Object.fromEntries((["guestKeys19", "guestKeys5", "ring20", "ring6"] as const).map((k) => [k, attack(k.startsWith("guest") ? "guestKeys" : "ring", k === "guestKeys19" || k === "ring20" ? 20 : 6, RECO)])) };
  out.honestReference = { fiveFriendlyRoomsPerDay2p: { coinsPerDay: 5 * baseCoins() + 12 + 8 + 6 + 4 + 2, note: "2 seats, no bonus, 5 rooms, front-loaded daily match bonus" } };

  // 5) issuance: share of users who play multiplayer, extra coins as % of the baseline yearly issuance
  const iss: Record<string, unknown> = {};
  const totW = MULTI_PERSONAS.reduce((s, p) => s + p.weight, 0);
  for (const [pid, pol] of Object.entries(POLICIES)) {
    const flat = POLICIES["FLAT|E-DONE"];
    const row: Record<string, number> = {};
    for (const share of [0.03, 0.1, 0.25]) {
      let extra = 0;
      for (const p of MULTI_PERSONAS) {
        const a = personas.eval[`${p.id}|${pid}`], b = personas.eval[`${p.id}|FLAT|E-DONE`];
        extra += (p.weight / totW) * (a.coins - b.coins);
      }
      void flat;
      row[`share${Math.round(share * 100)}`] = Math.round((share * extra / baselineYear.coins) * 10000) / 100;
    }
    iss[pid] = row;
  }
  out.issuancePctOfBaseline = iss;
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log("wrote", OUT);
}
if (process.argv[1]?.endsWith("econ-multi-sim.ts")) main();
