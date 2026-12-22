import { useEffect, useRef, useState } from "react";
import { CalendarCheck, ChartNoAxesColumn, ChartNoAxesColumnIncreasing, Check, CircleHelp, Clock, Coins, Dices, Gem, Gift, House, RefreshCw, Sparkles, Trophy, type LucideIcon } from "lucide-react";
import { Coach, useCoach } from "../../ui/Coach";
import { QUEST_STEPS, ACHIEVEMENT_STEPS } from "../../ui/feature-guides";
import { ECONOMY, QUESTS, nextDayStart, nextMonthStart, nextWeekStart, type QuestDef, type QuestMetric } from "../../economy/live/config";
import { rerollQuest, type Snapshot } from "../../identity/economy-client";
import { questBonusAt } from "../../economy/live/rewards";
import { serverFeatures } from "../../online/client";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { BrandMark } from "../../ui/BrandLoading";
import { Gate, useEconomy } from "../EconomyPages";
import { AchievementsPanel } from "../achievements/AchievementsPanel";
import type { Route } from "../../routes";
import { cue, newlyDone } from "../../feedback/feedback";
import { t, type MessageKey } from "../../i18n";
import "./quests.css";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


/**
 * QUEST-WALLET (NEXT-1 §7, D-275~276): the daily / weekly quest page. Same quests, re-roll rules and reward amounts as
 * before (ECONOMY.quests and the server decide them); only the presentation changed: a summary card per period (done
 * count, time to reset, the all-done bonus), one card per quest (icon, difficulty, progress, coin/gem reward, done
 * state, re-roll), and the free re-roll allowance stated once. The coin/gem history moved to the wallet sheet (header
 * balance, D-273). The achievements tab is the achievements track's panel; this page only owns the tab container.
 */
type Go = (r: Route) => void;
type Period = "daily" | "weekly" | "monthly";

const METRIC_ICON: Partial<Record<QuestMetric, LucideIcon>> = {
  play: Dices, win: Trophy, full: House, small: ChartNoAxesColumn, large: ChartNoAxesColumnIncreasing, yacht: Sparkles, days: CalendarCheck,
  dy: CalendarCheck, pz: CalendarCheck, pzday: CalendarCheck, score: Trophy, upper: ChartNoAxesColumnIncreasing, special: Sparkles, streak: Trophy,
};
/** Offline games (server-verified) move only these quest kinds; the others need an online match. */
const OFFLINE_METRICS: readonly QuestMetric[] = ["play", "days", "modes", "offai", "solo"];
/** Screen text of a quest: the dictionary text of the newer quests (English included), else the Korean label. */
const questText = (def: QuestDef) => (def.labelKey ? t(def.labelKey as MessageKey) : def.label);
const DIFFICULTY = live(() => ([tr("쉬움"), tr("보통"), tr("어려움")] as const));

export const untilText = (t: number, now = Date.now()) => {
  const m = Math.max(0, Math.round((t - now) / 60_000));
  return m >= 1440 ? tr("{p0}일 {p1}시간", { p0: Math.floor(m / 1440), p1: Math.floor((m % 1440) / 60) }) : tr("{p0}시간 {p1}분", { p0: Math.floor(m / 60), p1: m % 60 });
};

/** Free re-rolls left in this period (weekly: absent on Workers before the weekly re-roll = none offered). */
export function rerollsLeft(state: Snapshot["state"], period: Period) {
  if (period === "monthly") return 0;
  if (period === "daily") return Math.max(0, ECONOMY.quests.dailyRerolls - state.rerolls);
  return state.weeklyRerolls === undefined ? 0 : Math.max(0, 1 - state.weeklyRerolls);
}

function Reward({ coins, gems }: { coins: number; gems: number }) {
  return (
    <span className="quest-reward" aria-label={tr("보상 {p0}{p1}{p2}", { p0: coins ? tr("{coins}코인", { coins }) : "", p1: coins && gems ? " · " : "", p2: gems ? tr("보석 {gems}", { gems }) : "" })}>
      {!!coins && <span className="coin"><Coins size={14} aria-hidden="true" />{coins}</span>}
      {!!gems && <span className="gem"><Gem size={14} aria-hidden="true" />{gems}</span>}
    </span>
  );
}

/**
 * M3i-W30@3/@4 daily match bonus (D-333, @4 front-loaded D-564): today's eligible matches out of `matches`, the per-match amounts and the
 * completion reward. Shown only when the server runs the same economy version (an older Worker pays none).
 */
export function DailyMatchBonus({ state }: { state: Snapshot["state"] }) {
  const b = ECONOMY.dailyMatchBonus;
  const cur = state.dmb?.day === state.day ? state.dmb : { count: 0, paid: false };
  const n = Math.min(cur.count, b.matches);
  return (
    <div className={"quest-dmb" + (cur.paid ? " complete" : "")} aria-label={tr("오늘의 경기 보너스")}>
      <div className="quest-dmb-head">
        <strong>{tr("오늘의 경기 보너스")}</strong>
        <small>{n}/{b.matches}{tr("판")}</small>
      </div>
      <span className="quest-bar" role="progressbar" aria-label={tr("오늘의 경기 보너스 진행도")} aria-valuemin={0} aria-valuemax={b.matches} aria-valuenow={n}>
        <i style={{ width: `${(n / b.matches) * 100}%` }} />
      </span>
      <p className="quest-dmb-note">
        {n < b.matches
          ? <>{tr("다음 판 온라인 +")}{b.online[n]}{tr("·오프라인 +")}{b.offline[n]}{tr("코인. 첫 판이 가장 많고(")}{b.online.join("·")}), {b.matches}{tr("판을 마치면 +")}{b.completion.online}{tr("코인(오프라인으로 마치면 +")}{b.completion.offline}{tr(")을 더 받아요.")}</>
          : <>{tr("오늘의 경기 보너스를 모두 받았어요.")}</>}
        {cur.paid ? <span className="quest-bonus-state"><Check size={13} aria-hidden="true" /> {tr("받음")}</span> : null}
      </p>
    </div>
  );
}

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function QuestsPage({ server, go, achievements }: { server: string | null; go: Go; achievements: boolean }) {
  const [period, setPeriod] = useState<Period>("daily");
  const [replace, setReplace] = useState<{ period: "daily" | "weekly"; expected: number } | null>(null);
  const { snap, error, busy, act } = useEconomy(server);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!server) return;
    let alive = true;
    void serverFeatures(server).then((f) => { if (alive) setOffline(!!f.offlineRewards); });
    return () => { alive = false; };
  }, [server]);
  const now = useNow();
  const guideId = achievements ? "achievements" : "quests";
  const tour = useCoach(guideId, !!snap);
  // the monthly challenge exists once the Worker reports it (an older Worker has no `monthly` field)
  const monthlyTab = snap?.state.monthly !== undefined ? [{ id: "monthly" as const, label: t("quest.monthly.tab") }] : [];
  const tabs: { id: Period | "achievements"; label: string }[] = [{ id: "daily", label: tr("일일") }, { id: "weekly", label: tr("주간") }, ...monthlyTab, { id: "achievements", label: tr("업적") }];
  const current = achievements ? "achievements" : period;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const choose = (id: Period | "achievements") => {
    if (id === "achievements") return !achievements && go("achievements");
    setPeriod(id);
    if (achievements) go("quests");
  };
  // FEEDBACK-1: a quest that turns done while this page is open (server snapshot) gets one reward cue; opening the page never replays.
  const prevState = useRef<Snapshot["state"] | null>(null);
  const [justDone, setJustDone] = useState<string[]>([]);
  useEffect(() => {
    const before = prevState.current;
    prevState.current = snap?.state ?? null;
    if (!snap || !before) return;
    const ids = [...newlyDone(before.daily, snap.state.daily), ...newlyDone(before.weekly, snap.state.weekly), ...newlyDone(before.monthly ?? [], snap.state.monthly ?? [])];
    if (!ids.length) return;
    cue("reward");
    setJustDone(ids);
    const t = window.setTimeout(() => setJustDone([]), 1200);
    return () => window.clearTimeout(t);
  }, [snap]);
  const count = (p: Period) => { const l = snap?.state[p] ?? []; return snap && l.length ? `${l.filter((q) => q.done).length}/${l.length}` : ""; };

  const card = (q: { id: string; progress: number; done: boolean }, i: number, p: Period) => {
    const def = QUESTS.find((d) => d.id === q.id);
    if (!def || !snap) return null;
    const rewards = p === "daily" ? [ECONOMY.quests.dailyCoins, ECONOMY.quests.dailyGems] : p === "monthly" ? [ECONOMY.quests.monthlyCoins, ECONOMY.quests.monthlyGems] : [ECONOMY.quests.weeklyCoins, ECONOMY.quests.weeklyGems];
    const coins = rewards[0][i] ?? 0;
    const gems = rewards[1][i] ?? 0;
    const Icon = METRIC_ICON[def.metric] ?? Dices;
    const value = Math.min(q.progress, def.count);
    const canReroll = !q.done && p === "daily" && snap.state.rerolls < ECONOMY.quests.dailyRerolls;
    return (
      <li key={q.id} className={"quest quest-card" + (q.done ? " done" : "") + (justDone.includes(q.id) ? " fb-reward" : "")}>
        <span className="quest-icon" aria-hidden="true">{q.done ? <Check size={20} /> : <Icon size={20} />}</span>
        <span className="quest-label">
          <span className="quest-title">
            <strong>{questText(def)}</strong>
            <span className={`quest-diff d${def.difficulty}`}>{DIFFICULTY[def.difficulty]}</span>
            {/* BUG-OFFLINE-PROGRESS (D-603): offline games move only play-count and play-day quests */}
            {offline && !OFFLINE_METRICS.includes(def.metric) && <span className="quest-online" title={tr("오프라인 경기는 반영되지 않아요")}>{tr("온라인 경기만")}</span>}
          </span>
          <span className="quest-bar" role="progressbar" aria-label={tr("{p0} 진행도", { p0: questText(def) })} aria-valuemin={0} aria-valuemax={def.count} aria-valuenow={value}>
            <i style={{ width: `${(value / def.count) * 100}%` }} />
          </span>
          <span className="quest-meta">
            <small className="quest-count">{value}/{def.count}</small>
            <Reward coins={coins} gems={gems} />
          </span>
        </span>
        {q.done ? (
          <span className="quest-state"><Check size={14} aria-hidden="true" /> {tr("완료")}</span>
        ) : canReroll ? (
          <button type="button" className="secondary quest-reroll-one" disabled={busy}
            onClick={() => void act(() => rerollQuest(server!, i, "daily", snap.state.day))} aria-label={tr("{p0} 교체", { p0: questText(def) })}>
            <RefreshCw size={14} aria-hidden="true" /> {tr("교체")}
          </button>
        ) : null}
      </li>
    );
  };

  const panel = (s: Snapshot) => {
    const list = s.state[period] ?? [];
    const monthly = period === "monthly";
    const done = list.filter((q) => q.done).length;
    const bonus = period === "daily" ? ECONOMY.quests.dailyAllBonus : monthly ? ECONOMY.quests.monthlyAllBonus : ECONOMY.quests.weeklyAllBonus;
    const bonusPaid = period === "daily" ? s.state.dailyAll : monthly ? !!s.state.monthlyAll : s.state.weeklyAll;
    const bonusAt = questBonusAt(period, list.length);
    const left = rerollsLeft(s.state, period);
    const open = list.some((q) => !q.done);
    const allReroll = s.state.weeklyRerolls !== undefined && open && left > 0;
    const reset = period === "daily" ? nextDayStart(now) : monthly ? nextMonthStart(now) : nextWeekStart(now);
    return (
      <div role="tabpanel" id={`quest-panel-${period}`} aria-label={period === "daily" ? tr("일일") : monthly ? t("quest.monthly.tab") : tr("주간")} className="quest-panel">
        {monthly && !list.length ? <p className="econ-note" role="status">{t("quest.monthly.closed")}</p> : <>
        <div className={"quest-summary" + (bonusPaid ? " complete" : "")}>
          <div className="quest-summary-head">
            <h2 className="econ-sub">{period === "daily" ? tr("일일 퀘스트") : monthly ? t("quest.monthly.title") : tr("주간 퀘스트")}</h2>
            <span className="quest-chip" title={period === "daily" ? tr("매일 00:00(한국 시간) 초기화") : monthly ? t("quest.monthly.resetTitle") : tr("매주 월요일 00:00(한국 시간) 초기화")}>
              <Clock size={13} aria-hidden="true" /> {untilText(reset, now)} {tr("뒤 초기화")}
            </span>
          </div>
          <div className="quest-progress">
            <strong>{done}<small> / {list.length} {tr("완료")}</small></strong>
            <span className="quest-steps" aria-hidden="true">
              {list.map((q, i) => <i key={q.id} className={i < done ? "on" : ""} />)}
            </span>
          </div>
          <div className={"quest-bonus" + (bonusPaid ? " paid" : "")}>
            <Gift size={18} aria-hidden="true" />
            <span>{bonusAt < list.length ? tr("{bonusAt}개 완료 보너스", { bonusAt }) : tr("모두 완료 보너스")}</span>
            <Reward coins={bonus.coins} gems={bonus.gems} />
            <span className="quest-bonus-state">{bonusPaid ? <><Check size={13} aria-hidden="true" /> {tr("받음")}</> : tr("{p0}개 남음", { p0: Math.max(0, bonusAt - done) })}</span>
          </div>
          <p className="quest-reset">{monthly ? t("quest.monthly.resetNote") : tr("{p0} 00:00(한국 시간)에 새 퀘스트로 바뀌어요.", { p0: period === "daily" ? tr("매일") : tr("매주 월요일") })}</p>
        </div>
        {period === "daily" && s.config === ECONOMY.version && <DailyMatchBonus state={s.state} />}
        <ul className="quest-list quest-cards">{list.map((q, i) => card(q, i, period))}</ul>
        {open && !monthly && (s.state.weeklyRerolls !== undefined || period === "daily") && <div className="quest-reroll">
          <p><RefreshCw size={14} aria-hidden="true" /> <b>{tr("무료 교체")} {left}{tr("회 남음")}</b>
            <span>{period === "daily" ? tr(" · 하루 한 번, 퀘스트 하나 또는 미완료 전체") : tr(" · 주에 한 번, 미완료 퀘스트 전체")}</span></p>
          {allReroll && <button type="button" className="secondary" disabled={busy} onClick={() => setReplace({
            period, expected: period === "daily" ? s.state.day : s.state.week,
          })}><RefreshCw size={15} aria-hidden="true" /> {tr("미완료 전체 교체")}</button>}
        </div>}
        </>}
      </div>
    );
  };

  return (
    <section className="econ-page quest-page" aria-labelledby="quest-title">
      <div className="econ-head">
        <h1 id="quest-title">{tr("퀘스트")}</h1>
        {!!snap && <button type="button" className="text-button items-help" onClick={tour.start}><CircleHelp size={16} /> {achievements ? tr("업적 사용법") : tr("퀘스트 사용법")}</button>}
      </div>
      <Coach label={achievements ? tr("업적") : tr("퀘스트")} steps={achievements ? ACHIEVEMENT_STEPS : QUEST_STEPS} open={!!snap && tour.open} onClose={tour.close} />
      <div className="item-tabs quest-tabs" role="tablist" aria-label={tr("퀘스트 종류")}>
        {tabs.map((t, i) => (
          <button key={t.id} ref={(el) => { tabRefs.current[i] = el; }} type="button" role="tab" id={`quest-tab-${t.id}`}
            aria-selected={current === t.id} tabIndex={current === t.id ? 0 : -1} className={current === t.id ? "active" : ""}
            onClick={() => choose(t.id)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const j = (i + step + tabs.length) % tabs.length;
              choose(tabs[j].id);
              tabRefs.current[j]?.focus();
            }}>
            {t.label}
            {t.id !== "achievements" && snap && <small>{count(t.id)}</small>}
          </button>
        ))}
      </div>
      <Gate server={server} go={go}>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        {!snap ? (
          <p className="econ-note" role="status">
            <BrandMark /> {tr("불러오는 중…")}
          </p>
        ) : achievements ? (
          <AchievementsPanel snap={snap} server={server} />
        ) : (
          <>
            {panel(snap)}
            <details className="quest-rules">
              <summary>{tr("어떤 경기가 진행되나요?")}</summary>
              <p>{tr("빠른 대전·친구 대전을 끝까지 마친 경기가 모든 퀘스트에 반영돼요. 본인 기권은 포함되지 않아요.")}</p>
              <p>{t("quest.help.modes")}</p>
              {offline
                ? <p>{tr("로컬 AI·1인 플레이·로컬 대전은 서버가 확인한 경기만 경기 수·플레이 일수 퀘스트에 반영돼요.")}</p>
                : <p>{tr("로컬 AI·로컬 대전은 포함되지 않아요.")}</p>}
              <p>{tr("보상은 퀘스트를 완료하는 즉시 지갑에 들어가요. 지난 내역은 상단의 코인·보석을 눌러 확인할 수 있어요.")}</p>
            </details>
          </>
        )}
      </Gate>
      <ConfirmDialog open={!!replace} title={tr("미완료 퀘스트를 모두 바꿀까요?")}
        message={tr("완료한 퀘스트와 받은 보상은 그대로예요. 교체되는 퀘스트는 처음부터 진행해요.")}
        confirmLabel={tr("전체 교체")} cancelLabel={tr("취소")} onCancel={() => setReplace(null)} onConfirm={() => {
          if (replace) void act(() => rerollQuest(server!, "all", replace.period, replace.expected));
          setReplace(null);
        }} />
    </section>
  );
}
