import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CircleHelp, History, Puzzle, Share2, Swords, Trophy, Users } from "lucide-react";
import { t } from "../i18n";
import { useCoach } from "../ui/Coach";
import "../ui/coach.css";
import { DailyTutorial } from "./DailyTutorial";
import { isVisibility, type Visibility } from "./ranking";
import { serverFeatures } from "../online/client";
import { useNickname } from "../identity/display-name";
import { archiveDates, sharedDailyDate } from "./calendar";
import { archiveDriver, saveArchiveResult } from "./archive";
import * as api from "./client";
import type { DailyView } from "./game";
import DailyGame, { type Driver } from "./DailyGame";
import { DailyArchive } from "./DailyArchive";
import DailyPuzzles from "./DailyPuzzles";
import { DailyShareButton } from "./DailyShare";
import { challengeDriver, challengeLabel, challengeOutcome, challengeShareText, challengeUrl, newChallengeId, parseChallenge } from "./challenge";
import { copyText, shareStatName } from "../share/image-share";
import { trackFeature } from "../analytics/play-stats";
import { LEVEL_LABELS, type PuzzleLevel } from "./puzzles/types";
import { AI_REFERENCE_SCORE } from "./DailyProfileStats";
import "./daily.css";

/**
 * 오늘의 요트 · 오늘의 전략 퍼즐 (LIVE-1). An independent page at `#daily`. It shows nothing unless the
 * server reports `features.daily` (production: off). Placing its cards on the home lobby and in the
 * common navigation is left to the shell owner (01): `DailyHomeCards` is exported for that.
 */
type ChallengeRun = { id: string; target: number | null; nonce: number };
type Screen = { kind: "home" } | { kind: "game"; driver: Driver; initial: Pick<api.AttemptView, "status" | "ranked" | "state">; challenge?: ChallengeRun } | { kind: "puzzles"; date: string; closed: boolean } | { kind: "archive" };

const commitKey = "yachtlab-daily-commitments";
function rememberCommitment(date: string, c: string) {
  try {
    const m = JSON.parse(localStorage.getItem(commitKey) ?? "{}") as Record<string, string>;
    if (m[date] === c) return;
    m[date] = c;
    const recent = Object.fromEntries(Object.entries(m).sort().slice(-60));
    localStorage.setItem(commitKey, JSON.stringify(recent));
  } catch {
    /* ignore */
  }
}
function knownCommitment(date: string): string | null {
  try {
    return (JSON.parse(localStorage.getItem(commitKey) ?? "{}") as Record<string, string>)[date] ?? null;
  } catch {
    return null;
  }
}

function useCountdown(to: number | null, skew: number) {
  const [now, setNow] = useState(Date.now() + skew);
  useEffect(() => {
    setNow(Date.now() + skew);
    const t = setInterval(() => setNow(Date.now() + skew), 30_000);
    return () => clearInterval(t);
  }, [skew]);
  if (!to) return "";
  const left = Math.max(0, to - now);
  return `${Math.floor(left / 3600_000)}시간 ${Math.floor((left % 3600_000) / 60_000)}분`;
}

export default function DailyPage({ server, go }: { server: string | null; go: (route: "profile" | "home") => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    if (!server) return setEnabled(false);
    void serverFeatures(server).then((f) => setEnabled(!!(f as { daily?: boolean }).daily));
  }, [server]);
  if (!server || enabled === false)
    return (
      <section className="econ-page daily-page" aria-labelledby="daily-title">
        <h1 id="daily-title">오늘의 요트</h1>
        <p className="econ-note">오늘의 요트와 오늘의 퍼즐은 준비 중이에요.</p>
        <button className="secondary" onClick={() => go("home")}>홈으로</button>
      </section>
    );
  if (enabled === null) return <p className="econ-note" role="status">불러오는 중…</p>;
  return <DailyHub server={server} go={go} />;
}

function DailyHub({ server, go }: { server: string; go: (route: "profile" | "home") => void }) {
  const nickname = useNickname();
  const [today, setToday] = useState<api.Today | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [officialDone, setOfficialDone] = useState<DailyView | null>(null);
  const member = api.signedIn();
  // X06b: a friend's challenge link (?ch=…&t=…) — opened without signing in, played in this browser, nothing recorded.
  const challengeLink = useMemo(() => parseChallenge(location.search), []);
  const [inviteClosed, setInviteClosed] = useState(false);
  const [challengeDone, setChallengeDone] = useState<DailyView | null>(null);
  const reload = () => setTick((n) => n + 1);
  // DAILY-TUTORIAL-1: opens once on the first visit and from the 사용법 button / settings help. A friend's shared-result
  // link keeps its own purpose (the challenge named in the link), so it never opens the guide by itself.
  const sharedLink = useMemo(() => !!sharedDailyDate(location.search), []);
  const tour = useCoach("daily", !!today && !sharedLink);
  useEffect(() => {
    api.today(server).then((t) => {
      setToday(t);
      rememberCommitment(t.date, t.commitment);
    }).catch((e: Error) => setError(e.message));
  }, [server, tick, member]);
  // Server clock (date boundaries are decided there): the device clock may be wrong or in another zone.
  const skew = today ? today.now - Date.now() : 0;
  const countdown = useCountdown(today ? Date.parse(today.nextDate + "T00:00:00+09:00") : null, skew);

  const serverDriver = (date: string, mode: api.Mode): Driver => ({ mode, date, step: (seq, step) => api.play(server, date, mode, seq, step) });
  const openOfficial = async (mode: api.Mode) => {
    if (!today) return;
    setError("");
    try {
      const r = await api.start(server, today.date, mode);
      setScreen({ kind: "game", driver: serverDriver(today.date, mode), initial: r.attempt });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const openArchive = async (date: string) => {
    setError("");
    try {
      const r = await api.reveal(server, date);
      const driver = archiveDriver(date, r.key, knownCommitment(date) ?? r.commitment);
      setScreen({ kind: "game", initial: { status: "playing", ranked: false, state: driver.view() }, driver: { mode: "archive", date, step: async (_seq, step) => ({ attempt: { status: "playing", ranked: false, state: driver.step(step) } }) } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const startChallenge = (id: string, target: number | null) => {
    const run = challengeDriver(id);
    const nonce = Date.now();
    setError("");
    setChallengeDone(null);
    setInviteClosed(true);
    setScreen({
      kind: "game", challenge: { id, target, nonce }, initial: { status: "playing", ranked: false, state: run.view() },
      driver: { mode: "challenge", date: challengeLabel(id), step: async (_seq, step) => ({ attempt: { status: "playing", ranked: false, state: run.step(step) } }) },
    });
  };
  const finished = (driver: Driver, v: DailyView) => {
    if (driver.mode === "archive") saveArchiveResult({ date: driver.date, score: v.score, at: Date.now() });
    if (driver.mode === "official") setOfficialDone(v);
    if (driver.mode === "challenge") setChallengeDone(v);
  };

  if (screen.kind === "game")
    return (
      <>
        <DailyGame key={screen.driver.mode + screen.driver.date + screen.initial.state.seq + (screen.challenge?.nonce ?? "")} driver={screen.driver} initial={screen.initial} name={nickname || "나"}
          onFinished={(v) => finished(screen.driver, v)} onExit={() => { setScreen({ kind: "home" }); setOfficialDone(null); reload(); }} />
        {screen.challenge && challengeDone && (
          <ChallengeAfter run={screen.challenge} view={challengeDone} onRetry={() => startChallenge(screen.challenge!.id, screen.challenge!.target)} onNew={() => startChallenge(newChallengeId(), null)} />
        )}
        {screen.driver.mode === "official" && (officialDone || screen.initial.state.done) && (
          <OfficialAfter server={server} date={screen.driver.date} view={officialDone ?? screen.initial.state} ranked={screen.initial.ranked} onPractice={() => { setOfficialDone(null); void openOfficial("practice"); }} />
        )}
      </>
    );
  if (screen.kind === "archive")
    return (
      <DailyArchive now={Date.now() + skew} onBack={() => setScreen({ kind: "home" })} onPlay={(d) => void openArchive(d)} onPuzzles={(d) => setScreen({ kind: "puzzles", date: d, closed: true })} />
    );
  if (screen.kind === "puzzles") return <DailyPuzzles server={server} date={screen.date} closed={screen.closed} onBack={() => { setScreen({ kind: "home" }); reload(); }} onAnswered={reload} />;

  return (
    <section className="econ-page daily-page" aria-labelledby="daily-title">
      <div className="econ-head">
        <h1 id="daily-title"><CalendarDays size={22} aria-hidden="true" /> 오늘의 요트</h1>
        {today && <span className="daily-date">{today.date} · {t("daily.home.next", { time: countdown })}</span>}
        {today && <button type="button" className="text-button items-help" onClick={tour.start}><CircleHelp size={16} aria-hidden="true" /> {t("dt.button")}</button>}
      </div>
      {tour.open && <DailyTutorial rewards={today?.rewards ?? null} ranking={!!today?.ranking} onClose={tour.close} />}
      {error && <p role="alert" className="error">{error}</p>}
      {challengeLink && !inviteClosed && <ChallengeInvite target={challengeLink.target} onStart={() => startChallenge(challengeLink.id, challengeLink.target)} onClose={() => setInviteClosed(true)} />}
      {!today ? <p className="econ-note" role="status">불러오는 중…</p> : (
        <>
          <SharedChallenge today={today.date} now={Date.now() + skew} member={member} onPlay={(d) => void openArchive(d)} />
          <DailyHomeCards today={today} member={member} onOfficial={() => void openOfficial("official")} onPractice={() => void openOfficial("practice")} onExtra={(m) => void openOfficial(m)} onPuzzles={() => setScreen({ kind: "puzzles", date: today.date, closed: false })} onSignIn={() => go("profile")} onChallenge={() => startChallenge(newChallengeId(), null)} />
          {today.ranking && <RankingPanel server={server} date={today.date} member={member} extras={!!today.extras} visibility={today.me?.visibility ?? null} onVisibility={reload} reloadKey={today.me?.official?.status ?? ""} />}
          <button type="button" className="text-button daily-archive-link" onClick={() => setScreen({ kind: "archive" })}><History size={15} aria-hidden="true" /> {t("daily.home.past")}</button>
        </>
      )}
    </section>
  );
}

/** DAILY-2: a friend's result link names a day. Today's day is the card below; a closed day replays in this browser (no ranking, no request per step). */
function SharedChallenge({ today, now, member, onPlay }: { today: string; now: number; member: boolean; onPlay: (date: string) => void }) {
  const [dismissed, setDismissed] = useState(false);
  const date = useMemo(() => sharedDailyDate(location.search), []);
  if (!date || dismissed || date > today) return null;
  const isToday = date === today;
  // GROWTH-FIRST X06a: today's dice stay secret until the day closes, and the official run needs a sign-in. A visitor who is not
  // signed in could meet a wall right at the friend's link, so the last closed day (public key, plays in this browser) is one tap away.
  const taste = isToday && !member ? archiveDates(now, 1)[0] ?? null : null;
  return (
    <aside className="daily-shared" role="note">
      <p>친구가 {date.slice(5).replace("-", "/")} 오늘의 요트 결과를 공유했어요. {isToday ? (taste ? "오늘의 도전은 로그인하면 같은 주사위로 겨룰 수 있어요. 가입 없이 어제의 도전부터 해볼 수 있어요." : "아래 오늘의 도전에서 같은 주사위로 겨뤄 보세요.") : "그날의 같은 주사위로 지금 다시 해볼 수 있어요."}</p>
      <div className="daily-card-actions">
        {!isToday && <button className="primary" onClick={() => onPlay(date)}>그날의 도전 해보기</button>}
        {taste && <button className="primary" onClick={() => onPlay(taste)}>어제의 도전 해보기</button>}
        <button className="secondary" onClick={() => setDismissed(true)}>닫기</button>
      </div>
    </aside>
  );
}

/** Home cards: 오늘의 도전 and 오늘의 퍼즐 (exported for the shell owner to place on the lobby). */
export function DailyHomeCards({ today, member, onOfficial, onPractice, onExtra, onPuzzles, onSignIn, onChallenge }: { today: api.Today; member: boolean; onOfficial: () => void; onPractice: () => void; onExtra?: (mode: "extra1" | "extra2") => void; onPuzzles: () => void; onSignIn: () => void; onChallenge?: () => void }) {
  const o = today.me?.official ?? null;
  const solved = today.me?.puzzleResults ?? [];
  const reward = today.rewards?.enabled ? today.rewards : null;
  const puzzlesDone = solved.length >= today.puzzles.length && today.puzzles.length > 0;
  // Both cards share one skeleton (head, body, foot) so titles, dividers and the bottom buttons line up in the grid.
  return (
    <div className="daily-cards">
      <article className={"daily-card" + (o?.status === "finished" ? " is-done" : "")} aria-labelledby="daily-card-yacht">
        <header className="daily-card-head">
          <h2 id="daily-card-yacht"><Trophy size={18} aria-hidden="true" /> {t("daily.home.challenge")}</h2>
          <p>{t("daily.home.challengeDesc")}</p>
        </header>
        <div className="daily-card-body">
          {reward?.challenge && (
            <p className="daily-allclear">{today.extras
              ? t("daily.home.rewardRanked", { official: reward.challenge.official, extra1: reward.challenge.extra1, extra2: reward.challenge.extra2, max: reward.challenge.official + reward.challenge.extra1 + reward.challenge.extra2 })
              : t("daily.home.rewardPlain", { n: reward.challenge.official })}</p>
          )}
          {member && o && o.status !== "playing" && (
            <>
              <p className="daily-score"><strong>{o.state.score}</strong>점 <span className="daily-badge daily-badge-official">{o.status === "finished" ? "공식 기록" : "시간 종료"}</span></p>
              <div className="daily-card-actions">
                {o.status === "finished" && <DailyShareButton input={{ date: today.date, score: o.state.score, card: o.state.card }} />}
                <button className="secondary" disabled={!today.me?.practiceLeft} onClick={onPractice}>같은 주사위로 연습 ({today.me?.practiceLeft ?? 0}회 남음)</button>
              </div>
              {today.extras && onExtra && <ExtraAttempts today={today} onExtra={onExtra} />}
            </>
          )}
        </div>
        <footer className="daily-card-foot">
          {!member ? <button className="primary" onClick={onSignIn}>로그인하고 도전하기</button>
            : !o ? <button className="primary" onClick={onOfficial}>공식 도전 시작</button>
            : o.status === "playing" ? <button className="primary" onClick={onOfficial}>이어서 하기 · 라운드 {Math.min(12, o.state.round)}</button>
            : <button className="primary" onClick={onOfficial}>{t("daily.home.viewResult")}</button>}
        </footer>
      </article>
      <article className="daily-card" aria-labelledby="daily-card-puzzle">
        <header className="daily-card-head">
          <h2 id="daily-card-puzzle"><Puzzle size={18} aria-hidden="true" /> {t("daily.home.puzzle")}</h2>
          <p>{t("daily.home.puzzleDesc")}</p>
        </header>
        <div className="daily-card-body">
          <ul className="daily-puzzle-list">
            {today.puzzles.map((p) => {
              const r = solved.find((x) => x.puzzleId === p.id);
              const coin = reward ? ` · ${reward[p.level as PuzzleLevel]}코인` : "";
              const same = today.puzzles.filter((x) => x.level === p.level);
              const twin = same.length > 1 ? ` ${same.indexOf(p) + 1}` : "";
              return <li key={p.id} className={r ? (r.correct ? "ok" : "no") : ""}>{LEVEL_LABELS[p.level as PuzzleLevel]}{twin}{coin}{r ? (r.correct ? " ✓ 클리어" : " ✗ 오답") : ""}</li>;
            })}
          </ul>
          {reward && today.puzzles.length > 0 && (
            <p className="daily-allclear">전체 클리어 {solved.filter((x) => x.correct).length}/{today.puzzles.length} · 보너스 +{reward.allClear}코인</p>
          )}
        </div>
        <footer className="daily-card-foot">
          <button className="primary" disabled={!today.puzzles.length} onClick={onPuzzles}>{puzzlesDone ? t("daily.home.viewResult") : solved.length > 0 ? t("daily.home.puzzleContinue") : "퍼즐 풀기"}</button>
        </footer>
      </article>
      {onChallenge && (
        <article className="daily-card daily-challenge" aria-labelledby="daily-card-challenge">
          <header className="daily-card-head">
            <h2 id="daily-card-challenge"><Swords size={18} aria-hidden="true" /> 같은 주사위로 겨루기</h2>
            <p>가입 없이 바로 해요</p>
          </header>
          <div className="daily-card-body">
            <p>한 판 하고 점수를 링크로 보내면, 친구가 같은 주사위로 도전해요. 기록은 남지 않아요.</p>
          </div>
          <footer className="daily-card-foot"><button className="primary" onClick={onChallenge}>도전장 만들기</button></footer>
        </article>
      )}
    </div>
  );
}

/** DAILY-2 (C안): up to two extra attempts after the official one. They only raise the "best" board; the first board keeps the official result. */
function ExtraAttempts({ today, onExtra }: { today: api.Today; onExtra: (mode: "extra1" | "extra2") => void }) {
  const e1 = today.me?.extra1 ?? null, e2 = today.me?.extra2 ?? null;
  const row = (mode: "extra1" | "extra2", a: api.AttemptView | null, n: number, ready: boolean) => (
    <li key={mode}>
      <span>추가 도전 {n}</span>
      {a?.status === "finished" ? <strong>{a.state.score}점</strong>
        : <button className="secondary" disabled={!ready} onClick={() => onExtra(mode)}>{a?.status === "playing" ? `이어서 하기 · 라운드 ${Math.min(12, a.state.round)}` : "시작"}</button>}
    </li>
  );
  const done1 = !!e1 && e1.status !== "playing";
  return (
    <ul className="daily-extras" aria-label="추가 도전">
      {row("extra1", e1, 1, true)}
      {row("extra2", e2, 2, done1)}
    </ul>
  );
}

/** DAILY-2 (C안): the two boards of the day — 첫 도전 (first official result) and 최고 기록 (best of official + extras). */
function RankingPanel({ server, date, member, extras, visibility, onVisibility, reloadKey }: { server: string; date: string; member: boolean; extras: boolean; visibility: Visibility | null; onVisibility: () => void; reloadKey: string }) {
  const [kind, setKind] = useState<api.BoardKind>("first");
  const [tab, setTab] = useState<"all" | "friends">("all");
  const [page, setPage] = useState<api.RankingPage | null>(null);
  const [friends, setFriends] = useState<api.FriendsRanking | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    if (tab === "all") api.ranking(server, date, kind, 0, 10).then(setPage).catch((e: Error) => setError(e.message));
    else api.friendsRanking(server, date, kind).then(setFriends).catch((e: Error) => setError(e.message));
  }, [server, date, kind, tab, reloadKey]);
  const more = () => page && api.ranking(server, date, kind, page.offset + page.limit, page.limit).then((next) => setPage({ ...next, entries: [...page.entries, ...next.entries], offset: next.offset }));
  const rows = tab === "all" ? page?.entries ?? [] : friends?.entries ?? [];
  return (
    <section className="daily-ranking" aria-labelledby="daily-ranking-title">
      <div className="econ-head">
        <h2 id="daily-ranking-title"><Users size={18} aria-hidden="true" /> 오늘의 순위</h2>
        {extras && (
          <div role="tablist" aria-label="순위 종류" className="ui-tabs">
            <button role="tab" aria-selected={kind === "first"} className={kind === "first" ? "active" : ""} onClick={() => setKind("first")}>첫 도전</button>
            <button role="tab" aria-selected={kind === "best"} className={kind === "best" ? "active" : ""} onClick={() => setKind("best")}>최고 기록</button>
          </div>
        )}
        <div role="tablist" aria-label="순위 범위" className="ui-tabs">
          <button role="tab" aria-selected={tab === "all"} className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>전체</button>
          <button role="tab" aria-selected={tab === "friends"} className={tab === "friends" ? "active" : ""} disabled={!member} onClick={() => setTab("friends")}>친구</button>
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {tab === "all" && page?.me && <p className="daily-me-rank">내 순위 {page.me.rank}위 / {page.total}명 · {page.me.score}점</p>}
      {tab === "all" && member && page && !page.me && <p className="econ-note">공식 도전을 마치면 내 순위가 표시돼요.</p>}
      {rows.length ? (
        <ol className="daily-rank-list">
          {rows.map((e, i) => (
            <li key={i + e.nickname + e.finishedAt} className={e.me ? "me" : ""}>
              <span className="rank">{e.rank}</span>
              <span className="name">{e.nickname}{e.yacht ? " ⭐" : ""}</span>
              <span className="score">{e.score}점</span>
              {"globalRank" in e && <small>전체 {(e as { globalRank: number }).globalRank}위</small>}
            </li>
          ))}
        </ol>
      ) : <p className="econ-note">{tab === "friends" ? "오늘 도전한 친구가 아직 없어요." : "아직 기록이 없어요. 첫 기록을 남겨 보세요."}</p>}
      {tab === "all" && page && page.offset + page.limit < page.total && <button className="secondary" onClick={() => void more()}>더 보기</button>}
      <p className="daily-rank-note">{kind === "first" ? "첫 공식 도전의 점수예요." : "공식 도전과 추가 도전 중 가장 높은 점수예요."} 같은 점수는 같은 순위이고, 순위에 따른 보상은 없어요.</p>
      {member && visibility && (
        <label className="daily-visibility">내 기록 공개 범위
          <select value={visibility} onChange={(e) => isVisibility(e.target.value) && api.setVisibility(server, e.target.value).then(onVisibility)}>
            <option value="public">전체 공개</option>
            <option value="friends">친구에게만</option>
            <option value="private">나만 보기</option>
          </select>
        </label>
      )}
    </section>
  );
}

/**
 * D-141: an AI reference score for the player's own comparison only (not a ranking, no rewards by score).
 * DP Expert's average on the daily dice (LIVE-1 measurement over 200 days: 191.98).
 */
export { AI_REFERENCE_SCORE };

/** Shown under a finished official game: server score, AI reference (personal), share, practice. */
/** X06b: a friend's challenge link. The same dice for everyone who opens it, no sign-in, nothing recorded. */
function ChallengeInvite({ target, onStart, onClose }: { target: number | null; onStart: () => void; onClose: () => void }) {
  return (
    <aside className="daily-shared daily-challenge" role="note" aria-label="친구의 도전장">
      <p>{target === null ? "친구가 도전장을 보냈어요." : `친구가 ${target}점으로 도전장을 보냈어요.`} 같은 주사위로 가입 없이 겨뤄 보세요.</p>
      <div className="daily-card-actions">
        <button className="primary" onClick={onStart}><Swords size={16} aria-hidden="true" /> 도전 시작</button>
        <button className="secondary" onClick={onClose}>닫기</button>
      </div>
    </aside>
  );
}

function ChallengeAfter({ run, view, onRetry, onNew }: { run: ChallengeRun; view: DailyView; onRetry: () => void; onNew: () => void }) {
  const [note, setNote] = useState("");
  const box = useRef<HTMLElement | null>(null);
  // the result sits under the game: bring it into view so the send button is the first thing seen
  useEffect(() => { box.current?.scrollIntoView({ block: "center" }); }, []);
  const outcome = challengeOutcome(view.score, run.target);
  // X06c: the expected-score DP strategy on the same dice, computed here after the game (its table loads on demand; no result, no error shown if it cannot)
  const [ai, setAi] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    setAi(null);
    import("./challenge-ai").then((m) => m.challengeAiScore(run.id)).then((n) => { if (live) setAi(n); }).catch(() => undefined);
    return () => { live = false; };
  }, [run.id, run.nonce]);
  const send = async () => {
    const text = challengeShareText(view.score, run.target, challengeUrl(run.id, view.score));
    const nav = navigator as Navigator & { share?: (data: { text: string }) => Promise<void> };
    if (typeof nav.share === "function") {
      try {
        await nav.share({ text });
        trackFeature(shareStatName("share", true));
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    const ok = await copyText(text);
    trackFeature(shareStatName("copy", ok));
    setNote(ok ? "도전장 링크를 복사했어요. 친구에게 붙여넣어 보내세요." : "복사하지 못했어요. 주소창의 링크를 직접 복사해 주세요.");
  };
  return (
    <section ref={box} className="daily-after daily-challenge-after" aria-label="도전장 결과">
      <p><strong>{view.score}점</strong>{run.target !== null && <> · 친구 {run.target}점 {outcome === "win" ? "이겼어요" : outcome === "lose" ? "졌어요" : "동점이에요"}</>}</p>
      {ai !== null && <p className="daily-challenge-ai" aria-live="polite">{t(view.score > ai ? "daily.challenge.aiWin" : view.score === ai ? "daily.challenge.aiDraw" : "daily.challenge.aiLose", { ai })}</p>}
      <button className="primary" onClick={() => void send()}><Share2 size={16} aria-hidden="true" /> {run.target === null ? "친구에게 도전장 보내기" : "친구에게 다시 도전장 보내기"}</button>
      <button className="secondary" onClick={onRetry}>같은 주사위로 다시</button>
      <button className="secondary" onClick={onNew}>새 도전장</button>
      {note && <p className="daily-rank-note" role="status">{note}</p>}
    </section>
  );
}

function OfficialAfter({ server, date, view, ranked, onPractice }: { server: string; date: string; view: DailyView; ranked: boolean; onPractice: () => void }) {
  const [rank, setRank] = useState<api.RankingPage | null>(null);
  const [rankingOn, setRankingOn] = useState(false);
  useEffect(() => {
    let live = true;
    // the server already wrote the official result to the board before it answered the last step
    api.ranking(server, date, "first", 0, 1).then((r) => { if (live) { setRank(r); setRankingOn(true); } }).catch(() => undefined);
    return () => { live = false; };
  }, [server, date]);
  return (
    <section className="daily-after" aria-label="공식 도전 결과">
      <p><strong>{view.score}점</strong> · 오늘의 공식 기록</p>
      {rankingOn && (
        rank?.me ? <p className="daily-me-rank" role="status">오늘 {rank.me.rank}위 / {rank.total}명</p>
          : <p className="daily-rank-note" role="status">{ranked ? "순위를 불러오는 중이에요." : "오늘 처음 가입해서 내일부터 순위에 올라요."}</p>
      )}
      <p className="daily-rank-note">참고: AI(DP Expert)는 같은 방식의 주사위에서 평균 약 {AI_REFERENCE_SCORE}점이에요.</p>
      <DailyShareButton input={{ date, score: view.score, card: view.card }} />
      <button className="secondary" onClick={onPractice}>같은 주사위로 연습</button>
    </section>
  );
}

