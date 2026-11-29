import type { ReactNode } from "react";
import { ArrowRight, BookOpen, Bot, Smartphone, Trophy, UsersRound, Users } from "lucide-react";
import type { MatchController } from "../online/useBackgroundMatch";
import { useNickname } from "../identity/display-name";
import type { Snapshot } from "../identity/economy-client";
import { rememberOnlineTab } from "../play/OnlineEntry";
import { DieIcon } from "../Dice";
import type { Route } from "../routes";
import { useServerFeatures, visibleEntries } from "./entries";
import { HomeActivity } from "./HomeActivity";

type Go = (route: Route) => void;

/**
 * Home, design E "minimal game launcher" (OWNER 2026-11-29, D-246; replaces D-243). Order:
 *   1. title (+ the intro paragraph right after the h1: same text as the static entry in index.html, kept
 *      for search, shown as a small caption)
 *   2. charcoal quick-match card: starts matching from home, the match popup/bar shows the wait
 *   3. four equal game-mode cards that go straight to each mode (no online/offline chooser in between;
 *      #online and #offline stay as routes for old links)
 *   4. one compact row: attendance, quests, achievements, spectating (real state, hidden when off)
 *   5. rules and FAQ
 * Phones in landscape get two columns (lobby-home.css, D-245).
 */
export function Lobby({ navigate, server = null, signedIn = false, match, snapshot = null, startSolo }: { navigate: Go; server?: string | null; signedIn?: boolean; match?: MatchController; snapshot?: Snapshot | null; startSolo?: () => void }) {
  const features = useServerFeatures(server);
  const entries = visibleEntries(features, signedIn);
  const quick = !!match && !!server && !!features?.quickMatch;
  const online = (tab: "quick" | "friend" | "watch") => {
    rememberOnlineTab(tab);
    navigate("online");
  };
  type Mode = { id: string; title: string; sub: string; icon: ReactNode; go: () => void };
  const modes: Mode[] = [
    // Friend rooms need the online server; a build without one (local preview) has no friend play.
    ...(server ? [{ id: "friend", title: "친구 대전", sub: "초대 코드로 함께", icon: <UsersRound size={22} />, go: () => online("friend") }] : []),
    { id: "ai", title: "AI 대전", sub: "5단계 난이도", icon: <Bot size={22} />, go: () => navigate("play-setup") },
    { id: "solo", title: "1인 플레이", sub: "최고 점수 도전", icon: <Trophy size={22} />, go: () => (startSolo ? startSolo() : navigate("offline")) },
    { id: "local", title: "함께 플레이", sub: "한 기기에서 함께", icon: <Users size={22} />, go: () => navigate("pvp-setup") },
  ];
  return (
    <section className="lobby lobby-v3 lobby-e" aria-labelledby="lobby-title">
      {/* Two column wrappers keep the DOM order (title, quick, modes, activity, help); they are layout-free
          (display: contents) except on low landscape screens, where they become the two columns. */}
      <div className="home-col home-col-start">
      <header className="lobby-hero">
        <h1 id="lobby-title">온라인 요트다이스</h1>
        <p>야추 다이스로도 불리는 12칸 요트다이스를 PC와 모바일에서 무료로 즐기세요. 친구를 링크로 초대해 온라인 멀티플레이를 하거나, 다섯 난이도의 AI와 1:1로 대전할 수 있어요.</p>
      </header>
      {quick && <QuickCard match={match} />}
      </div>
      <div className="home-col home-col-play">
      <nav className={"home-modes n" + modes.length} aria-label="게임 모드">
        {modes.map((m) => (
          <button key={m.id} type="button" className={"mode-card home-mode mode-" + m.id} onClick={m.go}>
            <span className="mode-icon" aria-hidden="true">{m.icon}</span>
            <span className="mode-text">
              <strong>{m.title}</strong>
              <span>{m.sub}</span>
            </span>
          </button>
        ))}
      </nav>
      <HomeActivity server={server} features={features} entries={entries} snapshot={snapshot} navigate={navigate} watch={features?.publicSpectate ? () => online("watch") : null} />
      </div>
      {/* The static entry and hydrated lobby link to the same help pages. */}
      <nav className="lobby-links" aria-label="도구와 안내">
        <a className="lobby-guide" href={`${import.meta.env.BASE_URL}guide/`}> <BookOpen size={17} aria-hidden="true" /> 규칙</a>
        <a href={`${import.meta.env.BASE_URL}faq/`}>자주 묻는 질문</a>
      </nav>
    </section>
  );
}

/**
 * The quick-match card. Starting does not leave home: the match popup (PC) or bottom bar (phones) shows the
 * wait. While a wait or a pairing runs, the same button shows it instead of starting another (NEXT-1 1-F).
 */
function QuickCard({ match }: { match: MatchController }) {
  const name = useNickname();
  const phase = match.state.phase;
  // A network drop keeps the ticket (the popup offers "매칭 다시 확인"), same as the online screen.
  const running = phase !== "idle" && !(match.state.phase === "error" && match.state.code !== "NETWORK");
  return (
    <section className="home-quick" aria-labelledby="home-quick-title">
      <div className="home-quick-text">
        <h2 id="home-quick-title">빠른 대전</h2>
        <p>다른 플레이어와 실시간 대전</p>
      </div>
      <span className="home-quick-dice" aria-hidden="true">
        {[5, 6, 5].map((v, i) => <DieIcon key={i} value={v} role="presentation" aria-label={undefined} />)}
      </span>
      {running ? (
        <button type="button" className="lobby-quick-button active" onClick={() => match.setDisplay("expanded")}>
          매칭 중 · 상태 보기 <ArrowRight size={18} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" className="lobby-quick-button" onClick={() => match.start(name)}>
          빠른 대전 시작 <ArrowRight size={18} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

export function OfflineSelect({ navigate, startSolo }: { navigate: Go; startSolo: () => void }) {
  return (
    <section className="mode-select" aria-labelledby="offline-title">
      <h1 id="offline-title" className="lobby-title">
        오프라인 대전
      </h1>
      <div className="lobby-modes">
        <button type="button" className="mode-card mode-solo" onClick={startSolo}>
          <span className="mode-icon" aria-hidden="true">
            <Trophy size={26} />
          </span>
          <span className="mode-text">
            <strong>1인 플레이</strong>
            <span>12라운드 혼자 최고 점수 도전</span>
          </span>
          <ArrowRight className="mode-arrow" size={22} aria-hidden="true" />
        </button>
        <button type="button" className="mode-card mode-ai" onClick={() => navigate("play-setup")}>
          <span className="mode-icon" aria-hidden="true">
            <Bot size={26} />
          </span>
          <span className="mode-text">
            <strong>사람 vs AI</strong>
            <span>5단계 난이도의 AI와 1:1 대결</span>
          </span>
          <ArrowRight className="mode-arrow" size={22} aria-hidden="true" />
        </button>
        <button type="button" className="mode-card mode-local" onClick={() => navigate("pvp-setup")}>
          <span className="mode-icon" aria-hidden="true">
            <UsersRound size={26} />
          </span>
          <span className="mode-text">
            <strong>사람 vs 사람</strong>
            <span>한 기기에서 2~50명이 번갈아 플레이</span>
          </span>
          <ArrowRight className="mode-arrow" size={22} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/** Only for a build without an online server address (local preview): nothing here pretends to matchmake. */
export function OnlineSoon({ navigate }: { navigate: Go }) {
  return (
    <section className="online-soon" aria-labelledby="online-title">
      <span className="online-soon-icon" aria-hidden="true">
        <Smartphone size={30} />
      </span>
      <h1 id="online-title">온라인 서버에 연결되어 있지 않아요</h1>
      <p>이 화면에는 온라인 대전 서버 주소가 설정되어 있지 않아 다른 플레이어와 대전할 수 없어요. 오프라인 대전을 이용해 주세요.</p>
      <div className="online-soon-actions">
        <button type="button" className="primary" onClick={() => navigate("offline")}>
          오프라인 대전 하기 <ArrowRight size={16} />
        </button>
        <button type="button" className="secondary" onClick={() => navigate("home")}>
          홈으로
        </button>
      </div>
    </section>
  );
}
