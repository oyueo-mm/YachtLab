import { localeTag } from "../i18n/locale";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Award, Check, ChevronRight, Dices, Flame, LayoutGrid, Medal, Pin, Sparkles, Trophy, X } from "lucide-react";
import { ITEMS, isOnSale, itemById, type ItemCategory, type PublicLook } from "../economy/live/catalog";
import { ACHIEVEMENTS, achievementById } from "../economy/live/config";
import { COLLECTIONS, collectionItems, collectionProgress } from "../economy/live/collections";
import type { Snapshot } from "../identity/economy-client";
import { shownOutcome, type MatchRecord, type Stats } from "../identity/records";
import { SOLO_BUCKETS, type SoloRecord } from "../solo/records";
import { Distribution, Trend } from "../play/SoloStats";
import { bonus, categories, names, upper, type Card } from "../engine";
import ReviewLauncher from "../review/ReviewLauncher";
import { matchRecordReview, soloRecordReview } from "../review/record-review";
import { achievementIcon } from "../engagement/achievement-icons";
import { ItemThumb } from "./ItemViews";
import { buildFeed, endReasonText, KIND_LABEL, opponentText, recordKind, reviewable, type FeedItem } from "./profile-matches";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * Game-profile sections (2026-11-27). Every number comes from stored records or the server snapshot;
 * a figure that was never recorded is shown as "—" / an empty state, never estimated.
 */
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 1000) / 10}`);
const date = (t: number) => new Date(t).toLocaleDateString(localeTag(), { year: "2-digit", month: "numeric", day: "numeric" });
const outcomeText = live(() => ({ win: tr("승"), loss: tr("패"), draw: tr("무") } as const));

export function VersusSummary({ stats, records, server, pending = 0 }: { stats: Stats; records: MatchRecord[]; server: boolean; pending?: number }) {
  const distribution = useMemo(() => SOLO_BUCKETS.map((b) => ({ label: b.label, count: records.filter((r) => r.score >= b.from && r.score <= b.to).length })), [records]);
  return (
    <section className="profile-card profile-versus" aria-label={tr("대전 전적")}>
      <h2><Trophy size={17} aria-hidden="true" /> {tr("대전 전적")} {stats.games > 0 && <small>{tr("{n}경기", { n: stats.games })}</small>}</h2>
      {stats.games === 0 ? (
        <p className="profile-empty">{tr("아직 완료한 대전이 없어요. 온라인이나 AI 대전을 끝내면 승률과 최고 점수가 여기에 쌓여요.")}</p>
      ) : (
        <>
          {/* PROFILE (D-267): one figure per tile, never wrapped; 승·무·패 as a bar with its own line. */}
          <div className="profile-wdl" role="img" aria-label={tr("{wins}승 {draws}무 {losses}패, 승률 {p3}%", { wins: stats.wins, draws: stats.draws, losses: stats.losses, p3: pct(stats.winRate) })}>
            <p className="profile-wdl-rate"><span>{tr("승률")}</span><b>{pct(stats.winRate)}<small>%</small></b></p>
            <div className="profile-wdl-side">
              <span className="profile-wdl-bar" aria-hidden="true">
                <i className="w" style={{ flexGrow: stats.wins }} />
                <i className="d" style={{ flexGrow: stats.draws }} />
                <i className="l" style={{ flexGrow: stats.losses }} />
              </span>
              <span className="profile-wdl-text" aria-hidden="true"><b>{stats.wins}</b>{tr("승")} <b>{stats.draws}</b>{tr("무")} <b>{stats.losses}</b>{tr("패")}</span>
            </div>
          </div>
          <dl className="profile-kpis">
            <div><dt>{tr("최고 점수")}</dt><dd>{stats.best ?? "—"}</dd></div>
            <div><dt>{tr("평균 점수")}</dt><dd>{stats.average === null ? "—" : stats.average.toFixed(1)}</dd></div>
            <div><dt>{tr("요트 달성")}</dt><dd>{stats.yachts}<small>{tr("경기")}</small></dd></div>
            <div><dt>{tr("상단 보너스")}</dt><dd>{pct(stats.games ? stats.bonuses / stats.games : null)}<small>%</small></dd></div>
          </dl>
          {pending > 0 && server && <p className="profile-fine">{tr("{pending}경기는 이 기기에만 있고 계정에 곧 저장돼요.", { pending })}</p>}
          <div className="profile-split">
            <div>
              <h3>{tr("최근 점수")}</h3>
              <Trend points={[...records].sort((a, b) => a.endedAt - b.endedAt).slice(-30).map((r) => ({ score: r.score, at: r.endedAt }))} best={stats.best} />
            </div>
            <div>
              <h3>{tr("점수 분포")}</h3>
              <Distribution rows={distribution} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

const time = (t: number) => new Date(t).toLocaleString(localeTag(), { year: "2-digit", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** The score sheet of a finished game, for rows without a game review (and as quick facts for any row). */
function ResultDetail({ card, score, opponentScore, facts }: { card: Card; score: number; opponentScore?: number; facts: string[] }) {
  return (
    <div className="profile-result-detail">
      <p className="profile-result-facts">{facts.filter(Boolean).join(" · ")}</p>
      <dl className="profile-result-card">
        {categories.map((c, i) => (
          <div key={c} className={i < 6 ? "upper" : ""}><dt>{names[c]}</dt><dd>{card[c] ?? "—"}</dd></div>
        ))}
        <div className="sum"><dt>{tr("상단 합계")}</dt><dd>{upper(card)}<small>/63</small></dd></div>
        <div className="sum"><dt>{tr("보너스")}</dt><dd>{bonus(card)}</dd></div>
        <div className="sum total"><dt>{tr("총점")}</dt><dd>{score}{opponentScore !== undefined && <small> : {opponentScore}</small>}</dd></div>
      </dl>
    </div>
  );
}

function MatchRow({ item, ctx }: { item: FeedItem; ctx: { server: string | null; signedIn: boolean; records: readonly MatchRecord[] } }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const kind = KIND_LABEL[recordKind(item)];
  const canReview = reviewable(item);
  if (item.type === "solo") {
    const r: SoloRecord = item.record;
    return (
      <li className="result-solo">
        <strong className="profile-outcome" aria-label={tr("1인 플레이")}>{tr("1인")}</strong>
        <span className="profile-match-main">
          <span className="profile-score-line"><b>{r.score}</b><small>{tr("점")}</small></span>
          <span className="profile-match-meta"><span className="profile-kind">{kind}</span><span>{date(r.endedAt)}</span><span>{tr("기기 기록")}</span></span>
        </span>
        <span className="profile-match-actions">
          {canReview ? <ReviewLauncher source={() => soloRecordReview(r)} /> : <button type="button" className="secondary" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>{tr("결과 상세")}</button>}
        </span>
        {open && <div id={panel} className="profile-match-panel"><ResultDetail card={r.card} score={r.score} facts={[kind, time(r.endedAt), tr("이 브라우저가 기록한 개인 기록")]} /></div>}
      </li>
    );
  }
  const r = item.record;
  const reason = endReasonText(r);
  const shown = shownOutcome(r);
  const outcome = shown === "win" ? tr("승리") : shown === "loss" ? tr("패배") : tr("무승부");
  return (
    <li className={"result-" + shown}>
      <strong className="profile-outcome" aria-label={outcome}>{outcomeText[shown]}</strong>
      <span className="profile-match-main">
        <span className="profile-score-line"><b>{r.score}</b><i>:</i><b>{r.opponent.score}</b></span>
        <span className="profile-opponent">vs {opponentText(r)}</span>
        <span className="profile-match-meta">
          <span className="profile-kind">{kind}{r.field && r.field.players > 2 ? tr(" · {players}인 중 {rank}위", { players: r.field.players, rank: r.field.rank }) : ""}</span>
          {reason && <span className="profile-end-reason">{reason}</span>}
          <span>{date(r.endedAt)}</span>
          {r.verification !== "server-verified" && <span>{tr("기기 기록")}</span>}
        </span>
      </span>
      <span className="profile-match-actions">
        {canReview ? <ReviewLauncher source={() => matchRecordReview(r, ctx)} /> : <button type="button" className="secondary" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>{tr("결과 상세")}</button>}
      </span>
      {open && <div id={panel} className="profile-match-panel"><ResultDetail card={r.card} score={r.score} opponentScore={r.opponent.score} facts={[kind, ...(r.team ? [tr("2:2 팀전")] : []), outcome, reason ?? tr("정상 종료"), time(r.endedAt), r.verification === "server-verified" ? tr("서버가 기록한 경기") : tr("이 기기가 기록한 경기")]} /></div>}
    </li>
  );
}

/**
 * 최근 경기 (PROFILE, D-267): online, AI and 1인 플레이 in one list, newest first, each with its type, the
 * real end reason (기권·시간 초과·연결 끊김) and either the game review or — without a 기보 — the result sheet.
 */
export function RecentMatches({ records, solo = [], server = null, signedIn = false, recovery }: { records: MatchRecord[]; solo?: readonly SoloRecord[]; server?: string | null; signedIn?: boolean; recovery?: readonly MatchRecord[] }) {
  const feed = useMemo(() => buildFeed(records, solo, 5), [records, solo]);
  const ctx = useMemo(() => ({ server, signedIn, records: recovery ?? records }), [server, signedIn, recovery, records]);
  return (
    <section className="profile-card profile-latest" aria-label={tr("최근 경기")}>
      <h2><Dices size={17} aria-hidden="true" /> {tr("최근 경기")} <a className="text-button profile-more" href="#records">{tr("전체 기록")} <ChevronRight size={14} aria-hidden="true" /></a></h2>
      {feed.length === 0 ? <p className="profile-empty">{tr("최근 경기가 없어요.")}</p> : (
        <ol className="profile-matches">
          {feed.map((item) => <MatchRow key={item.type + item.record.recordId} item={item} ctx={ctx} />)}
        </ol>
      )}
    </section>
  );
}

/** Quick-match win streak: the server already counts it for its 5/10-win achievements (current and best). */
export function StreakFacts({ snapshot }: { snapshot: Snapshot | null }) {
  if (!snapshot) return null;
  const best = snapshot.state.counters?.streak ?? 0;
  return (
    <p className="profile-streak"><Flame size={15} aria-hidden="true" /> {tr("빠른 대전 연승 · 현재")} <b>{snapshot.state.streak}</b> {tr("· 최고")} <b>{best}</b></p>
  );
}

const PIN_KEY = "yachtlab.profile-pins.v1";
const readPins = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 3) : [];
  } catch {
    return [];
  }
};
/**
 * 대표 업적 (up to 3). Stored on this device for now. `PinStore` is the seam for the server-side version
 * (contract candidate: docs/context/A4-CONTRACT-CANDIDATES-2026-11-27.md): a server store only has to
 * implement `load`/`save`; the editor below does not change.
 */
export type PinStore = { load(): string[]; save(ids: string[]): void };
export const localPinStore: PinStore = {
  load: readPins,
  save: (ids) => {
    try {
      localStorage.setItem(PIN_KEY, JSON.stringify(ids));
    } catch {
      /* ignore */
    }
  },
};
export const MAX_PINS = 3;
/**
 * SOC-1: the server copy (`GET|PUT /api/me/profile/pins`) when signed in to a Worker that has it. The
 * server checks "earned", duplicates and the limit, and is the value every device sees; this device's
 * copy is only the first paint / the fallback for an older Worker (404) or no connection.
 */
export type RemotePins = { load(): Promise<string[]>; save(ids: string[]): Promise<string[]> };
export function usePinnedAchievements(earned: string[], store: PinStore = localPinStore, remote?: RemotePins | null) {
  const [pins, setPins] = useState(store.load);
  const [synced, setSynced] = useState(false);
  const [error, setError] = useState("");
  const live = useRef(remote);
  live.current = remote;
  useEffect(() => {
    if (!remote) return void setSynced(false);
    let alive = true;
    remote
      .load()
      .then((ids) => {
        if (!alive) return;
        setPins(ids);
        store.save(ids);
        setSynced(true);
      })
      .catch(() => alive && setSynced(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!remote]);
  const valid = pins.filter((id) => earned.includes(id));
  const toggle = (id: string) => {
    const next = valid.includes(id) ? valid.filter((x) => x !== id) : [...valid, id].slice(-MAX_PINS);
    const before = valid;
    setPins(next);
    store.save(next);
    setError("");
    if (live.current && synced)
      live.current.save(next).then(
        (saved) => (setPins(saved), store.save(saved)),
        (e: Error) => (setPins(before), store.save(before), setError(e.message || tr("대표 업적을 저장하지 못했어요."))),
      );
  };
  return { pins: valid, toggle, synced, error };
}

const GROUP_LABEL: Record<string, string> = live(() => ({ cumulative: tr("누적"), skill: tr("실력"), luck: tr("행운"), collection: tr("수집"), special: tr("특별") }));

/** 대표 업적 as icon tiles (header of the profile and the achievements card). Read-only. */
export function PinnedAchievements({ pins, compact = false }: { pins: string[]; compact?: boolean }) {
  if (compact && pins.length === 0) return null;
  return (
    <ol className={"profile-pins" + (compact ? " compact" : "")} aria-label={tr("대표 업적")}>
      {Array.from({ length: compact ? pins.length : MAX_PINS }, (_, i) => {
        const a = pins[i] ? achievementById(pins[i]) : null;
        if (!a) return <li key={i} className="empty"><span>{tr("비어 있음")}</span></li>;
        const Icon = achievementIcon(a.id);
        return (
          <li key={a.id} className={"filled group-" + a.group}>
            <span className="profile-pin-icon" aria-hidden="true"><Icon size={compact ? 14 : 20} /></span>
            <span className="profile-pin-label">{a.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * 업적 (PROFILE, D-267): overall progress, progress per group and the 3 대표 업적. Choosing them belongs to
 * the 업적 page (achievements track); until that page has its picker the old editor stays here, folded.
 */
export function Achievements({ earned, pins, toggle, synced = false, error = "" }: { earned: string[]; pins: string[]; toggle: (id: string) => void; synced?: boolean; error?: string }) {
  const list = earned.map((id) => achievementById(id)).filter((a): a is NonNullable<typeof a> => !!a);
  const shown = ACHIEVEMENTS.filter((a) => !a.hidden || earned.includes(a.id));
  const done = shown.filter((a) => earned.includes(a.id)).length;
  const groups = (["cumulative", "skill", "luck", "collection", "special"] as const).map((g) => {
    const all = shown.filter((a) => a.group === g);
    return { g, total: all.length, have: all.filter((a) => earned.includes(a.id)).length };
  }).filter((r) => r.total > 0); // 특별 업적은 달성해야 보이므로, 달성 전에는 그룹도 숨긴다
  return (
    <section className="profile-card profile-achievements" aria-label={tr("업적")}>
      <h2><Award size={17} aria-hidden="true" /> {tr("업적")} <a className="text-button profile-more" href="#achievements">{tr("업적 전체 보기")} <ChevronRight size={14} aria-hidden="true" /></a></h2>
      <p className="profile-total"><b>{done}</b> / {shown.length} {tr("달성")}</p>
      <span className="profile-progress" role="progressbar" aria-label={tr("업적 달성률")} aria-valuemin={0} aria-valuemax={shown.length} aria-valuenow={done}><i style={{ width: `${shown.length ? (done / shown.length) * 100 : 0}%` }} /></span>
      <ul className="profile-ach-groups">
        {groups.map((r) => <li key={r.g}><span>{GROUP_LABEL[r.g]}</span><b>{r.have}<small>/{r.total}</small></b></li>)}
      </ul>
      <h3>{tr("대표 업적")} <small className="profile-fine">{pins.length}/{MAX_PINS}{synced ? "" : ` · ${tr("이 기기에 저장")}`}</small></h3>
      {error && <p className="error-message" role="alert">{error}</p>}
      <PinnedAchievements pins={pins} />
      {list.length === 0 ? <p className="profile-empty">{tr("달성한 업적이 아직 없어요. 경기를 끝내면 업적이 쌓여요.")}</p> : (
        <details className="profile-pin-editor">
          <summary>{tr("대표 업적 고르기")}</summary>
          <ol className="pin-slots" aria-label={tr("대표 업적 슬롯")}>
            {Array.from({ length: MAX_PINS }, (_, i) => {
              const a = pins[i] ? achievementById(pins[i]) : null;
              return (
                <li key={i} className={a ? "filled" : "empty"}>
                  {a ? (
                    <button type="button" onClick={() => toggle(a.id)} aria-label={tr("{label} 대표 해제", { label: a.label })}><Pin size={13} aria-hidden="true" /> <span>{a.label}</span><X size={13} aria-hidden="true" /></button>
                  ) : <span>{tr("비어 있음")}</span>}
                </li>
              );
            })}
          </ol>
          <ul className="profile-badges">
            {list.map((a) => {
              const Icon = achievementIcon(a.id);
              return (
                <li key={a.id}>
                  <button type="button" className={"profile-badge" + (pins.includes(a.id) ? " pinned" : "")} aria-pressed={pins.includes(a.id)} onClick={() => toggle(a.id)}>
                    <Icon size={14} aria-hidden="true" /> {a.label} {pins.includes(a.id) && <Pin size={12} aria-label={tr("대표")} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

const SLOT_LABEL: Partial<Record<ItemCategory, string>> = live(() => ({ dice: tr("주사위"), board: tr("보드판"), profile: tr("프로필"), bubble: tr("말풍선"), nameFx: tr("닉네임 효과"), fx: tr("특수 연출"), title: tr("칭호") }));
/** Slots that have a picture; the others (말풍선·닉네임 효과·특수 연출·칭호) are said by name. */
const PICTURED: ItemCategory[] = ["dice", "board", "profile"];
const COLLECT: ItemCategory[] = ["dice", "board", "emote", "bubble", "profile", "nameFx", "fx", "title"];
const CATEGORY_LABEL: Record<ItemCategory, string> = live(() => ({ dice: tr("주사위"), board: tr("보드판"), emote: tr("이모티콘"), chat: tr("채팅"), bubble: tr("말풍선"), profile: tr("프로필"), nameFx: tr("닉네임"), fx: tr("특수 연출"), title: tr("칭호") }));

export function EquippedLooks({ look, signedIn }: { look: PublicLook; signedIn: boolean }) {
  const lvOf = (slot: string) => (look as Record<string, unknown>)[slot + "Lv"] as number | undefined;
  const slots = (Object.keys(SLOT_LABEL) as ItemCategory[]).map((slot) => {
    const id = (look as Record<string, unknown>)[slot] as string;
    const item = itemById(id);
    return { slot, name: item?.name ?? tr("기본"), lv: lvOf(slot) ?? 1, max: item?.maxLevel ?? 1, basic: !item || item.acquisition === "default", tier: item?.tier, item };
  });
  return (
    <section className="profile-card profile-equipped" aria-label={tr("장착 중인 꾸미기")}>
      <h2><Sparkles size={17} aria-hidden="true" /> {tr("장착 중")} <a className="text-button profile-more" href={signedIn ? "#inventory" : "#shop"}>{signedIn ? tr("인벤토리에서 바꾸기") : tr("상점 둘러보기")} <ChevronRight size={14} aria-hidden="true" /></a></h2>
      <dl className="profile-slots">
        {slots.map((s) => (
          <div key={s.slot} className={(PICTURED.includes(s.slot) ? "pictured " : "") + (s.basic ? "basic " : "") + (s.tier ? "tier-" + s.tier : "")}>
            <dt>{SLOT_LABEL[s.slot]}</dt>
            <dd>
              {PICTURED.includes(s.slot) && <span className="slot-art" aria-hidden="true">{s.item && <ItemThumb item={s.item} level={s.lv} size={64} />}</span>}
              <span className="slot-name">{s.name}</span>
              {s.max > 1 && (
                <span className="lv-pips" role="img" aria-label={tr("강화 {lv}단계 / 최대 {max}단계", { lv: s.lv, max: s.max })}>
                  {Array.from({ length: s.max }, (_, i) => <i key={i} className={i < s.lv ? "on" : ""} />)}<small>Lv.{s.lv}</small>
                </span>
              )}
            </dd>
          </div>
        ))}
        <div className="slot-emotes">
          <dt>{tr("이모티콘")}</dt>
          <dd>{look.emotes.length === 0 ? "—" : look.emotes.map((e) => {
            const item = itemById(e.id);
            return item && <span key={e.id} title={item.name}><ItemThumb item={item} level={e.lv} size={40} /><span className="sr-only">{item.name}</span></span>;
          })}</dd>
        </div>
      </dl>
    </section>
  );
}

/** Themes shown before "전체 보기": two rows on a PC. The rest is mostly untouched themes, each with its own set of pictures to draw. */
const THEMES_SHOWN = 6;

export function CollectionProgress({ snapshot }: { snapshot: Snapshot | null }) {
  const [allThemes, setAllThemes] = useState(false);
  const owned = new Set(snapshot?.inventory.map((i) => i.id) ?? []);
  const rows = COLLECT.map((cat) => {
    // off-sale items count only for their owners (SOCIAL-CATALOG-FINAL): the total is what can be obtained today
    const all = ITEMS.filter((i) => i.category === cat && i.acquisition !== "default" && !i.retired && (isOnSale(i) || owned.has(i.id)));
    return { cat, total: all.length, have: all.filter((i) => owned.has(i.id)).length };
  });
  const total = rows.reduce((a, r) => a + r.total, 0), have = rows.reduce((a, r) => a + r.have, 0);
  const upgraded = (snapshot?.inventory ?? []).filter((i) => i.level > 1).length;
  const maxed = (snapshot?.inventory ?? []).filter((i) => { const it = itemById(i.id); return !!it && it.maxLevel > 1 && i.level >= it.maxLevel; }).length;
  // Most collected first; untouched themes last, in the catalogue order.
  const themes = COLLECTIONS.map((c, i) => ({ c, i, p: collectionProgress(c, owned), items: collectionItems(c, owned) }))
    .sort((x, y) => (y.p.total ? y.p.have / y.p.total : 0) - (x.p.total ? x.p.have / x.p.total : 0) || x.i - y.i);
  return (
    <section className="profile-card profile-collection" aria-label={tr("수집 현황")}>
      <h2><LayoutGrid size={17} aria-hidden="true" /> {tr("수집 현황")} {!snapshot && <small>{tr("로그인 필요")}</small>}</h2>
      {!snapshot ? <p className="profile-empty">{tr("로그인하면 보유한 꾸미기 아이템과 수집률이 보여요.")}</p> : (
        <>
          <p className="profile-own-summary" aria-label={tr("보유 요약")}>
            <span className="profile-total"><b>{have}</b> / {total}</span>
            <span><b>{upgraded}</b>{tr("개 강화")}</span>
            <span><b>{maxed}</b>{tr("개 최대 강화")}</span>
          </p>
          <span className="profile-progress" aria-hidden="true"><i style={{ width: `${total ? (have / total) * 100 : 0}%` }} /></span>
          <ul className="profile-collect">
            {rows.map((r) => (
              <li key={r.cat}>
                <span>{CATEGORY_LABEL[r.cat]}</span>
                <span className="profile-collect-bar" role="img" aria-label={`${CATEGORY_LABEL[r.cat]} ${r.have}/${r.total}`}><i style={{ width: `${r.total ? (r.have / r.total) * 100 : 0}%` }} /></span>
                <span className="profile-collect-n">{r.have}/{r.total}</span>
              </li>
            ))}
          </ul>
          <h3>{tr("테마 컬렉션")} <small className="profile-fine">{themes.filter((t) => t.p.have === t.p.total).length}/{themes.length} {tr("완성")}</small></h3>
          <ul className="profile-themes">
            {(allThemes ? themes : themes.slice(0, THEMES_SHOWN)).map(({ c, p, items }) => (
              <li key={c.id} className={"profile-theme" + (p.have === p.total ? " complete" : p.have ? "" : " empty")} style={{ "--col": c.color } as React.CSSProperties}>
                <div className="profile-theme-head">
                  <strong>{c.name}</strong>
                  {p.have === p.total ? <span className="profile-theme-done"><Check size={12} aria-hidden="true" /> {tr("완성")}</span> : <small>{p.have}/{p.total}</small>}
                </div>
                <span className="profile-progress theme" role="progressbar" aria-label={tr("{name} 컬렉션 수집률", { name: c.name })} aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.have}><i style={{ width: `${p.total ? (p.have / p.total) * 100 : 0}%` }} /></span>
                <ul className="profile-theme-items" aria-label={tr("{name} 컬렉션 아이템", { name: c.name })}>
                  {items.map((it) => (
                    <li key={it.id} className={owned.has(it.id) ? "owned" : "missing"} title={`${it.name}${owned.has(it.id) ? "" : tr(" (미보유)")}`}>
                      <ItemThumb item={it} size={40} />
                      <span className="sr-only">{it.name} {owned.has(it.id) ? tr("보유") : tr("미보유")}</span>
                    </li>
                  ))}
                </ul>
                {p.synergyReady && <small className="profile-theme-synergy"><Sparkles size={11} aria-hidden="true" /> {tr("시너지 사용 가능")}</small>}
              </li>
            ))}
          </ul>
          {themes.length > THEMES_SHOWN && (
            <button type="button" className="secondary profile-themes-all" aria-expanded={allThemes} onClick={() => setAllThemes(!allThemes)}>{allThemes ? tr("접기") : tr("전체 보기")}</button>
          )}
        </>
      )}
    </section>
  );
}
