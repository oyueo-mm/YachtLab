import { useState } from "react";
import { ArrowRight, Check, Copy, LogOut, MessageCircle, Plus } from "lucide-react";
import { DEFAULT_LOADOUT, publicLook } from "../../economy/live/catalog";
import { TURN_LIMITS } from "../../online/wire";
import { ProfileAvatar } from "../../play/Looks";
import { secs } from "../../play/OnlineMulti";
import { t } from "../../i18n";
import { tr } from "../../i18n/tm";
import { Flag, type FlagId } from "./Flag";

const look = publicLook(DEFAULT_LOADOUT, new Map());
const PEOPLE = ["Captain", "Marina"];
const FLAGS: FlagId[] = ["alfa", "kilo", "yankee", "lima"];

/**
 * Waiting room, candidate C: the table before the game. Everyone sits at their side of it, the code to call a friend lies in the middle, and
 * the empty side of the table is itself the invite button. Rules are three switches in one row, the start is the whole lower edge.
 */
export default function RoomC() {
  const [seats, setSeats] = useState(4);
  const [together, setTogether] = useState(false);
  const [team, setTeam] = useState(false);
  const [limit, setLimit] = useState<number | null>(120_000);
  const [copied, setCopied] = useState(false);
  const copy = () => { setCopied(true); setTimeout(() => setCopied(false), 1600); };
  const limits = TURN_LIMITS as readonly (number | null)[];
  return (
    <main className="room-c" aria-labelledby="room-title">
      <header><button type="button" aria-label={tr("방 나가기")}><LogOut size={20} aria-hidden="true" /></button><h1 id="room-title">{tr("대기실")}</h1><button type="button" aria-label={t("quick.bar")}><MessageCircle size={20} aria-hidden="true" /></button></header>
      <ul className="rm-table" data-seats={seats} aria-label={tr("참가자")}>
        <li className="rm-code"><button type="button" onClick={copy} aria-label={tr("초대 링크 복사")}><b>YDL247</b><span>{copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {tr("초대 링크 복사")}</span></button></li>
        {Array.from({ length: seats }, (_, n) => PEOPLE[n] ? (
          <li key={n} className="rm-seat" data-seat={n} data-team={team && !together && seats === 4 ? "AB"[n % 2] : undefined}>
            <Flag id={FLAGS[n]} className="rm-flag" /><ProfileAvatar look={look} me={n === 0} size={56} /><b>{PEOPLE[n]}</b>{n === 0 && <small>{tr("방장")}</small>}
          </li>
        ) : <li key={n} className="rm-seat empty" data-seat={n}><button type="button" onClick={copy} aria-label={tr("초대 링크 복사")}><Plus size={34} aria-hidden="true" /></button></li>)}
      </ul>
      <div className="rm-rules" role="group" aria-label={tr("경기 방식")}>
        <label><span>{tr("최대 인원")}</span><select value={seats} onChange={(e) => setSeats(Number(e.target.value))}>{[2, 3, 4].map((n) => <option key={n} value={n}>{tr("{n}명", { n })}</option>)}</select></label>
        <button type="button" aria-pressed={together} onClick={() => setTogether(!together)}><span>{tr("진행 방식")}</span><b>{together ? tr("동시 진행") : tr("순서대로")}</b></button>
        <label><span>{tr("제한 시간")}</span><select value={String(limit)} onChange={(e) => setLimit(e.target.value === "null" ? null : Number(e.target.value))}>{limits.map((ms) => <option key={String(ms)} value={String(ms)}>{secs(ms)}</option>)}</select></label>
        <button type="button" aria-pressed={team && seats === 4 && !together} disabled={seats < 4 || together} onClick={() => setTeam(!team)}><span>{tr("2:2 팀전")}</span><b>{team && seats === 4 && !together ? <Check size={20} aria-hidden="true" /> : "—"}</b></button>
      </div>
      <button type="button" className="rm-start"><b>{tr("게임 시작")}</b><ArrowRight size={34} aria-hidden="true" /></button>
    </main>
  );
}
