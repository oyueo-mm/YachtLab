import type { ReactNode } from "react";
import { BookOpen, ChevronRight } from "lucide-react";
import type { MatchController } from "../online/useBackgroundMatch";
import { LegalNav } from "../legal/LegalNav";
import { useQuickMatchButton, type Mode } from "../shell/Lobby";
import { tr } from "../i18n/tm";
import dice from "./art/home-dice.webp";

/**
 * Home candidate (DESIGN-REVIEW-1): the first screen is the game table, not a list of cards. Same entries, wording and actions as
 * the live home (Lobby.tsx), rearranged: the title and the one main action sit on the table with five sixes on it, and the other
 * modes are one plain list whose rows share a surface instead of four separate boxes.
 */
export default function HomeNext({ modes, match, activity }: { modes: Mode[]; match?: MatchController; activity: ReactNode }) {
  return (
    <section className="home-next" aria-labelledby="lobby-title">
      <header className="hn-table">
        <img className="hn-dice" src={dice} width={960} height={588} alt="" fetchPriority="high" />
        <div className="hn-lead">
          <h1 id="lobby-title">{tr("온라인 요트다이스")}</h1>
          <p>{tr("친구와 함께, 또는 AI와 대결하세요.")}</p>
          {match && <QuickButton match={match} />}
        </div>
      </header>
      <nav className="hn-modes" aria-label={tr("게임 모드")}>
        {modes.map((m) => (
          <button key={m.id} type="button" className="hn-mode" onClick={m.go}>
            <span className="hn-mode-icon" aria-hidden="true">{m.icon}</span>
            <span className="hn-mode-text"><strong>{m.title}</strong><span>{m.sub}</span></span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        ))}
      </nav>
      {activity}
      <footer className="hn-foot">
        <nav aria-label={tr("도구와 안내")}>
          <a href={`${import.meta.env.BASE_URL}guide/`}><BookOpen size={16} aria-hidden="true" /> {tr("규칙")}</a>
          <a href={`${import.meta.env.BASE_URL}faq/`}>{tr("자주 묻는 질문")}</a>
        </nav>
        <LegalNav className="lobby-legal" />
      </footer>
    </section>
  );
}

function QuickButton({ match }: { match: MatchController }) {
  return useQuickMatchButton(match);
}
