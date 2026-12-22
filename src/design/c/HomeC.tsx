import type { ReactNode } from "react";
import { ArrowRight, BookOpen } from "lucide-react";
import type { MatchController } from "../../online/useBackgroundMatch";
import { LegalNav } from "../../legal/LegalNav";
import { useQuickMatchButton, type Mode } from "../../shell/Lobby";
import { tr } from "../../i18n/tm";
import dice from "../art/home-dice.webp";
import { Flag, type FlagId } from "./Flag";

const FLAG: Record<string, FlagId> = { friend: "kilo", ai: "alfa", solo: "sierra", local: "lima" };

/**
 * Home, candidate C: a hoist of signal flags. The first screen has no list and no cards: every way to play is one field of colour,
 * the quick match is the largest, and on a phone all five fit under the thumb without scrolling. Same entries, wording and actions as
 * the live home.
 */
export default function HomeC({ modes, match, activity }: { modes: Mode[]; match?: MatchController; activity: ReactNode }) {
  return (
    <section className="home-c" aria-labelledby="lobby-title">
      <header className="hc-lead">
        <Flag id="yankee" className="hc-hoist" />
        <img className="hc-dice" src={dice} width={960} height={588} alt="" fetchPriority="high" />
        <div className="hc-words">
          <h1 id="lobby-title">{tr("온라인 요트다이스")}</h1>
          <p>{tr("친구와 함께, 또는 AI와 대결하세요.")}</p>
          {match && <QuickButton match={match} />}
        </div>
      </header>
      <nav className="hc-modes" aria-label={tr("게임 모드")}>
        {modes.map((m) => (
          <button key={m.id} type="button" className="hc-mode" data-mode={m.id} onClick={m.go}>
            <Flag id={FLAG[m.id] ?? "sierra"} className="hc-flag" />
            <span className="hc-plate"><strong>{m.title}</strong><span>{m.sub}</span><ArrowRight size={18} aria-hidden="true" /></span>
          </button>
        ))}
      </nav>
      <div className="hc-today">{activity}</div>
      <footer className="hc-foot">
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
