import { localeTag } from "../i18n/locale";
import { useEffect, useMemo, useState } from "react";
import { useServerRecords } from "../match-result/account-refresh";
import { session } from "../identity/account-client";
import { localRecords } from "../identity/local";
import { computeStats, shownOutcome, type MatchRecord, type RecordMode } from "../identity/records";
import { mergeAccountRecords } from "../identity/account-records";
import ReviewLauncher from "../review/ReviewLauncher";
import { matchRecordReview } from "../review/record-review";
import { endReasonText, reviewable } from "./profile-matches";
import { useScrollMemory } from "./scroll-memory";
import { names } from "../engine";
import { aiDisplayName, aiSeatName, legacyServerAiName } from "../ai-display";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`);
const num = (x: number | null, digits = 0) => (x === null ? "—" : x.toFixed(digits));
const outcomeText = live(() => ({ win: tr("승"), loss: tr("패"), draw: tr("무") } as const));

/** Small trend line of the last scores (no chart library; drawn only with ≥ 2 games). */
function Trend({ scores }: { scores: number[] }) {
  if (scores.length < 2) return null;
  const max = Math.max(...scores, 1),
    w = 240,
    h = 56;
  const pts = scores.map((s, i) => `${(i / (scores.length - 1)) * w},${h - (s / max) * (h - 6) - 3}`).join(" ");
  return (
    <svg className="profile-trend" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={tr("최근 {p0}경기 점수 추이, 마지막 {p1}점", { p0: scores.length, p1: scores.at(-1) })}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export default function MatchHistory({ server }: { server: string | null }) {
  const [owner, setOwner] = useState(session);
  const [local, setLocal] = useState(localRecords);
  const [remote, setRemote] = useState<{ owner: string; records: MatchRecord[] } | null>(null);
  const [mode, setMode] = useState<"all" | RecordMode>("all");
  useEffect(() => {
    const accountChanged = () => setOwner(session());
    const recordsChanged = () => setLocal(localRecords());
    window.addEventListener("yachtlab-session", accountChanged);
    window.addEventListener("yachtlab-records", recordsChanged);
    return () => {
      window.removeEventListener("yachtlab-session", accountChanged);
      window.removeEventListener("yachtlab-records", recordsChanged);
    };
  }, []);
  // H-A3-2: re-read on every finished match / account change; only the latest response for the current account applies.
  useServerRecords(owner ? server : null, (account, records) => setRemote({ owner: account, records }));
  const signedIn = !!owner;
  useScrollMemory("records", true, !signedIn || !server || remote?.owner === owner);
  // BUG-OFFLINE-PROGRESS (D-600): the account list plus this account's device games not on the server yet.
  const account = owner ? owner.split(".")[1] ?? null : null;
  const records = useMemo(() => mergeAccountRecords(remote && remote.owner === owner ? remote.records : null, local, account), [remote, owner, local, account]);
  const recoveryRecords = useMemo(() => [...new Map([...records, ...local].map((record) => [record.recordId, record])).values()], [records, local]);
  const filtered = useMemo(() => mode === "all" ? records : records.filter((r) => r.mode === mode), [mode, records]);
  const stats = useMemo(() => computeStats(filtered), [filtered]);
  return <section className="records-overview" aria-labelledby="records-overview-title">
    <h2 id="records-overview-title">{tr("전적과 통계")}</h2>
      <div className="segmented profile-modes" role="radiogroup" aria-label={tr("기록 종류")}>
        {(
          [
            ["all", tr("전체")],
            ["online", tr("온라인")],
            ["ai", tr("AI 대전")],
          ] as const
        ).map(([v, label]) => (
          <label key={v} className={mode === v ? "checked" : ""}>
            <input type="radio" name="profile-mode" checked={mode === v} onChange={() => setMode(v)} />
            <span>{label}</span>
          </label>
        ))}
      </div>

      {stats.games === 0 ? (
        <p className="profile-empty">{tr("아직 기록이 없어요. 한 판 끝내면 여기에 결과가 쌓여요.")}</p>
      ) : (
        <>
          <dl className="profile-stats">
            <div>
              <dt>{tr("경기")}</dt>
              <dd>{stats.games}</dd>
            </div>
            <div>
              <dt>{tr("승 · 패 · 무")}</dt>
              <dd>
                {stats.wins} · {stats.losses} · {stats.draws}
              </dd>
            </div>
            <div>
              <dt>{tr("승률")}</dt>
              <dd>{pct(stats.winRate)}</dd>
            </div>
            <div>
              <dt>{tr("최고 점수")}</dt>
              <dd>{num(stats.best)}</dd>
            </div>
            <div>
              <dt>{tr("평균 점수")}</dt>
              <dd>{num(stats.average, 1)}</dd>
            </div>
            <div>
              <dt>{tr("요트 · 라지 스트레이트")}</dt>
              <dd>
                {stats.yachts} · {stats.largeStraights}
              </dd>
            </div>
          </dl>
          <details className="profile-details">
            <summary>{tr("상세 통계")}</summary>
            <h3>{tr("최근 점수 추이")}</h3>
            <Trend scores={stats.recentScores} />
            <h3>{tr("모드별 경기 수")}</h3>
            <p>
              {tr("온라인")} {stats.byMode.online} {tr("· AI 대전")} {stats.byMode.ai}
            </p>
            {stats.byAiLevel.length > 0 && (
              <>
                <h3>{tr("AI 난이도별")}</h3>
                <ul className="profile-table">
                  {stats.byAiLevel.map((l) => (
                    <li key={l.level}>
                      <span>{aiDisplayName(l.level)}</span>
                      <span>
                        {l.wins}{tr("승")} {l.losses}{tr("패")}{l.draws ? tr(" {draws}무", { draws: l.draws }) : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {stats.opponents.length > 0 && (
              <>
                <h3>{tr("온라인 상대별")}</h3>
                <ul className="profile-table">
                  {stats.opponents.map((o) => (
                    <li key={o.key}>
                      <span>{o.name}</span>
                      <span>
                        {o.wins}{tr("승")} {o.losses}{tr("패")}{o.draws ? tr(" {draws}무", { draws: o.draws }) : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3>{tr("족보별 (평균 · 0점 아닌 기록)")}</h3>
            <ul className="profile-table">
              {stats.byCategory
                .filter((c) => c.filled > 0)
                .map((c) => (
                  <li key={c.category}>
                    <span>{names[c.category]}</span>
                    <span>
                      {c.average.toFixed(1)} · {c.hits}{tr("회")}
                    </span>
                  </li>
                ))}
            </ul>
          </details>
          <h2 className="profile-subtitle">{tr("최근 경기")}</h2>
          <ul className="profile-recent">
            {[...filtered]
              .sort((a, b) => b.endedAt - a.endedAt)
              .slice(0, 10)
              .map((r) => (
                <li key={r.recordId} className={"result-" + shownOutcome(r)}>
                  <strong>{outcomeText[shownOutcome(r)]}</strong>
                  <span className="profile-recent-vs">
                    {r.mode === "ai" ? aiDisplayName(r.aiLevel ?? r.opponent.aiLevel) : r.opponent.kind === "ai" || r.opponent.name === legacyServerAiName ? aiSeatName(r.opponent.name) : r.opponent.name}
                    <small>
                      {r.mode === "online" ? tr("온라인") : "AI"} · {new Date(r.endedAt).toLocaleDateString(localeTag())}
                      {r.verification === "server-verified" ? tr(" · 서버 확인") : tr(" · 기기 기록")}
                      {endReasonText(r) ? " · " + endReasonText(r) : ""}
                    </small>
                  </span>
                  <span className="profile-recent-score">
                    {r.score} : {r.opponent.score}
                    {reviewable({ type: "match", record: r }) && <ReviewLauncher source={() => matchRecordReview(r, { server, signedIn, records: recoveryRecords })} />}
                  </span>
                </li>
              ))}
          </ul>
        </>
      )}

  </section>;
}
