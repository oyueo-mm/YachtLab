import { localeTag } from "../../i18n/locale";
import { useEffect, useMemo, useState } from "react";
import { Check, Coins, Crown, Gem, Lock, Star } from "lucide-react";
import { ECONOMY } from "../../economy/live/config";
import { itemById } from "../../economy/live/catalog";
import type { Snapshot } from "../../identity/economy-client";
import { session } from "../../identity/account-client";
import { localRecords } from "../../identity/local";
import type { MatchRecord } from "../../identity/records";
import { useServerRecords } from "../../match-result/account-refresh";
import { saveServerPins, serverPins } from "../../identity/friends-client";
import { achievementIcon, achievementTone } from "../../engagement/achievement-icons";
import {
  GROUPS_V2, buildUnits, deviceCounters, deviceEarned, filterUnits, groupCounts, markSeen, seenOwner, sortUnits, summarize, unseen,
  type Filter, type StatusFilter, type Unit,
} from "../../engagement/achievements-model";
import { useSocialV2 } from "../entries";
import { MAX_PINS, usePinnedAchievements } from "../ProfileSections";
import "./achievements.css";
import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";


/**
 * ACHIEVE (D-277~D-279): 업적 탭. Collection view over the existing achievements: icons, overall progress,
 * category / status filters, series with their steps, rewards, and 대표 업적 (the same pin store as the
 * profile: the account copy `GET|PUT /api/me/profile/pins` when SOCIAL_V2 is on, this device otherwise).
 * Read-only towards the economy: nothing here grants, changes or re-counts an achievement.
 */
const STATUS: readonly { id: StatusFilter; label: string }[] = live(() => ([
  { id: "all", label: tr("전체") },
  { id: "progress", label: tr("진행 중") },
  { id: "done", label: tr("달성") },
]));

const num = (n: number) => n.toLocaleString(localeTag());
const stageLabel = (u: Unit, i: number) => {
  const d = u.stages[i].def;
  return d.key === "best" ? tr("{count}점", { count: d.count }) : d.key === "days" ? tr("{count}일", { count: d.count }) : d.key === "streak" ? tr("{count}연승", { count: d.count }) : num(d.count);
};

function Ring({ percent }: { percent: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ach-ring" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r={r} className="ach-ring-track" />
      <circle cx="32" cy="32" r={r} className="ach-ring-fill" strokeDasharray={`${(c * percent) / 100} ${c}`} transform="rotate(-90 32 32)" />
      <text x="32" y="36" textAnchor="middle">{percent}%</text>
    </svg>
  );
}

function Rewards({ coins, gems, title, label }: { coins: number; gems: number; title: string | null; label: string }) {
  if (!coins && !gems && !title) return null;
  return (
    <p className="ach-rewards">
      <span className="ach-rewards-label">{label}</span>
      {coins > 0 && <span className="ach-reward" data-kind="coin"><Coins size={13} aria-hidden="true" /> {num(coins)}<span className="sr-only">{tr("코인")}</span></span>}
      {gems > 0 && <span className="ach-reward" data-kind="gem"><Gem size={13} aria-hidden="true" /> {num(gems)}<span className="sr-only">{tr("보석")}</span></span>}
      {title && <span className="ach-reward" data-kind="title"><Crown size={13} aria-hidden="true" /> {title}</span>}
    </p>
  );
}

function Card({ u, counters, fresh, pinned, onPin }: { u: Unit; counters: Record<string, number>; fresh: boolean; pinned: boolean; onPin: (() => void) | null }) {
  const Icon = u.locked ? Lock : achievementIcon(u.iconId);
  const next = u.stages.find((s) => !s.done) ?? u.stages[u.stages.length - 1];
  const state = u.complete ? "done" : u.locked ? "locked" : "progress";
  const title = u.locked ? "???" : u.title;
  const goal = u.locked ? tr("숨겨진 업적 · 달성하면 공개돼요") : u.verify === "device" && !u.complete ? (u.series ? tr("기기 기록 · 다음 단계 · {label}", { label: next.def.label }) : tr("기기 기록 · 보상 없음")) : u.complete ? (u.series ? tr("모든 단계 달성") : tr("달성 완료")) : u.series ? tr("다음 단계 · {label}", { label: next.def.label }) : null;
  const best = next.def.key === "best";
  // Rewards: the next step while working on it; everything received once the card is finished.
  const shown = u.complete ? u.stages.map((s) => s.def) : [next.def];
  const coins = shown.reduce((s, d) => s + d.coins, 0);
  const gems = shown.reduce((s, d) => s + d.gems, 0);
  const titleItem = shown.map((d) => d.item).find(Boolean);
  const titleName = titleItem ? (u.locked ? tr("전용 칭호") : tr("칭호 · {p0}", { p0: itemById(titleItem)?.name ?? tr("전용") })) : null;
  return (
    <li className="ach-card" data-state={state} data-tone={achievementTone(u.iconId)} data-unit={u.locked ? "locked" : u.key} data-verify={u.verify !== "server" ? u.verify : undefined}>
      <span className="ach-icon" aria-hidden="true"><Icon size={22} strokeWidth={2.1} />{u.complete && <i className="ach-icon-check"><Check size={11} strokeWidth={3.2} /></i>}</span>
      <div className="ach-body">
        <div className="ach-head">
          <strong>{title}</strong>
          {fresh && <span className="ach-new">NEW</span>}
          {u.series && <small className="ach-step">{u.reached}/{u.stages.length}{tr("단계")}</small>}
          {u.complete && <span className="sr-only">{tr("달성")}</span>}
        </div>
        {goal && <p className="ach-goal">{goal}</p>}
        {!u.locked && !u.complete && (
          <div className="ach-progress">
            <span className="ach-bar" role="progressbar" aria-label={tr("{label} 진행", { label: next.def.label })} aria-valuemin={0} aria-valuemax={u.target} aria-valuenow={u.value}>
              <i style={{ width: `${u.target ? Math.min(100, (100 * u.value) / u.target) : 0}%` }} />
            </span>
            <small>{best ? tr("최고 {p0}점 / {p1}점", { p0: num(counters.best ?? 0), p1: num(u.target) }) : `${num(u.value)}/${num(u.target)}`}</small>
          </div>
        )}
        {u.series && (
          <ol className="ach-stages" aria-label={tr("{title} 단계", { title: u.title })}>
            {u.stages.map((s, i) => (
              <li key={s.def.id} data-done={s.done || undefined} aria-label={`${s.def.label} ${s.done ? tr("달성") : tr("미달성")}`}>
                {s.done ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : null}{stageLabel(u, i)}
              </li>
            ))}
          </ol>
        )}
        <Rewards coins={coins} gems={gems} title={titleName} label={u.complete ? tr("받은 보상") : tr("보상")} />
      </div>
      {onPin && (
        <button type="button" className="ach-pin" aria-pressed={pinned} onClick={onPin}
          aria-label={pinned ? tr("{title} 대표 업적 해제", { title: u.title }) : tr("{title} 대표 업적으로 설정", { title: u.title })} title={pinned ? tr("대표 업적 해제") : tr("대표 업적으로 설정")}>
          <Star size={18} aria-hidden="true" fill={pinned ? "currentColor" : "none"} />
        </button>
      )}
    </li>
  );
}

export function AchievementsPanel({ snap, server }: { snap: Snapshot; server: string | null }) {
  // All 140: server achievements from the snapshot, plus this device's offline AI records (shown only, never paid).
  // BUG-OFFLINE-PROGRESS (D-601): this device's games (updated as games end) joined by record id with the device games
  // already on the account (other devices, synced earlier), so an AI win counts once wherever it was played.
  const [local, setLocal] = useState(localRecords);
  const [serverList, setServerList] = useState<{ owner: string; records: MatchRecord[] } | null>(null);
  useEffect(() => {
    const changed = () => setLocal(localRecords());
    window.addEventListener("yachtlab-records", changed);
    window.addEventListener("yachtlab-session", changed);
    return () => {
      window.removeEventListener("yachtlab-records", changed);
      window.removeEventListener("yachtlab-session", changed);
    };
  }, []);
  const account = session();
  useServerRecords(account ? server : null, (owner, records) => setServerList({ owner, records }));
  const device = useMemo(() => {
    const mine = serverList && serverList.owner === account ? serverList.records : [];
    return deviceCounters([...new Map([...mine, ...local].map((r) => [r.recordId, r])).values()]);
  }, [serverList, account, local]);
  const earned = useMemo(() => [...snap.state.achievements, ...deviceEarned(device)], [snap.state.achievements, device]);
  const counters = useMemo(() => ({ ...snap.state.counters, ...device }), [snap.state.counters, device]);
  const groups = GROUPS_V2;
  const units = useMemo(() => buildUnits(earned, counters), [earned, counters]);
  const summary = useMemo(() => summarize(earned), [earned]);
  const counts = useMemo(() => groupCounts(units, groups), [units, groups]);
  const [filter, setFilter] = useState<Filter>({ group: "all", status: "all" });
  const shown = useMemo(() => sortUnits(filterUnits(units, filter)), [units, filter]);

  // NEW badges: what this account earned since its last visit on this device (kept for this view).
  const owner = seenOwner(session());
  const [fresh] = useState(() => new Set(unseen(owner, earned)));
  const earnedKey = earned.join(",");
  useEffect(() => markSeen(owner, earned), [owner, earnedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // 대표 업적: same store and server contract as the profile.
  const signedIn = !!session();
  const socialV2 = useSocialV2(server);
  const remote = useMemo(() => (signedIn && server && socialV2 ? { load: () => serverPins(server).then((r) => r.pins), save: (ids: string[]) => saveServerPins(server, ids) } : null), [signedIn, server, socialV2]);
  const { pins, toggle, synced, error } = usePinnedAchievements(earned, undefined, remote);
  const pinOf = (u: Unit) => u.stages.filter((s) => s.done && pins.includes(s.def.id)).map((s) => s.def.id);
  const pinUnit = (u: Unit) => {
    const current = pinOf(u);
    if (current.length) return toggle(current[0]);
    const top = [...u.stages].reverse().find((s) => s.done);
    if (top) toggle(top.def.id);
  };

  return (
    <div role="tabpanel" aria-label={tr("업적")} className="ach-panel">
      <section className="ach-summary" aria-label={tr("업적 달성 현황")}>
        <Ring percent={summary.percent} />
        <div className="ach-summary-text">
          <p className="ach-summary-count"><strong>{tr("달성")} {summary.earned} / {summary.total}</strong></p>
          <p className="ach-rewards">
            <span className="ach-rewards-label">{tr("받은 보상")}</span>
            <span className="ach-reward" data-kind="coin"><Coins size={13} aria-hidden="true" /> {num(summary.coins)}<span className="sr-only">{tr("코인")}</span></span>
            <span className="ach-reward" data-kind="gem"><Gem size={13} aria-hidden="true" /> {num(summary.gems)}<span className="sr-only">{tr("보석")}</span></span>
            {summary.titles > 0 && <span className="ach-reward" data-kind="title"><Crown size={13} aria-hidden="true" /> {tr("칭호")} {summary.titles}</span>}
          </p>
        </div>
        <div className="ach-showcase">
          <p className="ach-showcase-head">{tr("대표 업적")} <small>{pins.length}/{MAX_PINS} · {synced ? tr("계정에 저장돼요") : tr("이 기기에 저장돼요")}</small></p>
          <ol className="ach-showcase-slots" aria-label={tr("대표 업적 슬롯")}>
            {Array.from({ length: MAX_PINS }, (_, i) => {
              const id = pins[i];
              const unit = id ? units.find((u) => u.stages.some((s) => s.def.id === id)) : null;
              const def = unit?.stages.find((s) => s.def.id === id)?.def;
              if (!def) return <li key={i} className="empty"><Star size={14} aria-hidden="true" /> {tr("비어 있음")}</li>;
              const Icon = achievementIcon(def.id);
              return <li key={def.id} className="filled" data-tone={achievementTone(def.id)}><Icon size={14} aria-hidden="true" /> {def.label}</li>;
            })}
          </ol>
          {error && <p className="error-message" role="alert">{error}</p>}
          {summary.earned > 0 && pins.length === 0 && <p className="ach-fine">{tr("달성한 업적의 별을 누르면 프로필에 대표로 보여요.")}</p>}
        </div>
      </section>

      <div className="ach-filters">
        <div className="ach-chips" role="group" aria-label={tr("업적 카테고리")}>
          {[{ id: "all" as const, label: tr("전체") }, ...groups].map((g) => (
            <button key={g.id} type="button" aria-pressed={filter.group === g.id} onClick={() => setFilter((f) => ({ ...f, group: g.id }))}>
              {g.label} <small>{counts[g.id].done}/{counts[g.id].total}</small>
            </button>
          ))}
        </div>
        <div className="ach-status" role="group" aria-label={tr("달성 상태")}>
          {STATUS.map((s) => (
            <button key={s.id} type="button" aria-pressed={filter.status === s.id} onClick={() => setFilter((f) => ({ ...f, status: s.id }))}>{s.label}</button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="econ-note ach-empty">{filter.status === "done" ? tr("이 분류에서 달성한 업적이 아직 없어요.") : tr("이 분류의 업적을 모두 달성했어요.")}</p>
      ) : (
        <ul className="ach-grid" aria-label={tr("업적 목록")}>
          {shown.map((u) => (
            <Card key={u.key} u={u} counters={counters} fresh={u.stages.some((s) => s.done && fresh.has(s.def.id))} pinned={pinOf(u).length > 0}
              onPin={u.reached > 0 && u.verify !== "device" ? () => pinUnit(u) : null} />
          ))}
        </ul>
      )}
      <p className="econ-note">{tr("빠른 대전·친구 대전·서버 AI 대전을 끝까지 마친 경기로 집계해요. 오프라인 경기는 완료 횟수만 세고, 난이도별 AI 승리는 기기 기록으로 보여 줘요(보상 없음, 로그인하면 계정에 저장된 다른 기기 기록도 합쳐요). 승리·점수·족보 업적은 서버가 확인한 온라인 경기만 반영돼요. 업적 진행은 하루")} {ECONOMY.daily.achievementMatches}{tr("경기까지 반영돼요.")}</p>
    </div>
  );
}
