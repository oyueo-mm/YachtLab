import type { ReactNode } from "react";
import { AdSlot } from "../ads/AdSlot";
import { adManager } from "../ads/runtime";
import { ArrowRight, BookOpen, Bot, Smartphone, Trophy, UsersRound, Users } from "lucide-react";
import type { MatchController } from "../online/useBackgroundMatch";
import { useNickname } from "../identity/display-name";
import type { Snapshot } from "../identity/economy-client";
import { rememberOnlineTab } from "../play/OnlineEntry";
import type { Route } from "../routes";
import { LegalNav } from "../legal/LegalNav";
import { useServerFeatures, visibleEntries } from "./entries";
import { HomeActivity } from "./HomeActivity";
import { tr } from "../i18n/tm";
import dice from "../design/art/home-dice.webp";

type Go = (route: Route) => void;

type Mode = { id: string; title: string; sub: string; icon: ReactNode; go: () => void };

/**
 * Home (DESIGN-REVIEW-1 final B, adopted by the OWNER 2026-12-23; replaces design E, D-243). The first view is the game table and every
 * way to play; everything else is one press away below it. Order:
 *   1. the table: title and quick match (starts from home; the bar at the bottom edge shows the wait)
 *   2. four equal game modes that go straight to each mode (an old #offline link opens home: D-316)
 *   3. today: attendance, 오늘의 요트, quests, achievements, spectating (real state, hidden when off)
 *   4. rules, FAQ and the legal pages
 * Styles: lobby-home.css.
 */
export function Lobby({ navigate, server = null, signedIn = false, match, snapshot = null, startSolo }: { navigate: Go; server?: string | null; signedIn?: boolean; match?: MatchController; snapshot?: Snapshot | null; startSolo?: () => void }) {
  const features = useServerFeatures(server);
  const entries = visibleEntries(features, signedIn);
  const quick = !!match && !!server && !!features?.quickMatch;
  const online = (tab: "quick" | "friend" | "watch") => {
    rememberOnlineTab(tab);
    navigate("online");
  };
  const modes: Mode[] = [
    // Friend rooms need the online server; a build without one (local preview) has no friend play.
    ...(server ? [{ id: "friend", title: tr("친구 대전"), sub: tr("초대 코드로 함께"), icon: <UsersRound size={22} />, go: () => online("friend") }] : []),
    { id: "ai", title: tr("AI 대전"), sub: tr("5단계 난이도"), icon: <Bot size={22} />, go: () => navigate("play-setup") },
    { id: "solo", title: tr("1인 플레이"), sub: tr("최고 점수 도전"), icon: <Trophy size={22} />, go: () => (startSolo ? startSolo() : navigate("solo")) },
    { id: "local", title: tr("함께 플레이"), sub: tr("한 기기에서 함께"), icon: <Users size={22} />, go: () => navigate("pvp-setup") },
  ];
  const activity = <HomeActivity server={server} features={features} entries={entries} snapshot={snapshot} navigate={navigate} watch={features?.publicSpectate ? () => online("watch") : null} />;
  return (
    <section className="home-screen" aria-labelledby="lobby-title">
      <header className="hn-table">
        <img className="hn-dice" src={dice} width={960} height={588} alt="" fetchPriority="high" />
        <div className="hn-lead">
          <h1 id="lobby-title">{tr("온라인 요트다이스")}</h1>
          {/* the same sentence as the static entry in index.html: kept for search and screen readers */}
          <p className="sr-only">{tr("친구와 함께, 또는 AI와 대결하세요.")}</p>
          {quick && <QuickButton match={match} />}
        </div>
      </header>
      <nav className="hn-modes" aria-label={tr("게임 모드")}>
        {modes.map((m) => (
          <button key={m.id} type="button" className="hn-mode" onClick={m.go}>
            <span className="hn-mode-icon" aria-hidden="true">{m.icon}</span>
            <span className="hn-mode-text"><strong>{m.title}</strong><span>{m.sub}</span></span>
          </button>
        ))}
      </nav>
      {activity}
      <AdSlot slot="home_banner" route="home" manager={adManager} server={server} />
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

/**
 * Quick match. Starting does not leave home: the bar at the bottom edge shows the wait. While a wait or a pairing runs, the same button shows it instead of starting another (NEXT-1 1-F).
 */
function QuickButton({ match }: { match: MatchController }) {
  const name = useNickname();
  const phase = match.state.phase;
  // A network drop keeps the ticket (the popup offers "매칭 다시 확인"), same as the online screen.
  const running = phase !== "idle" && !(match.state.phase === "error" && match.state.code !== "NETWORK");
  return running ? (
    <button type="button" className="lobby-quick-button active" onClick={() => match.setDisplay("expanded")}>
      {tr("매칭 중 · 상태 보기")} <ArrowRight size={18} aria-hidden="true" />
    </button>
  ) : (
    <button type="button" className="lobby-quick-button" onClick={() => match.start(name)}>
      {tr("빠른 대전 시작")} <ArrowRight size={18} aria-hidden="true" />
    </button>
  );
}
/** Only for a build without an online server address (local preview): nothing here pretends to matchmake. */
export function OnlineSoon({ navigate }: { navigate: Go }) {
  return (
    <section className="online-soon" aria-labelledby="online-title">
      <span className="online-soon-icon" aria-hidden="true">
        <Smartphone size={30} />
      </span>
      <h1 id="online-title">{tr("온라인 서버에 연결되어 있지 않아요")}</h1>
      <p>{tr("이 화면에는 온라인 대전 서버 주소가 설정되어 있지 않아 다른 플레이어와 대전할 수 없어요. 홈에서 AI 대전, 1인 플레이, 함께 플레이를 이용해 주세요.")}</p>
      <div className="online-soon-actions">
        <button type="button" className="primary" onClick={() => navigate("play-setup")}>
          {tr("AI 대전 하기")} <ArrowRight size={16} />
        </button>
        <button type="button" className="secondary" onClick={() => navigate("home")}>
          {tr("홈으로")}
        </button>
      </div>
    </section>
  );
}
