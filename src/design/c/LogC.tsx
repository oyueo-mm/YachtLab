import { useMemo, useState } from "react";
import { Settings } from "lucide-react";
import { bonus, categories, names, upper } from "../../engine";
import { computeStats, shownOutcome, type MatchRecord } from "../../identity/records";
import type { Snapshot } from "../../identity/economy-client";
import { useNickname } from "../../identity/display-name";
import { itemById } from "../../economy/live/catalog";
import { useServerRecords } from "../../match-result/account-refresh";
import { ProfileAvatar } from "../../play/Looks";
import { ItemThumb } from "../../shell/ItemViews";
import { KIND_LABEL, opponentText, recordKind } from "../../shell/profile-matches";
import { openSettings } from "../../shell/settings-open";
import { localeTag } from "../../i18n/locale";
import { tr } from "../../i18n/tm";

/**
 * Profile and records, candidate C: one page, the log of a yacht. The name and three numbers are the cover; under it every match flies one
 * pennant, as high as its score, yellow for a win. Touching a pennant opens that match: who, how much, and the whole card.
 */
export default function LogC({ server, snapshot }: { server: string | null; snapshot: Snapshot | null }) {
  const [records, setRecords] = useState<MatchRecord[]>([]);
  useServerRecords(server, (_owner, list) => setRecords(list));
  const name = useNickname() || "Captain";
  const stats = useMemo(() => computeStats(records), [records]);
  const line = useMemo(() => [...records].sort((a, b) => a.endedAt - b.endedAt).slice(-20), [records]);
  const [picked, setPicked] = useState<string | null>(null);
  const open = line.find((r) => r.recordId === picked) ?? line.at(-1);
  const top = Math.max(1, ...line.map((r) => r.score));
  const worn = snapshot ? [snapshot.loadout.dice, snapshot.loadout.board, ...snapshot.loadout.emotes.slice(0, 2)].map(itemById).filter((i) => i !== null) : [];
  const outcome = open && shownOutcome(open);
  return (
    <section className="log-c" aria-labelledby="log-title">
      <header className="lg-cover">
        <ProfileAvatar look={snapshot?.look} me size={76} />
        <h1 id="log-title">{name}</h1>
        <button type="button" onClick={() => openSettings()} aria-label={tr("설정")}><Settings size={22} aria-hidden="true" /></button>
        <dl>
          <div><dt>{tr("최고 점수")}</dt><dd>{stats.best ?? "—"}</dd></div>
          <div><dt>{tr("승률")}</dt><dd>{stats.winRate === null ? "—" : <>{Math.round(stats.winRate * 100)}<small>%</small></>}</dd></div>
          <div><dt>{tr("경기")}</dt><dd>{stats.games}</dd></div>
        </dl>
        <div className="lg-worn">{worn.map((i) => <span key={i.id}><ItemThumb item={i} size={52} /></span>)}</div>
      </header>
      {open && (
        <div className="lg-book">
          <div className="lg-mast" role="listbox" aria-label={tr("최근 경기")}>
            {line.map((r) => (
              <button key={r.recordId} type="button" role="option" aria-selected={r === open} className={shownOutcome(r)} onClick={() => setPicked(r.recordId)}
                aria-label={`${opponentText(r)} ${r.score} : ${r.opponent.score}`}><i style={{ height: `${(r.score / top) * 100}%` }}><b>{r.score}</b></i></button>
            ))}
          </div>
          <article className={"lg-match " + outcome} aria-live="polite">
            <header>
              <strong>{outcome === "win" ? tr("승리") : outcome === "loss" ? tr("패배") : tr("무승부")}</strong>
              <span>{KIND_LABEL[recordKind({ type: "match", record: open })]} · {new Date(open.endedAt).toLocaleDateString(localeTag(), { month: "long", day: "numeric" })}</span>
            </header>
            <p className="lg-score"><span>{name}<b>{open.score}</b></span><span>{opponentText(open)}<b>{open.opponent.score}</b></span></p>
            <ul>
              {categories.map((c) => <li key={c} className={open.card[c] ? "" : "zero"}><span>{names[c]}</span><b>{open.card[c] ?? "—"}</b></li>)}
              <li className={"wide" + (bonus(open.card) ? "" : " zero")}><span>{tr("상단 보너스")} {upper(open.card)}/63</span><b>{bonus(open.card)}</b></li>
            </ul>
          </article>
        </div>
      )}
    </section>
  );
}
